# 部署（全部免费档）

| 组件 | 服务 | 做什么 |
| --- | --- | --- |
| 数据库 | Neon Free | Postgres；每个项目 1 GB 存储、每月 100 CU-hours，空闲 5 分钟缩到零 |
| worker | GitHub Actions（`worker.yml`） | 每 15 分钟跑一轮到期任务 |
| 备份 | GitHub Actions（`backup.yml`）+ Cloudflare R2 | 每天 03:30（日本时间）pg_dump 到 R2，保留 30 天 |
| 恢复演练 | GitHub Actions（`restore-check.yml`） | 每月 2 日把最新备份恢复进临时库，核对行数 |
| 网页（以后） | Vercel Hobby | 仅限个人非商业用途 |

公开仓库的 Actions 用标准 runner 免费。各家的额度会变，以官网为准。

## 1. Neon

已建好的项目：`small-dust-62232719`，Postgres **18**，区域 AWS Asia Pacific 1（新加坡，Neon 没有东京），默认分支 `production`，数据库 `neondb`。
控制台：https://console.neon.tech/app/projects/small-dust-62232719/

2027-01-01 已通过 Neon 连接器在 `production` 上执行 `0001_init.sql`、`0002_worker.sql` 和全部种子，并写入了 `schema_migrations`，
所以 `migrate.sh` 之后只会执行新的迁移。结果和 CI 里用同一批文件建的库逐项一致（列定义、约束和索引数量、卡主数据和别名的 md5）。

本地开发、CI、恢复演练都用 Postgres 18，和生产保持同一主版本。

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
| `EBAY_CLIENT_ID` / `EBAY_CLIENT_SECRET` | eBay 生产环境 keyset | eBay 扫描跳过 |
| `R2_ENDPOINT` / `R2_BUCKET` / `R2_ACCESS_KEY_ID` / `R2_SECRET_ACCESS_KEY` | 第 2 步的值 | 备份、恢复演练跳过 |

可选的 Variables（同一页的 Variables 标签）：`EBAY_MARKETPLACE_ID`（默认 `EBAY_US`）、`EBAY_SWEEP_QUERIES`（用 `|` 分隔）。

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

## 注意

- **Neon 计算量**：worker 每跑一次，数据库会多醒 5 分钟。按 0.25 CU 算，每 15 分钟一轮约用 70 CU-hours/月（免费额度 100）。项目默认自动伸缩上限是 2 CU，负载高时会按更高的 CU 计；想封顶可以在 Branches → production → Compute 里把上限改成 0.25。在 Neon 的 Usage 页面看用量，接近 100 就把 `worker.yml` 的 cron 改成 `*/20` 或 `*/30`。
- **60 天无活动会停用定时任务**：公开仓库 60 天没有提交，GitHub 会自动停用定时工作流。收到邮件后在 Actions 页面重新启用，或推一个提交。
- **日志是公开的**：worker 只打印计数和任务名，不要在日志里打印商品明细或扩展数据。
- **定时不精确**：GitHub 的定时任务高峰期会延迟几分钟；worker 对到期判断留了 3 分钟余量。
