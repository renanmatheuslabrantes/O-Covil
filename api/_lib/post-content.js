import sanitizeHtml from "sanitize-html";
import { isManagedImageUrl } from "./media.js";

const richContentPrefix = "rich-html-v1:";
const maximumPostHtmlLength = 1_000_000;
const allowedTags = ["p", "br", "h2", "h3", "strong", "b", "em", "i", "u", "ul", "ol", "li", "blockquote", "a", "img"];
const richContentOptions = {
  allowedTags,
  allowedAttributes: { a: ["href"], img: ["src", "alt"] },
  allowedSchemes: ["http", "https", "mailto"],
  allowedSchemesByTag: { a: ["http", "https", "mailto"], img: ["https"] },
  exclusiveFilter: (frame) => frame.tag === "img" && !isValidPostImageUrl(frame.attribs.src)
};
const plainTextOptions = { allowedTags: [], allowedAttributes: {} };

export function preparePostContent(value) {
  if (typeof value !== "string" || value.length > maximumPostHtmlLength) return null;

  const html = sanitizeHtml(value, richContentOptions);
  const text = sanitizeHtml(html, plainTextOptions).replace(/\u00a0/g, " ").trim();
  if (!text || text.length > 10000) return null;

  return { stored: `${richContentPrefix}${html}` };
}

export function toPublicPost(post) {
  const isRichContent = post.conteudo.startsWith(richContentPrefix);
  const html = isRichContent ? sanitizeHtml(post.conteudo.slice(richContentPrefix.length), richContentOptions) : null;
  const text = isRichContent ? sanitizeHtml(html, plainTextOptions) : post.conteudo;

  return {
    id: post.id,
    titulo: post.titulo,
    resumo: post.resumo || "",
    conteudo: text,
    conteudoHtml: html,
    imagemUrl: post.imagem_url,
    criadoEm: post.criado_em,
    visualizacoes: Number(post.visualizacoes || 0),
    autor: post.author_login ? {
      login: post.author_login,
      nome: post.author_display_name || post.author_login,
      descricao: post.author_description || "",
      fotoUrl: post.author_avatar_url || ""
    } : null
  };
}

export function extractPostImageUrls(value) {
  if (typeof value !== "string" || !value.startsWith(richContentPrefix)) return [];
  const content = value.slice(richContentPrefix.length);
  const urls = [...content.matchAll(/<img\b[^>]*\bsrc="([^"]+)"/gi)].map((match) => match[1]);
  return urls.filter(isValidPostImageUrl);
}

function isValidPostImageUrl(value) {
  return isManagedImageUrl(value, "posts");
}