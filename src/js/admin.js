const maximumPostImageSizeInBytes = 10 * 1024 * 1024;
const maximumPostImageDimension = 1920;
const loginPanel = document.getElementById("login-panel");
const contentPanel = document.getElementById("content-panel");
const loginForm = document.getElementById("login-form");
const adminNavigation = document.getElementById("admin-navigation");
const adminNavigationLinks = [...adminNavigation.querySelectorAll(".admin-nav-link")];
const adminNavigationAdminItems = adminNavigation.querySelectorAll("[data-admin-navigation]");
const sidebarRole = document.getElementById("sidebar-role");
const postForm = document.getElementById("post-form");
const postFormMessage = document.getElementById("post-form-message");
const logoutButton = document.getElementById("logout-button");
const message = document.getElementById("admin-message");
const dashboardGreeting = document.getElementById("dashboard-title");
const dashboardDescription = document.getElementById("dashboard-description");
const dashboardUpdated = document.getElementById("dashboard-updated");
const dashboardRefreshButton = document.getElementById("dashboard-refresh");
const dashboardMetrics = document.getElementById("dashboard-metrics");
const dashboardPublicationsChart = document.getElementById("dashboard-publications-chart");
const dashboardRankingPanel = document.getElementById("dashboard-ranking-panel");
const dashboardRanking = document.getElementById("dashboard-ranking");
const dashboardTopPostsPanel = document.getElementById("dashboard-top-posts-panel");
const dashboardTopPostsTitle = document.getElementById("dashboard-top-posts-title");
const dashboardTopPostsDescription = dashboardTopPostsPanel.querySelector(".dashboard-card-heading p");
const dashboardTopPosts = document.getElementById("dashboard-top-posts");
const postFormTitle = document.getElementById("post-form-title");
const postSubmitButton = document.getElementById("post-submit-button");
const postCancelEditButton = document.getElementById("post-cancel-edit");
const postImage = document.getElementById("post-image");
const postImageLabel = document.getElementById("post-image-label");
const postImageHelp = document.getElementById("post-image-help");
const postCurrentCover = document.getElementById("post-current-cover");
const postCurrentCoverPreview = document.getElementById("post-current-cover-preview");
const newsList = document.getElementById("news-list");
const recruitmentPanel = document.getElementById("recruitment-panel");
const recruitmentList = document.getElementById("recruitment-list");
const carouselList = document.getElementById("carousel-list");
const postsList = document.getElementById("posts-list");
const postEditor = document.getElementById("post-content");
const postEditorToolbar = document.getElementById("post-editor-toolbar");
const postInlineImage = document.getElementById("post-inline-image");
const postContentValue = document.getElementById("post-content-value");
const postContentCount = document.getElementById("post-content-count");
const postTitle = document.getElementById("post-title");
const postTitleCount = document.getElementById("post-title-count");
const postSummary = document.getElementById("post-summary");
const postSummaryCount = document.getElementById("post-summary-count");
const carouselCaption = document.getElementById("carousel-caption");
const carouselCaptionCount = document.getElementById("carousel-caption-count");
const profileForm = document.getElementById("profile-form");
const profileAvatarPreview = document.getElementById("profile-avatar-preview");
const accountsPanel = document.getElementById("accounts-panel");
const accountsList = document.getElementById("accounts-list");
const accountForm = document.getElementById("account-form");
const accountRole = document.getElementById("account-role");
const accountAdminOption = document.getElementById("account-admin-option");
const heroVideoPanel = document.getElementById("hero-video-panel");
const heroVideoForm = document.getElementById("hero-video-form");
const heroVideoUrl = document.getElementById("hero-video-url");
const heroVideoPreview = document.getElementById("hero-video-preview");
let currentSession = null;
let currentProfile = null;
let selectedAvatarPreviewUrl = null;
let savedPostSelection = null;
let editingPost = null;

postEditorToolbar.addEventListener("mousedown", (event) => {
  if (event.target.closest("button")) event.preventDefault();
});

heroVideoForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const videoUrl = heroVideoUrl.value.trim();
  if (!validateVideoUrl(videoUrl)) return;
  setFormBusy(heroVideoForm, true, "Salvando link...");

  try {
    const setting = await request("/api/admin/upload", {
      method: "PUT",
      body: JSON.stringify({ videoUrl })
    });
    renderHeroVideoPreview(setting.videoUrl);
    showMessage("Link do vídeo de fundo atualizado.");
  } catch (error) {
    showMessage(error.message || "Não foi possível salvar o link do vídeo.", true);
  } finally {
    setFormBusy(heroVideoForm, false, "Salvar link do vídeo");
  }
});

postEditorToolbar.addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button) return;

  if (button.dataset.editorImage !== undefined) {
    savedPostSelection = capturePostEditorSelection();
    postInlineImage.click();
    return;
  }

  if (button.dataset.editorLink !== undefined) {
    insertPostLink();
    return;
  }

  postEditor.focus();
  document.execCommand(button.dataset.editorCommand, false, button.dataset.editorValue || null);
  updatePostContentCount();
});

