const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const root = path.join(__dirname, '..');

(async () => {
  const market = JSON.parse(fs.readFileSync(path.join(root, 'plugin-market.json'), 'utf8'));
  const oldEntry = market.plugins.find(plugin => plugin.name === 'zcode-usage-stats');
  assert.ok(oldEntry, 'old package entry remains for historical packages and bridge version');
  const requiredLegacyVersions = ['0.4.0', '0.3.0', '0.2.0', '0.1.2'];
  for (const version of requiredLegacyVersions) assert.ok(oldEntry.versions.some(item => item.version === version), `legacy history retains ${version}`);
  assert.equal(oldEntry.versions.find(item => item.version === '0.4.0').source.commit, 'f0aeccc0719fa5df5c834af22672f3d155e39da4');

  const release = await import(pathToFileURL(path.join(root, 'scripts', 'release-core.mjs')).href);
  assert.equal(release.releaseTagFor('dsh-token-insights', '0.4.0'), 'dsh-token-insights-v0.4.0');
  assert.equal(release.releaseTagFor('zcode-usage-stats', '0.4.1'), 'v0.4.1');
  assert.equal(release.isNewBrandFirstRelease({ name: 'dsh-token-insights', version: '0.4.0' }, '0.4.0'), true);
  assert.equal(release.isNewBrandFirstRelease({ name: 'zcode-usage-stats', version: '0.4.0' }, '0.4.0'), false);
  const fixture = structuredClone(market);
  const existingNewEntry = fixture.plugins.find(p => p.name === 'dsh-token-insights');
  const newHistoryBefore = existingNewEntry?.versions.filter(v => v.version !== '0.4.0') || [];
  const unrelatedEntry = { name: 'other-market-plugin', versions: [{ version: '1.2.3', source: { type: 'npm', registry: 'https://registry.npmjs.org/' } }] };
  fixture.plugins.push(unrelatedEntry);
  const unrelatedBefore = structuredClone(unrelatedEntry);
  const oldHistoryBefore = structuredClone(oldEntry.versions);
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const zh = JSON.parse(fs.readFileSync(path.join(root, 'locale/zh.json'), 'utf8'));
  const en = JSON.parse(fs.readFileSync(path.join(root, 'locale/en.json'), 'utf8'));
  release.upsertMarketPluginVersion(fixture, { packageJson: manifest, version: '0.4.0', commit: '1'.repeat(40), timestamp: 1, zh, en });
  assert.deepEqual(fixture.plugins.find(p => p.name === 'zcode-usage-stats').versions, oldHistoryBefore, 'existing package history/source is unchanged');
  assert.deepEqual(fixture.plugins.find(p => p.name === 'other-market-plugin'), unrelatedBefore, 'unrelated market entry stays byte-for-byte equivalent');
  const fixtureNewEntry = fixture.plugins.find(p => p.name === 'dsh-token-insights');
  assert.equal(fixtureNewEntry.icon, 'https://raw.githubusercontent.com/Amer-CN/dsh-token-insights/main/icon.svg', 'git index icon must be absolute same-origin HTTPS');
  assert.equal(fixtureNewEntry.versions.find(v => v.version === '0.4.0').source.commit, '1'.repeat(40));
  assert.deepEqual(fixtureNewEntry.versions.filter(v => v.version !== '0.4.0'), newHistoryBefore, 'new brand releases preserve any other indexed versions');

  const bridgePackage = { name: 'zcode-usage-stats', version: '0.4.1', engines: { dsh: '>=0.2.1-rc.1' } };
  const bridgeHistoryBefore = fixture.plugins.find(p => p.name === 'zcode-usage-stats').versions.filter(v => v.version !== '0.4.1');
  release.upsertMarketPluginNpmVersion(fixture, { packageJson: bridgePackage, version: '0.4.1', timestamp: 2, registry: 'https://registry.npmjs.org/' });
  const fixtureBridge = fixture.plugins.find(p => p.name === 'zcode-usage-stats');
  assert.deepEqual(fixtureBridge.versions.find(v => v.version === '0.4.1').source, { type: 'npm', registry: 'https://registry.npmjs.org/' }, 'bridge market source is published npm, not the renamed Git repo');
  assert.deepEqual(fixtureBridge.versions.filter(v => v.version !== '0.4.1'), bridgeHistoryBefore, 'bridge insertion preserves all existing historical source records');
  console.log('market-release-contract: PASS (lifecycle history, unrelated entries, icon, independent package sources/tags)');
})().catch(error => { console.error(error); process.exitCode = 1; });
