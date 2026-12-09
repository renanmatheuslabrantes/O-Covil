import { createHash, randomUUID } from "node:crypto";
import { del } from "@vercel/blob";
import { sql } from "./db.js";

const cloudinaryApiBase = "https://api.cloudinary.com/v1_1";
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

export function isValidImageUploadRequest({ folder, fileName, contentType, size } = {}) {
  const rules = imageUploadRules[folder];
  if (!rules || typeof fileName !== "string" || typeof contentType !== "string") return false;
  if (!Number.isSafeInteger(size) || size < 1 || size > rules.maximumSizeInBytes) return false;

  const extension = fileName.split(".").pop().toLowerCase();
  const validFileName = new RegExp(`^${uuidFileNamePattern}\\.(?:${Object.keys(rules.contentTypes).join("|")})$`, "i");
  return validFileName.test(fileName) && rules.contentTypes[extension] === contentType;
}

export function createCloudinaryUploadAuthorization({ folder, fileName, contentType, size } = {}) {
  if (!isValidImageUploadRequest({ folder, fileName, contentType, size })) {
    throw new Error("Os dados do arquivo enviado são inválidos.");
  }

  const { cloudName, apiKey, apiSecret } = getCloudinaryConfig();
  const extension = fileName.split(".").pop().toLowerCase();
  const authorizedFileName = `${randomUUID()}.${extension}`;
  const publicId = `${folder}/${authorizedFileName.slice(0, -(extension.length + 1))}`;
  const timestamp = Math.floor(Date.now() / 1000);
  const parameters = { overwrite: "false", public_id: publicId, timestamp: String(timestamp) };

  return {
    cloudName,
    apiKey,
    timestamp,
    publicId,
    fileName: authorizedFileName,
    signature: createCloudinarySignature(parameters, apiSecret)
  };
}

export function isManagedImageUrl(value, folder) {
  const rules = imageUploadRules[folder];
  const url = parseHttpsUrl(value);
  if (!rules || !url || url.search || url.hash) return false;

  const extensions = Object.keys(rules.contentTypes).join("|");
  const pathPattern = new RegExp(`^/${folder}/${uuidFileNamePattern}\\.(?:${extensions})$`, "i");
  if (url.hostname.endsWith(blobHostSuffix)) return pathPattern.test(url.pathname);

  const relativePath = getCloudinaryRelativePath(url);
  return relativePath !== null && pathPattern.test(relativePath);
}

export function isManagedMediaUrl(value) {
  const url = parseHttpsUrl(value);
  if (!url) return false;
  if (url.hostname.endsWith(blobHostSuffix)) return true;
  return Object.keys(imageUploadRules).some((folder) => isManagedImageUrl(value, folder));
}

export async function registerCloudinaryMedia({ publicId, url, folder, fileName, contentType, size } = {}) {
  const extension = typeof fileName === "string" ? fileName.split(".").pop().toLowerCase() : "";
  const expectedPublicId = typeof fileName === "string"
    ? `${folder}/${fileName.slice(0, -(extension.length + 1))}`
    : "";
  if (
    typeof publicId !== "string" ||
    publicId !== expectedPublicId ||
    !isValidImageUploadRequest({ folder, fileName, contentType, size }) ||
    !isManagedImageUrl(url, folder)
  ) {
    throw new Error("Os dados do arquivo enviado são inválidos.");
  }

  const resource = await getCloudinaryResource(publicId);
  if (
    resource.public_id !== publicId ||
    resource.resource_type !== "image" ||
    resource.secure_url !== url ||
    Number(resource.bytes) !== size ||
    getContentTypeFromFormat(resource.format) !== contentType
  ) {
    throw new Error("O Cloudinary não confirmou os dados do arquivo enviado.");
  }

  try {
    await sql`
      insert into media_assets (url, file_id)
      values (${url}, ${publicId})
      on conflict (url) do update set file_id = excluded.file_id
    `;
  } catch (error) {
    try {
      await deleteCloudinaryAsset(publicId);
    } catch (cleanupError) {
      console.error("Falha ao remover upload Cloudinary não registrado:", cleanupError);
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
    throw new Error("Não foi encontrado o identificador da mídia no Cloudinary.");
  }

  await deleteCloudinaryAsset(asset.file_id);
  await sql`delete from media_assets where url = ${value}`;
}

function getCloudinaryConfig() {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;
  if (!cloudName || !apiKey || !apiSecret) {
    throw new Error("Configure CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY e CLOUDINARY_API_SECRET.");
  }
  if (!/^[a-z0-9-]+$/i.test(cloudName)) {
    throw new Error("CLOUDINARY_CLOUD_NAME tem um formato inválido.");
  }
  return { cloudName, apiKey, apiSecret };
}

function createCloudinarySignature(parameters, apiSecret) {
  const serializedParameters = Object.keys(parameters)
    .sort()
    .map((key) => `${key}=${parameters[key]}`)
    .join("&");
  return createHash("sha1").update(`${serializedParameters}${apiSecret}`).digest("hex");
}

function getCloudinaryRelativePath(url) {
  let cloudName;
  try {
    cloudName = getCloudinaryConfig().cloudName;
  } catch {
    return null;
  }

  if (url.hostname !== "res.cloudinary.com") return null;
  const prefix = `/${cloudName}/image/upload/`;
  if (!url.pathname.startsWith(prefix)) return null;

  let path = url.pathname.slice(prefix.length);
  path = path.replace(/^v\d+\//, "");
  return `/${path}`;
}

function getContentTypeFromFormat(format) {
  const formats = {
    gif: "image/gif",
    jpeg: "image/jpeg",
    jpg: "image/jpeg",
    png: "image/png",
    webp: "image/webp"
  };
  return formats[format] || null;
}

async function getCloudinaryResource(publicId) {
  const { cloudName, apiKey, apiSecret } = getCloudinaryConfig();
  const resourcePath = publicId.split("/").map(encodeURIComponent).join("/");
  const response = await fetch(`${cloudinaryApiBase}/${cloudName}/resources/image/upload/${resourcePath}`, {
    headers: {
      Authorization: `Basic ${Buffer.from(`${apiKey}:${apiSecret}`, "utf8").toString("base64")}`
    }
  });
  return readCloudinaryResponse(response);
}

async function deleteCloudinaryAsset(publicId) {
  const { cloudName, apiKey, apiSecret } = getCloudinaryConfig();
  const timestamp = Math.floor(Date.now() / 1000);
  const parameters = { invalidate: "true", public_id: publicId, timestamp: String(timestamp) };
  const formData = new FormData();
  formData.append("api_key", apiKey);
  formData.append("public_id", publicId);
  formData.append("timestamp", String(timestamp));
  formData.append("invalidate", "true");
  formData.append("signature", createCloudinarySignature(parameters, apiSecret));

  const response = await fetch(`${cloudinaryApiBase}/${cloudName}/image/destroy`, {
    method: "POST",
    body: formData
  });
  const result = await readCloudinaryResponse(response);
  if (result.result !== "ok" && result.result !== "not found") {
    throw new Error("O Cloudinary não confirmou a exclusão da imagem.");
  }
}

async function readCloudinaryResponse(response) {
  const responseText = await response.text();
  let data;
  try {
    data = responseText ? JSON.parse(responseText) : {};
  } catch {
    data = {};
  }
  if (!response.ok) {
    throw new Error(data.error?.message || `A API do Cloudinary respondeu com status ${response.status}.`);
  }
  return data;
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