postInlineImage.addEventListener("change", async () => {
  clearPostMessage();
  const file = postInlineImage.files[0];
  if (!file) return;
  if (!validateImage(file, {
    maximumSizeInBytes: maximumPostImageSizeInBytes,
    onError: showPostMessage
  })) {
    postInlineImage.value = "";
    return;
  }

  const button = postEditorToolbar.querySelector("[data-editor-image]");
  button.disabled = true;
  button.textContent = "Preparando...";

  try {
    const preparedImage = await preparePostImage(file);
    button.textContent = "Enviando...";
    const image = await uploadImage(preparedImage, "posts");
    insertPostEditorImage(image.url, file.name.replace(/\.[^.]+$/, ""));
    showPostMessage("Imagem inserida no conteúdo.");
  } catch (error) {
    showPostMessage(error.message || "Não foi possível inserir a imagem.", true);
  } finally {
    button.disabled = false;
    button.textContent = "Imagem";
    postInlineImage.value = "";
    savedPostSelection = null;
  }
});

postEditor.addEventListener("input", updatePostContentCount);
postEditor.addEventListener("paste", async (event) => {
  const clipboard = event.clipboardData;
  const itemFiles = [...(clipboard?.items || [])]
    .filter((item) => item.kind === "file" && item.type.startsWith("image/"))
    .map((item) => item.getAsFile())
    .filter(Boolean);
  const clipboardFiles = itemFiles.length
    ? itemFiles
    : [...(clipboard?.files || [])].filter((file) => file.type.startsWith("image/"));
  const pastedFiles = clipboardFiles.map(normalizePastedImage);
  if (!pastedFiles.length) return;

  event.preventDefault();
  clearPostMessage();
  if (!pastedFiles.every((file) => validateImage(file, {
    maximumSizeInBytes: maximumPostImageSizeInBytes,
    onError: showPostMessage
  }))) return;

  savedPostSelection = capturePostEditorSelection();
  const button = postEditorToolbar.querySelector("[data-editor-image]");
  button.disabled = true;
  button.textContent = "Preparando...";

  try {
    for (const [index, file] of pastedFiles.entries()) {
      const preparedImage = await preparePostImage(file);
      button.textContent = "Enviando...";
      const image = await uploadImage(preparedImage, "posts");
      insertPostEditorImage(image.url, `Imagem colada ${index + 1}`);
    }
    showPostMessage(pastedFiles.length === 1
      ? "Imagem colada no conteúdo."
      : `${pastedFiles.length} imagens coladas no conteúdo.`);
  } catch (error) {
    showPostMessage(error.message || "Não foi possível colar a imagem no conteúdo.", true);
  } finally {
    button.disabled = false;
    button.textContent = "Imagem";
    savedPostSelection = null;
  }
});
postTitle.addEventListener("input", () => updateCharacterCount(postTitle, postTitleCount));
postSummary.addEventListener("input", () => updateCharacterCount(postSummary, postSummaryCount));
carouselCaption.addEventListener("input", () => updateCharacterCount(carouselCaption, carouselCaptionCount));
updateCharacterCount(postTitle, postTitleCount);
updateCharacterCount(postSummary, postSummaryCount);
updateCharacterCount(carouselCaption, carouselCaptionCount);

checkSession();

loginForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  setFormBusy(loginForm, true, "Entrando...");
  let session;
  try {
    session = await request("/api/admin/session", {
      method: "POST",
      body: JSON.stringify({
        login: document.getElementById("login-username").value,
        password: document.getElementById("login-password").value
      })
    });
  } catch (error) {
    showMessage(error.message || "Login ou senha inválidos.", true);
    setFormBusy(loginForm, false, "Entrar");
    return;
  }

  loginForm.reset();
  setFormBusy(loginForm, false, "Entrar");
  showAuthenticatedArea(true, session);
  await loadProfile();
  await loadDashboard();
  if (session.role === "admin") await loadHeroVideo();
  await loadContentLists();
});

logoutButton.addEventListener("click", async () => {
  await request("/api/admin/logout", { method: "POST" });
  showAuthenticatedArea(false);
});

dashboardRefreshButton.addEventListener("click", loadDashboard);

adminNavigation.addEventListener("click", (event) => {
  const link = event.target.closest(".admin-nav-link");
  if (!link || link.hidden) return;
  setActiveAdminNavigation(link);
});

profileForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const file = form.elements.namedItem("avatar").files[0];
  const clearAvatar = document.getElementById("profile-clear-avatar").checked;
  if (file && !validateImage(file)) return;
  setFormBusy(form, true, file ? "Enviando foto..." : "Salvando perfil...");

  try {
    let avatarUrl = clearAvatar ? "" : currentProfile?.avatarUrl || "";
    if (file) avatarUrl = (await uploadImage(file, "profiles")).url;
    const profile = await request("/api/admin/profile", {
      method: "PUT",
      body: JSON.stringify({
        displayName: form.elements.namedItem("displayName").value.trim(),
        description: form.elements.namedItem("description").value.trim(),
        avatarUrl
      })
    });
    currentProfile = profile;
    form.reset();
    document.getElementById("profile-display-name").value = profile.displayName;
    document.getElementById("profile-description").value = profile.description;
    document.getElementById("profile-clear-avatar").checked = false;
    if (selectedAvatarPreviewUrl) URL.revokeObjectURL(selectedAvatarPreviewUrl);
    selectedAvatarPreviewUrl = null;
    renderProfileAvatar(profile.avatarUrl);
    showMessage("Perfil atualizado.");
    await loadDashboard();
  } catch (error) {
    showMessage(error.message || "Não foi possível salvar o perfil.", true);
  } finally {
    setFormBusy(form, false, "Salvar perfil");
  }
});

document.getElementById("profile-avatar").addEventListener("change", (event) => {
  if (selectedAvatarPreviewUrl) URL.revokeObjectURL(selectedAvatarPreviewUrl);
  const file = event.currentTarget.files[0];
  selectedAvatarPreviewUrl = file ? URL.createObjectURL(file) : null;
  renderProfileAvatar(selectedAvatarPreviewUrl || currentProfile?.avatarUrl || "");
});

accountForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  setFormBusy(form, true, "Criando conta...");
  try {
    const account = await request("/api/admin/users", {
      method: "POST",
      body: JSON.stringify({
        login: form.elements.namedItem("login").value.trim(),
        password: form.elements.namedItem("password").value,
        role: form.elements.namedItem("role").value
      })
    });
    form.reset();
    if (!currentSession.isBootstrapAdmin) accountRole.value = "journalist";
    showMessage(`Conta ${account.login} criada como ${account.role === "admin" ? "administrador" : "jornalista"}.`);
    await loadAccounts();
    await loadDashboard();
  } catch (error) {
    showMessage(error.message || "Não foi possível criar a conta.", true);
  } finally {
    setFormBusy(form, false, "Criar conta");
  }
});

postForm.addEventListener("input", clearPostMessage);
postCancelEditButton.addEventListener("click", () => {
  if (!window.confirm("Descartar as alterações desta reportagem?")) return;
  resetPostForm();
  clearPostMessage();
  postTitle.focus();
});
postForm.addEventListener("invalid", () => {
  showPostMessage("Preencha os campos obrigatórios do post antes de publicar.", true);
}, true);
postForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  clearPostMessage();
  const form = event.currentTarget;
  const file = postImage.files[0];
  if (!syncPostContent()) return;
  if (!editingPost && !file) {
    showPostMessage("Selecione uma imagem de capa para a reportagem.", true);
    return;
  }
  if (file && !validateImage(file, {
    maximumSizeInBytes: maximumPostImageSizeInBytes,
    onError: showPostMessage
  })) return;
  postCancelEditButton.disabled = true;
  setFormBusy(form, true, file ? "Preparando imagem..." : "Salvando alterações...");

  try {
    let imagemUrl;
    if (file) {
      const preparedImage = await preparePostImage(file);
      setFormBusy(form, true, "Enviando imagem...");
      imagemUrl = (await uploadImage(preparedImage, "posts")).url;
    }

    const wasEditing = Boolean(editingPost);
    setFormBusy(form, true, wasEditing ? "Salvando alterações..." : "Publicando...");
    const postData = {
      titulo: form.titulo.value.trim(),
      resumo: form.resumo.value.trim(),
      conteudo: form.conteudo.value.trim()
    };
    if (imagemUrl) postData.imagemUrl = imagemUrl;
    await request(
      wasEditing ? `/api/admin/posts?id=${encodeURIComponent(editingPost.id)}` : "/api/admin/posts",
      {
        method: wasEditing ? "PUT" : "POST",
        body: JSON.stringify(postData)
      }
    );
    resetPostForm();
    showPostMessage(wasEditing ? "Reportagem atualizada com sucesso." : "Post publicado com sucesso.");
    await Promise.all([loadPosts(), loadDashboard()]);
  } catch (error) {
    showPostMessage(error.message || "Não foi possível salvar a reportagem.", true);
  } finally {
    postCancelEditButton.disabled = false;
    setFormBusy(form, false, editingPost ? "Salvar alterações" : "Publicar post");
  }
});

document.getElementById("carousel-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const file = form.imagem.files[0];
  if (!validateImage(file, { allowGif: true })) return;
  setFormBusy(form, true, "Enviando...");

  try {
    const upload = await uploadImage(file, "content");
    await request("/api/admin/carousel", {
      method: "POST",
      body: JSON.stringify({ legenda: form.legenda.value.trim(), link: form.link.value.trim(), imagemUrl: upload.url })
    });
    form.reset();
    updateCharacterCount(carouselCaption, carouselCaptionCount);
    showMessage("Foto adicionada ao carrossel.");
    await loadContentLists();
  } catch (error) {
    showMessage(error.message || "Não foi possível adicionar a foto.", true);
  } finally {
    setFormBusy(form, false, "Adicionar ao carrossel");
  }
});

