# dsh-token-insights 品牌迁移设计

日期：2026-12-23
状态：用户已审批；新包与 bridge 的本地实现和测试完成；GitHub 已改名并推送新市场 entry、保留共享 auto-retry，npm publish 与 profile 替换仍未执行。关键决定：新包名 `dsh-token-insights`；保留内部 `dsh-usage-stats` ID；直接 rename 原 GitHub 仓库；旧包发布桥接版本提示用户迁移。

## 1. 意图

`zcode-usage-stats` 最初只是沿用上游项目名称，当前产品已经是独立的 DeepSeek Harness 本地 Token 用量与模型收藏插件。继续把 `zcode` 暴露为包名、仓库名、更新仓库和 UI 文案，会让用户误以为它与 ZCode 存在现行品牌关系。本次迁移将外部身份统一改为 `dsh-token-insights`，保留内部 DSH slot/API 身份和已有用户数据。

用户已确认：不拆统计页与卡册；统计可靠性是硬门槛；卡册以当前阶段完成度一起交付，卡顿和未完成卡片后续继续优化。

## 2. 目标

- 新外部品牌：`dsh-token-insights`。
- 新 npm 包：`dsh-token-insights`，目标版本沿用当前功能版本 `0.4.0`，不把改名伪装成新功能大版本。
- GitHub 迁移采用**直接 rename 原仓**为 `Amer-CN/dsh-token-insights`；保留 stars、issues、历史和 GitHub redirect。旧 Raw market URL 仍按 DSH `redirect:'error'` 单独验证，不假设自动兼容。
- Plugin Manager 的标题/描述改为“Token Insights / 用量洞察”，发现页和已安装页显示同一份自有 `icon.svg`。DSH 对来自 Git index URL 的图标要求绝对 HTTPS 或受限 data URL；新 entry 采用同源 raw HTTPS URL。当前 Discover index 只列新品牌及其他仍在用插件，旧 `zcode-usage-stats` 不作为可见条目；旧包仍留在 npm/GitHub 供兼容更新。
- 更新检查、README、市场索引、包清单、profile 依赖、发布脚本和测试 fixture 全部使用新名称。
- 保留内部稳定 ID `dsh-usage-stats`：sidebar slot、main key、`data-plugin`、API 路由、账本/快照路径和 Cordis patch id 不随外部品牌改动，避免已安装用户的 DSH 面板、统计数据和恢复协议断裂。

## 3. 数据与兼容策略

### 3.1 本地持久化

现有 key 如 `zcode-usage-stats:range:v1`、`zcode-usage-stats:album-sort:v1` 不直接删除：

1. 兼容窗口内旧 `zcode-usage-stats:*` key 是唯一能被旧 0.4.0 消费的权威设置；新旧包两边均写旧 key。新包同时镜像写 `dsh-token-insights:*`；
2. 新包先读取旧 key 的有效值；旧 key 缺失/损坏/拒绝读取时再读取新 key；同一页面两个有效值冲突时旧 key 优先，以保留从新包降级到旧包期间的最新用户改动；
3. 旧 bridge 0.4.1 也双写两个 key，并提示迁移，不自动改装。设置存储不可用（包括 `localStorage` 属性 getter 或其方法抛错）时保留内存交互且不阻断统计；两 key 单独写失败应分别捕获；
4. 统计账本/快照/cards state 文件名、结构、revision 和 API schema 不改，因为它们是数据协议，不是品牌显示。

升级或降级都不得丢日期范围、卡册排序、等级和历史记录。

### 3.2 老包兼容

- 已发布的 `zcode-usage-stats@0.4.0` 不删除、不覆盖、不强制迁移；保留为旧安装的可运行版本。
- 新包 `dsh-token-insights@0.4.0` 作为新安装入口。
- 旧 GitHub 仓库保留历史发布与 tag；旧仓库 README 增加指向新仓库/新包的迁移说明，并明确它是兼容历史，不继续作为现行产品主页。
- 用户已选择**旧包增加迁移提示**：旧包桥接版本的更新栏/版本区域提示“请迁移到 dsh-token-insights”，不自动安装新包、不改变统计账本/API/内部 slot。是否对旧 npm 包执行 `npm deprecate` 是独立动作，默认不依赖它完成提示。
- 桥接从旧包 `v0.4.0` 基线创建独立 worktree：root manifest/ModuleLoader 保持 `zcode-usage-stats`，版本升至 `0.4.1`，更新检查使用新 GitHub repo 与旧 `v*` 标签；桥接 commit 需打并推送旧线 tag `v0.4.1`，新品牌 tag 为 `dsh-token-insights-v0.4.0`。桥接客户端在现有 update row 内显示离线也常驻的迁移文案，不新增 bundle/API。

## 4. 文件与接口迁移

### 4.1 包和仓库身份

