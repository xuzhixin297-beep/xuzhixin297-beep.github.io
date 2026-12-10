# Antemundane sprǣc
# 标新立异

An independent intellectual space exploring physics,
mathematics, and philosophy. A place that, as its name suggests, welcomes free discussions of fascinating topics associated with physics, mathematics, and philosophy. Don't know if my soon applied translation functionality will work for this, thus I will manually add a Chinese version below. The functionality of establishing personal account will be released in next version of the website, and currently the first publication is only a trial.
一个留给思维与灵魂自由遐想的空间，主要探索物理、数学及哲学的有趣话题，欢迎在站内自由探讨。自由创建账号的功能将在下一个版本中推出，敬请期待，目前本网站处于测试状态中。

## About
## 关于

Antemundane sprǣc is a non-profit personal publication
dedicated to scientific curiosity, mathematical beauty,
philosophical inquiry, and the connections between them.
这是一个非盈利性质的个人网站，对所有人开放，致力于打造一个所有人都可以自由讨论的思想空间，类似于一个论坛，但功能不止于论坛。
## Website
## 网址

https://anteimudane.com/

## Built With
## 使用工具：

- Astro
- HTML, CSS, and JavaScript
- KaTeX / MathJax (planned)

## Development
## 开发

Install dependencies:

npm install

Start the development server:

npm run dev

Build the website:

npm run build

## Database changes
## 数据库变更

SQL lives in `docs/supabase-*.sql`. Push a change to any of those files and
`.github/workflows/supabase-migrate.yml` replays them, in dependency order,
against the Supabase project. The files are re-runnable, so replaying is safe.

One repository secret is required: `SUPABASE_DB_URL`. Take the **Session pooler**
URI (Supabase → Connect → Session pooler), not the direct connection: direct is
IPv6-only and GitHub's runners have no IPv6. Step-by-step guide, including the
failure table: [docs/github-supabase-sync.md](docs/github-supabase-sync.md).

This writes straight to the database. Supabase's SQL Editor keeps its own
history and cannot be written by an API, so the files in `docs/` remain the
source of truth rather than the editor.

`docs/supabase-*.sql` 里的 SQL 在推送到 main 后，会由
`.github/workflows/supabase-migrate.yml` 按依赖顺序自动执行到 Supabase。
执行前会先用本地内存版 Postgres 预演一遍，语法或约束有问题会直接失败。

需要在仓库设置里加一个 secret：`SUPABASE_DB_URL`，取 **Session pooler** 的连接串
（Supabase → Connect → Session pooler），不要用 Direct：直连是 IPv6-only，
GitHub 的 runner 没有 IPv6。分步指引和报错对照见
[docs/github-supabase-sync.md](docs/github-supabase-sync.md)。