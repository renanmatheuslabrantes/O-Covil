import { DeleteObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { del } from "@vercel/blob";
import { sql } from "./db.js";

const blobHostSuffix = ".public.blob.vercel-storage.com";
const uuidFileNamePattern = "[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}";
const imageUploadRules = {
  posts: {
    maximumSizeInBytes: 10 * 1024 * 1024,
    contentTypes: { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp" }
  },
  content: {
    maximumSizeInBytes: 5 * 1024 * 1024,
    contentTypes: { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif" }
  },
  profiles: {
    maximumSizeInBytes: 5 * 1024 * 1024,
    contentTypes: { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp" }
  }
};

let cachedR2Config;
let cachedS3Client;

export function isValidImageUploadRequest({ folder, fileName, contentType, size } = {}) {
  const rules = imageUploadRules[folder];
  if (!rules || typeof fileName !== "string" || typeof contentType !== "string") return false;
  if (!Number.isSafeInteger(size) || size < 1 || size > rules.maximumSizeInBytes) return false;

  const extension = fileName.split(".").pop().toLowerCase();
  const validFileName = new RegExp(`^${uuidFileNamePattern}\\.(?:${Object.keys(rules.contentTypes).join("|")})$`, "i");
  return validFileName.test(fileName) && rules.contentTypes[extension] === contentType;
}

export async function createR2UploadAuthorization({ folder, fileName, contentType, size } = {}) {
  if (!isValidImageUploadRequest({ folder, fileName, contentType, size })) {
    throw new Error("Os dados do arquivo enviado são inválidos.");
  }

  const { bucket, publicBaseUrl } = getR2Config();
  const objectKey = `${folder}/${fileName}`;
  const uploadUrl = await getSignedUrl(
    getR2Client(),
    new PutObjectCommand({
      Bucket: bucket,
      Key: objectKey,
      ContentLength: size,
      ContentType: contentType
    }),
    {
      expiresIn: 5 * 60,
      signableHeaders: new Set(["content-length", "content-type"])
    }
  );
  return { uploadUrl, objectKey, publicUrl: `${publicBaseUrl}/${objectKey}` };
}

export function isManagedImageUrl(value, folder) {
  const rules = imageUploadRules[folder];
  const url = parseHttpsUrl(value);
  if (!rules || !url || url.search || url.hash) return false;

  const extensions = Object.keys(rules.contentTypes).join("|");
  const pathPattern = new RegExp(`^/${folder}/${uuidFileNamePattern}\\.(?:${extensions})$`, "i");
  if (url.hostname.endsWith(blobHostSuffix)) return pathPattern.test(url.pathname);

  const relativePath = getR2RelativePath(url);
  return relativePath !== null && pathPattern.test(relativePath);
}

export function isManagedMediaUrl(value) {
  const url = parseHttpsUrl(value);
  if (!url) return false;
  if (url.hostname.endsWith(blobHostSuffix)) return true;
  return Object.keys(imageUploadRules).some((folder) => isManagedImageUrl(value, folder));
}

export async function registerR2Media({ objectKey, url, folder, fileName, contentType, size } = {}) {
  if (
    typeof objectKey !== "string" ||
    objectKey !== `${folder}/${fileName}` ||
    !isValidImageUploadRequest({ folder, fileName, contentType, size }) ||
    !isManagedImageUrl(url, folder) ||
    url !== `${getR2Config().publicBaseUrl}/${objectKey}`
  ) {
    throw new Error("Os dados do arquivo enviado são inválidos.");
  }

  const { bucket } = getR2Config();
  const s3 = getR2Client();
  const object = await s3.send(new HeadObjectCommand({ Bucket: bucket, Key: objectKey }));
  if (object.ContentLength !== size || object.ContentType !== contentType) {
    try {
      await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: objectKey }));
    } catch (cleanupError) {
      console.error("Falha ao remover upload R2 não validado:", cleanupError);
    }
    throw new Error("O Cloudflare R2 não confirmou os dados do arquivo enviado.");
  }

  try {
    await sql`
      insert into media_assets (url, file_id)
      values (${url}, ${objectKey})
      on conflict (url) do update set file_id = excluded.file_id
    `;
  } catch (error) {
    try {
      await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: objectKey }));
    } catch (cleanupError) {
      console.error("Falha ao remover upload R2 não registrado:", cleanupError);
    }
    throw error;
  }
  return { url };
}

export async function deleteMediaUrl(value) {
  const url = parseHttpsUrl(value);
  if (!url) throw new Error("O endereço da mídia não é válido.");

  if (url.hostname.endsWith(blobHostSuffix)) {
    await del(value);
    return;
  }

  if (!isManagedMediaUrl(value)) {
    throw new Error("O endereço não pertence a um armazenamento de mídia gerenciado.");
  }

  const [asset] = await sql`select file_id from media_assets where url = ${value}`;
  if (!asset) {
    throw new Error("Não foi encontrada a chave da mídia no Cloudflare R2.");
  }

  await getR2Client().send(new DeleteObjectCommand({
    Bucket: getR2Config().bucket,
    Key: asset.file_id
  }));
  await sql`delete from media_assets where url = ${value}`;
}

function getR2Config() {
  const accountId = process.env.R2_ACCOUNT_ID;
  const accessKeyId = process.env.R2_ACCESS_KEY_ID;
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
  const bucket = process.env.R2_BUCKET_NAME;
  const publicBaseUrlValue = process.env.R2_PUBLIC_BASE_URL;
  if (!accountId || !accessKeyId || !secretAccessKey || !bucket || !publicBaseUrlValue) {
    throw new Error("Configure R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME e R2_PUBLIC_BASE_URL.");
  }

  const publicBaseUrl = parseHttpsUrl(publicBaseUrlValue);
  if (!publicBaseUrl || publicBaseUrl.username || publicBaseUrl.password || publicBaseUrl.search || publicBaseUrl.hash) {
    throw new Error("R2_PUBLIC_BASE_URL deve ser uma URL HTTPS válida.");
  }
  return {
    accountId,
    accessKeyId,
    secretAccessKey,
    bucket,
    publicBaseUrl: publicBaseUrl.toString().replace(/\/+$/, "")
  };
}

function getR2Client() {
  const config = getR2Config();
  const cacheKey = `${config.accountId}:${config.accessKeyId}:${config.secretAccessKey}:${config.bucket}`;
  if (cacheKey !== cachedR2Config) {
    cachedS3Client = new S3Client({
      region: "auto",
      endpoint: `https://${config.accountId}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: config.accessKeyId,
        secretAccessKey: config.secretAccessKey
      }
    });
    cachedR2Config = cacheKey;
  }
  return cachedS3Client;
}

function getR2RelativePath(url) {
  let publicBaseUrl;
  try {
    publicBaseUrl = new URL(getR2Config().publicBaseUrl);
  } catch {
    return null;
  }

  const basePath = publicBaseUrl.pathname.replace(/\/+$/, "");
  if (url.origin !== publicBaseUrl.origin || !url.pathname.startsWith(`${basePath}/`)) return null;
  return url.pathname.slice(basePath.length);
}

function parseHttpsUrl(value) {
  if (typeof value !== "string" || value.length > 2048) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password ? url : null;
  } catch {
    return null;
  }
}