async function checkSession() {
  try {
    const session = await request("/api/admin/session");
    showAuthenticatedArea(true, session);
  } catch {
    showAuthenticatedArea(false);
    return;
  }
  await loadProfile();
  await loadDashboard();
  if (currentSession?.role === "admin") await loadHeroVideo();
  await loadContentLists();
}

async function loadDashboard() {
  dashboardRefreshButton.disabled = true;
  dashboardRefreshButton.textContent = "Atualizando...";
  try {
    const data = await request("/api/admin/posts?dashboard=1");
    renderDashboard(data);
  } catch (error) {
    showMessage(error.message || "Não foi possível carregar as métricas do painel.", true);
  } finally {
    dashboardRefreshButton.disabled = false;
    dashboardRefreshButton.textContent = "Atualizar métricas";
  }
}

function renderDashboard(data) {
  const isAdmin = currentSession?.role === "admin";
  const metrics = data.metrics;
  const displayName = (currentProfile?.displayName || currentSession?.email || "equipe").trim();
  const firstName = displayName.split(/\s+/)[0] || "equipe";
  const numberFormat = new Intl.NumberFormat("pt-BR");

  dashboardGreeting.textContent = `Olá, ${firstName}!`;
  dashboardDescription.textContent = isAdmin
    ? "Acompanhe o alcance das notícias e a atividade da equipe."
    : "Acompanhe o alcance e o ritmo das suas publicações.";
  dashboardUpdated.dateTime = new Date().toISOString();
  dashboardUpdated.textContent = `Atualizado ${new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short",
    timeStyle: "short"
  }).format(new Date())}`;

  const cards = isAdmin
    ? [
        { label: "Visualizações de notícias", value: metrics.views, detail: "Total acumulado" },
        { label: "Publicações", value: metrics.publications, detail: "Posts publicados" },
        { label: "Publicações neste mês", value: metrics.monthPublications, detail: "Desde o início do mês" },
        { label: "Jornalistas", value: metrics.journalists, detail: "Contas cadastradas" }
      ]
    : [
        { label: "Visualizações das minhas notícias", value: metrics.views, detail: "Total acumulado" },
        { label: "Minhas publicações", value: metrics.publications, detail: "Posts publicados" },
        { label: "Publicações neste mês", value: metrics.monthPublications, detail: "Desde o início do mês" },
        { label: "Média de visualizações", value: metrics.averageViews, detail: "Por publicação" }
      ];

  dashboardMetrics.replaceChildren(...cards.map((card) => createDashboardMetric(card, numberFormat)));
  renderPublicationChart(data.months || [], numberFormat);
  renderDashboardRanking(data.ranking || [], numberFormat);
  renderTopPosts(data.topPosts || [], numberFormat);
  dashboardRankingPanel.hidden = !isAdmin;
  dashboardTopPostsTitle.textContent = isAdmin ? "Notícias mais vistas" : "Minhas notícias mais vistas";
  dashboardTopPostsDescription.textContent = isAdmin
    ? "Visualizações acumuladas"
    : "Visualizações acumuladas nas suas publicações";
}

function createDashboardMetric(metric, numberFormat) {
  const card = document.createElement("article");
  card.className = "dashboard-metric-card";
  const label = document.createElement("span");
  label.className = "dashboard-metric-label";
  label.textContent = metric.label;
  const value = document.createElement("strong");
  value.className = "dashboard-metric-value";
  value.textContent = numberFormat.format(Number(metric.value || 0));
  const detail = document.createElement("span");
  detail.className = "dashboard-metric-detail";
  detail.textContent = metric.detail;
  card.append(label, value, detail);
  return card;
}

function renderPublicationChart(months, numberFormat) {
  const maxPublications = Math.max(1, ...months.map((month) => Number(month.publications || 0)));
  const columns = months.map((month) => {
    const publications = Number(month.publications || 0);
    const column = document.createElement("div");
    column.className = "dashboard-chart-column";
    column.setAttribute("role", "group");
    column.setAttribute("aria-label", `${formatMonthLabel(month.month)}: ${numberFormat.format(publications)} publicações`);

    const value = document.createElement("span");
    value.className = "dashboard-chart-value";
    value.textContent = numberFormat.format(publications);
    const track = document.createElement("div");
    track.className = "dashboard-chart-track";
    const bar = document.createElement("span");
    bar.className = "dashboard-chart-bar";
    bar.style.height = `${publications ? Math.max(6, publications / maxPublications * 100) : 2}%`;
    track.append(bar);
    const label = document.createElement("span");
    label.className = "dashboard-chart-label";
    label.textContent = formatMonthLabel(month.month);
    column.append(value, track, label);
    return column;
  });
  dashboardPublicationsChart.replaceChildren(...columns);
  const chartSummary = months
    .map((month) => `${formatMonthLabel(month.month)}: ${numberFormat.format(Number(month.publications || 0))}`)
    .join("; ");
  dashboardPublicationsChart.setAttribute(
    "aria-label",
    `Publicações nos últimos seis meses, por mês: ${chartSummary}.`
  );
}