- `package.json.name`: `zcode-usage-stats` → `dsh-token-insights`；repository URL 同步。
- `build/body.js` 顶层 ModuleLoader factory id 改为 `dsh-token-insights`，因为 DSH client factory id 必须等于 package name；内部 `PLUGIN_ID = dsh-usage-stats`、sidebar/main key、`data-plugin` 和 API 路由不改。
- `plugin-market.json`: 当前 Discover index 首项为 `dsh-token-insights`，并保留 auto-retry 等其他插件；不列 `zcode-usage-stats` package name，避免旧名继续呈现为现行产品。旧 package、GitHub history/tag 和 bridge README 仍保留；bridge 更新通过旧线 tag 检查，不依赖 Discover 列表。新品牌 entry 从自己的 `0.4.0` code commit 开始，带绝对 same-origin raw HTTPS icon；release helper 不能留占位 SHA。
- `cordis.patch.yml`: patch id `usage-stats` 和 Loader `id` 保持不变；被加载的 package name 改为 `dsh-token-insights`。
- `scripts/release.mjs`: repository URL、market lookup name、更新提示仓库同步；新包首发允许同功能版本 `0.4.0`，不能因为旧包 tag `v0.4.0` 存在就拒绝新 package 的首次发布。
- `lib/index.mjs`、`build/body.js`、生成的 `lib/client.js`：更新仓库 URL、User-Agent、更新提示、显示 title；保留内部 `PLUGIN_ID = dsh-usage-stats`。
- `locale/zh.json` / `locale/en.json`：title 为“用量洞察 / Token Insights”，描述不再出现 ZCode。
- README、PRODUCT、DESIGN、现行 docs 中移除现役 ZCode 品牌说法；如需历史归属，只在明确标为“历史上游来源”的段落保留，不让它成为产品名称。
- 当前安装版 DSH `0.4.0-alpha.1` 的 `test:dsh-compat` 于 2026-12-24 通过；新包统计/UI acceptance 为 58/58，旧 bridge 为 57/57。此结果不表示 profile 已迁移：Host Config 仍报告旧 `include:usage-stats` entry absent，而当前 Client inspection 观察到 `dsh-usage-stats` sidebar occupant，二者差异需在 profile/UI 步骤复核。
- GitHub 仓库已经改名为 `Amer-CN/dsh-token-insights`，main=`ff73aa3`，tag `dsh-token-insights-v0.4.0` peel 到该 commit；市场 new entry 从已测试代码 commit `5ce5323` 安装，旧历史与 `@amer994/dsh-auto-retry` 保留。旧/新 raw main URL 已返回三条市场 entries；图标与本地 `icon.svg` LF-normalized 内容相同。
- npm 发布尚未进行：registry 对新包与 bridge 版本返回 404，`npm whoami` 返回 E401。用户目前选择暂不登录；旧 bridge `v0.4.1` 仅本地 tag，未推送。

### 4.2 Profile

web/desktop 的 `package.json`、lockfile、workspace 和 `node_modules` link 需要替换为新包，不能双装两个共享 `usage-stats` patch 的 bundle；DSH 占用 node_modules 时不强装。profile 变更属于用户环境外部副作用，执行前要先备份/核对并在报告中记录，不能只改仓库。

### 4.3 图标

已安装页目前读取包导出的 `./icon`，显示仓库 `icon.svg`；发现页旧截图使用默认插件图标，是旧 market entry 缺少 `icon` 字段。现行 parser 已证实支持 `icon`，Git index 下新 entry 写入绝对同源 `https://raw.githubusercontent.com/Amer-CN/dsh-token-insights/main/icon.svg` 并在安装版 UI/资源回读核实；旧宿主忽略字段时只记录兼容差异。

## 5. 卡册范围

本次迁移不把卡册性能重构塞进改名任务：

- 现有四家卡面、模型家族目录、等级和历史查看能力随新包迁移；
- 卡册“部分卡面未完成、部分设备可能卡顿、后续继续优化”明确写进新 README；
- 统计页面、账本、恢复、canonical 和 UI 回归保持原测试门槛；
- 不因为卡册未完成改变统计结果或发布流程。

## 6. 发布策略

用户已选择**直接 rename 原 GitHub 仓库**为 `Amer-CN/dsh-token-insights`，保留 stars、issues、历史与 GitHub redirect。rename 后必须单独验证旧 Raw market URL；DSH market 使用 `redirect: 'error'`，不能假设旧索引地址自动兼容。新品牌现行文件仍不得把 `zcode-usage-stats` 当产品身份；旧 npm 包与历史 Git tag继续保留兼容说明。

发布候选从当前已验证工作树导出，不把 `.work/`、`rest-NEW-1-*.png`、`.superpowers/`、测试预览或个人 scratch 带入。

发布顺序：

1. 设计审批；
2. 写实施计划；
3. 在隔离 staging 目录复制已确认发布候选，不覆盖当前 dirty 工作区；
4. 执行命名替换、存储兼容迁移、图标 schema 验证和包 build；
5. 运行统计/恢复/UI/卡册/DSH compat 门禁；
6. 按用户选择 rename 旧 GitHub 仓库或创建新仓库，并推送新品牌 main/tag；
7. 发布 npm `dsh-token-insights@0.4.0`；
8. 更新两个 profile link 并在用户确认后重载 DSH；
9. 回读 GitHub、npm、market、profile 和 UI 事实。

旧仓库 rename 与新仓库双轨需要单独记录：如果 GitHub API/当前权限不支持直接 rename，则不把“旧仓库已改名”写成事实，而是采用新仓库 + 旧仓库迁移说明。

## 7. 非目标与风险

- 不改内部 `dsh-usage-stats` slot/API ID；不迁移真实账本、不重算真实用量、不修改 `~/.dsh/**` 统计状态。
- 不把旧 Git 历史中的 ZCode 字样假装清除；新仓库现行文件清洁，旧仓库作为历史兼容保留。
- `icon` 字段只在现行 schema 证据下加入新 entry；旧历史 entry 不整条改名。
- 不把本地 link、npm publish、GitHub push 或兼容测试通过当作当前 UI 已加载；须单独验证运行实例。
- 不把 GPT/Kimi/OpenAI 现有素材来源说明扩展为新的授权保证；迁移只改变包身份，不改变素材权利结论。
