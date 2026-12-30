<p align="center"><img src="https://capsule-render.vercel.app/api?type=waving&color=0:1D5FD0,100:0E7C86&height=170&section=header&text=dsh-token-insights&fontSize=56&fontColor=ffffff&animation=fadeIn" width="100%"></p>

<div align="center">

#### DeepSeek Harness（DSH）插件：本地 Token 用量洞察工作台

**覆盖：全历史会话扫描 × 用量趋势 × 模型仪表盘 × 活跃热力图 × 模型→项目→会话下钻 × 深浅双主题**

[![Typing SVG](https://readme-typing-svg.demolab.com?font=Fira+Code&size=19&pause=1200&color=1D5FD0&center=true&vCenter=true&width=620&lines=%E5%85%A8%E5%8E%86%E5%8F%B2%E4%BC%9A%E8%AF%9D%E6%9C%AC%E5%9C%B0%E6%89%AB%E6%8F%8F%EF%BC%8C%E4%B8%80%E7%9C%BC%E7%9C%8B%E6%87%82%20Token%20%E8%8A%B1%E5%9C%A8%E5%93%AA;%E7%94%A8%E9%87%8F%E8%B6%8B%E5%8A%BF%20%C3%97%20%E6%A8%A1%E5%9E%8B%E4%BB%AA%E8%A1%A8%E7%9B%98%20%C3%97%20%E6%B4%BB%E8%B7%83%E7%83%AD%E5%8A%9B%E5%9B%BE;%E7%BA%AF%E6%9C%AC%E5%9C%B0%E7%BB%9F%E8%AE%A1%20%C2%B7%20%E4%B8%8D%E4%B8%8A%E4%BC%A0%20%C2%B7%20%E9%9B%B6%E5%9B%BE%E8%A1%A8%E5%BA%93%E4%BE%9D%E8%B5%96)](https://git.io/typing-svg)

[![Version](https://img.shields.io/badge/Version-v0.4.7-1D5FD0?style=for-the-badge)](#-版本历史)
[![DSH Plugin](https://img.shields.io/badge/DSH-Plugin-0E7C86?style=for-the-badge)](#-安装)
[![图表](https://img.shields.io/badge/图表-手写SVG-F59E0B?style=for-the-badge)](#-设计与实现)
[![License](https://img.shields.io/badge/License-MIT-10B981?style=for-the-badge)](#-许可与致谢)

</div>

---

一个装进 DSH **左侧栏**的「Token 记账本」。扫描 `~/.dsh` 下的全历史会话，把每一枚 token 按天、按小时、按模型算清楚：今天写了多少、哪个模型最费、哪天是巅峰。**纯本地扫描、本地聚合、本地渲染**——数据不出本机（只有更新检查会向 GitHub 查一次版本号）。

> ⚠️ 非官方社区插件，与 DeepSeek / ZCode 无关联。统计数据与设置保存在当前 DSH profile；仅更新检查会请求 GitHub 版本信息。

## 📸 界面预览

| ☀️ 浅色主题 | 🌙 深色主题 |
|:---:|:---:|
| <img src="assets/usage-stats.png" width="400" alt="浅色主题"> | <img src="assets/usage-stats2.png" width="400" alt="深色主题"> |

> 截图为 0.3.0 的工作台整页（1280 宽，演示数据）；模型 → 项目 → 会话下钻、页脚版本号与更新条都在其中。

## ✨ 功能特性

| 模块 | 说明 |
|------|------|
| 🧭 **左侧栏入口** | 左侧栏点「用量洞察」打开整页，图标右上角的小圆点表示有新版本 |
| 📅 **时间范围** | 今天 / 昨天 / 近 7 天 / 近 30 天 / 本月 / 上月 / 全部 / 自定义区间（起止自动校验防倒序）；默认「今天」，选择后记住，下次打开继续沿用 |
| 🔥 **活跃分布** | 日历点阵热力图：一格一天，点面积 = 当日 Token（sqrt 换算）；每日 / 每周 / 累计三档分桶；峰值日虚线圈标注 |
| 📈 **用量趋势** | 按模型堆叠柱状图；柱高为当期合计、仅标峰值，悬停查看分项，图例可点击显隐 |
| 🍩 **用量分布** | 右上角切换「模型」「项目」。两种视图均用刻度环和横向占比条展示所选日期的用量，点「其他」可展开剩余分组 |
| 🔎 **消耗最高的会话** | 默认按所选日期的会话总用量降序。点模型查看项目明细，点项目查看模型明细，再选一行就在同一块榜单看到交集会话。支持搜索、分页、复制会话 ID 和展开四桶用量 |
| 🧮 **顶部指标** | 累计 Token / 单日峰值 / 最长会话时长 / 当前连续天数 / 最长连续天数 |
| 🔄 **版本与更新** | 页脚显示当前版本；有新版本时给出「vX.Y.Z 可用」和一句可复制的更新指令（丢给 DSH 里的 AI 就能升），不联网打扰、失败静默 |
| ♿ **无障碍与体验** | WCAG AA 对比度（明暗双主题逐项核算）、`prefers-reduced-motion` 降级、透明命中层让小点也轻松悬停、深浅主题跟随 DSH |

## 📦 安装

前置：已安装 DSH 插件命令（及其要求的 `pnpm`）。

从 GitHub 安装用量洞察（v0.4.7）：

```bash
dsh plugin --profile web add github:Amer-CN/dsh-token-insights
```

也可从 DSH「发现」市场安装。当前个人集合索引按版本固定到对应的 Git 提交。npm 渠道请先用 `npm view dsh-token-insights version --registry=https://registry.npmjs.org/` 核对可用版本。

要求 DSH `>= 0.2.1-rc.1`，实测范围见[兼容性](#-兼容性)。旧包 `zcode-usage-stats` 与新包共用统计数据和 API，同一 profile 只启用其中一个包。

安装后重启 DSH 进程，点击**左侧栏 → 用量洞察** 即可打开。

### 通过插件市场「发现」安装（可选）

DSH「发现」市场是实验性功能，默认不启用。要浏览 Amer-CN 的全部公开 DSH 插件，只需添加个人集合索引：

1. 启用 DSH 的实验性插件市场（若你的版本提供「发现」标签页）
2. 插件 → **发现** → **添加索引源**
3. 填入：

```text
https://raw.githubusercontent.com/Amer-CN/dsh-plugins/main/plugin-market.json
```

4. 搜索 `dsh-token-insights` 或其他插件并安装

本仓库仍保留旧 `plugin-market.json` 兼容文件，但只列用量洞察；其中已移除断线重试条目。旧入口不再是个人插件集合的推荐地址。

> 如果没有「发现」标签页，可使用上面的 GitHub 源安装。旧 `zcode-usage-stats` 包仍保留在 npm/GitHub 为既有安装提供兼容迁移提示，但不作为新 Discover 条目展示。

## 🚀 使用

- 左侧栏点「用量洞察」打开整页，再点会话就回到对话。
- 「卡册」按模型家族累计实际用量，已接入 DeepSeek、Claude、GPT、Kimi 与 Gemini 五级卡面。Claude Opus、Sonnet、Haiku 共用一张「大小姐」，Kimi 与 Moonshot 共用一张「Kimi娘」；满足门槛后可手动逐级从 N 升到 UR，已获得的卡面可在历史查看器中回看。成品卡靠近视口时才加载交互，成长进度与模型归属控件首次展开时才创建，减少打开卡册时的首屏工作。没有该家族的用量时不会凭空发卡。**卡册仍是阶段功能：部分卡面尚未完成，复杂卡面在较弱设备上的流畅度仍会受设备性能影响；统计页不以卡册完工作为更新前提。** GitHub 发布不等于运行中的宿主已升级，安装后仍须重启并重新加载客户端。
- 在「成长进度」查看每个家族的活跃天数和等效天数。两项都达标后即可手动升级。R 需要 6 个活跃日和 4 个等效日，SR 需要 13 和 12 天，SSR 需要 35 和 40 天，UR 需要 80 和 135 天。
- 「卡册 → 模型归属」使用[本地模型品牌目录](docs/model-vendor-catalog.md)自动识别 MiniMax、Agnes、蚂蚁百灵 Ling 等系列，兼容中转前后缀、中文标签和连写型号。匿名模型可以单独指定。切到「全部模型」可查看自动识别结果或手动纠正，已有的手动选择优先。
- 顶部切换时间范围；默认选中**「今天」**，之后的选择会保存在本地，关闭再打开仍沿用上次范围（自定义区间也会恢复起止日期）；存储不可用或内容无效时安全回退到今天。**「全部」**显示自使用以来的所有数据。
- 更名兼容期内，新旧包都会双写日期范围和卡册排序的旧/新 localStorage 键；有效旧值优先，新值只在旧值缺失或无效时回退。账本、卡册等级与历史沿用原 profile 协议。迁移时只启用一个包，不会自动安装替代包。
- 趋势图悬停查看各模型分项，点击图例显隐对应模型。
- 「用量分布」默认显示模型。下方「消耗最高的会话」按日期范围内每个会话的全部模型用量合计排名，初始显示前 5 条，每次加载更多追加 5 条。
- 点一个模型，榜单原位显示使用它的项目。切到「项目」再点一个项目，榜单原位显示该项目使用的精确模型。项目行包含文件夹名和完整路径，同名目录可以区分。缺少 `cwd` 的会话归入「工作目录不可用」。
- 从任一方向再选一行，都能看到同一组会话和所选模型的用量，每页 50 条。「查看明细」展开输入、输出、缓存读、缓存写和缓存命中率。会话优先显示 DSH 标题，缺失时依次回退到标签、稳定 ID 和「未知会话」。有稳定 ID 时可点名称复制。
- 「返回」逐级回到上一层。「清除筛选」、切换维度或更改日期范围会回到总榜。刷新发布新快照后，当前榜单从新快照第一页读取。
- 每次打开面板都会发起一次增量刷新：先显示上次完整快照，并在右下角提示「正在获取最新统计数据… / 当前显示上次结果」，每 1.2 秒查询扫描结果；未变化的会话文件按 revision 复用，变化或需要重新核验的来源才重新解析。成功发布后更新快照并移除提示；失败时保留已有贡献并披露 `partial` / 警告，不把失败说成已获最新完整数据。手动点击顶部**「刷新」**使用同一流程；首次安装尚无结果时显示骨架与扫描进度。页面保持打开且本轮结束后，不持续定时扫描。
- 页脚显示当前版本（如 `v0.4.7`）。仓库打了新 tag 之后，侧栏图标会出现小圆点、页脚出现「vX.Y.Z 可用」：
  **「复制更新指令」**复制出一句话（「我的 DSH 里装了 dsh-token-insights 插件，帮我把它更新到 vX.Y.Z…」），
  贴给 DSH 里的 AI 让它帮你升即可。本插件不做一键更新。

## ⚙️ 工作原理

```
~/.dsh/sessions 会话日志（session[.vN].jsonl[.zstd]）
        │
        ▼  直接读取；多帧 zstd 逐帧解压
按稳定会话 ID 记账本（v4 state；fork 子会话剔除继承前缀）──► 不可变发布快照（usage-stats-snapshot.json + generation）
         │                      └─ 每次打开均检查来源；按文件 size + 精确 mtimeMs + parser revision 复用未变化贡献，变化来源才重读；
        │                         归档 / 移动 / 删除都不扣已记下的贡献
        ▼
GET /api/usage-stats（过宿主信任栅栏：Host/Origin + cookie）
GET /api/usage-stats/insights · /detail · /detail/sessions ──► 同代快照的分布、排行与明细，代次不符回 409
         │                      └─ 会话页附带 titles：安全读取 DSH 会话标题，缺失时交由前端回退
GET /api/usage-stats/version ──► dsh-token-insights-v* tags（6 小时缓存；离线/限流静默失败）
        │
        ▼
左侧栏整页前端：手写 SVG 按实测容器宽度 1:1 出图
```

## 🎨 设计与实现

| 设计点 | 说明 |
|--------|------|
| **图表** | 手写 SVG（日历点阵 / 按模型堆叠柱 / 刻度环），零运行时图表库依赖 |
| **配色** | 自研双轨色板：类目色 6 个跨色相承载模型身份，序数色单色相明度阶承载用量大小；两套主题均满足 WCAG AA，类目色两两色距核算保证一眼可分 |
| **排版** | 全历史总览与日期分析分开；趋势与模型用量上下堆叠，模型用量内部在中宽屏并排展示刻度环和清单；图表按 ResizeObserver 实测容器宽度 1:1 出图 |
| **命中区** | 视觉元素不绑事件：热力图逐格透明矩形、刻度环整圈扇形 path，悬停不闪烁 |
| **服务端** | 目录发现与 stat 检查后，以 size、精确 mtimeMs 和解析口径版本决定复用或重读；zstd 逐帧解压。账本按稳定会话 ID 保留贡献，summary/detail 读取同一个发布代次。页面打开与手动刷新都触发 freshness scan；另外只有普通 summary 请求到达且快照/尝试超过 60 秒时才自动启动扫描，TTL 本身不是定时器 |
| **安全** | 统计、卡册与素材路由显式 `auth: required`，当前 DSH 在 handler 前检查 Host/Origin 和凭据，插件只接受已准入且未撤销的 owner Peer；较早宿主无 Peer 时才使用 `connection.requestRejection` 兼容栅栏，缺少认证能力仍拒绝 |

### 合成性能基线

`node tests/scan-stability.cjs` 使用临时目录与合成会话，以 read / reused / state write 次数而非耗时阈值验收：无可靠来源证明的保留历史分支为 read=0、reused=1；两个来源修订未变的纯复用刷新为 read=0、reused=2，state write 增量为 2（快照提交所需的状态标记），不再增加纯复用的中间 checkpoint。高版本来源删除后，低版本残留不能降级替换已保留历史；canonical winner 改变仍须重解析。

可单独运行 `node tests/scan-stability.cjs performance-benchmark`：同一个 mkdtemp 合成目录依次测量 cold、warm unchanged、changed winner、canonical retain，经生产统计路由输出四行 JSON，含 read / reused / failed、fs wrapper 实际读取的会话内容字节、elapsedMs、grandTotal 与 winnerTotal。断言 warm 与 retain 的 read/字节均为 0、changed 只读变动的 winner，并校验总量；耗时仅观测，不设速度门槛。该 case 同时纳入完整 scan-stability 回归。

这些计数不等于扫描整体没有成本：目录发现与 stat 仍然存在，完整刷新仍包含全量账本 / 快照序列化和必要落盘。不据此宣称冷扫描变成 O(delta)，也不把历史 retained 总量的差异当作性能收益；真实数据耗时需另行授权、单独测量。

## 🔢 数据口径

| 指标 | 口径 |
|------|------|
| Token 用量 | 以每个会话自有的 provider usage 计：最终 `assistant/message` 优先用顶层 `usage`，缺失时回退同一 message 的最后一个 stream usage；无 surface message 的失败 / 重试 `assistant/attempt` 和成功的 `compaction/summary.usage` 各自计入一次。fork / subagent 只计继承切点之后的用量，历史 V0/V1 会话按 `seedLength` 与 Assistant chunk 结算边界解析。`totalTokens` 存在且不小于已知四桶之和时，差额单列为「总量校正」；若 total 小于已知桶则保留四桶和并标记核验冲突，不用不一致字段压低总量。缺报的 cacheRead/cacheWrite 不伪装成 0，缓存命中显示未知（—） |
| Token 显示 | 全界面统一紧凑格式：0 或无效值显示 `0`，0 到 1 之间的正数显示 `<1`，小于 1 万的数量四舍五入并加千分位；达到 1 万后按 `万` / `亿` / `万亿` 显示，保留至多两位小数并去掉尾零，进位时自动升级单位（如 `99,999,950` → `1亿`）。普通文案、图表刻度与峰值标注、tooltip、`title`、模型 / 项目 / 会话行及展开的用量桶/总量校正明细都使用同一格式；只改变展示，不改变计算、排序或下钻口径 |
| Turns | 有 step 的 turn 以 `step/end` 计数；无 step 的拒绝/空/提前取消 turn 以 `turn/end` 补计。fork 子会话的继承边界合成 closer 不当作子会话自有 turn |
| 模型归属 | 优先取消息自身 `message.source.model`（逐条准确），回退事件 `data.model` / `request/context` 当前模型，再回退 `other` |
| 活跃日 | 当天有 ≥1 条 usage 事件；连续天数按活跃日相邻日推算 |
| 辅助调用边界 | 仅统计持久化会话事件中携带 provider usage 的调用（含成功压缩摘要）；title/search 等未在 durable 日志保存 usage 的辅助 provider 请求不可精确回算，不按 prompt 长度估算或冒充计费数 |
| 下钻用量 | 精确模型 + 已选窗口的现有本地日期键（闭区间）。保留 input + output + cacheRead + cacheWrite 原桶，并单列 exact-total 校正及 cache unknown / total conflict 标记；与顶部同一套事件日期口径，不按会话创建日、项目路径或额外重算的时区边界 |
| 缓存命中率 | cacheRead ÷（input + cacheRead + cacheWrite），显示两位小数百分比；若 provider 未报告 cacheRead/cacheWrite 或分母为 0，显示「—」（未知），不误报为 0% |
| 项目归属 | 会话头记录的 `cwd`：文件夹名做标签、完整路径做副行；同名的不同完整路径不合并，分隔符 / 末尾分隔符归一化后相同的路径才算同一项目（Windows 上大小写不同的等价路径也合并；POSIX 保留大小写）；缺 `cwd` 进「工作目录不可用」组；会话数只数窗口内有该模型用量的会话 |
| 会话身份 | 每个稳定会话 ID 只记一份贡献：同一 ID 的移动 / 复制残留文件选取一个来源；父子 / fork 会话仍各自计入，但 fork 子会话只计继承切点之后的自有事件，不重复计算父会话历史。缺少 ID 的历史记录按原路径独立保留，创建时间只作元数据；无法可靠去重时显示可能重复保留的说明 |
| 会话标题 | 会话页从宿主 `storages/session_projcache/sessions` 安全读取 `rows.title.val`，空白时回退 `rows.titleInput.val.first.text`；仍缺失时前端依次回退旧标签 / 稳定会话 ID / 「未知会话」。标题只用于显示与复制提示，不改变用量、排序或会话身份 |
| 归属不可用 | 旧汇总缓存里的历史量单列为「归属不可用（仅历史汇总）」，计入总量。项目维度可查看这部分用量的模型构成，会话数留空，会话层显示说明 |

### 🗃️ 保留与迁移

- 账本按稳定会话 ID 记账：源文件**归档、移动、永久删除**都保留已记贡献；高版本权威来源被删除后，低版本残留副本不会在后续刷新替换该历史。同一路径实际修订仍按新内容更新，允许合法下调，不按每桶最大值合并。本版没有自动过期，也没有「清空历史」按钮。
- 落盘文件都在当前 profile 的缓存目录：`usage-stats-state.json`（账本 v4）与 `usage-stats-snapshot.json`（发布快照 schema 1）；旧 `usage-stats-cache.json` 只读，仅作一次性迁移输入。
- 解析口径升级会改变 source revision，下一轮扫描会重新解析受影响的可见源；但来源不明或原 canonical 已消失的历史保留记录不能据此保证已重新核验，仍遵守保守历史保留规则。
- 候选账本原子写入成功后才写全量快照，全量快照原子写入成功才发布。两份文件通过 `ledgerGeneration`、`snapshotGeneration`、`ledgerComplete` 表达提交关系，快照区分 `full` 和 `legacy-only`；中途失败继续显示上次发布结果，并披露失败。
- 两个有效的旧格式文件若实际贡献冲突且无法证明关系，插件保留原件，显示旧快照并暂停自动覆盖和卡册升级；强制刷新不会解除保护。先备份并明确选择权威来源，按[恢复维护步骤](docs/stability-completion-verification.md#旧格式冲突的人工处理)处理，不能按时间或总量大小猜测。
- 升级后首次扫描会重读旧会话补上 `id` / `cwd`；只有汇总的量进 legacy 残差，仍计入顶部总量并显式披露，但拿不到小时 / 会话明细。
- 缺少稳定 ID 的历史不会仅凭相同创建时间折叠，无法确认重复时保留原贡献，`id` / `cwd` 保持未知。同一路径后来读到稳定 ID 时再替换路径身份，避免重复记账。此规则不自动重跑已完成的旧迁移，也不能找回此前已丢失且没有来源的明细。
- 如果会话日志和所有持久化统计都已被删除，那部分旧明细无法重建——只如实说明「无法重建」，不编造会话 ID、工作目录或标题。

## 🤝 兼容性

- 清单声明 DSH `>= 0.2.1-rc.1`；静态兼容矩阵列出 `0.2.1-rc.3`、`0.2.2-rc.1`、`0.2.2-rc.3`、`0.2.2-rc.4`、`0.2.2-rc.5`。2026-12-24 安装版门禁在 DSH `0.4.0-alpha.1` 通过；不代表所有声明版本逐项重测，也不证明当前浏览器已加载本地最新客户端。
- 0.2.0 起入口改为左侧栏：注册 `sidebar.panellist`（`id = dsh-usage-stats`，图标 + 名称）与同名 `main` 整页 key；旧版没有这两个座位时回调不执行，静默不出现，不影响 DSH 启动。
- 更新检查读新仓库 `Amer-CN/dsh-token-insights` 的 GitHub tags，只认 `dsh-token-insights-v<semver>` 稳定 tag（`-rc.x` 不上报）；旧 bridge 仍认 `v<semver>`，两条更新缓存按包身份隔离。新包 6 小时缓存、失败 30 分钟后重试；离线环境下只是不显示更新条。
- `locale/*.json`（`meta.title` / `meta.description`）与 `icon.svg` 供插件列表与市场读取展示信息，不需要激活插件。
- 依赖宿主提供的 `webServer`、`connection` 服务；会话数据直接读 `$DSH_HOME/sessions`（默认 `~/.dsh/sessions`）。
- 扫描用 `worker_threads` 并发（默认 CPU−1、封顶 4）：`USAGE_STATS_WORKERS=<n>` 改线程数，`USAGE_STATS_NO_WORKERS=1` 退回主线程。线程起不来会自动回退，不影响出数。
  > 冷扫和变更文件仍需完整解压、解析；耗时取决于日志规模和运行环境，不把早期某个运行时的测量外推为当前版本的固定瓶颈。
- 会话日志支持 v0–v4 与 zstd / 明文；同一会话目录迁移残留的 v3+v4 会按版本去重，不会重复计数。
- 不再依赖旧版客户端包 `@deepseek-ai/dsh-client-runtime` / `dsh-client-ui-slots`。

## 🗂️ 仓库结构

<details>
<summary><b>目录树</b>（点击展开）</summary>

```
dsh-token-insights/
├── package.json          # 插件清单（dsh 客户端注入声明）
├── cordis.patch.yml      # DSH 补丁声明
├── plugin-market.json    # DSH「发现」市场索引（format 1）
├── icon.svg              # 插件图标（插件列表 / 市场展示）
├── locale/
│   ├── en.json           # 展示元数据：meta.title / meta.description
│   └── zh.json
├── LICENSE               # MIT
├── README.md             # 本文件
├── assets/
│   ├── usage-stats.png   # 浅色主题截图
│   └── usage-stats2.png  # 深色主题截图
├── build/
│   ├── body.js           # 前端真源：界面 + 手写 SVG 图表
│   ├── panel.css         # 前端真源：样式与配色变量
│   └── assemble.cjs      # 合成脚本：body.js + panel.css → client.new.js
├── tests/
│   ├── acceptance.sh     # 合成验收及可用安装版兼容门禁（数量以输出为准）
│   ├── token-format.cjs  # 紧凑 Token 格式边界与显示调用点审计
│   ├── session-title-core.cjs # 宿主标题提取 / 回退 / 安全路径 / 去重 / 容错
│   ├── harness.cjs       # 渲染挂具：按窗口宽度渲染出预览 HTML（默认合成数据）
│   ├── client-harness.cjs # 下钻交互挂具：合成 fixtures + 假 fetch（不读真实数据）
│   ├── assert.cjs        # 几何断言：三张图的尺寸/可读性（320→1280 五档）
│   ├── contrast.cjs      # WCAG 对比度核算（明暗两套）
│   ├── preset-conformance.cjs  # custom 色板合规校验
│   ├── slots.cjs         # 侧栏入口 / main 整页 / 不再占用设置页 的构建产物契约
│   ├── version-core.cjs  # 版本比较、取最高 tag、缓存新鲜度、更新指令
│   ├── usage-core.cjs    # 纯函数口径：id/cwd 解析、项目归一化、闭区间、同 id 选源、迁移与分页
│   ├── scan-core.cjs     # 解析器回归：fork / V0·V1 / retry / compaction / exact total / turn 边界
│   ├── ledger-revision.cjs # 解析口径升级会重读旧账本，修复已落盘的重复贡献
│   ├── scan-stability.cjs # 增量 canonical / legacy残差 / IO失败 / 同毫秒改写故障矩阵
│   ├── drilldown-ui.cjs  # 下钻交互：精确模型 / 搜索 / 四桶 / 分页 / 快照换代
│   ├── layout.cjs        # 预览与断言共用的宽度换算（页面 padding / max-width）
│   ├── host-scan.cjs     # 宿主侧回归：多帧 zstd / 增量 / 去重 / 保留 / 快照 / 版本路由
│   └── preview-*.html    # 渲染产物（gitignore）
└── lib/
    ├── index.mjs         # 宿主侧：读取会话日志 + 账本 + 发布快照 + API + 版本路由
    ├── session-title-core.mjs # 安全读取 DSH 会话标题（标题 / 首条消息回退）
    ├── scan-core.mjs     # 解析器：多帧 zstd / 事件归组 / id·cwd 元数据
    ├── usage-core.mjs    # 纯函数口径：项目归一化、窗口用量、会话分页、v3→v4 迁移
    ├── version-core.mjs  # 版本比较与更新判定（纯函数，宿主与测试共用）
    └── client.js         # 前端合成产物（勿直接编辑，见「从源码构建」）
```

</details>

## 🛠️ 从源码构建

`lib/client.js` 是合成产物，**请勿直接编辑**。前端真源在 `build/`：

```bash
# 1. 编辑 build/body.js（界面 + 图表）与 build/panel.css（样式 + 配色变量）
# 2. 合成
node build/assemble.cjs

# 3. 用合成结果覆盖部署文件
cp build/client.new.js lib/client.js

# 4. Token 显示格式：边界值、单位进位与调用点审计
node tests/token-format.cjs

# 5. 合成验收；配置本地 React/浏览器后还会运行对应真实浏览器套件
bash tests/acceptance.sh

# 6. 纯函数口径：解析 / 账本 / 迁移 / 分页
node tests/usage-core.cjs

# 7. 下钻交互：模型 → 项目 → 会话
node tests/drilldown-ui.cjs

# 8. 宿主侧回归（Node 24 / Electron 运行时均可）
node tests/host-scan.cjs

# 9. DSH 升级/交付检查：强制实际安装版认证和路由生命周期测试
# 从 DSH 启动的 shell 已提供 DSH_NODE_EXECUTABLE / DSH_INSTALL_DIR
DSH_COMPAT_REQUIRED=1 npm run test:dsh-compat

# 10. 品牌、市场索引、release tag 与npm桥接合同
npm run test:rename

# 11. 新旧包本地往返；需同目录存在旧bridge worktree，或将 DSH_BRIDGE_TEST_HARNESS 设为旧包 tests/client-harness.cjs 的绝对路径
npm run test:rename:integration
```

验收脚本会按窗口宽度（320 / 410 / 620 / 900 / 1280）渲染预览 HTML（`tests/preview-*.html`），检查几何、WCAG 对比度、色板、侧栏与更新契约，并运行用量口径、下钻交互、标题、Token 格式、历史身份、持久化恢复及卡册生命周期回归。复制回归覆盖界面提交后、被动 effect 前的成功和失败；卡册回归覆盖材质迟到、销毁、触摸兼容点击与动画收尾。
认证兼容、扫描稳定性和路由生命周期回归也接入验收。`dsh-compat-gate.cjs` 会根据当前 DSH 的两项运行时变量，使用该安装的 WebServer/Connection 和真实 Cordis；它只操作自有临时 profile、合成快照与凭据，不连接正在使用的 Host。`SKIP_BROWSER=1` 不跳过此兼容检查。没有两项变量时普通验收明确输出 SKIP（不代表已验证兼容）；配置不完整/错误或任一子测试失败会使验收失败。升级/交付应设置 `DSH_COMPAT_REQUIRED=1`，缺少运行时也必须失败。PowerShell 中可先执行 `$env:DSH_COMPAT_REQUIRED='1'` 再运行 npm 命令。
**默认使用内置合成数据**，所以同一个 commit 在任何机器上结果一致；要用真实数据复核，显式传
`USAGE_CACHE=/path/to/usage-stats-cache.json bash tests/acceptance.sh`。

宿主 ESM 改动需要重启相应 DSH；前端产物同步后需重新加载客户端并核实实际行为，不能只凭文件存在或快照时间断言已加载。`npm test` 覆盖 parser、旧 revision、host scan 与 scan stability，**不等于完整 acceptance**；UI、恢复等独立命令见下方。`host-scan.cjs` 使用合成会话覆盖多帧 zstd、v3/v4 去重、增量重读、换代与 409，不操作真实 profile。

Windows / PowerShell 可直接运行 `npm test`、`node tests/drilldown-ui.cjs`、`node tests/usage-core.cjs`、`node tests/persistence-recovery.cjs`、`node tests/canonical-retention.cjs` 和两项产物只读检查。完整验收仍使用 Bash；PATH 中找不到时检查已安装 Git Bash（包括非默认盘符），找不到才记录未执行，不用 Node 子集冒充完整验收。

> **发版用脚本，别手改**：`node scripts/release.mjs <新的x.y.z>` —— 它会跑两套门禁、改版本号、提交、
> 把 `plugin-market.json` 指向新的 release commit 并打 tag，最后把 push 命令打出来。
> 三条硬规则它都替你盯着：**工作区要干净**、**索引必须指向 release commit**、
> **只推 main 不推 tag，已装用户就永远看不到这一版**（更新检查读的是 tag）。
> 先看一遍要做什么可以加 `--dry-run`。

> 提 PR 请改 `build/` 下的源文件，并在描述里附上 `bash tests/acceptance.sh` 的输出。

## 📜 版本历史

<details>
<summary><b>v0.4.4</b>（2026-12-26）· 安装说明版本对齐</summary>

| 版本 | 内容 |
|------|------|
| v0.4.4 | 对齐 README 的版本徽章、安装说明和版本示例，并补充对应回归断言；不改变统计逻辑或存储协议。 |

</details>

<details>
<summary><b>v0.4.1</b>（2026-12-25）· Gemini 五级收藏卡</summary>

| 版本 | 内容 |
|------|------|
| v0.4.1 | 「卡册」新增 Gemini 五级立绘与随倾角变化的材质。已有 Gemini 用量与等级沿用原记录。 |
| v0.4.0 | ① **统计页可靠性**：每次打开都核对最新会话；旧快照先显示并明确提示刷新；未变化来源按 revision 复用，canonical 历史保留不降级；账本/快照提交与恢复、异常行、迁移和 stale generation 回归补齐。② **下钻与模型归属**：模型 → 项目 → 会话、标题读取、厂商/家族目录、手动精确归属和四桶明细继续保持本地口径。③ **卡册阶段能力**：DeepSeek、Claude、GPT、Kimi 家族和模型归属/等级/历史查看/升级回归纳入本版；卡册仍是持续完善中的阶段功能，部分卡面、性能和交互细节后续继续优化，不把本版宣称为最终卡册。④ **兼容与门禁**：当前安装版 DSH 0.3.0-rc.4 的认证/路由兼容门禁通过；发布包只包含仓库允许列入的源码、客户端、素材与文档。|

</details>

<details>
<summary><b>发布基线 v0.3.0</b>（2026-11-27）· 模型 → 项目 → 会话下钻 + 工作台改版</summary>

| 版本 | 内容 |
|------|------|
| v0.3.0 | ① **模型 → 项目 → 会话下钻**：精确模型 ID（「其他 N 个模型」展开出子模型）、按会话记录的 `cwd` 分项目（文件夹名 + 完整路径，缺 `cwd` 单独一组）、两级搜索与用量降序、会话展开输入 / 输出 / 缓存读 / 缓存写四桶，没有「打开会话」入口。② **保留式会话账本**：按稳定会话 ID 只记一份贡献，归档 / 移动 / 永久删除源日志后总量不下降，进程重启与缓存重建后保留；v3 旧状态 / 缓存迁移不丢已知总量，只有汇总的历史量进「归属不可用（仅历史汇总）」桶，不编造项目或会话。③ **不可变快照 + 鉴权明细 API**：summary 与 `/api/usage-stats/detail`、`/detail/sessions` 读同一个 generation，过期明细回 409，分页 50；明细按需加载，不进首屏。④ **视觉改版**：工作台卡片 + 钴蓝强调 + 大数字字阶，日历带 / 趋势卡 / 模型占比清单区分；明暗双主题、320–1280 响应式；窗口指标一张裁切圆角卡、1px 细线分格。⑤ 当时门禁扩到 28 项。|
| v0.2.0 | ① **入口搬家**：从设置面板（内容宽约 410px，图表挤）搬到左侧栏 `sidebar.panellist` + `main` 整页（`id = dsh-usage-stats`），设置页分区删除；页面最大 1240px，指标一行六格、热力图整幅、环图与模型清单左右并排，窄窗口自动堆叠；`main` 座位不给滚动容器，因此整页自己 `height:100% + overflow-y:auto`（否则「全部」这种长内容会被裁掉、滚不动）。② **版本号 + 更新检查**：新增宿主路由 `GET /api/usage-stats/version`，读 GitHub tags（仓库无 Release、npm 停在 0.1.2）、6 小时缓存、失败 30 分钟重试、离线静默；页脚显示 `v0.2.0`，有新版本时出「vX.Y.Z 可用 · 复制更新指令」+ 侧栏图标小圆点，指令是一句可直接丢给 DSH 里 AI 的话（不做一键更新）。③ **DSH 0.2.2-rc.5 复核**：rc.3→rc.4→rc.5 两份升级指引只涉及 LLM 拒答码与网页搜索提供方，插件用到的 `webServer` 精确路由 / `connection.requestRejection` / `profileContext` / `slots` 均未变；真机 1656 会话、63 天、零读取失败，兼容性声明补 rc.4 / rc.5。④ **门禁修复**：`tests/harness.cjs` 此前默认读本机 `~/.dsh/profiles/web/usage-stats-cache.json`，一份 25 天前的旧缓存让 15 项验收只剩 8 项通过；现在默认用合成数据（真实数据要显式 `USAGE_CACHE`），并把热力图「峰值标注圈」从数据点半径断言里拆出来单独断言；新增 `tests/slots.cjs`、`tests/version-core.cjs`、`tests/layout.cjs`，验收从 15 项扩到 26 项（几何断言覆盖 320–1280 五档）|
| v0.1.4 | ① 复核 DSH 0.2.2-rc.3：`v0.2.2-rc.1` 升级指南 25 条无一命中本插件（会话 v4 日志、`webServer` 精确路由、`connection.requestRejection`、`settings.section` / `.icon` 座位均未变），装载器 `usage-stats` 条目 `active`，真机 1570 会话 0 读取失败。② 扫描提速：解析实现拆到 `lib/scan-core.mjs`，「读文件+解压+解析」搬进 worker 线程池（默认 CPU−1、封顶 4，`USAGE_STATS_WORKERS` 可覆盖，`USAGE_STATS_NO_WORKERS=1` 关掉），JSON.parse 前按事件类型字面量预过滤；冷扫描 **42.7s → 23.0s**（1560 会话 / 887MB 压缩 / 3.45GB 解压量）。③ 首屏不再干等：无缓存时立刻回 `pending` + 扫描进度，前端轮询填充，**首屏响应 42.7s → 1ms**，刷新按钮同样走轮询 |
| v0.1.3 | 复核 DSH 0.2.2-rc.1：宿主服务（`webServer` 精确路由 / `connection.requestRejection` / `profileContext`）、客户端模块与 `settings.section` 座位、会话 v4 日志格式均无破坏性变更，实测全量 1504 个会话 0 读取失败；新增 `settings.section.icon` 导航图标（0.2.2 新座位，旧版自动跳过）；补充 `locale/*.json` 展示元数据与 `icon.svg`，插件列表不再回退成包名和默认图；兼容性声明补 `0.2.2-rc.1`。npm 官方源停在 0.1.2，0.1.3 以 GitHub tag `v0.1.3` 发布 |
| v0.1.2 | 适配 DSH 0.2.1-rc.3：宿主侧改为直接读取会话日志并逐帧解压多帧 zstd（Electron 只解首帧会导致数据为空/超时），按文件 size+mtime 增量扫描；修复 1400+ 会话时 60s 超时只回传约 10% 数据、缓存停在旧日期的问题；模型归属改用 `message.source.model`；v3/v4 迁移残留去重；热力图改为分位分档并修正低档点色/最小半径，避免真实数据下热力图看起来全空；npm 0.1.2 发布并附 DSH「发现」市场索引 |
| v0.1.1 | 缓存目录跟随当前 profile（不再硬编码 `profiles/web`），读取旧路径做一次性迁移；补充 `dsh.engines` / 兼容性声明 |
| v0.1.0 | 初始开源版本：以 [qianxiao1213/zcode-usage-stats](https://github.com/qianxiao1213/zcode-usage-stats) 原版为基线，重写全部图表界面与配色（活跃分布 / 用量趋势 / 模型用量三图 + 自研双轨色板），补齐双主题截图与文档 |

</details>

## 🙏 许可与致谢

- 代码以 **MIT License** 发布，见 [LICENSE](LICENSE)。
- [Gemini 立绘](assets/cards/SOURCE.gemini.md) 的角色形象设计参考小叶子XIYZ（B 站），美术和制作由喵了个猫了个咪了个猫完成。原画来自 [meow-ai-arena](https://github.com/chen-006/meow-ai-arena)，按[上游 MIT 许可](assets/cards/LICENSE.gemini.txt)使用。
- 以下立绘各有许可：[DeepSeek 鲸鱼娘](assets/cards/SOURCE.md) 按 CC BY-NC-SA 4.0 使用；[Claude 大小姐](assets/cards/SOURCE.claude.md) 使用 ApprenTice 参考 ZipZipPipe 角色设计制作的 AI 辅助改编图，按 [CC BY-NC-SA 4.0](assets/cards/LICENSE.claude-art.txt) 使用；[GPT 龙娘](assets/cards/SOURCE.gpt.md) 与 [Kimi娘](assets/cards/SOURCE.kimi.md) 由 ZipZipPipe 创作，依各图记录的作者分享声明而非 MIT 或统一 CC 许可使用，Kimi 要求署名、不可商用。GPT 素材再分发条件、Kimi 分享声明的具体适用范围，以及 [OpenAI 标记](assets/cards/SOURCE.gpt-mark.md) 的装饰性使用仍须在公开分发前单独核清，不以本地接入代表授权已完成。[Claude Spark](assets/cards/SOURCE.claude-mark.md) 与 [Clawd](assets/cards/SOURCE.claude-mascot.md) 的相关权利归 Anthropic 所有。卡册的「收藏说明」也提供逐图出处。
- 上游致谢：基于 [qianxiao1213/zcode-usage-stats](https://github.com/qianxiao1213/zcode-usage-stats) 重构——图表界面与配色全部重写，数据聚合层在其基线上演进。
- 本插件为非官方社区项目，与 DeepSeek / ZCode 无关联。

<div align="center">

---

Made by [@Amer-CN](https://github.com/Amer-CN)

*数据只在本机算，哪也不去。*

</div>

