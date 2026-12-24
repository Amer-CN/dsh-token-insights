# dsh-token-insights 品牌迁移实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 将 `zcode-usage-stats` 迁移为 `dsh-token-insights`，保留内部 `dsh-usage-stats` slot/API/账本协议与旧用户数据，发布新包和新仓库身份，并给旧包用户提供迁移提示。

**Architecture:** 在隔离 worktree 完成外部品牌迁移，不改原 link 源。包名、ModuleLoader factory id、仓库 URL、版本更新源、市场 entry 和 profile link 迁移为 `dsh-token-insights`；内部 `PLUGIN_ID = dsh-usage-stats`、patch id、路由和状态文件不变。旧 `zcode-usage-stats` 以独立 bridge worktree/包 `0.4.1` 保留，读取/写入兼容旧 storage keys 并显示迁移提示；兼容期内旧 key 是桥接主值，新旧包双写旧 key，新包另镜像新 key。

**Tech Stack:** Node ESM/CommonJS tests、React IIFE assemble、DSH Cordis bundle/market index、npm registry、GitHub、PowerShell/Git Bash。

**Spec:** `docs/superpowers/specs/2026-12-23-dsh-token-insights-renaming-design.md`

## Global Constraints

- 用户已批准：新 npm/package 名为 `dsh-token-insights`；GitHub 直接 rename 原仓为 `Amer-CN/dsh-token-insights`；旧包发布 bridge 版本提示用户迁移。
- 内部 `PLUGIN_ID = dsh-usage-stats`、sidebar/main key、patch id `usage-stats`、`/api/usage-stats/**`、`usage-stats-state.json`、`usage-stats-snapshot.json`、cards state 文件与统计口径不改。
- 新旧包不得同时在同一 profile bundle 中激活；profile 切换必须替换 link/依赖，不并装共享路由。
- 当前 Discover index 只列 `dsh-token-insights` 与其他仍在用插件，不列旧 `zcode-usage-stats` package name；旧包和历史 release/tag 在 GitHub/npm 保留兼容说明，bridge 可通过旧线 tag 提示既有安装迁移。
- Market index 的 Git index URL 要求 icon 为 HTTPS absolute URL 或 data URL；不得写 bare relative `icon.svg`。新仓改名后使用同源 raw HTTPS icon URL，并验证 redirect semantics。
- 兼容期内旧 localStorage key 为桥接主值；新旧包双写旧 key，新包并镜像新 key。旧值有效时冲突采用旧值，旧值缺失/损坏/不可读才 fallback 到新 key。升级→修改→降级→修改→再升级不得丢日期范围或卡册排序；模型映射与卡级仍使用原 profile 数据协议。
- 不读写真实统计账本/会话/收藏数据；profile 操作只改 package manifest、lock/workspace/link，执行前备份并记录。
- 不自动删除旧 npm 包、旧 Git tag、旧仓历史或本地 scratch；旧包 bridge 的 deprecate 是独立可选动作，不作为迁移提示的唯一手段。
- 修改前端真源后运行 `node build/assemble.cjs`，再同步 `build/client.new.js` 到 `lib/client.js`；禁止手工编辑生成客户端。
- 新品牌 tag 使用 `dsh-token-insights-v<semver>`；旧 bridge tag 使用 `v<semver>`。更新缓存必须带 package/repo/tagPrefix identity，避免同一仓库两条版本线串流。

## Review Focus

1. **身份边界**：ModuleLoader factory id 改为 `dsh-token-insights`，但 `PLUGIN_ID=dsh-usage-stats`、slot/key/API 不变；测试同时锁定新旧值。
2. **存储降级**：新旧 key 同时存在、其中一个损坏、存储拒绝、升级/降级/再升级时选择和双写规则一致；必须不丢用户设置。
3. **旧包桥接**：旧 `zcode-usage-stats@0.4.1` 的迁移提示不改变统计和路由；新包不能因旧 bridge 同时激活而注册重复路由。
4. **市场历史**：旧 entry 的 npm 0.1.2/旧 Git versions 不能被改名；新 entry 只安装新包自身的 `0.4.0` source，并带合法 icon。
5. **真实加载边界**：GitHub/npm/profile/compat 通过不等于运行中的 DSH 已切换；必须分别回读远端和 profile，并在重载后核实插件行/图标/面板。