function formatMonthLabel(month) {
  const [year, monthNumber] = month.split("-").map(Number);
  return new Intl.DateTimeFormat("pt-BR", { month: "short" })
    .format(new Date(year, monthNumber - 1, 15))
    .replace(".", "");
}

function renderDashboardRanking(journalists, numberFormat) {
  const items = journalists.length
    ? journalists.map((journalist, index) => {
        const item = document.createElement("li");
        item.className = "dashboard-ranking-item";
        const position = document.createElement("span");
        position.className = "dashboard-ranking-position";
        position.textContent = numberFormat.format(index + 1);
        const details = document.createElement("div");
        details.className = "dashboard-ranking-details";
        const name = document.createElement("strong");
        name.textContent = journalist.name;
        const publications = document.createElement("span");
        publications.textContent = `${numberFormat.format(journalist.publications)} publicações`;
        const views = document.createElement("span");
        views.className = "dashboard-ranking-views";
        views.textContent = `${numberFormat.format(journalist.views)} visualizações`;
        details.append(name, publications);
        item.append(position, details, views);
        return item;
      })
    : [createDashboardEmptyItem("Nenhum jornalista cadastrado.")];
  dashboardRanking.replaceChildren(...items);
}

function renderTopPosts(posts, numberFormat) {
  const items = posts.length
    ? posts.map((post) => {
        const item = document.createElement("li");
        item.className = "dashboard-top-post-item";
        const title = document.createElement("strong");
        title.textContent = post.title;
        const views = document.createElement("span");
        views.textContent = `${numberFormat.format(post.views)} visualizações`;
        item.append(title, views);
        return item;
      })
    : [createDashboardEmptyItem("Nenhuma publicação cadastrada.")];
  dashboardTopPosts.replaceChildren(...items);
}

function createDashboardEmptyItem(text) {
  const item = document.createElement("li");
  item.className = "dashboard-empty-item";
  item.textContent = text;
  return item;
}

async function loadHeroVideo() {
  try {
    const setting = await request("/api/admin/upload");
    renderHeroVideoPreview(setting.videoUrl);
  } catch (error) {
    showMessage(error.message || "Não foi possível carregar o vídeo de fundo.", true);
  }
}

function renderHeroVideoPreview(url) {
  heroVideoUrl.value = url || "";
  heroVideoPreview.hidden = !url;
  if (url) {
    heroVideoPreview.src = url;
  } else {
    heroVideoPreview.removeAttribute("src");
  }
  heroVideoPreview.load();
}

function showAuthenticatedArea(authenticated, session = null) {
  currentSession = authenticated ? session : null;
  loginPanel.hidden = authenticated;
  contentPanel.hidden = !authenticated;
  logoutButton.hidden = !authenticated;
  const isAdmin = currentSession?.role === "admin";
  sidebarRole.textContent = isAdmin ? "Administrador" : "Jornalista";
  adminNavigationAdminItems.forEach((item) => {
    item.hidden = !isAdmin;
  });
  setActiveAdminNavigation(adminNavigationLinks[0]);
  accountsPanel.hidden = !isAdmin;
  heroVideoPanel.hidden = !isAdmin;
  document.getElementById("news-panel").hidden = !isAdmin;
  recruitmentPanel.hidden = !isAdmin;
  accountAdminOption.hidden = !currentSession?.isBootstrapAdmin;
  if (!currentSession?.isBootstrapAdmin && accountRole.value === "admin") accountRole.value = "journalist";
}

async function loadProfile() {
  try {
    currentProfile = await request("/api/admin/profile");
    document.getElementById("profile-display-name").value = currentProfile.displayName;
    document.getElementById("profile-description").value = currentProfile.description;
    renderProfileAvatar(currentProfile.avatarUrl);
  } catch (error) {
    showMessage(error.message || "Não foi possível carregar o perfil.", true);
  }
}

function renderProfileAvatar(url) {
  profileAvatarPreview.src = url || "";
  profileAvatarPreview.hidden = !url;
}

async function loadContentLists() {
  try {
    const [news, carousel, applications] = await Promise.all([
      currentSession?.role === "admin" ? request("/api/admin/news") : Promise.resolve([]),
      request("/api/admin/carousel"),
      currentSession?.role === "admin" ? request("/api/applications") : Promise.resolve([])
    ]);
    if (currentSession?.role === "admin") {
      newsList.replaceChildren(...news.map((item) => createListItem(item, "news")));
      recruitmentList.replaceChildren(...applications.map(createRecruitmentItem));
      await loadAccounts();
    }
    carouselList.replaceChildren(...carousel.map((item) => createListItem(item, "carousel")));
  } catch (error) {
    showMessage(error.message || "Não foi possível carregar as listas.", true);
  }
  await loadPosts();
}

