const assert = require('node:assert/strict');
const { createHarness: createNewHarness } = require('./client-harness.cjs');
const fs = require('node:fs');
const path = require('node:path');
const bridgeHarness = process.env.DSH_BRIDGE_TEST_HARNESS || path.join(__dirname, '../../zcode-usage-stats-bridge/tests/client-harness.cjs');
if (!fs.existsSync(bridgeHarness)) throw new Error(`Old bridge harness is required; set DSH_BRIDGE_TEST_HARNESS (looked for ${bridgeHarness})`);
const { createHarness: createOldHarness } = require(bridgeHarness);

class SharedStorage {
  constructor() { this.values = new Map(); }
  get length() { return this.values.size; }
  key(index) { return [...this.values.keys()][index] ?? null; }
  getItem(key) { return this.values.get(String(key)) ?? null; }
  setItem(key, value) { this.values.set(String(key), String(value)); }
  removeItem(key) { this.values.delete(String(key)); }
  clear() { this.values.clear(); }
}
const activeRange = h => {
  const rangebox = h.findByClass('ust-rangebox');
  return h.findAll(n => h.hasClass(n, 'ust-tab') && h.hasClass(n, 'active') && h.findIn(rangebox, child => child === n)).map(n => h.textOf(n));
};
const albumLabels = h => h.nodesOfClass('ust-album-item').map(n => n.props['aria-label']);
const activeSort = h => {
  const sortbox = h.findByClass('ust-album-sort');
  return h.findAll(n => h.hasClass(n, 'ust-tab') && h.hasClass(n, 'active') && h.findIn(sortbox, child => child === n)).map(n => h.textOf(n));
};

(async () => {
  const storage = new SharedStorage();
  storage.setItem('zcode-usage-stats:range:v1', JSON.stringify({ id: 'yesterday' }));
  storage.setItem('dsh-token-insights:range:v1', JSON.stringify({ id: 'today' }));

  const fresh = createNewHarness({ storage });
  await fresh.mount();
  assert.deepEqual(activeRange(fresh), ['昨天'], 'new package honors the legacy primary value during the bridge window');
  await fresh.click('近 7 天');
  fresh.unmount();
  assert.equal(storage.getItem('zcode-usage-stats:range:v1'), JSON.stringify({ id: 'last7' }));
  assert.equal(storage.getItem('dsh-token-insights:range:v1'), JSON.stringify({ id: 'last7' }));

  const old = createOldHarness({ storage });
  await old.mount();
  assert.deepEqual(activeRange(old), ['近 7 天'], 'old bridge observes the change made by the new package');
  await old.click('昨天');
  old.unmount();
  assert.equal(storage.getItem('zcode-usage-stats:range:v1'), JSON.stringify({ id: 'yesterday' }));
  assert.equal(storage.getItem('dsh-token-insights:range:v1'), JSON.stringify({ id: 'yesterday' }));

  const afterDowngrade = createNewHarness({ storage });
  await afterDowngrade.mount();
  assert.deepEqual(activeRange(afterDowngrade), ['昨天'], 'new package observes changes made while downgraded to old bridge');
  assert.ok(afterDowngrade.findByClass('ust-migration-banner') === null, 'new package has no legacy bridge banner');
  afterDowngrade.unmount();

  storage.setItem('zcode-usage-stats:album-sort:v1', 'name');
  storage.setItem('dsh-token-insights:album-sort:v1', 'tier');
  const cardsForSort = { algorithm: 'adaptive-v1', base: 100, error: null, cards: [
    { key: 'beta', label: 'Beta', tier: 'R', artwork: false, total: 900, activeDays: 1, equivDays: 1, next: null },
    { key: 'alpha', label: 'Alpha', tier: 'N', artwork: false, total: 10, activeDays: 1, equivDays: .1, next: null },
  ] };
  const withCards = (h) => h.setResponder(req => req.path === '/api/usage-stats'
    ? { status: 200, body: { ...h.summaryBody(), cards: cardsForSort } } : undefined);
  const freshSort = createNewHarness({ storage });
  withCards(freshSort);
  await freshSort.mount();
  await freshSort.click('卡册');
  assert.deepEqual(activeSort(freshSort), ['名称']);
  assert.deepEqual(albumLabels(freshSort), ['Alpha 收藏卡', 'Beta 收藏卡']);
  await freshSort.click('用量');
  assert.deepEqual(albumLabels(freshSort), ['Beta 收藏卡', 'Alpha 收藏卡']);
  freshSort.unmount();
  assert.equal(storage.getItem('zcode-usage-stats:album-sort:v1'), 'usage');
  assert.equal(storage.getItem('dsh-token-insights:album-sort:v1'), 'usage');

  const oldSort = createOldHarness({ storage });
  withCards(oldSort);
  await oldSort.mount();
  await oldSort.click('卡册');
  assert.deepEqual(activeSort(oldSort), ['用量']);
  assert.deepEqual(albumLabels(oldSort), ['Beta 收藏卡', 'Alpha 收藏卡']);
  await oldSort.click('等级');
  assert.deepEqual(albumLabels(oldSort), ['Beta 收藏卡', 'Alpha 收藏卡']);
  oldSort.unmount();
  assert.equal(storage.getItem('zcode-usage-stats:album-sort:v1'), 'tier');
  assert.equal(storage.getItem('dsh-token-insights:album-sort:v1'), 'tier');

  const finalSort = createNewHarness({ storage });
  withCards(finalSort);
  await finalSort.mount();
  await finalSort.click('卡册');
  assert.deepEqual(activeSort(finalSort), ['等级']);
  assert.deepEqual(albumLabels(finalSort), ['Beta 收藏卡', 'Alpha 收藏卡']);
  finalSort.unmount();
  console.log('rename-cross-package: PASS (range+album-sort new→bridge→new, one package/UI per mount)');
})().catch(error => { console.error(error); process.exitCode = 1; });