---

### Task 1: 建立隔离 staging 和命名迁移映射

**Files:**
- Create: `docs/superpowers/plans/2026-12-23-dsh-token-insights-renaming.md`（本计划）
- Create: staging 目录与 manifest/hash 报告（工作区外临时目录）
- Modify: 无生产文件
- Test: staging 文件清单、现有 baseline tests

**Interfaces:**
- Produces: staging root、源文件 allowlist、`oldName -> newName` 映射表、非迁移 token allowlist（`dsh-usage-stats`、`usage-stats`、`/api/usage-stats`、状态文件名）。

- [ ] **Step 1: 冻结当前状态**：读取 `git status`、HEAD、v0.4.0 tag、远端 refs、两个 profile manifest；把 `.work`、rest PNG、`.superpowers`、worktrees 记录为排除项。
- [ ] **Step 2: 创建 staging export**：从当前已发布且通过门禁的 commit/工作树精确复制包文件，不复制 `.git`、worktrees、node_modules、preview、scratch；保存 SHA-256 manifest。
- [ ] **Step 3: 写命名回归清单**：列出必须替换的 `zcode-usage-stats`、`ZCode`、旧 repo URL、旧 storage key；列出必须保留的 `dsh-usage-stats`、`usage-stats`、`/api/usage-stats` 和 state filenames。
- [ ] **Step 4: 运行 staging smoke**：在 staging 中运行当前 `node tests/usage-core.cjs`、`node tests/drilldown-ui.cjs` 和 `node tests/cards-client-sync.cjs`；未通过不得开始替换。

### Task 2: 迁移新包身份、ModuleLoader 与 package-scoped 更新源

**Files:**
- Modify: staging `package.json`
- Modify: staging `cordis.patch.yml`
- Modify: staging `build/body.js`
- Generate: staging `lib/client.js`
- Modify: staging `lib/index.mjs`
- Modify: staging `lib/version-core.mjs`
- Modify: staging `tests/host-scan.cjs`, `tests/version-cache-race.cjs`
- Modify: staging `locale/zh.json`, `locale/en.json`
- Modify: staging `README.md`, `PRODUCT.md`, `DESIGN.md`, current docs
- Test: `tests/slots.cjs`, `tests/version-core.cjs`, new rename tests

**Interfaces:**
- Produces: `package.name = dsh-token-insights`; `window.__ModuleLoader__.load({ id: "dsh-token-insights" })`; internal `const PLUGIN_ID = "dsh-usage-stats"`; `REPO = "Amer-CN/dsh-token-insights"`.
- `updatePrompt()` default becomes new package/repo; tags are filtered by `dsh-token-insights-v` so the old bridge `v0.4.1` is never presented as a new-package update.

- [x] **Step 1: Write RED tests**：`tests/rename-identity.cjs` 首次运行因 package 仍为 zcode 而按预期失败。
- [x] **Step 2: Run RED**：已观察上述身份断言失败。
- [x] **Step 3: Implement identity migration**：package/ModuleLoader/repo/locale 更名；保留内部 slot/API；update source 过滤新品牌 tag，缓存加 package/repo/tag-prefix identity。
- [x] **Step 4: Assemble**：build client bytes=393004；`tests/cards-client-sync.cjs` PASS。
- [x] **Step 5: Run GREEN**：rename identity/update-source、host-scan、version-cache-race、version-core、drilldown-ui 60/60、`npm test` scan-stability 20/20、语法检查均通过。

### Task 3: 实现双向本地设置兼容与旧包 bridge

**Files:**
- Modify: staging `build/body.js`
- Generate: staging `lib/client.js`
- Modify: staging `tests/drilldown-ui.cjs`, `tests/cards-ui.cjs`
- Create: bridge worktree from original `v0.4.0` commit，root package name 保留旧名、版本 `0.4.1`
- Test: existing UI regressions for range and album-sort legacy-key conflict/fallback; `rename-bridge-ui.cjs` for the old-package migration notice; `rename-cross-package.cjs` is an explicit local integration test requiring the sibling bridge harness (not silently skipped by the standard acceptance suite)

