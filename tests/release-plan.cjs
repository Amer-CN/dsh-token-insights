const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const root = path.join(__dirname, '..');

function run(command, args, cwd) {
  const result = spawnSync(command, args, { cwd, encoding: 'utf8', windowsHide: true });
  if (result.error || result.status !== 0) {
    throw new Error(`${command} ${args.join(' ')} failed (${result.status}): ${result.error?.message || result.stderr}`);
  }
  return result.stdout.trim();
}

function makeFixture(name) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-token-release-'));
  fs.mkdirSync(path.join(directory, 'scripts'));
  fs.mkdirSync(path.join(directory, 'locale'));
  for (const file of ['release.mjs', 'release-core.mjs']) {
    fs.copyFileSync(path.join(root, 'scripts', file), path.join(directory, 'scripts', file));
  }
  fs.writeFileSync(path.join(directory, 'package.json'), JSON.stringify({ name, version: '0.4.0', engines: { dsh: '>=0.2.1-rc.1' } }) + '\n');
  fs.writeFileSync(path.join(directory, 'README.md'), [
    '[![Version](https://img.shields.io/badge/Version-v0.4.0-1D5FD0)](#history)',
    '从 GitHub 安装用量洞察（v0.4.0）：',
    '页脚显示当前版本（如 `v0.4.0`）。',
    '历史记录 v0.4.0 和 v0.4.01',
  ].join('\n') + '\n');
  fs.writeFileSync(path.join(directory, 'plugin-market.json'), '{"plugins":[]}\n');
  fs.writeFileSync(path.join(directory, 'locale', 'zh.json'), '{"meta":{"title":"用量洞察","description":"本地用量"}}\n');
  fs.writeFileSync(path.join(directory, 'locale', 'en.json'), '{"meta":{"title":"Token Insights","description":"Local usage"}}\n');
  return directory;
}

function initFixture(directory, oldTag) {
  run('git', ['init', '--initial-branch=main'], directory);
  run('git', ['config', 'user.name', 'Release Test'], directory);
  run('git', ['config', 'user.email', 'release-test@example.invalid'], directory);
  run('git', ['add', '.'], directory);
  run('git', ['commit', '-m', 'fixture'], directory);
  run('git', ['tag', '-a', oldTag, '-m', oldTag], directory);
}

function dryRun(directory, version) {
  const result = spawnSync(process.execPath, [path.join(directory, 'scripts', 'release.mjs'), version, '--dry-run'], {
    cwd: directory, encoding: 'utf8', windowsHide: true,
  });
  return { ...result, output: `${result.stdout || ''}${result.stderr || ''}` };
}

