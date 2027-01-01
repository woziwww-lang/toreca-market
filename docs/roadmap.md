# 推进清单

完整计划见 [二手卡牌行情平台 落地推进计划](https://claude.ai/artifact/4gRGCytZddMYC45eYNSKUK)。14 周：2027-01-04 至 2027-04-11。

2027-01-01 起先做一轮「生产级前端与后端」，把第 3、5–8 周的一部分提前，见 [前端与后端服务计划](https://claude.ai/artifact/BhLxgasrjxnRoAFJScERMB)：

- [x] 1 数据地基：领域模型、评级误判和转卖合并、迁移工作流、依赖锁定（关卡 A）
- [ ] 2 骨架（关卡 B）
- [ ] 3 搜索主流程，替换线上旧页面（关卡 C）
- [ ] 4 行情与验卡
- [ ] 5 提醒与持有
- [ ] 6 打磨（关卡 D）

## 阶段 0 · 准备（第 1 周）

- [ ] 申请 eBay 生产环境 keyset（顺带提交 Marketplace Insights 申请）和 PSA API token
- [ ] 对照官方卡表校对 `db/seed/0001_cards.sql`，补齐约 100 张卡，校对完把 `verified` 改为 true
- [ ] 试用オークファン，核对这几张卡的成交覆盖和价格，决定是否订阅
- [ ] 查遊々亭、駿河屋、カードラッシュ 有没有 PSA リセ 4.0 在售；发合作咨询
- [x] 搭 monorepo、数据库 schema、CI、备份脚本
- [x] 提交 `pnpm-lock.yaml`，CI 改用 `--frozen-lockfile`
- [x] 备份、恢复演练的脚本和定时工作流（`backup.yml`、`restore-check.yml`）
- [x] 开 Neon 项目，填 `DATABASE_URL`，手动跑第一次
- [ ] 开 R2 bucket，填 4 个 R2 secret（见 [deploy.md](deploy.md)）

## 阶段 1 · 自用 MVP（第 2–6 周）

- [ ] 第 2 周：公共层（调度、限速、快照）和 PSA、eBay（仅展示）adapter
  - [x] `@toreca/adapters`：`SourceAdapter` 接口、令牌桶、日配额、robots 判定
  - [x] PSA 证书客户端（字段名待用真实响应校正）
  - [x] eBay Browse 客户端（仅展示类型、6 小时过滤）
  - [x] worker：调度（进程内循环 + `job_state`，暂不用 pg-boss）、PSA 证书任务、eBay 扫描任务、统计刷新
  - [x] 日配额持久化到 `api_usage`，跨重启不超额
  - [ ] R2 原始快照（B 级公开页 adapter 上线时一起做，eBay 不存快照）
  - [x] 部署方式：Neon + GitHub Actions 定时运行 `--once`（改用免费档，替代原计划的 VPS）
- [ ] 第 3 周：手动成交录入和 CSV 导入；遊々亭 与卡店 adapter
- [ ] 第 4 周：只读扩展（先做メルカリ）；规则解析、LLM 抽取和 500 条标注评测集、证书核验、审核队列
  - [x] `@toreca/core`：标题解析、自动入库规则、易混淆用例测试
- [ ] 第 5 周：オークファン 成交回填；price_point 和 sku_stats
- [ ] 第 6 周：搜索、卡片行情页、Web Push 提醒；第一次抽检

## 阶段 2 · 看板（第 7–10 周）

- [ ] 第 7 周：经验贝叶斯参考价，开始记录误差（`estimate_log`）
  - [x] `@toreca/core`：MAD 异常值、组先验拟合、收缩估计
- [ ] 第 8 周：素卡与 PSA10 价差、收藏估值
- [ ] 第 9 周：核对ヤフオク 的ガイドライン，允许的话扩展支持ヤフオク（自用）
- [ ] 第 10 周：视觉读 PSA 标签、匹配重排、易混淆用例回归测试

## 缓冲（第 11–12 周）与阶段 3 · 开放准备（第 13–14 周）

见计划第 11 节。
