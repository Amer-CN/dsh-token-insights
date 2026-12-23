# 使用统计性能优化设计

设计日期：2026-12-19；现行要求核对：2026-12-20。实施状态见[实施结果](../plans/2026-12-19-usage-stats-performance.md)。

## 意图

统计插件必须同时满足两个目标：页面打开和无变化刷新足够快；Token 统计仍以 durable 会话日志为准，不能用估算或低水位缓存替代真实账本。

2026-12-19 的问题调查发现：旧账本缺少 `sourcePath/canonicalSource` 时，worker 后的 canonical 补读会读取最终被历史保留规则丢弃的候选，造成重复 I/O。当时记录的规模、117 秒和约 2.31GB 不是当前持续性能承诺，也不能与另一轮不同输入的 5.4 秒快照直接组成“20 倍”端到端对照；可复现的现役指标以合成 benchmark 为准。

## 目标

- 每次打开统计页都触发一次增量 freshness scan；有完整快照时先显示旧快照并通过既有右下角提示明确显示“正在刷新”，扫描完成后更新为最新 generation。优化必须更快完成这次核对，不得通过跳过核对或隐藏刷新状态来伪装性能收益。
- canonical 选择和补读使用同一个安全分类，消除最终一定被保留历史贡献的无效补读。
- 纯复用进度不触发额外中间 state checkpoint；完整成功提交仍保留两次必要 state 写，失败/超时维持原有保护。
- 保持当前精度规则：fork 继承切点、V0/V1 seed/chunk、retry/attempt、compaction summary、exact `totalTokens`、cache unknown、坏行/IO fail-closed、canonical 防降级和快照 generation 不变。

## 非目标

- 本阶段不实现 zstd 尾部 sidecar、SQLite 替换、DSH projection 冷回填或 append-only 假设。
- 不通过降低扫描范围、忽略日志、接受 partial 结果为完整结果来换速度。
- 不改变手动“刷新”语义：用户明确刷新仍触发完整一致性扫描。
- 不改状态文件 schema，不新增第三份持久真源。

## 方案比较

### A：保守 canonical + 每次挂载 freshness scan（选定）

将 canonical 选择分类和 `applyScanResults` 的历史保留判定共享：

- `retainUnprovenHistorical`：没有 provenance，且 retained 版本不低于 winner；保留历史，不再补读将被丢弃的候选，不伪造来源。
- `retainHistoricalWinner`：原来源消失，其 rank 仍领先，或旧 mtime 精度不足以安全区分；保留历史。
- `reuseExact`：winner 来源证据和 revision 匹配，复用贡献；不完整账本恢复时，同来源、已解析 winner 可重新替换候选。
- `materializeWinner`：当前 winner 没有解析结果且不能安全复用；补读后合并。
- `replaceFromParsedWinner`：winner 已在本轮解析，按其完整贡献替换而不相加。

排序保持版本降序、大小降序、精确 mtimeMs 降序、路径升序；不得按用量大小选 winner。优化仅消除注定无效的补读，冷首扫和真正变更文件仍需完整解析。

### B：provenance sidecar / 帧索引

为每个源保存 parser revision、canonical rank、压缩帧位置、贡献和解析上下文，追加时尝试只处理新增帧。

优点：长期可降低大文件追加成本。缺点：同长度重写、截断、zstd 帧损坏、fork marker、V0/V1 migration、retry/compaction 上下文都要求完整回退；首次建立 sidecar 仍需全读，复杂度和准确性风险显著高于本阶段收益。

### C：后台分层与 projection

首屏只读最新完整快照，后台逐步重扫；长期注册自有 projection/cache。

优点：改善首显感知。缺点：不缩短首次全量工作；projection 需要处理 stale、cold refold、历史迁移、按模型/日期/小时和 exact-total 语义，不能替代当前 parser。

## 设计细节

### 1. 扫描策略

- 页面 mount/手动 force、旧快照提示、TTL 和失败披露以 [README 使用说明](../../../README.md#-使用) 为单一用户契约；每次打开都检查，不能退回 mount `load(false)`。
- detail 409 recovery 优先 join 正在运行的 force，否则 `load(false)`；非 force 的 `refreshing` 使用 5 秒查询，pending/force 使用 1.2 秒。这不是持续自动扫描定时器。
- 所有路径保留 request sequence、generation、单调 load serial 与单一 owner；迟到响应、连续 force、卸载和 409 交错不得覆盖新结果或遗留 timer。
- `applyScanResults` 与 canonical materialize pass 共用一个纯分类函数，禁止“补读后再被 apply 的 keepHistorical 分支丢掉”。
- 对 `retainUnprovenHistorical` 只跳过无效补读，不删除旧贡献、不把低 rank 副本提升为 canonical、不伪造 provenance。
- 对已知来源 revision 变化、格式版本升级、实际 canonical rank 变化，仍完整读源并更新贡献。

### 2. checkpoint

- 内部 `hooks.progress(done, total, { reused })` 的复用分支不因推进进度置 dirty；读取分支保留原路径。
- 仅取消无变化进度引起的额外中间 stringify/write；candidate state → snapshot → final state marker 顺序及两次必要账本写不变。

### 3. 验收指标

- 合成 no-provenance retain 场景：第二次热刷新 `read=0`，总量和 generation 口径符合现有契约。
- canonical 切换、同 ID 多副本、同毫秒同长度重写：winner、总量和明细与全量 oracle 一致。
- panel mount 每次都触发 force freshness scan，先显示旧快照/刷新提示再更新；手动刷新仍可再次强制。未变化热扫描必须 `read=0`，而不是跳过 freshness scan。
- 冷扫、变更文件、坏行、stat/cache EACCES、timeout、snapshot/state 写故障、restart recovery 全保持精度回归通过。
- 合成 `performance-benchmark` 输出 cold/warm/changed/retain 的 read/reused、内容读取字节、wall time 和正确总量；不设毫秒门槛。真实 profile 复测需要单独授权，并区分扫描时间与从打开页面到最新结果可见的端到端时间。

## 约束

- Node >=20；交付使用运行安装锚点做强制兼容门禁，2026-12-20 核对版本为 DSH `0.3.0-rc.4`。
- 不安装新依赖、不改变 profile、不操作真实账本；测试使用临时目录和合成 fixture。
- 修改 `build/body.js` 后必须重新 assemble 并同步 `lib/client.js`。
