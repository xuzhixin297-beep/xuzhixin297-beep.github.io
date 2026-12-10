# 把 SQL 从 GitHub 同步到 Supabase

这份文档只讲一件事：让 GitHub Actions 在你推送 `docs/supabase-*.sql` 时，把 SQL 执行到 Supabase 数据库里。配好之后，你不需要再手动开 SQL Editor 粘贴。

> 适合：仓库管理员（能改 Settings → Secrets 的人）。

---

## 0. 三分钟速查

1. Supabase 控制台 → 顶部 **Connect**（或 Settings → Database）→ 选 **Session pooler** → 复制 `postgresql://...`
2. GitHub 仓库 → **Settings → Secrets and variables → Actions → New repository secret**
   Name：`SUPABASE_DB_URL`，Secret：粘贴连接串
3. GitHub 仓库 → **Actions → Apply Supabase SQL → Run workflow**
4. 绿了即完成；以后改 SQL 推送就自动跑

下面每一步都有细节和排错。

---

## 1. 为什么不是「同步到 SQL Editor」

Supabase 的 SQL Editor 是网页里的一块编辑器，它只把执行过的语句存在浏览器侧的历史里，**没有对外写入历史的 API**。所以「把 SQL 写进 Editor 的历史」这件事做不到。

能做到的是：**把 SQL 直接执行到数据库**。结果一样（表、函数、策略都会建立），区别只是 Editor 里不会多出一条记录。因此仓库里的 `docs/supabase-*.sql` 才是唯一事实源，Editor 里手敲的临时语句不会回流到仓库。

工作流做的事情就是：检出仓库 → 本地演练一遍 → 用 `psql` 把 7 个 SQL 文件按顺序执行到你给的连接串上。

---

## 2. 拿到正确的连接串

Supabase 的界面改过几版，不同时间创建的项目文案不完全一样，所以按「功能」找，不要死记菜单名。三个入口任选其一，只要能找到连接串即可。

### 入口 A：顶部的 Connect 按钮（较新的界面）

控制台右上角、项目名旁边通常有一个 **Connect** 按钮。点开后会弹出一个面板，里面有若干标签，常见的是：

- **App Frameworks**（给前端用的，anon key，不是我们要的）
- **Direct connection**（直连数据库）
- **Session pooler** / **Transaction pooler**（连接池）

选 **Session pooler**，页面上会出现一串 `postgresql://…` 的 URI，形如：

```
postgresql://postgres.abcdefghijklm:你的数据库密码@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres
```

### 入口 B：Project Settings → Database

左下角齿轮 **Project Settings** → **Database**，页面里找 **Connection string** / **Connection pooling** 区块，同样会给出 Direct / Session / Transaction 三种，复制 **Session** 那条 URI。

### 入口 C：Settings → Database → Connection pooling（较老的界面）

顶部 **Settings** → **Database** → **Connection pooling**，把模式切到 **Session**，复制 URI。

### 关键：用 Session pooler，不要用 Direct

| 选项 | 端口 | 能不能在 GitHub Actions 里用 |
| --- | --- | --- |
| **Session pooler** | 5432 | ✅ 推荐 |
| Transaction pooler | 6543 | ❌ 我们的 SQL 里有 `DO $$ … $$`、临时对象等会话级语句，事务池会报 “cannot execute … in a transaction block” |
| Direct connection | 5432 | ⚠️ 新项目是 **IPv6 only**，GitHub 的 runner 只有 IPv4，会 `Network is unreachable` / 超时。要用直连得额外买 IPv4 add-on |

Session pooler 的连接串里，用户名**必须是 `postgres.<项目ref>`**（例如 `postgres.abcdefghijklm`），不是光秃秃的 `postgres`——写成 `postgres` 会报 `Tenant or user not found`。

### 密码里有特殊字符怎么办

连接串里的密码必须是 URL 编码后的形式。常见替换：

| 原字符 | 编码 |
| --- | --- |
| `@` | `%40` |
| `:` | `%3A` |
| `/` | `%2F` |
| `?` | `%3F` |
| `#` | `%23` |
| `&` | `%26` |
| `+` | `%2B` |
| 空格 | `%20` |

如果密码忘了：Project Settings → Database → **Reset database password**。重置会让现有连接断开，重置后要回来更新这个 secret。

> 提示：复制出来的串里通常已经带 `?sslmode=require`，没有也没关系，工作流里默认 `PGSSLMODE=require`。

---

## 3. 把连接串存成 GitHub 仓库 secret

1. 打开仓库页面：`https://github.com/xuzhixin297-beep/xuzhixin297-beep.github.io`
2. 顶部 **Settings**（注意是仓库的 Settings，不是你的个人账号 Settings）
3. 左侧 **Secrets and variables → Actions**
4. 右侧 **New repository secret**
5. **Name** 填：`SUPABASE_DB_URL`（必须一模一样，全大写，下划线）
6. **Secret** 粘贴第 2 步复制的整串
7. **Add secret**

