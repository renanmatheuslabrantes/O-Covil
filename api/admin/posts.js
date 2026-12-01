import { del } from "@vercel/blob";
import { sql } from "../_lib/db.js";
import { requireSession } from "../_lib/auth.js";
import { extractPostImageUrls, preparePostContent, toPublicPost } from "../_lib/post-content.js";

const blobHostSuffix = ".public.blob.vercel-storage.com";
const postImagePathPattern = /^\/posts\/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(jpg|jpeg|png|webp)$/i;

export default async function handler(req, res) {
  const session = requireSession(req, res);
  if (!session) return;

  try {
    if (req.method === "GET") {
      if (req.query.dashboard === "1") {
        res.setHeader("Cache-Control", "private, no-store");
        return res.status(200).json(await getDashboardData(session));
      }
      res.setHeader("Cache-Control", "private, no-store");
      const posts = await sql`
        select id, titulo, resumo, conteudo, imagem_url, criado_em, visualizacoes, author_login
        from posts
        order by criado_em desc
      `;
      return res.status(200).json(posts.map(toPublicPost));
    }

    if (req.method === "POST") {
      const { titulo, resumo, conteudo, imagemUrl } = req.body || {};
      if (!isValidText(titulo, 240)) {
        return res.status(400).json({ error: "Informe um título válido com até 240 caracteres." });
      }
      if (!isValidText(resumo, 280)) {
        return res.status(400).json({ error: "Informe uma descrição válida com até 280 caracteres." });
      }

      const preparedContent = preparePostContent(conteudo);
      if (!preparedContent) {
        return res.status(400).json({
          error: "Não foi possível validar o conteúdo. Mantenha o texto em até 10.000 caracteres e remova formatação extra se ele foi colado."
        });
      }
      if (!isValidImageUrl(imagemUrl)) {
        return res.status(400).json({ error: "Não foi possível validar a imagem de capa. Selecione-a novamente em JPG, PNG ou WebP." });
      }

      const [rateLimit] = await sql`
        insert into post_rate_limits (admin_login, window_started_at, request_count)
        values (${session.email}, now(), 1)
        on conflict (admin_login) do update
        set window_started_at = case
              when post_rate_limits.window_started_at <= now() - interval '1 hour' then now()
              else post_rate_limits.window_started_at
            end,
            request_count = case
              when post_rate_limits.window_started_at <= now() - interval '1 hour' then 1
              else post_rate_limits.request_count + 1
            end
        returning request_count
      `;

      if (rateLimit.request_count > 10) {
        return res.status(429).json({ error: "Limite de 10 publicações por hora atingido." });
      }

      const [post] = await sql`
        insert into posts (titulo, resumo, conteudo, imagem_url, author_login)
        values (${titulo.trim()}, ${resumo.trim()}, ${preparedContent.stored}, ${imagemUrl}, ${session.email})
        returning id, titulo, resumo, conteudo, imagem_url, criado_em, author_login
      `;
      return res.status(201).json(toPublicPost(post));
    }

    if (req.method === "PUT") {
      const id = Number(req.query.id);
      if (!Number.isSafeInteger(id) || id < 1) {
        return res.status(400).json({ error: "Identificador inválido." });
      }

      const [existingPost] = await sql`
        select id, author_login, imagem_url
        from posts
        where id = ${id}
      `;
      if (!existingPost) {
        return res.status(404).json({ error: "Reportagem não encontrada." });
      }
      if (session.role !== "admin" && existingPost.author_login?.toLowerCase() !== session.email.toLowerCase()) {
        return res.status(403).json({ error: "Você só pode editar suas próprias reportagens." });
      }

      const { titulo, resumo, conteudo, imagemUrl } = req.body || {};
      if (!isValidText(titulo, 240)) {
        return res.status(400).json({ error: "Informe um título válido com até 240 caracteres." });
      }
      if (!isValidText(resumo, 280)) {
        return res.status(400).json({ error: "Informe uma descrição válida com até 280 caracteres." });
      }

      const preparedContent = preparePostContent(conteudo);
      if (!preparedContent) {
        return res.status(400).json({
          error: "Não foi possível validar o conteúdo. Mantenha o texto em até 10.000 caracteres e remova formatação extra se ele foi colado."
        });
      }
      if (imagemUrl !== undefined && !isValidImageUrl(imagemUrl)) {
        return res.status(400).json({ error: "Não foi possível validar a imagem de capa. Selecione-a novamente em JPG, PNG ou WebP." });
      }

      const [post] = await sql`
        update posts
        set titulo = ${titulo.trim()},
          resumo = ${resumo.trim()},
          conteudo = ${preparedContent.stored},
          imagem_url = ${imagemUrl === undefined ? existingPost.imagem_url : imagemUrl}
        where id = ${id}
          and (${session.role === "admin"} or lower(author_login) = lower(${session.email}))
        returning id, titulo, resumo, conteudo, imagem_url, criado_em, author_login, visualizacoes
      `;
      if (!post) {
        return res.status(404).json({ error: "Reportagem não encontrada." });
      }
      return res.status(200).json(toPublicPost(post));
    }

    if (req.method === "DELETE") {
      if (session.role !== "admin") {
        return res.status(403).json({ error: "Somente administradores podem remover publicações." });
      }
      const id = Number(req.query.id);
      if (!Number.isSafeInteger(id) || id < 1) {
        return res.status(400).json({ error: "Identificador inválido." });
      }

      const [post] = await sql`delete from posts where id = ${id} returning imagem_url, conteudo`;
      if (post) {
        const imageUrls = new Set([post.imagem_url, ...extractPostImageUrls(post.conteudo)].filter(Boolean));
        await Promise.all([...imageUrls].map((url) =>
          del(url).catch((error) => console.error("Falha ao apagar imagem do Blob:", error))
        ));
      }
      return res.status(204).end();
    }

    return res.status(405).json({ error: "Método não permitido." });
  } catch (error) {
    console.error("Falha ao gerenciar posts:", error);
    return res.status(500).json({ error: "Não foi possível concluir a operação." });
  }
}

