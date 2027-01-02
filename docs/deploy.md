# 部署（全部免费档）

| 组件 | 服务 | 做什么 |
| --- | --- | --- |
| 数据库 | Neon Free | Postgres；每个项目 1 GB 存储、每月 100 CU-hours，空闲 5 分钟缩到零 |
| worker | GitHub Actions（`worker.yml`） | 每 20 分钟跑一轮到期任务 |
| 数据库迁移 | GitHub Actions（`migrate.yml`） | main 的 CI 通过后自动执行新迁移 |
| 备份 | GitHub Actions（`backup.yml`）+ Cloudflare R2 | 每天 03:30（日本时间）pg_dump 到 R2，保留 30 天 |
| 恢复演练 | GitHub Actions（`restore-check.yml`） | 每月 2 日把最新备份恢复进临时库，核对行数 |
| 网页 | Vercel Hobby（`apps/web`） | 仅限个人非商业用途 |

公开仓库的 Actions 用标准 runner 免费。各家的额度会变，以官网为准。

## 1. Neon

已建好的项目：`small-dust-62232719`，Postgres **18**，区域 AWS Asia Pacific 1（新加坡，Neon 没有东京），默认分支 `production`，数据库 `neondb`。
控制台：https://console.neon.tech/app/projects/small-dust-62232719/

2027-01-01 已通过 Neon 连接器在 `production` 上执行 `0001_init.sql`、`0002_worker.sql` 和全部种子，并写入了 `schema_migrations`，
之后的迁移都由 `migrate.yml` 执行。结果和 CI 里用同一批文件建的库逐项一致（列定义、约束和索引数量、卡主数据和别名的 md5）。

本地开发、CI、恢复演练都用 Postgres 18，和生产保持同一主版本。

### 改表的规矩

1. 新建 `db/migrations/000N_xxx.sql`，推到分支，等 CI 通过。CI 会在全新库和「有旧数据的库」上各跑一遍，结果要一致（`scripts/test-upgrade.sh`）。
2. 合并到 `main`，CI 再跑一遍，通过后 `migrate.yml` 自动在生产库执行。
3. worker 每次启动先用 `migrate.sh --check` 确认迁移已经跑完，没跑完就失败并发邮件，不会用新代码写旧表。
4. 迁移只加不删。要删的旧列、旧表放到下一个版本，这样出问题时网页可以直接退回上一版。

连接串：控制台 → Connect，**关掉 Connection pooling**，复制直连串（主机名里不带 `-pooler`），形如
`postgresql://user:pass@ep-xxx.ap-southeast-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require`。
worker 会自动去掉 node-postgres 不认的 `channel_binding`，psql 和 pg_dump 照常使用。连接串里有密码，只放进 GitHub Secrets，不要贴到聊天、issue 或日志里。

## 2. Cloudflare R2

1. 在 R2 里新建 bucket，例如 `toreca-backups`。
2. 建一个 API token：权限 Object Read & Write，只限这个 bucket。记下 Access Key ID 和 Secret Access Key。
3. Endpoint 是 `https://<你的 Account ID>.r2.cloudflarestorage.com`。

## 3. GitHub Secrets

仓库 Settings → Secrets and variables → Actions → New repository secret：

| Secret | 值 | 没有时 |
| --- | --- | --- |
| `DATABASE_URL` | Neon 直连串 | worker、备份都跳过 |
| `PSA_API_TOKEN` | PSA Public API token | PSA 证书任务跳过 |
| `EBAY_CLIENT_ID` / `EBAY_CLIENT_SECRET` | eBay 生产环境 keyset | 现在还不用，做上新推送时才需要 |
| `R2_ENDPOINT` / `R2_BUCKET` / `R2_ACCESS_KEY_ID` / `R2_SECRET_ACCESS_KEY` | 第 2 步的值 | 备份、恢复演练跳过 |

每个密钥只传给用到它的那一步；装依赖的步骤拿不到任何密钥。

建议在仓库里再打开三项设置：Settings → Advanced Security 里的 Dependabot security updates；Settings → Rules 里给 `main` 加「必须通过 CI（test、db）才能合并」；同一处禁止强制推送。

## 4. 第一次运行

1. Actions → worker → Run workflow（表和种子已经在 Neon 上，不用勾「导入卡主数据种子」；勾了也没关系，种子可重复执行）。
2. 在 Neon 的 SQL Editor 里确认：

```sql
select job, last_run_at, last_ok_at, last_error from job_state;
select source, day, calls from api_usage order by day desc;
select count(*) from card;   -- 11
select count(*) from sku;    -- 23
select count(*) from watch;  -- 7
```

3. Actions → backup → Run workflow，手动跑一次，确认 R2 里出现 `backups/toreca-*.sql.gz`。
4. Actions → restore-check → Run workflow，确认 Summary 里的行数和 Neon 一致。

之后全部自动运行；任务失败时 Actions 会发邮件通知。

## 5. 网页（Vercel）

