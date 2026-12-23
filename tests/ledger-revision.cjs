'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const { pathToFileURL } = require('node:url');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'usage-stats-seed-revision-'));
const HOME = path.join(TMP, 'home');
const SESSIONS = path.join(HOME, 'sessions', 'project', 'seeded-child');
const PROFILE = path.join(TMP, 'profile');
const CACHE = path.join(TMP, 'cache');
fs.mkdirSync(SESSIONS, { recursive: true });
fs.mkdirSync(PROFILE, { recursive: true });
fs.mkdirSync(CACHE, { recursive: true });
process.env.DSH_HOME = HOME;
process.env.USAGE_STATS_CACHE_DIR = CACHE;
process.env.USAGE_STATS_NO_WORKERS = '1';
process.env.USAGE_STATS_SCAN_TIMEOUT_MS = '30000';

const ENTRY = pathToFileURL(path.join(__dirname, '..', 'lib', 'index.mjs')).href;
const FILE = path.join(SESSIONS, 'session.v4.jsonl.zstd');
const T0 = new Date(2026, 1, 2, 10, 0, 0).getTime();
const DAY = '2026-02-02';

const header = {
  type: 'session', version: 4, id: 'seeded-child', createdAt: T0,
  cwd: process.cwd(), parentSession: 'seed-parent', isSeeded: true,
  origin: 'subagent', delegationDepth: 1,
};
const inherited = {
  type: 'assistant/message', seq: 1, time: T0,
  data: {
    turn: 1, step: 1,
    message: { role: 'assistant', source: { provider: 'p', model: 'parent-model' } },
    usage: { inputTokens: 100, outputTokens: 10, cacheReadTokens: 20, cacheWriteTokens: 0 },
  },
};
const marker = { type: 'session/end-seed', seq: 2, time: T0 + 1, data: { inherited: true } };
const ownTurnStart = { type: 'turn/start', seq: 3, time: T0 + 2, data: { turn: 2 } };
const ownStep = { type: 'step/end', seq: 4, time: T0 + 3, data: { turn: 2, step: 1 } };
const own = {
  type: 'assistant/message', seq: 5, time: T0 + 4,
  data: {
    turn: 2, step: 1,
    message: { role: 'assistant', source: { provider: 'p', model: 'child-model' } },
    usage: { inputTokens: 7, outputTokens: 2, cacheReadTokens: 1, cacheWriteTokens: 0 },
  },
};
const text = [header, inherited, marker, ownTurnStart, ownStep, own].map(JSON.stringify).join('\n') + '\n';
fs.writeFileSync(FILE, zlib.zstdCompressSync(Buffer.from(text, 'utf8')));
const stat = fs.statSync(FILE);
const oldRevision = `${stat.size}:${Math.floor(stat.mtimeMs)}`;

// Simulate a v4 ledger written by the pre-fix scanner: the file revision is
// current, so a normal incremental scan would incorrectly reuse this inflated row.
const inflated = {
  schema: 4,
  sources: { [FILE]: { rev: oldRevision, sessionKey: 'id:seeded-child' } },
  sessions: {
    'id:seeded-child': {
      id: 'seeded-child', cwd: process.cwd(), label: null,
      created: T0, last: T0 + 3, ver: 4, m: 2,
      t: { [DAY]: 2 },
      u: { [DAY]: { 'parent-model': [100, 10, 20, 0], 'child-model': [7, 2, 1, 0] } },
      h: { [DAY]: { 10: { 'parent-model': [100, 10, 20, 0], 'child-model': [7, 2, 1, 0] } } },
      sourcePath: FILE, sourceRev: oldRevision,
    },
  },
  legacy: { u: {}, t: {}, messageCount: 0, sessionCount: 0 },
};
fs.writeFileSync(path.join(CACHE, 'usage-stats-state.json'), JSON.stringify(inflated));

function makeCtx() {
  const routes = new Map();
  const ctx = {
    effect(acquire) { return acquire(); },
    webServer: { register(route) { routes.set(route.path, route); } },
    connection: { requestRejection() { return undefined; } },
    get(name) { return name === 'profileContext' ? { name: 'seed-test', dir: PROFILE } : null; },
  };
  return { ctx, routes };
}
function makeRes() {
  return {
    statusCode: 0, body: '',
    writeHead(code) { this.statusCode = code; },
    end(body) { this.body = body || ''; },
  };
}
async function query(route) {
  let search = '?refresh=1';
  for (let attempt = 0; attempt < 300; attempt++) {
    const res = makeRes();
    await route.handler({ url: '/api/usage-stats' + search, headers: {} }, res);
    const body = JSON.parse(res.body);
    if (!body.pending && !body.refreshing) return body;
    search = '';
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  throw new Error('seeded revision scan did not settle');
}

(async () => {
  const main = makeCtx();
  const mod = await import(ENTRY);
  mod.apply(main.ctx);
  const summary = await query(main.routes.get('/api/usage-stats'));
  const totals = Object.fromEntries((summary.totals || []).map((row) => [row.model, row.total]));
  assert.deepEqual(totals, { 'child-model': 10 }, 'parser changes invalidate old source revisions before reuse');
  assert.equal(summary.messageCount, 1);
  assert.equal(summary.days[0].turns, 1);
  console.log('ledger-revision: PASS (old inflated rows are rescanned)');
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
