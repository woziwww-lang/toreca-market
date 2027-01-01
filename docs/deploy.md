# 部署（全部免费档）

| 组件 | 服务 | 做什么 |
| --- | --- | --- |
| 数据库 | Neon Free | Postgres；每个项目 1 GB 存储、每月 100 CU-hours，空闲 5 分钟缩到零 |
| worker | GitHub Actions（`worker.yml`） | 每 20 分钟跑一轮到期任务 |
| 数据库迁移 | GitHub Actions（`migrate.yml`） | main 的 CI 通过后自动执行新迁移 |
| 备份 | GitHub Actions（`backup.yml`）+ Cloudflare R2 | 每天 03:30（日本时间）pg_dump 到 R2，保留 30 天 |
| 恢复演练 | GitHub Actions（`restore-check.yml`） | 每月 2 日把最新备份恢复进临时库，核对行数 |
| 搜索页 | Vercel Hobby（`apps/web`） | 卡库匹配 + 各平台链接；仅限个人非商业用途 |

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

## 5. 搜索页（Vercel）

`apps/web` 是一个静态页面加一个函数 `api/search.ts`：

- 卡库：在 Neon 的 `card` / `card_alias` 里匹配卡号、卡名、别名，带出各规格的行情统计。
- 各平台：用 Brave Search API 查一次全网，再按 `BRAVE_SITES`（默认 メルカリ、ヤフオク）各查一次，按域名分组。
  メルカリ、ヤフオク 只拿搜索引擎收录的内容，服务器不访问这两个平台。结果不存库、不缓存。

Vercel 项目 `toreca-search`（团队 morimogu）已经连到这个仓库，Root Directory 是 `apps/web`，推到 `main` 就自动部署。
构建设置在 `apps/web/vercel.json`；函数放在新加坡（`sin1`），和 Neon 同一区域，查库不用跨太平洋。
环境变量在 Vercel 项目 Settings → Environment Variables 里填（GitHub Secrets 读不到）：

| 变量 | 值 | 没有时 |
| --- | --- | --- |
| `ACCESS_TOKEN` | 自己定一个长一点的口令，页面第一次打开时输入 | 接口拒绝所有请求 |
| `DATABASE_URL` | Neon 连接串，建议用 pooled（主机名带 `-pooler`） | 卡库不查；Brave 也不查（没法记额度） |
| `BRAVE_API_KEY` | Brave Search API 的 key | 只查卡库 |
| `BRAVE_MONTHLY_LIMIT` | 可选，默认 950 | — |
| `BRAVE_SITES` | 可选，逗号分隔的域名，最多 4 个 | 默认 `jp.mercari.com,auctions.yahoo.co.jp` |

每次搜索用 1 + 站点数 次 Brave 查询（默认 3 次），记在 `api_usage`（`source = 'brave'`）。
Brave 每月送 5 美元额度，约 1,000 次；超出会从绑定的卡扣费，所以上限默认留了余量。
改了环境变量要重新部署一次才生效（Deployments → 最新一次 → Redeploy）。

## 注意

- **Neon 计算量**：worker 每跑一次，数据库会多醒 5 分钟。算力上限已锁到 0.25 CU，每 20 分钟一轮约用 54 CU-hours/月，加上网页访问约 55–70（免费额度 100）。在 Neon 的 Usage 页面看用量，接近 100 就把 `worker.yml` 改成每 30 分钟一轮。
- **60 天无活动会停用定时任务**：公开仓库 60 天没有提交，GitHub 会自动停用定时工作流。收到邮件后在 Actions 页面重新启用，或推一个提交。
- **日志是公开的**：worker 只打印计数和任务名，不要在日志里打印商品明细或扩展数据。
- **定时不精确**：GitHub 的定时任务高峰期会延迟几分钟；worker 对到期判断留了 3 分钟余量。
