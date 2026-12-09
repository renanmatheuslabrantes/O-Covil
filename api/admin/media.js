import { requireSession } from "../_lib/auth.js";
import { registerImageKitMedia, isValidImageUploadRequest } from "../_lib/media.js";

export default async function handler(req, res) {
  if (!requireSession(req, res)) return;
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Método não permitido." });
  }

  const media = req.body || {};
  if (
    !isValidImageUploadRequest(media) ||
    typeof media.fileId !== "string" ||
    typeof media.url !== "string"
  ) {
    return res.status(400).json({ error: "Os dados da imagem enviada são inválidos." });
  }

  try {
    const registeredMedia = await registerImageKitMedia(media);
    return res.status(201).json(registeredMedia);
  } catch (error) {
    console.error("Falha ao registrar mídia no ImageKit:", error);
    return res.status(500).json({ error: error.message || "Não foi possível registrar a imagem enviada." });
  }
}