for (const [name, priorTag, targetVersion, expectedTag] of [
  ['dsh-token-insights', 'v0.4.0', '0.4.0', 'dsh-token-insights-v0.4.0'],
  ['zcode-usage-stats', 'v0.4.0', '0.4.1', 'v0.4.1'],
]) {
  const directory = makeFixture(name);
  try {
    initFixture(directory, priorTag);
    const beforeManifest = fs.readFileSync(path.join(directory, 'package.json'), 'utf8');
    const beforeMarket = fs.readFileSync(path.join(directory, 'plugin-market.json'), 'utf8');
    const result = dryRun(directory, targetVersion);
    assert.equal(result.status, 0, `${name} first/release dry-run accepts the other package line; ${result.output}`);
    assert.match(result.output, new RegExp(`git tag -a ${expectedTag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));
    assert.doesNotMatch(result.output, /git tag -a v0\.4\.0/);
    assert.equal(fs.readFileSync(path.join(directory, 'package.json'), 'utf8'), beforeManifest, 'dry-run leaves package version unchanged');
    assert.equal(fs.readFileSync(path.join(directory, 'plugin-market.json'), 'utf8'), beforeMarket, 'dry-run leaves market unchanged');
    assert.deepEqual(run('git', ['tag', '--list'], directory).split(/\r?\n/), [priorTag], 'dry-run creates no tag');
    assert.equal(run('git', ['status', '--porcelain'], directory), '', 'dry-run leaves a clean worktree');
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
}

const releaseDirectory = makeFixture('dsh-token-insights');
try {
  const sharedEntry = { name: '@amer994/dsh-auto-retry', versions: [
    { version: '0.6.11', source: { type: 'git', commit: 'e95ddb17a012c58e840fb0aa665f882ea935dafd' } },
  ] };
  fs.writeFileSync(path.join(releaseDirectory, 'plugin-market.json'), JSON.stringify({ plugins: [sharedEntry] }) + '\n');
  initFixture(releaseDirectory, 'v0.4.0');
  const codeCommit = run('git', ['rev-parse', 'HEAD'], releaseDirectory);
  const result = spawnSync(process.execPath, [path.join(releaseDirectory, 'scripts', 'release.mjs'), '0.4.0', '--skip-tests'], {
    cwd: releaseDirectory, encoding: 'utf8', windowsHide: true,
  });
  const output = `${result.stdout || ''}${result.stderr || ''}`;
  assert.equal(result.status, 0, `local first-brand release operation completes without network; ${output}`);
  const market = JSON.parse(fs.readFileSync(path.join(releaseDirectory, 'plugin-market.json'), 'utf8'));
  assert.deepEqual(market.plugins.find(item => item.name === sharedEntry.name).versions, sharedEntry.versions, 'real first-release path preserves unrelated shared market entries');
  assert.equal(market.plugins.find(item => item.name === 'dsh-token-insights').versions[0].source.commit, codeCommit, 'market installs the tested source commit, not the later index commit');
  assert.equal(market.plugins.some(item => item.name === 'zcode-usage-stats'), false, 'new Discover index never revives the retired ZCode package');
  assert.equal(run('git', ['rev-parse', 'refs/tags/v0.4.0^{}'], releaseDirectory), codeCommit, 'the old package tag remains unchanged');
  assert.equal(run('git', ['rev-parse', 'refs/tags/dsh-token-insights-v0.4.0^{}'], releaseDirectory), run('git', ['rev-parse', 'HEAD'], releaseDirectory));
  assert.match(output, /git push origin dsh-token-insights-v0\.4\.0/);
  assert.equal(run('git', ['status', '--porcelain'], releaseDirectory), '', 'local release commits and tags form a clean candidate');
} finally {
  fs.rmSync(releaseDirectory, { recursive: true, force: true });
}

const versionBumpDirectory = makeFixture('dsh-token-insights');
try {
  initFixture(versionBumpDirectory, 'dsh-token-insights-v0.4.0');
  const readmePath = path.join(versionBumpDirectory, 'README.md');
  const original = fs.readFileSync(readmePath, 'utf8');
  const preview = dryRun(versionBumpDirectory, '0.4.1');
  assert.equal(preview.status, 0, preview.output);
  assert.equal(fs.readFileSync(readmePath, 'utf8'), original, 'dry-run preserves the current README');
  const result = spawnSync(process.execPath, [path.join(versionBumpDirectory, 'scripts', 'release.mjs'), '0.4.1', '--skip-tests'], {
    cwd: versionBumpDirectory, encoding: 'utf8', windowsHide: true,
  });
  const output = `${result.stdout || ''}${result.stderr || ''}`;
  assert.equal(result.status, 0, `version bump updates a clean new-brand release; ${output}`);
  const readme = fs.readFileSync(readmePath, 'utf8');
  assert.match(readme, /Version-v0\.4\.1/, 'the release version badge follows package.json');
  assert.match(readme, /从 GitHub 安装用量洞察（v0\.4\.1）：/, 'the install instructions follow package.json');
  assert.match(readme, /如 `v0\.4\.1`/, 'the displayed version example follows package.json');
  assert.ok(readme.includes('历史记录 v0.4.0 和 v0.4.01'), 'historical entries and version prefixes stay intact');
  assert.equal(run('git', ['status', '--porcelain'], versionBumpDirectory), '', 'version bump leaves a clean release tree');
} finally {
  fs.rmSync(versionBumpDirectory, { recursive: true, force: true });
}

console.log('release-plan: PASS (dry-run non-mutation + full local first release, shared market entries preserved)');