function createRecruitmentItem(application) {
  const item = document.createElement("article");
  item.className = "admin-recruitment-item";

  const name = document.createElement("h3");
  name.textContent = application.nome;

  const details = document.createElement("dl");
  appendRecruitmentDetail(details, "Nick do Discord", application.discord);
  appendRecruitmentDetail(details, "E-mail", application.email);
  appendRecruitmentDetail(details, "Por que deseja se juntar ao Covil?", application.motivo);

  const submittedAt = new Date(application.criado_em);
  appendRecruitmentDetail(
    details,
    "Enviado em",
    new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium", timeStyle: "short" }).format(submittedAt)
  );

  const removeButton = document.createElement("button");
  removeButton.className = "admin-remove-button";
  removeButton.type = "button";
  removeButton.textContent = "Excluir pedido visualizado";
  removeButton.setAttribute("aria-label", `Excluir pedido de recrutamento de ${application.nome}`);
  removeButton.addEventListener("click", async () => {
    if (!window.confirm(`Excluir o pedido de recrutamento de ${application.nome}? Esta ação não pode ser desfeita.`)) return;
    removeButton.disabled = true;
    try {
      await request(`/api/applications?id=${encodeURIComponent(application.id)}`, { method: "DELETE" });
      item.remove();
      showMessage("Pedido de recrutamento excluído.");
    } catch (error) {
      showMessage(error.message || "Não foi possível excluir o pedido de recrutamento.", true);
      removeButton.disabled = false;
    }
  });

  item.append(name, details, removeButton);
  return item;
}

function appendRecruitmentDetail(details, label, value) {
  const row = document.createElement("div");
  const term = document.createElement("dt");
  term.textContent = label;
  const description = document.createElement("dd");
  description.textContent = value;
  row.append(term, description);
  details.append(row);
}

async function loadAccounts() {
  try {
    const accounts = await request("/api/admin/users");
    accountsList.replaceChildren(...accounts.map((account) => {
      const item = document.createElement("article");
      item.className = "admin-list-item account-list-item";
      const login = document.createElement("strong");
      login.textContent = account.login;
      const role = document.createElement("span");
      role.textContent = account.role === "admin" ? "Administrador" : "Jornalista";
      item.append(login, role);
      return item;
    }));
  } catch (error) {
    showMessage(error.message || "Não foi possível carregar as contas.", true);
  }
}

async function loadPosts() {
  try {
    const posts = await request("/api/admin/posts");
    postsList.replaceChildren(...posts.map(createPostListItem));
  } catch (error) {
    showMessage(error.message || "Não foi possível carregar os posts.", true);
  }
}

function startPostEdit(post) {
  editingPost = post;
  postFormTitle.textContent = "Editar reportagem";
  postSubmitButton.textContent = "Salvar alterações";
  postCancelEditButton.hidden = false;
  postImage.required = false;
  postImageLabel.textContent = "Trocar imagem de capa (opcional; JPG, PNG ou WebP, até 10 MB)";
  postImageHelp.textContent = "Se não escolher outra imagem, a capa atual será mantida. Imagens acima de 1920 px no lado maior são reduzidas automaticamente para 1080p.";
  postCurrentCoverPreview.src = post.imagemUrl;
  postCurrentCover.hidden = !post.imagemUrl;
  postTitle.value = post.titulo;
  postSummary.value = post.resumo;
  if (post.conteudoHtml) {
    postEditor.innerHTML = post.conteudoHtml;
  } else {
    postEditor.textContent = post.conteudo;
  }
  updateCharacterCount(postTitle, postTitleCount);
  updateCharacterCount(postSummary, postSummaryCount);
  updatePostContentCount();
  clearPostMessage();
  setActiveAdminNavigation(adminNavigation.querySelector('[href="#post-editor-panel"]'));
  postForm.scrollIntoView({ behavior: "smooth", block: "start" });
  postTitle.focus({ preventScroll: true });
}

function setActiveAdminNavigation(activeLink) {
  if (!activeLink) return;
  adminNavigationLinks.forEach((link) => {
    if (link === activeLink) {
      link.setAttribute("aria-current", "page");
    } else {
      link.removeAttribute("aria-current");
    }
  });
}

function resetPostForm() {
  editingPost = null;
  postForm.reset();
  postEditor.replaceChildren();
  postFormTitle.textContent = "Novo post";
  postSubmitButton.textContent = "Publicar post";
  postCancelEditButton.hidden = true;
  postImage.required = true;
  postImageLabel.textContent = "Imagem de capa (JPG, PNG ou WebP; até 10 MB)";
  postImageHelp.textContent = "Imagens acima de 1920 px no lado maior são reduzidas automaticamente para 1080p.";
  postCurrentCoverPreview.removeAttribute("src");
  postCurrentCover.hidden = true;
  updatePostContentCount();
  updateCharacterCount(postTitle, postTitleCount);
  updateCharacterCount(postSummary, postSummaryCount);
}

