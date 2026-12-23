/* Same repository contains two package release lines; never mix their tags/cache. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'insights-update-'));
process.env.DSH_HOME = path.join(temp, 'home');
process.env.USAGE_STATS_CACHE_DIR = path.join(temp, 'cache');
process.env.USAGE_STATS_SESSIONS_ROOT = path.join(temp, 'sessions');
fs.mkdirSync(process.env.USAGE_STATS_CACHE_DIR, { recursive: true });
const cache = path.join(process.env.USAGE_STATS_CACHE_DIR, 'usage-stats-version.json');
const oldFetch = global.fetch;

(async () => {
  const core = await import(pathToFileURL(path.join(__dirname, '../lib/version-core.mjs')).href);
  const tags = ['v0.4.1', 'dsh-token-insights-v0.4.0', 'dsh-token-insights-v0.5.0-rc.1'];
  assert.equal(core.pickLatest(tags, { prefix: 'dsh-token-insights-v' }), '0.4.0', 'new package must not offer the higher-numbered old bridge');
  assert.equal(core.pickLatest(tags, { prefix: 'v' }), '0.4.1', 'old package must still discover its bridge');
  assert.equal(core.pickLatestFromAtom('<feed><title>Tags</title><entry><title>dsh-token-insights-v0.4.2</title></entry><entry><title>v9.9.9</title></entry></feed>', { prefix: 'dsh-token-insights-v' }), '0.4.2');
  const entry = pathToFileURL(path.join(__dirname, '../lib/index.mjs')).href;
  let fetchCount = 0;
  const urls = [];
  global.fetch = async (url) => { fetchCount++; urls.push(String(url)); return { ok: true, json: async () => tags.map(name => ({ name })) }; };
  async function version() {
    const plugin = await import(`${entry}?fixture=${Math.random()}`);
    const routes = new Map();
    plugin.apply({ effect(fn) { return fn(); }, webServer: { register(route) { routes.set(route.path, route); } }, connection: { requestRejection() {} } });
    const res = { writeHead(status) { this.status = status; }, end(body) { this.body = JSON.parse(body); } };
    await routes.get('/api/usage-stats/version').handler({ url: '/api/usage-stats/version' }, res);
    assert.equal(res.status, 200);
    return res.body;
  }
  for (const identity of [undefined, 'zcode-usage-stats|Amer-CN/zcode-usage-stats|v']) {
    fs.writeFileSync(cache, JSON.stringify({ identity, latest: '99.0.0', checkedAt: Date.now(), source: 'tags-api', error: null }));
    const before = fetchCount;
    const value = await version();
    assert.equal(value.latest, '0.4.0', 'old/missing cache identity cannot supply new package update metadata');
    assert.equal(fetchCount, before + 1);
    assert.equal(value.updateAvailable, false);
    assert.equal(value.repo, 'Amer-CN/dsh-token-insights');
  }
  const saved = JSON.parse(fs.readFileSync(cache, 'utf8'));
  assert.equal(saved.identity, 'dsh-token-insights|Amer-CN/dsh-token-insights|dsh-token-insights-v');
  const before = fetchCount;
  assert.equal((await version()).latest, '0.4.0');
  assert.equal(fetchCount, before, 'same-identity fresh cache remains useful across startup');
  assert.ok(urls.every(url => url.includes('/Amer-CN/dsh-token-insights/')));
  console.log('rename-update-source: PASS (package-specific API/Atom tags, old cache rejected, new cache reused)');
})().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => {
  global.fetch = oldFetch;
  fs.rmSync(temp, { recursive: true, force: true });
});