function isValidText(value, maximum) {
  return typeof value === "string" && value.trim().length > 0 && value.trim().length <= maximum;
}

async function getDashboardData(session) {
  const isAdmin = session.role === "admin";
  const [summaryRows, monthRows, topPostRows, journalistRows] = await Promise.all([
    sql`
      select count(*)::int as publications,
        coalesce(sum(visualizacoes), 0)::bigint as views,
        count(*) filter (where criado_em >= date_trunc('month', now()))::int as month_publications,
        coalesce(round(avg(visualizacoes)), 0)::int as average_views
      from posts
      where (${isAdmin} or lower(author_login) = lower(${session.email}))
    `,
    sql`
      select to_char(months.month_start, 'YYYY-MM') as month,
        count(posts.id)::int as publications
      from generate_series(
        date_trunc('month', now()) - interval '5 months',
        date_trunc('month', now()),
        interval '1 month'
      ) as months(month_start)
      left join posts on posts.criado_em >= months.month_start
        and posts.criado_em < months.month_start + interval '1 month'
        and (${isAdmin} or lower(posts.author_login) = lower(${session.email}))
      group by months.month_start
      order by months.month_start
    `,
    sql`
      select id, titulo, visualizacoes
      from posts
      where (${isAdmin} or lower(author_login) = lower(${session.email}))
      order by visualizacoes desc, criado_em desc
      limit 5
    `,
    isAdmin
      ? sql`
          select coalesce(nullif(profiles.display_name, ''), users.login) as name,
            count(posts.id)::int as publications,
            coalesce(sum(posts.visualizacoes), 0)::bigint as views
          from admin_users as users
          left join admin_profiles as profiles on lower(profiles.login) = lower(users.login)
          left join posts on lower(posts.author_login) = lower(users.login)
          where users.role = 'journalist'
          group by users.login, profiles.display_name
          order by publications desc, views desc, name asc
        `
      : Promise.resolve([])
  ]);

  const summary = summaryRows[0];
  const ranking = journalistRows.map((journalist) => ({
    name: journalist.name,
    publications: Number(journalist.publications),
    views: Number(journalist.views)
  }));

  return {
    metrics: {
      views: Number(summary.views),
      publications: Number(summary.publications),
      monthPublications: Number(summary.month_publications),
      averageViews: Number(summary.average_views),
      journalists: ranking.length
    },
    months: monthRows.map((month) => ({
      month: month.month,
      publications: Number(month.publications)
    })),
    topPosts: topPostRows.map((post) => ({
      id: Number(post.id),
      title: post.titulo,
      views: Number(post.visualizacoes)
    })),
    ranking
  };
}

function isValidImageUrl(value) {
  if (typeof value !== "string" || value.length > 2048) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname.endsWith(blobHostSuffix) && postImagePathPattern.test(url.pathname);
  } catch {
    return false;
  }
}