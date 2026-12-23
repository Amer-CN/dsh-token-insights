# 历史记录：Muse 自动识别修复与验证

日期：2026-12-13。基于 main `3769630`；该报告的源码/验证边界属于当时的未提交状态，不代表当前工作区或运行版。当前源码、发布与链接状态见外层 [AGENTS.md](../AGENTS.md)。

## 已修复行为

- 独立词 Muse 不区分大小写地识别为 `muse` / `Muse`；覆盖 `muse-large`、`Muse-Preview`、`MUSE2.1`、`provider/muse-2.1:free` 和常见标注。
- `amusement`、`museum`、`muses` 及匿名 `hungerg` 不归入 Muse。已有精确人工映射始终优先，原始逐模型数据不变。
- 多个 Muse 名称合并用量，同日只计一个活跃日；家族同时出现在人工目标列表。不新增正式卡面或升级权限。
- 自动识别前保存于精确模型哈希键的卡级、升级历史合入 Muse，取最高已获等级、历史去重排序；旧记录保留。
- 首次人工归属时，精确模型哈希记录独立于共享 Muse 家族；仅允许迁移的来源合并，避免丢级或带走其他模型共享的进度。曾手动归属过的模型不重复搬级。
- 历史分类不使用新增的 Muse 规则，避免 `muse/step-3` 仅因供应商前缀借用 Muse 等级。

## 验证证据

- 已先观察 Muse 未识别的回归失败，再实现规则。
- 独立只读审查提出三处迁移 Important，分别增加失败回归后修复；没有遗留项，不将修订结果描述成独立复审通过。
- 实际插件目录：`node tests/tier-core.cjs` 27/27、`node tests/model-mapping-core.cjs` 11/11、mapping host、cards host 均 PASS。
- `npm test` PASS；`DSH_COMPAT_REQUIRED=1 npm run test:dsh-compat` PASS，实际执行安装版 0.3.0-rc.1 的 WebServer/Connection 认证 HTTP 集成和 Cordis 路由生命周期测试。
- `DSH_COMPAT_REQUIRED=1 SKIP_BROWSER=1 bash tests/acceptance.sh`：50/50，退出码 0。浏览器套件明确跳过；本次没有前端或卡面代码变动。
- 实际 `lib/tier-core.mjs`、`tests/tier-core.cjs` 与隔离验证版本 SHA-256 一致；web/desktop junction 仍指向现役仓库根目录，无依赖安装。

## 运行边界

源码同步不等于运行中宿主已经更新。这段记录的是 2026-12-13 未重启时的边界，不能推断今天的加载状态；现有手动映射优先于自动识别。

详细设计、计划、测试日志保留在本任务隔离工作树 `.agents/worktrees/muse-family-rule/`。本次代码仅涉及 `lib/tier-core.mjs` 和 `tests/tier-core.cjs`，用户原有 scratch 文件保留。