Vercel 项目 `toreca-search`（团队 morimogu）连到这个仓库，Root Directory 是 `apps/web`。推到 `main` 部署正式网址，推到别的分支生成预览网址。
函数放在新加坡（`sin1`），和 Neon 同一区域。

### 登录

现在（试用阶段）正式网址和预览网址都由 Vercel 把门，只有团队成员（只有你）能进：
Settings → Deployment Protection → Vercel Authentication 选 **All Deployments**，正式环境的变量 `SITE_GUARD=vercel`。
两样缺一不可：没有这个变量，正式网站的数据接口一律返回 503；**把保护改成 Standard 或 None，正式网站就对所有人公开了**。
worker 每轮会用没登录的身份检查一遍，能打开就报错发邮件。

#### 以后换成 Google 登录

填好下面 4 个变量，只放行 `ALLOWED_EMAILS` 里的邮箱，登录状态保留 90 天。填好并确认能登录之后，删掉 `SITE_GUARD`（包括 `worker.yml` 里的那一行），
保护改回 **Standard Protection**（预览网址仍由 Vercel 把门，不要改成 None）。4 个变量没填全时，数据接口一律返回 503，不会公开。

在 [Google Cloud Console](https://console.cloud.google.com/auth/clients) 建凭证：

1. 新建一个项目（名字随意），按提示填应用名称和自己的邮箱，用户类型选 External。
2. Audience 页面的 Test users 加上自己的 Gmail。保持 Testing 状态就行，不用发布、不用审核。
3. Clients → Create client，类型选 Web application，Authorized redirect URIs 填 `https://toreca-search.vercel.app/api/auth/callback`，一个字都不能差。
4. 把 Client ID 和 Client secret 填进 Vercel 的环境变量（见下表）。

要让所有设备退出登录：换掉 `AUTH_SECRET` 再重新部署。改 `ALLOWED_EMAILS` 也要重新部署才生效。
不要把正式网站回滚到没有登录功能的旧版本。

### 环境变量

Settings → Environment Variables。GitHub Secrets 读不到，要另外填。Production 和 Preview 分开填：

| 变量 | Production | Preview | 没有时 |
| --- | --- | --- | --- |
| `DATABASE_URL` | 正式库 `small-dust-62232719` 的连接串（带 `-pooler`） | 预览库 `damp-hall-87360217` 的连接串（带 `-pooler`） | 页面能打开，数据显示「服务器还没设置完」 |
| `SITE_GUARD` | `vercel`（由 Vercel 把门时） | 不填 | 又没配 Google 登录时，正式网站全部拒绝访问 |
| `GOOGLE_CLIENT_ID`、`GOOGLE_CLIENT_SECRET` | 换成 Google 登录时填，上面第 4 步的两个值 | 不填 | 同上 |
| `AUTH_SECRET` | 随机字符串，至少 32 位：`openssl rand -base64 33` | 不填 | 同上 |
| `ALLOWED_EMAILS` | 你的 Gmail，多个用逗号隔开 | 不填 | 同上 |
| `VAPID_PUBLIC_KEY`、`VAPID_PRIVATE_KEY` | 同一对 | 同一对 | 通知不能用 |
| `BRAVE_API_KEY` | 正式用的 key | 另一个 key | 平台结果不能用（阶段 3 起） |
| `BRAVE_MONTHLY_LIMIT` | 950 | 50 | 默认 950 |

VAPID 密钥在自己电脑上生成：`npx web-push generate-vapid-keys`。公钥和私钥必须来自同一次生成，填的时候不带引号。
填错了，设置页的「系统状态 → 通知」会显示不可用。换掉它，所有设备都要先关闭再重新开启通知。

改了环境变量要重新部署一次才生效（Deployments → 最新一次 → Redeploy）。

### 预览库

另一个免费 Neon 项目 `toreca-preview`（`damp-hall-87360217`），只有种子数据。把它的直连串（不带 `-pooler`）填进 GitHub Secrets 的 `PREVIEW_DATABASE_URL`，
之后每次推分支，CI 通过后 `migrate.yml` 会自动在预览库执行迁移和种子。

### worker 报到

在 Healthchecks.io 建一个检查，把报到网址填进 GitHub Secrets 的 `HEALTHCHECKS_URL`。
GitHub 的定时任务经常晚到，Period 和 Grace 先各设 6 小时，看几天实际情况再收紧。

## 注意

- **Neon 计算量**：worker 每跑一次，数据库会多醒 5 分钟。算力上限已锁到 0.25 CU，每 20 分钟一轮约用 54 CU-hours/月，加上网页访问约 55–70（免费额度 100）。在 Neon 的 Usage 页面看用量，接近 100 就把 `worker.yml` 改成每 30 分钟一轮。
- **60 天无活动会停用定时任务**：公开仓库 60 天没有提交，GitHub 会自动停用定时工作流。收到邮件后在 Actions 页面重新启用，或推一个提交。
- **日志是公开的**：worker 只打印计数和任务名，不要在日志里打印商品明细或扩展数据。
- **定时不精确**：GitHub 的定时任务高峰期会延迟几分钟；worker 对到期判断留了 3 分钟余量。
