import { createHmac, randomUUID } from "node:crypto";
import { del } from "@vercel/blob";
import { sql } from "./db.js";

const imageKitFilesApi = "https://api.imagekit.io/v1/files";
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

export function createImageKitUploadAuthorization() {
  const { publicKey, privateKey } = getImageKitConfig();
  const token = randomUUID();
  const expire = Math.floor(Date.now() / 1000) + 5 * 60;
  const signature = createHmac("sha1", privateKey).update(`${token}${expire}`).digest("hex");
  return { publicKey, token, expire, signature };
}

export function isManagedImageUrl(value, folder) {
  const rules = imageUploadRules[folder];
  const url = parseHttpsUrl(value);
  if (!rules || !url || url.search || url.hash) return false;

  const extensions = Object.keys(rules.contentTypes).join("|");
  const pathPattern = new RegExp(`^/${folder}/${uuidFileNamePattern}\\.(?:${extensions})$`, "i");
  if (url.hostname.endsWith(blobHostSuffix)) return pathPattern.test(url.pathname);

  const relativePath = getImageKitRelativePath(url);
  return relativePath !== null && pathPattern.test(relativePath);
}

export function isManagedMediaUrl(value) {
  const url = parseHttpsUrl(value);
  if (!url) return false;
  if (url.hostname.endsWith(blobHostSuffix)) return true;
  return Object.keys(imageUploadRules).some((folder) => isManagedImageUrl(value, folder));
}

export async function registerImageKitMedia({ fileId, url, folder, fileName, contentType, size } = {}) {
  if (
    typeof fileId !== "string" ||
    fileId.length < 1 ||
    fileId.length > 256 ||
    !isValidImageUploadRequest({ folder, fileName, contentType, size }) ||
    !isManagedImageUrl(url, folder)
  ) {
    throw new Error("Os dados do arquivo enviado são inválidos.");
  }

  const imageKitFile = await requestImageKitFile(fileId);
  const filePath = typeof imageKitFile.filePath === "string" ? imageKitFile.filePath.replace(/^\/+/, "") : "";
  if (
    imageKitFile.fileId !== fileId ||
    imageKitFile.url !== url ||
    imageKitFile.fileType !== "image" ||
    filePath !== `${folder}/${fileName}` ||
    Number(imageKitFile.size) !== size
  ) {
    throw new Error("O ImageKit não confirmou os dados do arquivo enviado.");
  }

  try {
    await sql`
      insert into media_assets (url, file_id)
      values (${url}, ${fileId})
      on conflict (url) do update set file_id = excluded.file_id
    `;
  } catch (error) {
    try {
      await requestImageKitFile(fileId, "DELETE");
    } catch (cleanupError) {
      console.error("Falha ao remover upload ImageKit não registrado:", cleanupError);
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
    throw new Error("Não foi encontrado o identificador da mídia no ImageKit.");
  }

  await requestImageKitFile(asset.file_id, "DELETE");
  await sql`delete from media_assets where url = ${value}`;
}

function getImageKitConfig() {
  const publicKey = process.env.IMAGEKIT_PUBLIC_KEY;
  const privateKey = process.env.IMAGEKIT_PRIVATE_KEY;
  const urlEndpoint = process.env.IMAGEKIT_URL_ENDPOINT;
  if (!publicKey || !privateKey || !urlEndpoint) {
    throw new Error("Configure IMAGEKIT_PUBLIC_KEY, IMAGEKIT_PRIVATE_KEY e IMAGEKIT_URL_ENDPOINT.");
  }

  const endpoint = parseHttpsUrl(urlEndpoint);
  if (!endpoint || endpoint.username || endpoint.password || endpoint.search || endpoint.hash) {
    throw new Error("IMAGEKIT_URL_ENDPOINT deve ser um endpoint HTTPS válido.");
  }
  return { publicKey, privateKey, endpoint };
}

function getImageKitRelativePath(url) {
  let endpoint;
  try {
    endpoint = getImageKitConfig().endpoint;
  } catch {
    return null;
  }

  const basePath = endpoint.pathname.replace(/\/+$/, "");
  if (url.origin !== endpoint.origin || !url.pathname.startsWith(`${basePath}/`)) return null;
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

async function requestImageKitFile(fileId, method = "GET") {
  const { privateKey } = getImageKitConfig();
  const response = await fetch(`${imageKitFilesApi}/${encodeURIComponent(fileId)}`, {
    method,
    headers: {
      Authorization: `Basic ${Buffer.from(`${privateKey}:`, "utf8").toString("base64")}`
    }
  });

  if (method === "DELETE" && response.status === 404) return null;
  if (response.status === 204) return null;

  const responseText = await response.text();
  let data = null;
  if (responseText) {
    try {
      data = JSON.parse(responseText);
    } catch {
      data = { message: responseText.slice(0, 300) };
    }
  }
  if (!response.ok) {
    throw new Error(data?.message || `A API do ImageKit respondeu com status ${response.status}.`);
  }
  return data;
}
