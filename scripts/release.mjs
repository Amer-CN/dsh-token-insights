#!/usr/bin/env node
// 发版一条命令：跑门禁 → 改版本号 → 提交 → 同步「发现」市场索引 → 打 tag
//
//   node scripts/release.mjs 0.2.1            # 正常发版
//   node scripts/release.mjs 0.2.1 --dry-run  # 只打印每一步，不动仓库
//   node scripts/release.mjs 0.2.1 --skip-tests
//
// 为什么要有这个脚本：更新检查读的是 GitHub tag，市场索引写的是 40 位 commit SHA，
// 两者都得跟 release commit 对齐。以前靠「记得手动改」，时间一长必忘——这里固化成步骤。
// 脚本不动远端：最后把 push 命令打出来，由人确认后执行。

import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { isNewBrandFirstRelease, releaseTagFor, upsertMarketPluginVersion } from "./release-core.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const skipTests = args.includes("--skip-tests");
const version = args.find((arg) => /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(arg));

function fail(message) {
  console.error(`\n✗ ${message}\n`);
  process.exit(1);
}

function git(...argv) {
  return execFileSync("git", argv, { cwd: ROOT, encoding: "utf8" }).trim();
}

function step(title) {
  console.log(`${dryRun ? "· " : "▸ "}${title}`);
}

function writeJson(file, value) {
  // 保持仓库既有的 2 空格 + 末尾换行，避免整文件 diff
  writeFileSync(join(ROOT, file), JSON.stringify(value, null, 2) + "\n", "utf8");
}

function readJson(file) {
  return JSON.parse(readFileSync(join(ROOT, file), "utf8"));
}

function findBash() {
  const candidates = [
    process.env.BASH,
    "bash",
    "C:\\Program Files\\Git\\bin\\bash.exe",
    "C:\\Program Files\\Git\\usr\\bin\\bash.exe",
    "/bin/bash",
  ].filter(Boolean);
  for (const candidate of candidates) {
    try {
      execFileSync(candidate, ["--version"], { stdio: "ignore" });
      return candidate;
    } catch { /* 试下一个 */ }
  }
  return null;
}

if (!version) fail("用法：node scripts/release.mjs <x.y.z> [--dry-run] [--skip-tests]");

// ---- 1. 前置检查 ----
const branch = git("rev-parse", "--abbrev-ref", "HEAD");
if (branch !== "main") fail(`当前在 ${branch} 分支，发版只允许在 main 上做`);
if (git("status", "--porcelain")) fail("工作区不干净，先提交或 stash（避免把半成品打进 release）");

const pkg = readJson("package.json");
const previous = pkg.version;
const tag = releaseTagFor(pkg.name, version);
const firstBrandRelease = isNewBrandFirstRelease(pkg, version);
if (git("tag", "--list", tag)) fail(`tag ${tag} 已存在，换个版本号或检查是否已经发过`);
if (previous === version && !firstBrandRelease) fail(`package.json 已经是 ${version}，版本号没变`);
if (previous !== version && firstBrandRelease) fail(`新品牌首发状态与目标版本不一致：manifest=${previous}, requested=${version}`);

console.log(`\n发版 ${previous} → ${version}${dryRun ? "（dry-run，不改仓库）" : ""}\n`);

// ---- 2. 门禁 ----
if (skipTests) {
  step("跳过门禁（--skip-tests）");
} else {
  step("宿主侧回归：node tests/host-scan.cjs");
  if (!dryRun) {
    try {
      execFileSync(process.execPath, ["tests/host-scan.cjs"], { cwd: ROOT, stdio: "inherit" });
    } catch {
      fail("host-scan 没通过，发版中止");
    }
  }
  step("前端验收：bash tests/acceptance.sh");
  if (!dryRun) {
    const bash = findBash();
    if (!bash) fail("找不到 bash（acceptance.sh 需要它）；装 Git for Windows 或传 --skip-tests");
    try {
      execFileSync(bash, ["tests/acceptance.sh"], { cwd: ROOT, stdio: "inherit" });
    } catch {
      fail("验收没通过，发版中止");
    }
  }
}

// ---- 3. 版本号 + release commit ----
let sha = "（dry-run 未生成）";
if (firstBrandRelease) {
  step(`新品牌首发：复用已集成的 ${pkg.name}@${version} commit（不伪造另一版本提交）`);
  if (!dryRun) sha = git("rev-parse", "HEAD");
} else {
  step(`package.json：${previous} → ${version}`);
  step(`git commit「release: ${pkg.name} v${version}」`);
  if (!dryRun) {
    pkg.version = version;
    writeJson("package.json", pkg);
    if (pkg.name === "dsh-token-insights") {
      const readmePath = join(ROOT, "README.md");
      const readme = readFileSync(readmePath, "utf8");
      const updated = readme
        .replace(`Version-v${previous}-`, `Version-v${version}-`)
        .replace(`从 GitHub 安装用量洞察（v${previous}）：`, `从 GitHub 安装用量洞察（v${version}）：`)
        .replace("如 `v" + previous + "`", "如 `v" + version + "`");
      writeFileSync(readmePath, updated, "utf8");
      git("add", "README.md");
    }
    git("add", "package.json");
    git("commit", "-m", `release: ${pkg.name} v${version}`);
    sha = git("rev-parse", "HEAD");
  }
}

// ---- 4. 市场索引（必须指向 release commit，否则「发现」里装到旧代码） ----
step(`plugin-market.json：更新 ${pkg.name} ${version}（git 源 → ${dryRun ? "xxxxxxx" : sha.slice(0, 7)}）`);
step(`git commit「chore: 市场索引 ${pkg.name} v${version}」`);
if (!dryRun) {
  const market = readJson("plugin-market.json");
  upsertMarketPluginVersion(market, { packageJson: pkg, version, commit: sha,
    timestamp: Math.floor(Date.now() / 1000), zh: readJson("locale/zh.json"), en: readJson("locale/en.json") });
  writeJson("plugin-market.json", market);
  git("add", "plugin-market.json");
  git("commit", "-m", `chore: 市场索引 ${pkg.name} v${version} 指向 ${sha.slice(0, 7)}`);
}

// ---- 5. tag ----
step(`git tag -a ${tag}`);
if (!dryRun) git("tag", "-a", tag, "-m", tag);

// ---- 6. 交给人工推送 ----
console.log(`\n${dryRun ? "dry-run 结束，什么都没改。" : "本地已就绪，检查无误后推送："}\n`);
console.log(`  git push origin main`);
console.log(`  git push origin ${tag}`);
console.log(`\n更新检查读的是 package-specific tag —— 只推 main 不推 tag，已装用户就永远看不到这一版。\n`);