容易踩的坑：

- 加到 **Variables** 里没用，工作流读的是 **Secrets**
- 加到 **Environments** 里也没用，除非工作流声明了 environment（我们没有）
- 名字多一个空格、大小写不一致都会导致「secret 为空」

---

## 4. 手动跑一次，确认能连上

1. 仓库顶部 **Actions**
2. 左侧列表里选 **Apply Supabase SQL**
3. 右侧 **Run workflow** → 分支选 `main` → **Run workflow**
4. 等十几秒刷新，点进这次运行

你会看到这些步骤：

| 步骤 | 作用 | 正常结果 |
| --- | --- | --- |
| Run npm ci | 装依赖 | 绿 |
| Rehearse SQL on PGlite | 在内存 Postgres 里把 7 个文件连跑两轮 | 绿，日志有 `All SQL files replay cleanly` 和 `33/33 checks passed` |
| Check for database credentials | 检查 secret 是否存在 | 绿 |
| Apply SQL files in dependency order | 真正执行到你数据库 | 绿，每个文件一个折叠分组 |

第一次跑成功后，以后只要 `docs/supabase-*.sql` 有改动并推到 `main`，就会自动重跑（每次都重放全部 7 个文件，它们是幂等的，重复执行安全）。

---

## 5. 失败对照表

| 日志里的关键句 | 原因 | 处理 |
| --- | --- | --- |
| `Missing repository secret SUPABASE_DB_URL` | secret 没加、加错位置、名字不一致 | 回到第 3 步，确认在 Actions → Secrets，名字精确 |
| `password authentication failed for user "postgres.xxx"` | 密码错，或特殊字符没编码 | 重置密码后重新复制；按第 2 步的编码表处理 |
| `could not translate host name` / `Network is unreachable` / `Connection timed out` | 用了 Direct（IPv6） | 换成 Session pooler 的连接串 |
| `Tenant or user not found` | pooler 用户名写成了 `postgres` | 改成 `postgres.<项目ref>` |
| `cannot execute ... in a transaction block` / `prepared statement ... already exists` | 用了 Transaction pooler（6543） | 换成 Session pooler（5432） |
| `relation "public.profiles" does not exist` | 连到了别的库/别的项目 | 核对连接串里的项目 ref；确认跑的是仓库里的 7 个文件 |
| `password authentication failed` 但密码确认正确 | 密码里有 `%` 等，被二次编码 | 只编码一次；`%` 本身编码为 `%25` |

调试小技巧：在 GitHub 上打开失败的运行 → 展开失败的步骤 → 看最后 30 行，`psql` 的错误原文通常就在那里。

---

## 6. 怎么确认数据库真的更新了

回到 Supabase → **SQL Editor** → New query，跑：

```sql
select column_name
from information_schema.columns
where table_schema = 'public'
  and table_name = 'profiles'
  and column_name in ('role', 'display_name', 'avatar_url', 'bio', 'profile_visibility', 'language_preference');

select proname
from pg_proc
where proname in ('profile_card', 'profile_cards', 'forum_register_view');
```

第一条应该返回 6 行，第二条应该返回 3 个函数。都齐了，说明同步链路是通的。

---

## 7. 之后怎么用

- 改 `docs/supabase-*.sql` → commit → push 到 `main` → 自动执行
- 不要改这 7 个文件的名字，工作流按固定顺序执行：
  `setup → roles → profiles-extend → forum → forum-views → community → profile-visibility`
- 新加的 SQL 请写成可重复执行的形式（`if not exists`、`drop … if exists` 再 `create`、`on conflict do nothing`），因为每次都会整体重放
- 本地可以先自己验：`npm run verify:sql-replay`（两轮全绿再推）

---

## 8. 安全提醒

这个连接串等同于**数据库最高权限**，能读写所有用户的资料。要求：

- 只放在 GitHub 的 Actions secret 里
- 不要写进代码、issue、聊天记录或截图
- 如果不小心泄露：Supabase → Reset database password → 回到第 3 步更新 secret

---

## 9. 如果你不想把数据库密码交给 CI

两个替代方案，各有代价：

1. **Supabase CLI**（`supabase db push`）：仍然需要一个有权限的 access token，本质一样是给 CI 一个高权限凭据，只是换成 `SUPABASE_ACCESS_TOKEN` + `SUPABASE_PROJECT_REF`；好处是可以走官方的 migration 目录和版本表。
2. **继续手工**：每次改完 SQL，自己打开 SQL Editor 粘贴执行。自动化没了，但凭据不出你的浏览器。

目前的取舍是方案 1 的简化版（直接 `psql`），因为不引入额外 CLI 依赖，且 SQL 文件本身已经带版本顺序。
