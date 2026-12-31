# toreca-market

PSA 评级卡行情与上新/降价提醒，先只给自己用。第一版覆盖 Lycee Overture Ver.ネクストン 4.0 和 DBFW エナジーマーカー。

- 推进计划：[二手卡牌行情平台 落地推进计划](https://claude.ai/artifact/4gRGCytZddMYC45eYNSKUK)
- 推进清单：[docs/roadmap.md](docs/roadmap.md)
- 合规硬规则：[docs/compliance.md](docs/compliance.md)（写代码前必读）

## 目录

```
packages/core       标题解析、自动入库规则、统计（MAD、经验贝叶斯）、证书去重
packages/adapters   数据源接口、限速、robots 判定、PSA 和 eBay 客户端
db/migrations       Postgres 迁移（按文件名顺序执行）
db/seed             卡主数据种子（未校对，verified = false）
scripts             migrate / seed / backup
docs                计划清单与合规规则
```

`apps/web`（Next.js PWA）和 `apps/worker`（采集调度）在阶段 1 加入。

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
```

## 设计要点

- 价格的最小单位是 sku：一张卡 × 评级公司 × 分数 × 限定词，例如「LO-6408-S · PSA 10」。
- 自动入库只认两种情况：PSA 证书核验通过；或「卡号精确 + 评级解析成功 + 没有冲突」。其余进人工审核，规则不猜。
- eBay 数据只展示，类型上就和进价格表的 `ListingDraft` 分开，数据库也单独存 `ebay_listing`。
- 成交时间存区间（`sold_at_min` ~ `sold_at_max`），扩展数据的误差没有上限。
- 卡主数据和审核标签无法重建：每晚 `scripts/backup.sh` 备份到 R2，保留 30 天，每月做一次恢复演练。

## 恢复演练

```bash
aws s3 cp s3://$R2_BUCKET/backups/<文件名> - --endpoint-url $R2_ENDPOINT | gunzip | psql "$RESTORE_DATABASE_URL"
psql "$RESTORE_DATABASE_URL" -c "select count(*) from card" -c "select count(*) from review_label"
```
