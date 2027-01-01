# toreca-market

PSA 评级卡行情与上新/降价提醒，先只给自己用。第一版覆盖 Lycee Overture Ver.ネクストン 4.0 和 DBFW エナジーマーカー。

- 推进计划：[二手卡牌行情平台 落地推进计划](https://claude.ai/artifact/4gRGCytZddMYC45eYNSKUK)
- 推进清单：[docs/roadmap.md](docs/roadmap.md)
- 合规硬规则：[docs/compliance.md](docs/compliance.md)（写代码前必读）
- 部署（Neon + GitHub Actions + R2 + Vercel，全部免费档）：[docs/deploy.md](docs/deploy.md)

## 目录

```
packages/core       评级档位、标题解析、自动入库规则、统计（MAD、经验贝叶斯）、证书去重
packages/adapters   数据源接口、限速、robots 判定、PSA、eBay、汇率客户端
packages/search     服务层：认卡、平台搜索、关注、推送、状态检查；网页和以后的 agent 共用
apps/worker         定时任务：PSA 证书核验、统计刷新、汇率
apps/web            网页（Vercel，Next.js 16）：中日英三语，页面静态，数据由浏览器再取
db/migrations       Postgres 迁移（按文件名顺序执行）
db/seed             卡主数据种子（未校对，verified = false）
scripts             migrate / seed / backup
docs                计划清单与合规规则
```

## 网页

```bash
pnpm --filter @toreca/web dev      # http://localhost:3000，需要 DATABASE_URL
pnpm --filter @toreca/web build    # 页面必须显示为 ● 静态，CI 会检查
```

- 页面外壳是静态的，不依赖数据库。不要在 `app/[locale]` 里读 cookie、请求头或数据库，那会让整页变成动态。
- 语言跳转写在 `next.config.ts` 的 redirects，没有用中间件。文字都在 `messages/*.json`，三份的键必须一致，测试会检查。
- 接口统一用 `lib/server/http.ts` 的 `route()`：只接受本站页面发出的请求，错误用 RFC 9457 格式，日志不记搜索词和网址。
- 配色在 `app/globals.css`。镭射条 `.hologram` 只用在「你搜的那个等级」，不要用到别处。
- 部署见 [docs/deploy.md](docs/deploy.md) 第 5 节。

## worker

生产上由 GitHub Actions 每 20 分钟跑一轮（`worker.yml`）；常驻模式每 30 秒检查一次哪些任务到期，按顺序执行，结果写进 `job_state`，重启后按上次运行时间续上。

| 任务 | 间隔 | 做什么 |
| --- | --- | --- |
| `psa-certs` | 10 分钟 | 查还没核验的证书号；SpecID 对上，或标签的 CardNumber 和 Variety 都精确对上才归卡，并把非打包商品自动入库 |
| `refresh-stats` | 60 分钟 | 刷新 `sku_stats` |
| `fx-rate` | 12 小时 | 写欧洲央行参考汇率（美元、人民币兑日元），每个工作日一条 |

日配额记在 `api_usage`（UTC 日），进程重启也不会超额。缺少某个 API 的凭证时，对应任务直接跳过。`SKIP_JOBS=fx-rate` 可以临时跳过某个任务。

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
pnpm --filter @toreca/search test:integration
```

没装 node 依赖时，集成测试也可以用本机 `psql` 跑：`TEST_DB_DRIVER=psql`。

## 设计要点

- 价格的最小单位是 sku：一张卡 × 评级公司 × 档位，例如「LO-6408-S · PSA 10」；裸卡按 A–D 品相分。
- 档位 = 分数 + 限定词（`grade_scale` 表和 `packages/core/src/grading.ts`）。ARS 10+、CGC Pristine 10、BGS Black Label、PSA 9 (OC) 都和普通 10、9 分开；数据库外键不允许写进不存在的档位。
- 标题里只要有评级字样就不会当成裸卡；读不出档位、写着「PSA10 狙い」的，一律转人工。
- 卡的属性分开记：パラレル、加工、签名类型、出处。同一张卡的各版本靠 `base_no` 串起来。
- 自动入库只认两种情况：PSA 证书核验通过；或「卡号精确 + 评级解析成功 + 没有冲突」。其余进人工审核，规则不猜。
- eBay 数据只实时展示，不落库，类型上就和进价格表的 `ListingDraft` 分开。
- 成交时间存区间（`sold_at_min` ~ `sold_at_max`），扩展数据的误差没有上限。
- 卡主数据和审核标签无法重建：每晚 `scripts/backup.sh` 备份到 R2，保留 30 天；每月 `scripts/restore-check.sh` 自动做一次恢复演练（见 [docs/deploy.md](docs/deploy.md)）。
