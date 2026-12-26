const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { createHarness } = require('./client-harness.cjs');

(async () => {
  const readme = fs.readFileSync(path.join(__dirname, '..', 'README.md'), 'utf8');
  const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
  const versionCore = await import(pathToFileURL(path.join(__dirname, '..', 'lib', 'version-core.mjs')).href);
  assert.equal(versionCore.PACKAGE_NAME, 'zcode-usage-stats');
  assert.equal(versionCore.RELEASE_REPOSITORY, 'Amer-CN/dsh-token-insights');
  assert.equal(versionCore.RELEASE_TAG_PREFIX, 'v');
  assert.equal(versionCore.pickLatest(['dsh-token-insights-v0.4.0', 'v0.4.0', 'v0.4.1'], { prefix: 'v' }), '0.4.1');
  assert.equal(pkg.dsh.compatibility.dshReleases['0.4.0-alpha.1'], 'compatible', 'the bridge current-DSH status follows an installed-runtime gate');
  assert.ok(readme.includes('兼容桥接版本 `' + pkg.version + '`'), 'old package README identifies the bridge release');
  assert.match(readme, /dsh plugin --profile web add dsh-token-insights@0\.4\.4/, 'new installs are directed to the currently published new package');
  assert.match(readme, /不要同时启用两个包/, 'migration documentation prevents duplicate shared routes');
  assert.match(readme, /raw\.githubusercontent\.com\/Amer-CN\/dsh-token-insights\/main\/plugin-market\.json/, 'market docs use the renamed repository');
  assert.doesNotMatch(readme, /dsh plugin --profile web add github:Amer-CN\/zcode-usage-stats/, 'legacy GitHub install is not offered from the renamed repository');
  const h = createHarness();
  await h.mount();
  const migration = h.findByClass('ust-migration-banner');
  assert.ok(migration, 'old package bridge must display a migration notice without depending on a higher semver');
  const text = h.textOf(migration);
  assert.match(text, /用量洞察/);
  assert.match(text, /dsh-token-insights/);
  assert.match(text, /旧包/);
  const link = h.findIn(migration, n => n.host === 'a');
  assert.equal(link?.props.href, 'https://github.com/Amer-CN/dsh-token-insights');
  assert.equal(h.requests('/api/usage-stats').length, 1, 'bridge does not alter the existing stats route');
  assert.equal(h.requests('/api/usage-stats/cards/upgrade').length, 0, 'migration notice does not change card actions');
  h.unmount();
  for (const failure of ['http', 'network']) {
    const offline = createHarness();
    offline.setResponder(req => {
      if (req.path !== '/api/usage-stats/version') return undefined;
      if (failure === 'network') throw new Error('offline version check');
      return { status: 503, body: { error: 'offline' } };
    });
    await offline.mount();
    const notice = offline.findByClass('ust-migration-banner');
    assert.ok(notice, `migration notice is local and remains visible when version check fails: ${failure}`);
    assert.match(offline.textOf(notice), /dsh-token-insights/);
    assert.equal(offline.requests('/api/usage-stats').length, 1, 'offline update check does not change statistics route');
    offline.unmount();
  }
  console.log('rename-bridge-ui: PASS (migration notice/link, unchanged statistics and routes)');
})().catch(error => { console.error(error); process.exitCode = 1; });