function createPostListItem(post) {
  const item = document.createElement("article");
  item.className = "admin-list-item";
  const image = document.createElement("img");
  image.src = post.imagemUrl;
  image.alt = post.titulo;
  const title = document.createElement("strong");
  title.textContent = post.titulo;
  const views = document.createElement("span");
  views.className = "admin-post-views";
  views.textContent = `${new Intl.NumberFormat("pt-BR").format(post.visualizacoes || 0)} visualizações`;
  const details = document.createElement("div");
  details.className = "admin-list-item-details";
  details.append(title, views);

  const actions = document.createElement("div");
  actions.className = "admin-list-item-actions";
  const canEdit = currentSession?.role === "admin" ||
    post.autor?.login?.toLowerCase() === currentSession?.email?.toLowerCase();
  if (canEdit) {
    const editButton = document.createElement("button");
    editButton.className = "admin-edit-button";
    editButton.type = "button";
    editButton.textContent = "Editar";
    editButton.setAttribute("aria-label", `Editar reportagem: ${post.titulo}`);
    editButton.addEventListener("click", () => startPostEdit(post));
    actions.append(editButton);
  }

  const removeButton = document.createElement("button");
  removeButton.className = "admin-remove-button";
  removeButton.type = "button";
  removeButton.textContent = "Remover";
  removeButton.addEventListener("click", () => removePost(post.id));
  item.append(image, details);
  if (currentSession?.role === "admin") actions.append(removeButton);
  if (actions.childElementCount) item.append(actions);
  return item;
}

async function removePost(id) {
  if (!window.confirm("Remover esta publicação?")) return;
  try {
    await request(`/api/admin/posts?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    showMessage("Post removido.");
    await Promise.all([loadPosts(), loadDashboard()]);
  } catch (error) {
    showMessage(error.message || "Não foi possível remover o post.", true);
  }
}

function createListItem(data, type) {
  const item = document.createElement("article");
  item.className = "admin-list-item";
  const image = document.createElement("img");
  image.src = type === "news" ? data.capaUrl : data.imagemUrl;
  image.alt = type === "news" ? data.titulo : data.legenda || "Foto do carrossel";
  const title = document.createElement("strong");
  title.textContent = type === "news" ? data.titulo : data.legenda || "Sem legenda";
  const removeButton = document.createElement("button");
  removeButton.className = "admin-remove-button";
  removeButton.type = "button";
  removeButton.textContent = "Remover";
  removeButton.addEventListener("click", () => removeContent(data.id, type));
  item.append(image, title);
  if (currentSession?.role === "admin") item.append(removeButton);
  return item;
}

async function removeContent(id, type) {
  const label = type === "news" ? "notícia" : "foto";
  if (!window.confirm(`Remover esta ${label}?`)) return;
  try {
    await request(`/api/admin/${type}?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    showMessage(`${label[0].toUpperCase()}${label.slice(1)} removida.`);
    await loadContentLists();
  } catch (error) {
    showMessage(error.message || `Não foi possível remover a ${label}.`, true);
  }
}

async function uploadFile(file, folder) {
  const extension = file.name.split(".").pop().toLowerCase();
  const fileName = `${crypto.randomUUID()}.${extension}`;
  const uploadAuth = await request("/api/admin/upload", {
    method: "POST",
    body: JSON.stringify({
      action: "authorize",
      folder,
      fileName,
      contentType: file.type,
      size: file.size
    })
  });
  const formData = new FormData();
  formData.append("file", file);
  formData.append("api_key", uploadAuth.apiKey);
  formData.append("timestamp", String(uploadAuth.timestamp));
  formData.append("public_id", uploadAuth.publicId);
  formData.append("overwrite", "false");
  formData.append("signature", uploadAuth.signature);

  let response;
  try {
    response = await fetch(`https://api.cloudinary.com/v1_1/${uploadAuth.cloudName}/image/upload`, {
      method: "POST",
      body: formData
    });
  } catch {
    throw new Error("Falha ao enviar a imagem para o Cloudinary. Verifique sua conexão.");
  }
  const uploadedFile = await response.json();
  if (!response.ok) {
    throw new Error(uploadedFile.error?.message || `O Cloudinary recusou o envio da imagem (HTTP ${response.status}).`);
  }

  await request("/api/admin/upload", {
    method: "POST",
    body: JSON.stringify({
      action: "register",
      publicId: uploadedFile.public_id,
      url: uploadedFile.secure_url,
      folder,
      fileName: uploadAuth.fileName,
      contentType: file.type,
      size: file.size
    })
  });
  return { url: uploadedFile.secure_url };
}

function capturePostEditorSelection() {
  const selection = window.getSelection();
  if (!selection?.rangeCount) return null;
  const range = selection.getRangeAt(0);
  if (range.commonAncestorContainer !== postEditor && !postEditor.contains(range.commonAncestorContainer)) return null;
  return range.cloneRange();
}

function insertPostEditorImage(url, alt) {
  postEditor.focus();
  const selection = window.getSelection();
  const range = savedPostSelection;
  if (range && (range.commonAncestorContainer === postEditor || postEditor.contains(range.commonAncestorContainer))) {
    selection.removeAllRanges();
    selection.addRange(range);
  } else {
    selection.selectAllChildren(postEditor);
    selection.collapseToEnd();
  }

  const image = document.createElement("img");
  image.src = url;
  image.alt = alt;
  const insertion = selection.getRangeAt(0);
  insertion.deleteContents();
  insertion.insertNode(image);
  const lineBreak = document.createElement("br");
  image.after(lineBreak);
  insertion.setStartAfter(lineBreak);
  insertion.collapse(true);
  selection.removeAllRanges();
  selection.addRange(insertion);
  savedPostSelection = insertion.cloneRange();
  updatePostContentCount();
}

function normalizePastedImage(file) {
  const extensionsByType = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp"
  };
  const extension = extensionsByType[file.type] || "img";
  return new File([file], `imagem-colada-${crypto.randomUUID()}.${extension}`, {
    type: file.type,
    lastModified: file.lastModified
  });
}

