const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { pathToFileURL } = require('node:url');

const root = path.join(__dirname, '..');
const reference = path.join(root, 'build/cards/reference');
const read = (name) => fs.readFileSync(path.join(reference, name), 'utf8');
const canonicalBytes = (name, file) => {
  const data = fs.readFileSync(file);
  return /\.(png|ttf)$/.test(name) ? data : Buffer.from(data.toString('utf8').replace(/\r\n/g, '\n'));
};
const hash = (name) => crypto.createHash('sha256').update(canonicalBytes(name, path.join(reference, name))).digest('hex');

(async () => {
  const { ARTWORK_FAMILIES, familyOf, buildCards } = await import(pathToFileURL(path.join(root, 'lib/tier-core.mjs')).href);
  assert.deepEqual([...ARTWORK_FAMILIES].sort(), ['claude', 'deepseek', 'gemini', 'gpt', 'kimi']);
  const days = [{ date: '2026-12-08', total: 500, byModel: [
    { model: 'openai/gpt-5.2', total: 100 }, { model: 'relay/chatgpt-4o', total: 100 }, { model: 'claude-opus-4-6', total: 100 },
    { model: 'google/gemini-2.5-pro', total: 70 }, { model: 'gemini-2.5-flash', total: 30 },
    { model: 'relay/kimi-k2', total: 60 }, { model: 'moonshot-v1-8k', total: 40 },
  ] }];
  assert.equal(familyOf('openai/gpt-5.2').key, 'gpt');
  assert.equal(familyOf('relay/kimi-k2').key, 'kimi');
  assert.equal(familyOf('moonshot-v1-8k').key, 'kimi');
  const cards = buildCards(days, null).cards;
  assert.equal(cards.filter((card) => card.key === 'gpt').length, 1);
  assert.equal(cards.find((card) => card.key === 'gpt').artwork, true);
  assert.equal(cards.find((card) => card.key === 'claude').artwork, true);
  assert.equal(cards.filter((card) => card.key === 'kimi').length, 1);
  assert.equal(cards.find((card) => card.key === 'kimi').artwork, true);
  assert.equal(cards.find((card) => card.key === 'kimi').total, 100);
  assert.equal(cards.find((card) => card.key === 'kimi').activeDays, 1);
  const geminiCards = cards.filter(card => card.key === 'gemini');
  assert.equal(geminiCards.length, 1);
  assert.equal(geminiCards[0].artwork, true);
  assert.equal(geminiCards[0].total, 100);
  assert.equal(hash('gemini-v2-upstream.png'), '23e6430592cb27dcd2d11280611dbe3f7280036ab1b5910d7376e205769ae4a8');
  assert.deepEqual(buildCards([], null).cards, [], 'available artwork does not create a card without usage');
  assert.equal(hash('claude-apprentice-cutout.png'), '7b75520c07d14e575358a6d7cf4054a08110813fcdbc60bcddca629f0642bd30');
  assert.equal(hash('gpt-dragon-cutout.png'), 'bcbf1ede56df90f77f25e6abfc1c9530ca06a0e38acaeff887c4223533516327');
  assert.equal(hash('kimi-cutout.png'), '0466074e9b6e0326307f4b1bba8ef1d952efc4b51e2269456c89b3d76495ac3a');
  assert.equal(hash('noto-serif-sc-kiminiang-600.ttf'), 'b335db05ca8d057a303ffde190fd0fd7055b6623012c58f95cd694fd66f4cf5b');
  assert.equal(hash('claude-tier-parity.css'), 'f4506fbc6c2782b3eec092e7b490b0d2c9d636a0b9de242d3ad8c112975becfc');
  assert.equal(hash('gpt-tiers.css'), 'cd7e051033408743f5445a19e355ed1fd891d0e99f4f19315f5a05950381bda7');
  assert.equal(hash('gpt-ur-aligned.css'), 'e56beebd0491f2374a59c6328c08d3907a4a3d710ab68c8ff39a40f341edf061');
  const manifest = JSON.parse(read('manifest.json'));
  assert.deepEqual(Object.keys(manifest.files).sort(), fs.readdirSync(reference).filter((name) => name !== 'manifest.json').sort());
  for (const [name, expected] of Object.entries(manifest.files)) {
    const data = fs.readFileSync(path.join(reference, name));
    const bytes = /\.(png|ttf)$/.test(name) ? data : Buffer.from(data.toString('utf8').replace(/\r\n/g, '\n'));
    assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'), expected, 'production manifest: ' + name);
  }
  const context = { window: {} };
  vm.runInNewContext(read('model-card-core.js'), context);
  const gpt = context.window.ModelCard.materialOf('gpt');
  assert.equal(gpt.art, 'gpt-dragon-cutout.png');
  assert.equal(gpt.width, 3072);
  assert.equal(gpt.height, 5504);
  assert.equal(gpt.nickname, '龙娘');
  assert.equal(context.window.ModelCard.materialOf('claude').nickname, '大小姐');
  const kimi = context.window.ModelCard.materialOf('kimi');
  assert.equal(kimi.art, 'kimi-cutout.png');
  assert.equal(kimi.width, 1152);
  assert.equal(kimi.height, 2048);
  assert.equal(kimi.nickname, 'Kimi娘');
  assert.equal(kimi.serial, 'KM · 004');
  assert.equal(kimi.mark, 'kimi-mark-pattern.svg');
  assert.equal(kimi.relief, 'kimi-mark.svg');
  assert.equal(kimi.face, '0.48177083 0.14208984 0.07291667 0.03759766');
  assert.match(kimi.alt, /Kimi娘/);
  const { css, runtime } = require('../build/cards/build.cjs').buildCards({ write: false });
  const { CARD_ASSETS } = await import(pathToFileURL(path.join(root, 'lib/card-assets.mjs')).href + '?model-sync');
  for (const name of ['claude-reading-room-mask.svg', 'gpt-dragon-cutout.png', 'gpt-openai-mark.svg',
    'gpt-openai-mark-pattern.svg', 'gpt-openai-mark-foil.svg', 'gpt-scale-engraving.svg',
    'noto-serif-sc-longniang-600.ttf', 'SOURCE.gpt.md', 'SOURCE.gpt-mark.md', 'LICENSE.NotoSerifSC-GPT.txt',
    'gemini-v2-upstream.png', 'gemini-sparkle-foil.svg', 'gemini-coin-cut.svg', 'SOURCE.gemini.md', 'LICENSE.gemini.txt',
    'kimi-cutout.png', 'kimi-mark.svg', 'kimi-mark-pattern.svg', 'kimi-lunar-engraving.svg',
    'kimi-ssr-lunar-scorefield.svg', 'noto-serif-sc-kiminiang-600.ttf', 'SOURCE.kimi.md']) {
    assert.ok(CARD_ASSETS[name], 'asset is served: ' + name);
    assert.deepEqual(canonicalBytes(name, path.join(root, 'assets/cards', name)), canonicalBytes(name, path.join(reference, name)), 'published asset matches the reference: ' + name);
  }
  for (const name of ['claude-reading-room-mask.svg', 'gpt-openai-mark-foil.svg', 'gpt-scale-engraving.svg', 'noto-serif-sc-longniang-600.ttf',
    'gemini-sparkle-foil.svg', 'gemini-coin-cut.svg',
    'kimi-lunar-engraving.svg', 'kimi-ssr-lunar-scorefield.svg', 'noto-serif-sc-kiminiang-600.ttf']) {
    assert.ok(css.includes('/api/usage-stats/card-assets/' + name), 'CSS uses the host route: ' + name);
    assert.ok(!css.includes('url("' + name + '")'), 'no relative asset URL: ' + name);
  }
  assert.ok(runtime.includes('/api/usage-stats/card-assets/gemini-v2-upstream.png'));
  assert.ok(runtime.includes('/api/usage-stats/card-assets/gpt-dragon-cutout.png'));
  for (const name of ['kimi-cutout.png', 'kimi-mark.svg', 'kimi-mark-pattern.svg']) {
    assert.ok(runtime.includes('/api/usage-stats/card-assets/' + name), 'Kimi runtime uses the host route: ' + name);
  }
  assert.ok(runtime.indexOf('window.FullArtStudy=') < runtime.indexOf('delete root.dataset.claudeParityReady'));
  assert.ok(runtime.indexOf('delete root.dataset.claudeParityReady') < runtime.indexOf('const units='));
  assert.ok(runtime.includes('root.dataset.gptFinish = "aligned"'));
  assert.ok(runtime.includes('root.dataset.gptHierarchy = "quiet"'));
  assert.ok(css.includes('folio-room-press'));
  assert.ok(css.includes('data-gpt-hierarchy="quiet"'));
  assert.ok(!runtime.includes('gpt-obsidian-hall.svg'));
  console.log('cards-model-sync: PASS (GPT + Kimi + Gemini families / approved PNGs and CSS / Claude parity / bundled materials and host assets)');
})().catch((error) => { console.error(error); process.exitCode = 1; });