**Interfaces:**
- Constants: `LEGACY_RANGE_STORAGE_KEY = "zcode-usage-stats:range:v1"`, `RANGE_STORAGE_KEY = "dsh-token-insights:range:v1"`; similarly for album sort.
- `readCompatibleStorage([legacyKey,newKey],parse)` reads a valid legacy value first; a valid new value is fallback only when legacy is absent/invalid. `writeCompatibleStorage([legacyKey,newKey],value)` tries both independently.
- New client: package/ModuleLoader ID `dsh-token-insights`, internal slot `dsh-usage-stats`, `LEGACY_BRIDGE=false`. Old bridge: package/ModuleLoader ID `zcode-usage-stats`, version 0.4.1, same internal slot, `LEGACY_BRIDGE=true`, always displays migration prompt without changing stats/manual upgrade/API.

- [x] **Step 1: Write RED storage tests**：both keys with conflicts, malformed old and valid new, and mirrored writes for date range and album sort.
- [x] **Step 2: Run RED**：`node tests/drilldown-ui.cjs` originally failed with `58/60` for stale new-key mirror and malformed legacy fallback.
- [x] **Step 3: Implement compatible read/write**：valid legacy is primary; new value is fallback; accepted writes independently try both keys; malformed values/storage errors (including a throwing localStorage property getter) don't break mount. `npm run test:rename:integration` explicitly exercises date range and album-sort through new → bridge → new using shared storage when a bridge harness is available.
- [x] **Step 4: Create bridge worktree from `v0.4.0`, bump to `0.4.1`, write RED/GREEN**：`rename-bridge-ui.cjs` verifies migration notice/link even when version request returns 503 or network error, new-install README, preserved stats route and no auto-upgrade; package/factory remain old identity.
- [x] **Step 5: Assemble both artifacts**：new client 393171 bytes and bridge client 393112 bytes; both client sync checks pass; new UI 60/60 and bridge drilldown 58/58. Final acceptance: new 58/58 and bridge 57/57; DSH 0.4.0-alpha.1 compatibility passes for both.

### Task 4: Migrate market index, icon and release tooling

**Files:**
- Modify: staging `plugin-market.json`
- Modify: staging `scripts/release.mjs`
- Modify: staging `README.md`
- Test: `tests/market-index.cjs`, `tests/release-plan.cjs`, package dry-run

**Interfaces:**
- Current Discover index must not contain a `zcode-usage-stats` row; old package history remains on GitHub/npm, not as a current Discover result.
- Current market index lists `dsh-token-insights` first and does not include the old `zcode-usage-stats` package name; the legacy package remains available through its npm/GitHub compatibility path, not a Discover result. The new entry is created by the first-release helper only after it has the real release source commit, with absolute same-origin raw HTTPS icon and its own `0.4.0` Git source; no placeholder SHA.
- Release helper uses the new package-specific tag and does not reject the new `0.4.0` because legacy `v0.4.0` exists. npm availability is a separate registry preflight.

- [x] **Step 1: Write RED market tests**：`market-release-contract.cjs` and `release-plan.cjs` cover hiding legacy package name from Discover, preserving unrelated shared entries, icon shape, package-tag namespace and release source-commit selection.
- [x] **Step 2: Run RED**：the market contract caught the checked-in new entry pointing at placeholder commit `5765e71`; it also first caught the relative icon shape.
- [x] **Step 3: Implement market/release changes**：remove the pre-release placeholder entry; release helper adds it with the real code SHA and absolute raw HTTPS icon, keeps legacy history, and tags `dsh-token-insights-v0.4.0`.
- [x] **Step 4: Run GREEN**：`npm run test:rename` / local `test:rename:integration` pass; lifecycle test asserts no retired package in Discover. Both `npm pack --dry-run --json` listings contain 61 intended files and no tests/scratch/profile data. Npm preflight returned 404 before user decided not to log in.

