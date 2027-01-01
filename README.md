# toreca-market

PSA 评级卡行情与上新/降价提醒，先只给自己用。第一版覆盖 Lycee Overture Ver.ネクストン 4.0 和 DBFW エナジーマーカー。

- 推进计划：[二手卡牌行情平台 落地推进计划](https://claude.ai/artifact/4gRGCytZddMYC45eYNSKUK)
- 推进清单：[docs/roadmap.md](docs/roadmap.md)
- 合规硬规则：[docs/compliance.md](docs/compliance.md)（写代码前必读）
- 部署（Neon + GitHub Actions + R2 + Vercel，全部免费档）：[docs/deploy.md](docs/deploy.md)

## 目录

```
packages/core       标题解析、自动入库规则、统计（MAD、经验贝叶斯）、证书去重
packages/adapters   数据源接口、限速、robots 判定、PSA 和 eBay 客户端
apps/worker         采集调度：PSA 证书核验、eBay 扫描（仅展示）、统计刷新
apps/web            搜索页（Vercel）：卡库匹配 + 各平台链接（Brave Search API）
db/migrations       Postgres 迁移（按文件名顺序执行）
db/seed             卡主数据种子（未校对，verified = false）
scripts             migrate / seed / backup
docs                计划清单与合规规则
```

`apps/web` 目前是一个静态页面加一个函数，没有用框架；行情页、提醒等在阶段 1 后半再换成 Next.js。部署见 [docs/deploy.md](docs/deploy.md) 第 5 节。

## worker

每 30 秒检查一次哪些任务到期，按顺序执行，结果写进 `job_state`，重启后按上次运行时间续上。

| 任务 | 间隔 | 做什么 |
| --- | --- | --- |
| `psa-certs` | 10 分钟 | 查还没核验的证书号；标签的 CardNumber 和 Variety 精确对上才归卡，并把非打包商品自动入库 |
| `ebay-sweep` | 15 分钟 | 按上架时间扫描，只写 `ebay_listing`；超过 6 小时的删除 |
| `refresh-stats` | 60 分钟 | 刷新 `sku_stats` |

日配额记在 `api_usage`（UTC 日），进程重启也不会超额。缺少某个 API 的凭证时，对应任务直接跳过。

```bash
pnpm --filter @toreca/worker start              # 常驻
node apps/worker/src/main.ts --once             # 跑一轮就退出（GitHub Actions 定时任务用）
```

## 本地开发

需要 Node 22.18+（直接运行 TypeScript，测试不需要编译）、pnpm、Docker。

```bash
pnpm install
cp .env.example .env
docker compose up -d
export DATABASE_URL=postgres://toreca:toreca@localhost:5432/toreca
pnpm db:migrate
pnpm db:seed
pnpm test
pnpm typecheck
pnpm --filter @toreca/worker test:integration   # 需要 DATABASE_URL，且已 migrate + seed
```

没装 node 依赖时，集成测试也可以用本机 `psql` 跑：`TEST_DB_DRIVER=psql`。

## 设计要点

- 价格的最小单位是 sku：一张卡 × 评级公司 × 分数 × 限定词，例如「LO-6408-S · PSA 10」。
- 自动入库只认两种情况：PSA 证书核验通过；或「卡号精确 + 评级解析成功 + 没有冲突」。其余进人工审核，规则不猜。
- eBay 数据只展示，类型上就和进价格表的 `ListingDraft` 分开，数据库也单独存 `ebay_listing`。
- 成交时间存区间（`sold_at_min` ~ `sold_at_max`），扩展数据的误差没有上限。
- 卡主数据和审核标签无法重建：每晚 `scripts/backup.sh` 备份到 R2，保留 30 天；每月 `scripts/restore-check.sh` 自动做一次恢复演练（见 [docs/deploy.md](docs/deploy.md)）。
