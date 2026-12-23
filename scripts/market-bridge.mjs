#!/usr/bin/env node
// After publishing zcode-usage-stats@<version> to npm, add that bridge release
// to the retained legacy market entry. Never point the old package at the
// renamed repository, whose main branch contains dsh-token-insights.

import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { upsertMarketPluginNpmVersion } from './release-core.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const [version, ...args] = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const registry = process.env.DSH_NPM_REGISTRY_URL || 'https://registry.npmjs.org/';

function fail(message) {
  console.error(`\n✗ ${message}\n`);
  process.exit(1);
}

function git(...argv) {
  return execFileSync('git', argv, { cwd: ROOT, encoding: 'utf8' }).trim();
}

if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(version || '')) {
  fail('用法：node scripts/market-bridge.mjs <x.y.z> [--dry-run]');
}
if (git('rev-parse', '--abbrev-ref', 'HEAD') !== 'main') fail('旧桥接市场更新只允许在 main 分支执行');
if (git('status', '--porcelain')) fail('工作区不干净，先提交或 stash');

const packageName = 'zcode-usage-stats';
let registryRoot;
try { registryRoot = new URL(registry.endsWith('/') ? registry : `${registry}/`); }
catch { fail(`invalid npm registry URL: ${registry}`); }
let packageMetadata;
try {
  const response = await fetch(new URL(`${packageName}/${version}`, registryRoot));
  if (!response.ok) fail(`${packageName}@${version} is not published at ${registryRoot.href} (HTTP ${response.status})`);
  packageMetadata = await response.json();
} catch (error) {
  if (error?.message?.startsWith(`${packageName}@`)) throw error;
  fail(`cannot verify npm package: ${error?.message || error}`);
}
if (packageMetadata.name !== packageName || packageMetadata.version !== version) {
  fail(`registry returned unexpected package identity ${packageMetadata.name}@${packageMetadata.version}`);
}

const marketPath = join(ROOT, 'plugin-market.json');
const market = JSON.parse(readFileSync(marketPath, 'utf8'));
const mainPackage = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
upsertMarketPluginNpmVersion(market, {
  packageJson: { name: packageName, engines: { dsh: mainPackage.engines?.dsh } },
  version,
  timestamp: Math.floor(Date.now() / 1000),
  registry: registryRoot.href,
});

if (dryRun) {
  console.log(`dry-run: plugin-market.json would list ${packageName}@${version} from npm ${registryRoot.href}`);
  process.exit(0);
}
writeFileSync(marketPath, `${JSON.stringify(market, null, 2)}\n`, 'utf8');
git('add', 'plugin-market.json');
git('commit', '-m', `chore: market npm bridge ${packageName}@${version}`);
console.log(`\nBridge market entry committed for ${packageName}@${version}. Push after review: git push origin main\n`);