async function uploadImage(file, folder) {
  return uploadFile(file, folder);
}

async function preparePostImage(file) {
  if (typeof createImageBitmap !== "function") {
    throw new Error("Este navegador não consegue ajustar a imagem. Use um navegador atualizado.");
  }

  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("Não foi possível ler a imagem. Use um arquivo JPG, PNG ou WebP válido.");
  }

  try {
    const largestSide = Math.max(bitmap.width, bitmap.height);
    if (largestSide <= maximumPostImageDimension) return file;

    const scale = maximumPostImageDimension / largestSide;
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Não foi possível ajustar a resolução da imagem.");

    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const resizedBlob = await new Promise((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) {
          resolve(blob);
        } else {
          reject(new Error("Não foi possível ajustar a resolução da imagem."));
        }
      }, file.type, 0.9);
    });

    if (resizedBlob.size > maximumPostImageSizeInBytes) {
      throw new Error("A imagem ajustada ultrapassou 10 MB. Escolha um arquivo menor.");
    }

    return new File([resizedBlob], file.name, { type: file.type, lastModified: file.lastModified });
  } finally {
    bitmap.close();
  }
}

function request(url, options = {}) {
  return fetch(url, { ...options, headers: { "Content-Type": "application/json", ...(options.headers || {}) } }).then(async (response) => {
    const data = response.status === 204 || !response.headers.get("content-type")?.includes("application/json") ? null : await response.json();
    if (!response.ok) throw new Error(data?.error || `Falha na requisição (${response.status}).`);
    return data;
  });
}

function validateImage(file, {
  allowGif = false,
  maximumSizeInBytes = 5 * 1024 * 1024,
  onError = showMessage
} = {}) {
  const acceptedTypes = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp" };
  if (allowGif) acceptedTypes.gif = "image/gif";
  const extension = file?.name.split(".").pop().toLowerCase();
  if (!file || acceptedTypes[extension] !== file.type) {
    onError(`Use uma imagem ${allowGif ? "JPG, PNG, WebP ou GIF" : "JPG, PNG ou WebP"} válida.`, true);
    return false;
  }
  if (file.size > maximumSizeInBytes) {
    onError(`A imagem deve ter no máximo ${maximumSizeInBytes / (1024 * 1024)} MB.`, true);
    return false;
  }
  return true;
}

function validateVideoUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    showMessage("Informe um link HTTPS direto e público para o vídeo.", true);
    return false;
  }
  if (url.protocol === "https:" && !url.username && !url.password) return true;
  showMessage("Informe um link HTTPS direto e público para o vídeo.", true);
  return false;
}

function setFormBusy(form, busy, text) {
  const button = form.querySelector("button[type='submit']");
  button.disabled = busy;
  button.textContent = text;
}

function showMessage(text, isError = false) {
  message.textContent = text;
  message.className = `admin-message${isError ? " is-error" : ""}`;
}

function showPostMessage(text, isError = false) {
  postFormMessage.textContent = text;
  postFormMessage.className = `post-form-message${isError ? " is-error" : ""}`;
}

function clearPostMessage() {
  showPostMessage("");
}

function updatePostContentCount() {
  const length = postEditor.innerText.replace(/\u00a0/g, " ").trim().length;
  postContentCount.textContent = `${length} / 10000`;
  postContentCount.classList.toggle("is-over-limit", length > 10000);
}

function updateCharacterCount(input, counter) {
  const length = input.value.length;
  const limit = input.maxLength;
  counter.textContent = `${length} / ${limit}`;
  counter.classList.toggle("is-over-limit", length > limit);
}

function syncPostContent() {
  const text = postEditor.innerText.replace(/\u00a0/g, " ").trim();
  if (!text || text.length > 10000) {
    showPostMessage(text ? "O conteúdo deve ter no máximo 10000 caracteres." : "Escreva o conteúdo da publicação.", true);
    postEditor.focus();
    return false;
  }

  postContentValue.value = postEditor.innerHTML;
  return true;
}

function insertPostLink() {
  const value = window.prompt("Digite o endereço do link:");
  if (!value) return;

  let url;
  try {
    url = new URL(value.trim());
  } catch {
    showMessage("Informe um link válido começando com https://, http:// ou mailto:.", true);
    return;
  }

  if (!["https:", "http:", "mailto:"].includes(url.protocol)) {
    showMessage("Links devem usar https://, http:// ou mailto:.", true);
    return;
  }

  postEditor.focus();
  document.execCommand("createLink", false, url.href);
}