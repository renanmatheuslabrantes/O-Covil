import { getSession, requireRole } from "../_lib/auth.js";
import { sql } from "../_lib/db.js";
import { createImageKitUploadAuthorization, isValidImageUploadRequest } from "../_lib/media.js";

export default async function handler(req, res) {
  if (req.method === "GET" || req.method === "PUT") {
    const session = requireRole(req, res, ["admin"]);
    if (!session) return;

    res.setHeader("Cache-Control", "no-store");

    try {
      if (req.method === "GET") {
        const [setting] = await sql`select value from site_settings where key = 'hero_video_url'`;
        return res.status(200).json({ videoUrl: setting?.value || "" });
      }

      const { videoUrl } = req.body || {};
      if (!isValidHeroVideoUrl(videoUrl)) {
        return res.status(400).json({ error: "Informe um link HTTPS válido para o vídeo." });
      }

      const [setting] = await sql`
        insert into site_settings (key, value)
        values ('hero_video_url', ${videoUrl})
        on conflict (key) do update set value = excluded.value, updated_at = now()
        returning value
      `;

      return res.status(200).json({ videoUrl: setting.value });
    } catch (error) {
      console.error("Falha ao gerenciar vídeo de fundo:", error);
      return res.status(500).json({ error: "Não foi possível salvar o link do vídeo de fundo." });
    }
  }

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Método não permitido." });
  }

  if (!getSession(req)) {
    return res.status(401).json({ error: "Não autorizado." });
  }

  if (!isValidImageUploadRequest(req.body || {})) {
    return res.status(400).json({ error: "Arquivo de imagem inválido ou acima do limite permitido." });
  }

  try {
    res.setHeader("Cache-Control", "no-store");
    return res.status(200).json(createImageKitUploadAuthorization());
  } catch (error) {
    console.error("Falha ao gerar autorização de upload do ImageKit:", error);
    return res.status(500).json({ error: error.message || "Não foi possível preparar o envio da imagem." });
  }
}

function isValidHeroVideoUrl(value) {
  if (typeof value !== "string" || value.length > 2048) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password;
  } catch {
    return false;
  }
}
