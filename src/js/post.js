import "./seasonal-theme.js";
import { postUrl } from "./post-url.js";

const status = document.getElementById("post-status");
const content = document.getElementById("post-content");
const shareButton = document.getElementById("post-share-discord");
const shareStatus = document.getElementById("post-share-status");
let shareData = null;
const postId = new URLSearchParams(window.location.search).get("id") ||
  window.location.pathname.match(/\/p\/post\/[^/]+-(\d+)\/?$/)?.[1];

shareButton.addEventListener("click", sharePost);

if (!postId || !/^\d+$/.test(postId)) {
  showUnavailable();
} else {
  loadPost(postId);
}

async function loadPost(id) {
  try {
    const response = await fetch(`/api/posts?id=${encodeURIComponent(id)}`, { cache: "no-store" });
    if (!response.ok) throw new Error("Publicação não encontrada.");

    const post = await response.json();
    document.title = `${post.titulo} | O Covil`;
    const canonicalUrl = new URL(postUrl(post), window.location.origin).href;
    document.getElementById("post-canonical").href = canonicalUrl;
    document.getElementById("post-description").content = post.resumo || post.titulo;
    document.getElementById("post-og-title").content = post.titulo;
    document.getElementById("post-og-description").content = post.resumo || post.titulo;
    document.getElementById("post-og-image").content = post.imagemUrl;
    document.getElementById("post-og-url").content = canonicalUrl;
    shareData = {
      title: post.titulo,
      text: `Confira esta notícia no O Covil: ${canonicalUrl}`,
      url: canonicalUrl
    };
    window.history.replaceState(null, "", canonicalUrl);
    document.getElementById("post-title").textContent = post.titulo;

    const image = document.getElementById("post-image");
    image.src = post.imagemUrl;
    image.alt = post.titulo;

    const date = new Date(post.criadoEm);
    const time = document.getElementById("post-date");
    time.dateTime = date.toISOString();
    time.textContent = new Intl.DateTimeFormat("pt-BR", { dateStyle: "long", timeStyle: "short" }).format(date);
    document.getElementById("post-views").textContent =
      `Visualizações: ${new Intl.NumberFormat("pt-BR").format(post.visualizacoes || 0)}`;

    const body = document.getElementById("post-body");
    if (post.conteudoHtml) {
      body.innerHTML = post.conteudoHtml;
    } else {
      body.textContent = post.conteudo;
    }

    if (post.autor) {
      const signature = document.getElementById("post-author-signature");
      document.getElementById("post-author-name").textContent = post.autor.nome;
      document.getElementById("post-author-description").textContent = post.autor.descricao;
      const avatar = document.getElementById("post-author-avatar");
      if (post.autor.fotoUrl) {
        avatar.src = post.autor.fotoUrl;
        avatar.alt = `Foto de ${post.autor.nome}`;
        avatar.hidden = false;
      } else {
        avatar.hidden = true;
      }
      signature.hidden = false;
    }

    status.hidden = true;
    content.hidden = false;
  } catch {
    showUnavailable();
  }
}

async function sharePost() {
  if (!shareData) return;
  shareButton.disabled = true;
  shareStatus.textContent = "";

  try {
    if (typeof navigator.share === "function") {
      try {
        await navigator.share(shareData);
        shareStatus.textContent = "Compartilhamento concluído.";
        return;
      } catch (error) {
        if (error.name === "AbortError") {
          shareStatus.textContent = "Compartilhamento cancelado.";
          return;
        }
      }
    }

    await copyToClipboard(shareData.url);
    shareStatus.textContent = "Link copiado. Cole-o na conversa do Discord para compartilhar a notícia.";
  } catch {
    shareStatus.textContent = "Não foi possível copiar o link. Copie o endereço desta página para compartilhar.";
  } finally {
    shareButton.disabled = false;
  }
}

async function copyToClipboard(value) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(value);
    return;
  }

  const input = document.createElement("textarea");
  input.value = value;
  input.setAttribute("readonly", "");
  input.style.position = "fixed";
  input.style.opacity = "0";
  document.body.append(input);
  input.select();
  const copied = document.execCommand("copy");
  input.remove();
  if (!copied) throw new Error("Não foi possível copiar o link.");
}

function showUnavailable() {
  status.textContent = "Esta publicação não está disponível.";
  content.hidden = true;
}