### Task 5: Rename GitHub repo and migrate profiles

**Files:**
- External: GitHub repository settings/API (rename existing `Amer-CN/zcode-usage-stats` → `Amer-CN/dsh-token-insights`)
- External: profile `pnpm-lock.yaml` / `pnpm-workspace.yaml` and `node_modules` package link repair after manifest switch
- External: `C:\Users\Admin\.dsh\profiles\web/package.json`, desktop package/lock/workspace/node_modules link
- Modify: profile links/bundle names only after backup and user-visible diff
- Test: remote refs, raw market URL, profile manifest/lock/link inspection

**Interfaces:**
- GitHub current repo URL becomes `https://github.com/Amer-CN/dsh-token-insights`; old URL redirect must be probed, but market fetch uses `redirect:error`, so new market URL is mandatory.
- Profile dependencies and bundle names use `dsh-token-insights`; only one shared `usage-stats` patch active.

- [x] **Step 1: Prepare backups**：verified SHA-256 copies of both profiles’ `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, and old/new package-link metadata saved under `F:/AIXM/DSH-Plugins/token-usage-stats/backups/rename-token-insights-20261224-pre-switch/`; no stats/session/card data copied.
- [x] **Step 2: Rename GitHub repository**：repo renamed to `Amer-CN/dsh-token-insights`; main pushed to `ff73aa3`, tag `dsh-token-insights-v0.4.0` peel verified; old/new raw market URLs both serve the three-entry index after CDN propagation, and the old GitHub URL resolves to the renamed repo.
- [ ] **Step 3: Update profiles**：replace old package link/bundle with new package, update lock/workspace and node_modules link while DSH is not using them; preserve other plugins.
- [ ] **Step 4: Verify profiles**：inspect both manifests/locks, run installed DSH Config/compat inspection, ensure no duplicate old/new bundle. First installation-mode verification must ensure pnpm link points to the new package and DSH doesn't report unknown/missing package; retain backup for rollback.

### Task 6: Publish new package and old bridge, then verify

**Files:**
- External: GitHub main/tag/index, npm `dsh-token-insights@0.4.0`, old package bridge `zcode-usage-stats@0.4.1`.
- Test: full acceptance, npm registry metadata/tarball, GitHub refs, market install target, DSH UI details/icon.

- [x] **Step 1: Run final gates**：new `npm test` + acceptance 58/58 + installed DSH 0.4.0-alpha.1 compatibility; bridge `npm test` + acceptance 57/57 + installed DSH compatibility; brand/market/temporary-repo tests and new→bridge→new integration all pass. Both pack dry-runs contain 61 intended files.
- [x] **Step 2a: Publish GitHub release source/tag**：new brand main/market pushed and `dsh-token-insights-v0.4.0` tag peel verified; release market source commit is `5ce5323` (before index commit).
- [ ] **Step 2b: Publish npm package**：publish fixed `dsh-token-insights@0.4.0` public and read back registry metadata/tarball. Registry currently returns 404 and `npm whoami` returns E401; user chose not to log in yet.
- [ ] **Step 3: Publish old bridge**：publish `zcode-usage-stats@0.4.1` with migration prompt; verify old package metadata and no statistics protocol change. Create `v0.4.1` from the bridge commit and push that legacy tag to the renamed repo so existing old installs can discover the migration prompt. Do not add the legacy package back to the current Discover index. `npm whoami` must succeed before attempting publish.
- [ ] **Step 4: Verify GitHub/market**：read new repo refs, tag, market source commit, icon URL and install target; confirm current Discover index has no legacy package row, and old GitHub/npm compatibility path remains available.
- [ ] **Step 5: Verify user-facing surfaces**：after recomposition/reload, inspect installed row title/icon, discover row icon, stats page refresh and album migration prompt. Report rendered UI only when directly observed.
- [ ] **Step 6: Record handoff**：update AGENTS/README with new current package/repo, old compatibility entry, profile migration date, and unresolved card performance/material work.
