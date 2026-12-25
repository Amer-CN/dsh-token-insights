const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const root = path.join(__dirname, '..');

(async () => {
  const market = JSON.parse(fs.readFileSync(path.join(root, 'plugin-market.json'), 'utf8'));
  assert.equal(market.plugins[0]?.name, 'dsh-token-insights', 'current brand is the first Discover result');
  assert.equal(market.plugins.some(plugin => plugin.name === 'zcode-usage-stats'), false, 'the retired ZCode package must not appear in the current Discover index');
  assert.equal(market.plugins.some(plugin => plugin.name === '@amer994/dsh-auto-retry'), false, 'auto-retry is listed only in the personal collection index, not the legacy usage index');

  const release = await import(pathToFileURL(path.join(root, 'scripts', 'release-core.mjs')).href);
  assert.equal(release.releaseTagFor('dsh-token-insights', '0.4.0'), 'dsh-token-insights-v0.4.0');
  assert.equal(release.releaseTagFor('zcode-usage-stats', '0.4.1'), 'v0.4.1');
  assert.equal(release.isNewBrandFirstRelease({ name: 'dsh-token-insights', version: '0.4.0' }, '0.4.0'), true);
  assert.equal(release.isNewBrandFirstRelease({ name: 'zcode-usage-stats', version: '0.4.0' }, '0.4.0'), false);
  assert.throws(() => release.upsertMarketPluginVersion({ plugins: [] }, { packageJson: { name: 'zcode-usage-stats' }, version: '0.4.1', commit: '1'.repeat(40), timestamp: 1, zh: {}, en: {} }), /only updates dsh-token-insights/);
  const fixture = structuredClone(market);
  const existingNewEntry = fixture.plugins.find(p => p.name === 'dsh-token-insights');
  const newHistoryBefore = existingNewEntry?.versions.filter(v => v.version !== '0.4.0') || [];
  const unrelatedEntry = { name: 'other-market-plugin', versions: [{ version: '1.2.3', source: { type: 'npm', registry: 'https://registry.npmjs.org/' } }] };
  fixture.plugins.push(unrelatedEntry);
  const unrelatedBefore = structuredClone(unrelatedEntry);
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const zh = JSON.parse(fs.readFileSync(path.join(root, 'locale/zh.json'), 'utf8'));
  const en = JSON.parse(fs.readFileSync(path.join(root, 'locale/en.json'), 'utf8'));
  release.upsertMarketPluginVersion(fixture, { packageJson: manifest, version: '0.4.0', commit: '1'.repeat(40), timestamp: 1, zh, en });
  assert.deepEqual(fixture.plugins.find(p => p.name === 'other-market-plugin'), unrelatedBefore, 'unrelated market entry stays byte-for-byte equivalent');
  const fixtureNewEntry = fixture.plugins.find(p => p.name === 'dsh-token-insights');
  assert.equal(fixtureNewEntry.icon, 'https://raw.githubusercontent.com/Amer-CN/dsh-token-insights/main/icon.svg', 'git index icon must be absolute same-origin HTTPS');
  assert.equal(fixtureNewEntry.versions.find(v => v.version === '0.4.0').source.commit, '1'.repeat(40));
  assert.deepEqual(fixtureNewEntry.versions.filter(v => v.version !== '0.4.0'), newHistoryBefore, 'new brand releases preserve any other indexed versions');

  assert.equal(fixture.plugins.some(p => p.name === 'zcode-usage-stats'), false, 'new-brand releases do not revive the retired Discover entry');
  console.log('market-release-contract: PASS (current brand first, retired package hidden, shared plugins preserved, icon and tag identity)');
})().catch(error => { console.error(error); process.exitCode = 1; });
