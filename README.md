# O Covil

Portal da comunidade O Covil, com notícias sobre New World, páginas informativas e um painel administrativo para gerenciar publicações, conteúdo visual, contas e pedidos de recrutamento.

<p align="center">
  <img src="images/readme-home.png" alt="Página inicial do O Covil" width="49%">
  <img src="images/readme-login.png" alt="Tela de login do painel do O Covil" width="49%">
</p>

## Conteúdo

- [Funcionalidades](#funcionalidades)
- [Tecnologias e arquitetura](#tecnologias-e-arquitetura)
- [Estrutura do projeto](#estrutura-do-projeto)
- [Executar localmente](#executar-localmente)
- [Configuração e publicação](#configuração-e-publicação)
- [Painel e permissões](#painel-e-permissões)
- [API](#api)
- [Limites de conteúdo e uploads](#limites-de-conteúdo-e-uploads)
- [Verificações](#verificações)

## Funcionalidades

### Site público

- Página inicial responsiva com destaques, vídeo de fundo configurável e seções da comunidade.
- Novidades e publicações exibidas em páginas de até 12 itens. As novidades são removidas após 30 dias; reportagens permanecem até serem excluídas por um administrador.
- Páginas de reportagens com imagem, resumo, perfil do autor, contador de visualizações e metadados Open Graph.
- Compartilhamento da reportagem pelo recurso nativo do dispositivo ou pela cópia do link; a opção de compartilhar no Discord fica no final da reportagem.
- Formulário público de recrutamento, com pedidos disponíveis no painel do administrador.
- Páginas informativas sobre iniciantes, raids, Twitch e recursos de New World.
- Tema sazonal de Natal entre 8 de dezembro e 1º de janeiro, calculado no fuso `America/Sao_Paulo` e respeitando a preferência por movimento reduzido.

### Painel administrativo

- Autenticação com contas de administrador e jornalista.
- Dashboard com publicações, visualizações, média de acessos e publicações por mês; o administrador também vê o ranking dos jornalistas.
- Editor de reportagens com conteúdo formatado, imagem de capa e imagens no corpo do texto.
- Envio direto de imagens para o Cloudinary, com URLs entregues por CDN e exclusão dos arquivos junto com o conteúdo.
- Edição de reportagens pelo autor ou por um administrador; somente administradores podem excluí-las.
- Gerenciamento de novidades, carrossel, perfis, contas e pedidos de recrutamento conforme o nível de acesso.
- Configuração do vídeo de fundo por link HTTPS direto, disponível somente para administradores.

O painel não implementa fluxo de rascunhos, revisão/aprovação, agendamento de publicações, categorias ou tags.

## Tecnologias e arquitetura

- **Interface:** HTML, CSS e JavaScript nativos, sem framework ou etapa de compilação.
- **Hospedagem e API:** Vercel, com funções serverless na pasta `api/`.
- **Banco de dados:** PostgreSQL hospedado no Neon.
- **Imagens novas:** Cloudinary. Arquivos antigos ainda podem apontar para o Vercel Blob durante a migração.
- **Dependências de servidor:** `@neondatabase/serverless`, `@vercel/blob` (limpeza de arquivos antigos) e `sanitize-html`.

```mermaid
flowchart LR
    Browser["Navegador<br>HTML, CSS e JavaScript"] --> Vercel["Vercel<br>páginas e funções API"]
    Vercel --> Neon["Neon<br>PostgreSQL"]
    Vercel --> Cloudinary["Cloudinary<br>assinaturas e gestão de arquivos"]
    Browser --> Cloudinary
    Vercel --> Blob["Vercel Blob<br>arquivos antigos"]
    Browser -. "vídeo por link HTTPS" .-> Video["Hospedagem externa de vídeo"]
```

## Estrutura do projeto

```text
.
├── index.html                 # Página inicial
├── admin.html                 # Painel administrativo
├── iniciantes.html            # Página para novos membros
├── nwdb.html                  # Conteúdo sobre o NWDB
├── twitch-cards.html          # Canais da Twitch
├── p/                         # Reportagens e páginas públicas
├── api/
│   ├── admin/                 # Sessão, contas, posts, uploads e conteúdo
│   ├── cron/                  # Rotinas agendadas da Vercel
│   ├── _lib/                  # Banco, autenticação e processamento de posts
│   ├── applications.js        # Pedidos de recrutamento
│   ├── content.js             # Novidades, carrossel e vídeo público
│   └── posts.js               # Feed e páginas de reportagens
├── src/
│   ├── css/style.css          # Estilos do site e do painel
│   ├── js/                    # Lógica do site e do painel
│   └── injectables/articles/  # Conteúdo incorporado nas páginas
├── images/                    # Imagens locais do projeto
├── schema.sql                 # Estrutura do banco de dados
├── vercel.json                # Rewrite de reportagens e agendamento
└── package.json               # Dependências e comando de verificação
```

## Executar localmente

É necessário ter Node.js e npm instalados. Na raiz do projeto:

```bash
npm install
```

Crie um arquivo `.env.local` na raiz com as variáveis descritas em [Configuração e publicação](#configuração-e-publicação), configure o banco e o Cloudinary, e então inicie o ambiente local da Vercel:

```bash
npx vercel dev
```

O comando pode solicitar que você entre na Vercel e vincule o projeto. O arquivo `.env.local` é ignorado pelo Git; mantenha credenciais fora do código e nunca as publique.

## Configuração e publicação

1. Crie uma conta gratuita no [Cloudinary](https://cloudinary.com/users/register_free); o plano Free não exige cartão de crédito. No Console, anote o Cloud name, API Key e API Secret.
2. Importe o repositório na Vercel e conecte um banco PostgreSQL do Neon.
3. No Neon SQL Editor, execute [`schema.sql`](schema.sql). Em instalações existentes, execute novamente para criar a tabela de associação das mídias.
4. Configure as variáveis de ambiente na Vercel para cada ambiente necessário:

   | Variável | Finalidade |
   | --- | --- |
   | `DATABASE_URL` | URL de conexão com o PostgreSQL do Neon. |
   | `CLOUDINARY_CLOUD_NAME` | Cloud name exibido no Console Cloudinary. |
   | `CLOUDINARY_API_KEY` | API Key do Cloudinary. |
   | `CLOUDINARY_API_SECRET` | API Secret; usado somente nas funções serverless. |
   | `BLOB_READ_WRITE_TOKEN` | Token Vercel Blob usado somente para tentar excluir arquivos antigos durante a migração. |
   | `AUTH_SECRET` | Segredo forte usado para assinar as sessões do painel. |
   | `ADMIN_USERNAME` | Login da conta inicial de administrador. `ADMIN_EMAIL` é aceito como compatibilidade. |
   | `ADMIN_PASSWORD` | Senha da conta inicial de administrador. |
   | `CRON_SECRET` | Segredo exigido pelo endpoint de limpeza automática. |

5. Configure as variáveis `CLOUDINARY_*` na Vercel para Preview e Production e faça o deploy. A Vercel configura a rotina diária definida em `vercel.json`: às 03:00 UTC, ela remove novidades com mais de 30 dias e tenta apagar suas imagens antigas do Blob ou novas do Cloudinary.

Não publique `CLOUDINARY_API_SECRET` nem a coloque no JavaScript do navegador. Os uploads são assinados no backend e enviados diretamente do navegador. O plano Free inclui 25 créditos mensais compartilhados entre armazenamento, tráfego de imagens e transformações (1 crédito equivale a 1 GB de armazenamento, 1 GB de tráfego de imagens ou 1.000 transformações); acompanhe o uso no Console. As URLs antigas do Vercel Blob continuam no banco até serem substituídas; como a store antiga está suspensa, será preciso reenviar as imagens originais para recuperá-las.

As sessões são assinadas com `AUTH_SECRET` e usam cookie `HttpOnly`, `Secure` e `SameSite=Strict`, com validade de 8 horas. As senhas de contas criadas no painel são armazenadas com scrypt. O endpoint de limpeza exige `CRON_SECRET` no cabeçalho `Authorization: Bearer`.

### Banco de dados

O `schema.sql` define:

| Tabela | Uso |
| --- | --- |
| `news` | Novidades da página inicial, com expiração após 30 dias. |
| `posts` | Reportagens, autoria e contador de visualizações. |
| `post_rate_limits` | Limite de criação de reportagens por conta. |
| `carousel` | Imagens e destaques do carrossel. |
| `site_settings` | Configurações do site, incluindo o vídeo de fundo. |
| `media_assets` | Associa URLs públicas do Cloudinary aos IDs usados para excluir os arquivos. |
| `alistamentos` | Pedidos enviados pelo formulário de recrutamento. |
| `admin_users` | Logins, hashes de senha e papéis de acesso. |
| `admin_profiles` | Nome público, descrição e avatar dos autores. |

## Painel e permissões

As permissões são verificadas nas funções da API, além de controlar o que aparece na interface.

| Perfil | Acesso |
| --- | --- |
| **Administrador** | Gerencia reportagens e novidades, contas, pedidos de recrutamento, carrossel e vídeo de fundo. Pode editar ou excluir reportagens de qualquer autor. |
| **Jornalista** | Cria reportagens, edita as próprias matérias, gerencia o próprio perfil e adiciona imagens ao carrossel. Não pode excluir reportagens ou imagens nem gerenciar contas. |

O administrador inicial é definido por `ADMIN_USERNAME` (ou `ADMIN_EMAIL`) e `ADMIN_PASSWORD`. Ele pode criar contas de jornalistas; somente essa conta inicial pode criar outros administradores. O dashboard do jornalista mostra as métricas das próprias reportagens; o administrador também tem métricas gerais e ranking de jornalistas.

## API

| Endpoint | Acesso e finalidade |
| --- | --- |
| `GET /api/content` | Público; novidades, carrossel e vídeo de fundo. |
| `GET /api/posts` | Público; reportagens recentes. |
| `GET /api/posts?feed=1&offset=0` | Público; feed paginado com reportagens e novidades, até 12 itens por página. |
| `GET /api/posts?id=<id>` | Público; carrega uma reportagem e incrementa seu contador de visualizações. |
| `GET /p/post/<slug>-<id>` | Página de reportagem com URL canônica e metadados para compartilhamento; a Vercel reescreve a rota para `/api/posts`. |
| `GET, POST /api/admin/session` | Consulta a sessão ou autentica uma conta do painel. |
| `POST /api/admin/logout` | Encerra a sessão do painel. |
| `GET, POST, PUT, DELETE /api/admin/posts` | Autenticado; lista, cria, edita ou exclui reportagens, respeitando o papel e a autoria. `?dashboard=1` retorna métricas. |
| `GET, POST, DELETE /api/admin/news` | Administrador; gerencia novidades. |
| `GET, POST, DELETE /api/admin/carousel` | Autenticado; lista e adiciona imagens. A remoção é exclusiva do administrador. |
| `GET, POST /api/admin/users` | Administrador; lista e cria contas do painel. |
| `GET, PUT /api/admin/profile` | Autenticado; consulta ou atualiza o perfil do próprio usuário. |
| `POST /api/admin/upload` | Com `action: "authorize"`, gera assinatura temporária; com `action: "register"`, confirma o arquivo no Cloudinary e registra os dados para permitir exclusões. |
| `GET, PUT /api/admin/upload` | Leitura e alteração do link do vídeo de fundo, exclusivas do administrador. |
| `POST /api/applications` | Público; envia um pedido de recrutamento. `GET` e `DELETE` são exclusivos do administrador. |

## Limites de conteúdo e uploads

- Título de reportagem: até 240 caracteres; resumo: até 280; conteúdo: até 10.000 caracteres.
- O conteúdo formatado é sanitizado antes de ser salvo.
- Imagens de capa de reportagem: JPG, PNG ou WebP, até 10 MiB. Imagens grandes são reduzidas no navegador.
- Imagens de perfil e conteúdo: até 5 MiB. O carrossel também aceita GIF.
- O Cloudinary Free tem 25 créditos mensais compartilhados entre armazenamento, tráfego de imagens e transformações; monitore o consumo para evitar atingir o limite.
- Vídeos de fundo: link HTTPS público e direto para um arquivo de vídeo, configurável apenas por administradores. O site não faz upload nem hospeda esses vídeos.
- Cada conta pode criar até 10 reportagens por hora.
- Novidades: título de até 240 caracteres e texto de até 2.000 caracteres.

## Verificações

```bash
npm run check
```

Esse comando verifica a sintaxe dos arquivos JavaScript do projeto. Não há suíte automatizada de testes nem comando de build configurados.
