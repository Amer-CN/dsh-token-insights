# 使用统计性能优化：实施结果

状态核对：2026-12-20。原计划已在本地 link 工作树实施；本文件不再是待执行任务单。当前机制以[性能设计](../specs/2026-12-19-usage-stats-performance-design.md)为准，用户刷新语义以 [README](../../../README.md#-使用) 为准。

## 已落地范围

| 任务 | 当前结果 | 源码与回归入口 |
| --- | --- | --- |
| canonical 分类 | 补读和账本合并共用五类决定；历史保留时不再重复补读，winner 切换仍解析并替换，不能相加 | `lib/usage-core.mjs`、`lib/index.mjs`；`canonical-unproven-retain`、`canonical-reuse`、`canonical-force-retain-rank` |
| 打开页面刷新 | mount 与手动刷新都调用 `load(true)`；先显示旧快照和原刷新提示，1.2 秒查询结果；保留单 owner、ABA serial、409 join、卸载清理 | `build/body.js`、生成的 `lib/client.js`；`testMountAlwaysRefreshesAndShowsPreviousSnapshotDuringScan` 及相邻交错回归 |
| 纯 reuse checkpoint | 内部 `hooks.progress(done, total, { reused })` 只推进复用进度，不因此置 dirty；完整提交的两次必要 state 写仍保留 | `lib/index.mjs`；`reuse-checkpoint`、`tests/persistence-recovery.cjs` |
| 合成性能观测 | 同一临时目录测 cold、warm unchanged、changed winner、canonical retain，打印 read/reused/内容字节/耗时并核对贡献 | `tests/scan-stability.cjs performance-benchmark`；耗时只观察，不设速度阈值 |

## 最终裁定与仍须保持的边界

- 曾实施的 mount `load(false)`、等待 5 秒且不显示刷新提示的方案已被用户否定并撤回；不得再用减少检查次数伪装刷新提速，也不得隐藏旧用量。
- 普通 `refresh=1` 只要求立即检查，不等于恢复路径的 `forceRescanAll`。后者仅可在有 provenance、同一来源且 winner 已完整解析的 `reuseExact` 场景校正未提交候选；两类历史保留决定不能被覆盖。
- 纯复用不是零写入：候选账本 → 快照 → final state marker 的发布协议不变。只取消进度造成的额外旧账本 checkpoint。
- 不改统计 schema、来源排序或精度规则；不新增依赖、sidecar、SQLite、projection 或 append-only 假设。
- 不确定来源的历史保留不等于已重新核验其原始日志；缺少来源的数据不能凭更小副本、时间或 Token 大小猜测替换。

## 复验入口

在仓库根执行：`npm test`、`node tests/drilldown-ui.cjs`、`node tests/usage-core.cjs`、`node --test tests/legacy-identity.cjs`、`node tests/canonical-retention.cjs`、`node tests/persistence-recovery.cjs`、`node tests/atomic-write.cjs`。

产物必须先只读检查：`node build/cards/check.cjs`、`node tests/cards-client-sync.cjs`。升级/交付另运行强制安装版 `npm run test:dsh-compat`；配置方法见 [README 构建说明](../../../README.md#-从源码构建)。本机没有 Bash 时，Node 子集不能称为完整 acceptance。

## 交付与历史证据边界

当前工作树仍混有其他未提交工作；包版本、Git tag 与本地源码不是同一个状态。本计划没有创建新版本或证明用户当前页面已重载，不能用快照时间、兼容门禁或旧运行记录代替最新客户端验收。

历史 RED/GREEN、任务报告和评审包保存在本地 `.superpowers/sdd/2026-12-19-usage-stats-performance/`，其中 `before-*` 与旧 mount 报告仅供追溯，不是现役需求。它们没有获准删除，也不作为仓库外接手者必须依赖的文档。
