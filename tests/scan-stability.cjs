// Fault injection at filesystem boundaries; never reads a real DSH home.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { syncBuiltinESMExports } = require('node:module');
const { spawnSync } = require('node:child_process');
const { performance } = require('node:perf_hooks');
const tick = () => new Promise((resolve) => setImmediate(resolve));

const CASES = ['canonical', 'canonical-unproven-retain', 'canonical-force-retain-rank', 'canonical-reuse', 'reuse-checkpoint', 'same-millisecond-rewrite', 'exact-total', 'stat-eacces', 'bad-row', 'legacy-recovery', 'legacy-post-cache', 'cache-eacces', 'incomplete-state', 'healthy-append', 'migration', 'enoent', 'timeout-cooldown', 'write-failure-cooldown', 'directory-cold'];
CASES.push('performance-benchmark');
const selected = process.argv[2];
if (!selected) {
  let failed = 0;
  for (const name of CASES) {
    const result = spawnSync(process.execPath, [__filename, name], { stdio: 'inherit', timeout: 12000 });
    if (result.error) console.error(result.error);
    if (result.status !== 0) failed++;
  }
  console.log(`scan-stability: ${CASES.length - failed}/${CASES.length} cases passed`);
  process.exitCode = failed ? 1 : 0;
} else {
  assert.ok(CASES.includes(selected), 'known test case');
  run(selected).catch((error) => { console.error(error); process.exitCode = 1; });
}

function deferred() { let resolve; const promise = new Promise((yes) => { resolve = yes; }); return { promise, resolve }; }
async function drain() { for (let i = 0; i < 6; i++) await tick(); }
async function until(check, label) {
  const limit = performance.now() + 2500;
  while (performance.now() < limit) {
    const value = await check();
    if (value) return value;
    await new Promise((resolve) => setTimeout(resolve, 2));
  }
  throw new Error('Timed out: ' + label);
}

async function run(name) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'scan-stability-'));
  const home = path.join(tmp, 'home'), sessions = path.join(home, 'sessions'), cache = path.join(tmp, 'cache');
  const statePath = path.join(cache, 'usage-stats-state.json'), snapshotPath = path.join(cache, 'usage-stats-snapshot.json');
  fs.mkdirSync(cache, { recursive: true });
  fs.mkdirSync(sessions, { recursive: true });
  process.env.DSH_HOME = home;
  process.env.USAGE_STATS_SESSIONS_ROOT = sessions;
  process.env.USAGE_STATS_CACHE_DIR = cache;
  process.env.USAGE_STATS_NO_WORKERS = '1';
  process.env.USAGE_STATS_SCAN_TIMEOUT_MS = '30000';
  process.env.USAGE_CACHE = '';
  const ioNames = ['readdir', 'rename', 'readFile', 'writeFile', 'mkdir', 'stat'];
  const originalIO = Object.fromEntries(ioNames.map((key) => [key, fsp[key]]));
  const originalReaddir = fsp.readdir, originalRename = fsp.rename, originalRead = fsp.readFile;
  const originalNow = Date.now, originalFetch = global.fetch;
  let pendingIO = 0;
  const settle = () => until(async () => { await drain(); return pendingIO === 0; }, 'filesystem operations settle');
  const faults = new Map();
  const statFaultPaths = new Set();
  const readFaultPaths = new Set();
  const syntheticMtimes = new Map();
  const counter = { scans: 0, blocked: 0, snapshotFailure: 0, sessionReads: 0, sessionReadBytes: 0 };
  const sessionReadPaths = [];
  let stateWrites = 0;
  let rootGate = null;
  let now = 1800000000000;
  let failSnapshot = false;
  Date.now = () => now;
  global.fetch = async () => { throw new Error('network must not be used by scan tests'); };
  fsp.readdir = async (dir, ...args) => {
    const resolved = path.resolve(String(dir));
    assert.ok(resolved.startsWith(path.resolve(tmp)), 'discovery stays inside temporary fixtures');
    if (resolved === sessions) { counter.scans++; if (rootGate) await rootGate.promise; }
    const code = faults.get(resolved);
    if (code) { counter.blocked++; throw Object.assign(new Error('synthetic directory denial'), { code }); }
    return originalReaddir(dir, ...args);
  };
  fsp.rename = async (from, to) => {
    if (failSnapshot && String(to) === snapshotPath) {
      counter.snapshotFailure++;
      throw Object.assign(new Error('synthetic snapshot rename denied'), { code: 'EPERM' });
    }
    return originalRename(from, to);
  };
  fsp.readFile = async (file, ...args) => {
    if (readFaultPaths.has(path.resolve(String(file)))) {
      throw Object.assign(new Error('synthetic cache read denial'), { code: 'EACCES' });
    }
    const isSession = String(file).startsWith(sessions + path.sep) && String(file).endsWith('.jsonl');
    if (isSession) { counter.sessionReads++; sessionReadPaths.push(String(file)); }
    const content = await originalRead(file, ...args);
    if (isSession) counter.sessionReadBytes += Buffer.byteLength(content);
    return content;
  };
  fsp.stat = async (file, ...args) => {
    if (statFaultPaths.has(path.resolve(String(file)))) {
      throw Object.assign(new Error('synthetic stat denial'), { code: 'EACCES' });
    }
    const result = await originalIO.stat(file, ...args);
    const replacement = syntheticMtimes.get(path.resolve(String(file)));
    return replacement === undefined ? result : { size: result.size, mtimeMs: replacement };
  };
  for (const key of ioNames) {
    const operation = fsp[key];
    fsp[key] = async (...args) => {
      pendingIO++;
      try {
        if (key === 'writeFile' && String(args[0]).replace(/\.tmp$/, '') === statePath) stateWrites++;
        return await operation(...args);
      }
      finally { pendingIO--; }
    };
  }
  syncBuiltinESMExports();
  let route;
  function writeSession(project, folder, id, version, total) {
    const dir = path.join(sessions, project, folder);
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `session.v${version}.jsonl`);
    const header = { type: 'session', version, id, createdAt: 1761958800000, cwd: '/synthetic/' + project };
    const event = { type: 'assistant/message', time: 1761958860000, data: { model: 'fixture-model', usage: { inputTokens: total, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 } } };
    fs.writeFileSync(file, JSON.stringify(header) + '\n' + JSON.stringify(event) + '\n');
    // Pin revisions without relying on filesystem timestamp granularity.
    fs.utimesSync(file, new Date(now), new Date(now));
    return file;
  }
  function writeRawSession(project, folder, id, total, padding = '') {
    const dir = path.join(sessions, project, folder);
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, 'session.v4.jsonl');
    const header = { type: 'session', version: 4, id, createdAt: 1761958800000, cwd: '/synthetic/' + project, padding };
    const event = { type: 'assistant/message', time: 1761958860000, data: {
      model: 'fixture-model',
      message: { role: 'assistant', source: { provider: 'p', model: 'fixture-model' } },
      usage: { inputTokens: total, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 },
    } };
    fs.writeFileSync(file, JSON.stringify(header) + '\n' + JSON.stringify(event) + '\n');
    fs.utimesSync(file, new Date(now), new Date(now));
    return file;
  }
  async function start(restart = '') {
    const entry = pathToFileURL(path.join(__dirname, '../lib/index.mjs')).href;
    const mod = await import(entry + '?scan-stability=' + name + restart);
    const routes = new Map();
    mod.apply({ effect(acquire) { return acquire(); }, webServer: { register(item) { routes.set(item.path, item); } }, connection: { requestRejection() { return undefined; } } });
    route = routes.get('/api/usage-stats');
    assert.ok(route);
  }
  async function request(search = '') {
    const res = { statusCode: 0, writeHead(status) { this.statusCode = status; }, end(body) { this.body = body; } };
    await route.handler({ url: '/api/usage-stats' + search, headers: {} }, res);
    return { status: res.statusCode, json: JSON.parse(res.body) };
  }
  async function complete(search = '?refresh=1') {
    await request(search);
    return until(async () => {
      const value = await request();
      assert.equal(value.status, 200);
      return !value.json.pending && !value.json.refreshing ? value.json : null;
    }, 'complete scan');
  }
  const bytes = (file) => fs.readFileSync(file, 'utf8');
  const watchdog = setTimeout(() => { console.error('scan-stability watchdog: ' + name); process.exit(1); }, 10000);
  try {
    if (name === 'performance-benchmark') {
      // Regressions caught: unnecessary content reads, stale changed winners,
      // duplicate counting, and downgrading retained v4 history to a v3 copy.
      // One directory evolves through all four scenarios; workers stay disabled
      // so the fs wrapper sees every production session read in this process.
      const rows = [];
      const winner = writeRawSession('bench-winner', 'current', 'bench-shared', 30, 'x'.repeat(4096));
      const copy = writeSession('bench-copy', 'old', 'bench-shared', 3, 9);
      const other = writeRawSession('bench-other', 'current', 'bench-other', 10);
      await start();
      async function measure(scenario, expected) {
        await settle();
        const beforeBytes = counter.sessionReadBytes;
        const beforeReads = counter.sessionReads;
        const beforePaths = sessionReadPaths.length;
        const started = performance.now();
        const result = await complete();
        await settle();
        const elapsedMs = Number((performance.now() - started).toFixed(3));
        const snapshot = JSON.parse(bytes(snapshotPath));
        const entry = snapshot.sessions.find((item) => item.id === 'bench-shared');
        assert.ok(entry, 'published snapshot contains canonical winner');
        // These fixtures carry input tokens only; expectations are hand-derived.
        const winnerTotal = Object.values(entry.u).reduce((sum, models) =>
          sum + Object.values(models).reduce((subtotal, buckets) => subtotal + buckets[0], 0), 0);
        const row = { scenario, read: result.scan.read, reused: result.scan.reused,
          failed: result.scan.failed, wrapperReadBytes: counter.sessionReadBytes - beforeBytes,
          elapsedMs, grandTotal: result.grandTotal, winnerTotal };
        assert.equal(result.partial, false, scenario + ': complete snapshot');
        for (const key of ['read', 'reused', 'failed', 'grandTotal', 'winnerTotal']) {
          assert.equal(row[key], expected[key], scenario + ': ' + key);
        }
        assert.equal(counter.sessionReads - beforeReads, expected.read, scenario + ': wrapper read calls');
        assert.equal(row.wrapperReadBytes, expected.bytes, scenario + ': actual content read bytes');
        assert.deepEqual(sessionReadPaths.slice(beforePaths).sort(), [...expected.paths].sort(),
          scenario + ': only required source paths are read');
        assert.ok(Number.isFinite(elapsedMs) && elapsedMs >= 0, 'wall time is observational, not a speed threshold');
        rows.push(row);
        console.log('scan-benchmark ' + JSON.stringify(row));
      }
      await measure('cold', { read: 3, reused: 0, failed: 0, grandTotal: 40, winnerTotal: 30,
        bytes: [winner, copy, other].reduce((sum, file) => sum + fs.statSync(file).size, 0), paths: [winner, copy, other] });
      await measure('warm unchanged', { read: 0, reused: 3, failed: 0, grandTotal: 40, winnerTotal: 30,
        bytes: 0, paths: [] });
      now += 100;
      writeRawSession('bench-winner', 'current', 'bench-shared', 45, 'y'.repeat(4096));
      await measure('changed winner', { read: 1, reused: 2, failed: 0, grandTotal: 55, winnerTotal: 45,
        bytes: fs.statSync(winner).size, paths: [winner] });
      // Delete only the explicit mkdtemp-owned winner: the lower-format copy
      // remains, but cannot replace the retained canonical contribution.
      assert.ok(winner.startsWith(tmp + path.sep));
      fs.unlinkSync(winner);
      await measure('canonical retain', { read: 0, reused: 2, failed: 0, grandTotal: 55, winnerTotal: 45,
        bytes: 0, paths: [] });
      assert.deepEqual(rows.map((row) => row.scenario),
        ['cold', 'warm unchanged', 'changed winner', 'canonical retain'],
        'benchmark must measure all four synthetic scenarios');
    } else if (name === 'canonical') {
      writeSession('a-hidden', 'canonical', 'shared-id', 4, 23);
      writeSession('z-visible', 'old-copy', 'shared-id', 3, 11);
      await start();
      const baseline = await complete();
      assert.equal(baseline.grandTotal, 23);
      const stateBefore = bytes(statePath), snapshotBefore = bytes(snapshotPath);
      now += 100;
      writeSession('z-visible', 'old-copy', 'shared-id', 3, 5);
      faults.set(path.join(sessions, 'a-hidden'), 'EACCES');
      const failed = await complete();
      assert.equal(failed.grandTotal, 23, 'incomplete discovery cannot replace hidden canonical with older copy');
      assert.equal(failed.partial, true);
      assert.equal(failed.scan.directoryFailures, 1);
      assert.ok(failed.warnings.some((warning) => warning.includes('EACCES')));
      assert.equal(failed.generation, baseline.generation, 'no partial snapshot is published');
      assert.equal(bytes(statePath), stateBefore, 'failed discovery does not advance source revisions');
      assert.equal(bytes(snapshotPath), snapshotBefore);
      faults.clear(); faults.set(sessions, 'EIO');
      const rootFailure = await complete();
      assert.equal(rootFailure.grandTotal, 23);
      assert.equal(rootFailure.partial, true);
      assert.ok(rootFailure.warnings.some((warning) => warning.includes('EIO')));
      assert.ok(!rootFailure.warnings.some((warning) => warning.includes('会话目录为空')));
      faults.clear();
      const recovered = await complete();
      assert.equal(recovered.grandTotal, 23);
      assert.equal(recovered.partial, false);
      assert.equal(recovered.scan.directoryFailures, 0);
      assert.notEqual(recovered.generation, baseline.generation);
      assert.equal((await complete()).grandTotal, 23, 'complete recovery is idempotent');
    } else if (name === 'canonical-unproven-retain') {
      const file = writeRawSession('unproven', 'copy', 'unproven-id', 5);
      const info = fs.statSync(file);
      const rev = `${info.size}:${info.mtimeMs}:precision-audit-v6`;
      const retained = {
        id: 'unproven-id', cwd: '/synthetic/unproven', label: null, created: 1761958800000,
        last: 1761958860000, ver: 4, m: 1, t: {},
        u: { '2025-11-01': { 'fixture-model': [99, 0, 0, 0] } },
        h: { '2025-11-01': { 10: { 'fixture-model': [99, 0, 0, 0] } } },
      };
      fs.writeFileSync(statePath, JSON.stringify({
        schema: 4, sources: { [file]: { rev, sessionKey: 'id:unproven-id' } },
        sessions: { 'id:unproven-id': retained },
        legacy: { u: {}, t: {}, messageCount: 0, sessionCount: 0 },
        ledgerGeneration: 'retained-history', ledgerComplete: true,
      }));
      await start();
      const result = await complete();
      assert.equal(result.grandTotal, 99, 'unproven history must not be replaced by a guessed source');
      assert.equal(result.scan.read, 0, 'retained history must not materialize a discarded candidate');
      assert.equal(result.scan.reused, 1);
      assert.equal(result.partial, false);
      const saved = JSON.parse(bytes(statePath)).sessions['id:unproven-id'];
      assert.deepEqual(saved.u, retained.u);
      assert.ok(!saved.sourcePath && !saved.canonicalSource, 'retaining history must not invent provenance');
    } else if (name === 'canonical-force-retain-rank') {
      const live = writeSession('rank-low', 'copy', 'rank-id', 3, 5);
      const missing = path.join(sessions, 'rank-high', 'canonical', 'session.v4.jsonl');
      const info = fs.statSync(live);
      const rev = `${info.size}:${info.mtimeMs}:precision-audit-v6`;
      fs.writeFileSync(statePath, JSON.stringify({
        schema: 4,
        sources: { [live]: { rev, sessionKey: 'id:rank-id' } },
        sessions: { 'id:rank-id': {
          id: 'rank-id', cwd: '/synthetic/rank-high', label: null, created: 1761958800000,
          last: 1761958860000, ver: 4, m: 1, t: {},
          u: { '2025-11-01': { 'fixture-model': [99, 0, 0, 0] } },
          h: { '2025-11-01': { 10: { 'fixture-model': [99, 0, 0, 0] } } },
          sourcePath: missing, sourceRev: '999:1800000000100:precision-audit-v6',
          canonicalSource: { path: missing, ver: 4, size: 999, mtimeMs: 1800000000100, mtimeExact: true },
        } },
        legacy: { u: {}, t: {}, messageCount: 0, sessionCount: 0 },
        ledgerGeneration: 'incomplete-rank-history', ledgerComplete: false,
      }));
      await start();
      const result = await complete();
      assert.equal(result.grandTotal, 99, 'force recovery must not downgrade deleted higher-rank canonical history');
      assert.equal(result.partial, false, 'rank-protected recovery remains complete');
    } else if (name === 'canonical-reuse') {
      const sourceA = writeRawSession('a-large', 'canonical', 'shared-reuse', 30, 'a'.repeat(1600));
      const sourceB = writeRawSession('b-small', 'copy', 'shared-reuse', 20, 'b'.repeat(700));
      const sourceV4 = writeRawSession('c-current', 'canonical', 'shared-version', 10, '');
      const sourceV3Dir = path.join(sessions, 'd-old', 'copy');
      fs.mkdirSync(sourceV3Dir, { recursive: true });
      const sourceV3 = path.join(sourceV3Dir, 'session.v3.jsonl');
      fs.writeFileSync(sourceV3, JSON.stringify({ type: 'session', version: 3, id: 'shared-version', createdAt: 1761958800000, cwd: '/synthetic/d-old', padding: 'v'.repeat(1800) }) + '\n'
        + JSON.stringify({ type: 'assistant/message', time: 1761958860000, data: {
          model: 'fixture-model', message: { role: 'assistant', source: { provider: 'p', model: 'fixture-model' } },
          usage: { inputTokens: 99, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 },
        } }) + '\n');
      fs.utimesSync(sourceV3, new Date(now), new Date(now));
      assert.ok(fs.statSync(sourceA).size > fs.statSync(sourceB).size, 'source A is initially canonical by size');
      assert.ok(fs.statSync(sourceV3).size > fs.statSync(sourceV4).size, 'lower-format copy is larger than current source');
      await start();
      assert.equal((await complete()).grandTotal, 40, 'the highest format is canonical even when its copy is smaller');
      now += 100;
      writeRawSession('a-large', 'canonical', 'shared-reuse', 4, '');
      assert.ok(fs.statSync(sourceA).size < fs.statSync(sourceB).size, 'the unchanged copy becomes canonical by size');
      const selectedCopy = await complete();
      assert.equal(selectedCopy.grandTotal, 30, 'winner must be reparsed when a reused copy becomes canonical');
      assert.equal(selectedCopy.partial, false);
      assert.equal((await complete()).grandTotal, 30, 'canonical switch remains stable on the next incremental refresh');
      now += 100;
      writeRawSession('c-current', 'canonical', 'shared-version', 15, 'w'.repeat(1400));
      const formatWinner = await complete();
      assert.equal(formatWinner.grandTotal, 35, 'a reused v3 file cannot outrank a changed v4 canonical source');
    } else if (name === 'reuse-checkpoint') {
      writeSession('reuse-a', 'source', 'reuse-a', 4, 10);
      writeSession('reuse-b', 'source', 'reuse-b', 4, 20);
      await start();
      const baseline = await complete();
      assert.equal(baseline.grandTotal, 30);
      assert.equal(baseline.scan.read, 2);
      const baselineStateWrites = stateWrites;
      const baselineState = bytes(statePath);
      now += 6001;
      const reused = await complete();
      assert.equal(reused.grandTotal, 30);
      assert.equal(reused.scan.read, 0, 'revision-matching refresh must not read session files');
      assert.equal(reused.scan.reused, 2, 'revision-matching refresh must reuse every session');
      assert.equal(stateWrites, baselineStateWrites + 2,
        'pure reuse may write only the two state markers required by the snapshot commit, not an intermediate checkpoint');
      assert.notEqual(bytes(statePath), baselineState, 'final state marker records the newly published generation');
      assert.equal(JSON.parse(bytes(statePath)).snapshotGeneration, reused.generation,
        'final state marker remains consistent with the published snapshot');
    } else if (name === 'same-millisecond-rewrite') {
      const file = writeRawSession('revision', 'same-path', 'same-ms-id', 30);
      const floor = 1800000000000;
      syntheticMtimes.set(path.resolve(file), floor + 0.1);
      await start();
      assert.equal((await complete()).grandTotal, 30);
      writeRawSession('revision', 'same-path', 'same-ms-id', 40);
      syntheticMtimes.set(path.resolve(file), floor + 0.8);
      const updated = await complete();
      assert.equal(updated.grandTotal, 40, 'same-length rewrite inside one millisecond must invalidate the source revision');
      assert.equal(updated.scan.read, 1);
    } else if (name === 'exact-total') {
      const dir = path.join(sessions, 'exact-total', 'source');
      fs.mkdirSync(dir, { recursive: true });
      const file = path.join(dir, 'session.v4.jsonl');
      const header = { type: 'session', version: 4, id: 'exact-total-id', createdAt: 1761958800000, cwd: '/synthetic/exact-total' };
      const event = { type: 'assistant/message', time: 1761958860000, data: {
        model: 'exact-model', message: { role: 'assistant', source: { provider: 'p', model: 'exact-model' } },
        usage: { inputTokens: 10, outputTokens: 5, totalTokens: 100 },
      } };
      const conflict = { type: 'assistant/message', time: 1761958860001, data: {
        model: 'conflict-model', message: { role: 'assistant', source: { provider: 'p', model: 'conflict-model' } },
        usage: { inputTokens: 10, outputTokens: 1, totalTokens: 3 },
      } };
      fs.writeFileSync(file, [header, event, conflict].map(JSON.stringify).join('\n') + '\n');
      await start();
      const result = await complete();
      assert.equal(result.grandTotal, 111, 'valid exact total is used; contradictory lower total fails closed to known buckets');
      const exact = result.totals.find((row) => row.model === 'exact-model');
      const inconsistent = result.totals.find((row) => row.model === 'conflict-model');
      assert.equal(exact.adjustment, 85, 'unbucketed exact remainder stays separate from cache fields');
      assert.equal(exact.cacheUnknown, 1, 'omitted cache buckets remain marked unknown');
      assert.equal(inconsistent.total, 11, 'invalid lower exact total cannot understate known buckets');
      assert.equal(inconsistent.totalConflict, 1);
      assert.ok(result.warnings.some((warning) => warning.includes('totalTokens')));
    } else if (name === 'stat-eacces') {
      const file = writeRawSession('blocked', 'source', 'stat-id', 25);
      await start();
      assert.equal((await complete()).grandTotal, 25);
      now += 100;
      writeRawSession('blocked', 'source', 'stat-id', 40);
      statFaultPaths.add(path.resolve(file));
      const blocked = await complete();
      assert.equal(blocked.partial, true, 'a stat failure cannot publish as a complete scan');
      assert.equal(blocked.scan.failed, 1, 'stat failure is counted as a failed session');
      assert.ok(blocked.warnings.some((warning) => warning.includes('EACCES')));
      statFaultPaths.clear();
      assert.equal((await complete()).grandTotal, 40, 'the file is retried after stat access recovers');
    } else if (name === 'bad-row') {
      const file = writeRawSession('bad-row', 'source', 'bad-row-id', 7);
      await start();
      assert.equal((await complete()).grandTotal, 7);
      now += 100;
      fs.appendFileSync(file, '{"type":"assistant/message","data":{"usage":{"inputTokens":99');
      const result = await complete();
      assert.equal(result.partial, true, 'a corrupt usage-bearing row cannot be silently accepted as complete');
      assert.equal(result.grandTotal, 7, 'last known contribution survives the corrupt revision');
      assert.equal(result.scan.failed, 1);
      assert.ok(result.warnings.some((warning) => warning.includes('读取失败')));
    } else if (name === 'legacy-recovery') {
      const file = writeRawSession('legacy', 'source', 'legacy-id', 25);
      fs.writeFileSync(statePath, JSON.stringify({ schema: 3, files: {} }));
      fs.writeFileSync(path.join(cache, 'usage-stats-cache.json'), JSON.stringify({
        ok: true, schemaVersion: 3, generatedAt: 1761959000000,
        sessionCount: 1, messageCount: 1,
        days: [{ date: '2025-11-01', total: 25, turns: 1, byModel: [{
          model: 'fixture-model', input: 25, output: 0, cacheRead: 0, cacheWrite: 0, total: 25,
        }] }],
      }));
      // The aggregate cache has no identity for this file. Keep its original
      // bytes until the complete migration can compare all current logs.
      fs.writeFileSync(file, JSON.stringify({ type: 'session', version: 4, id: 'legacy-id', createdAt: 1761958800000 }) + '\n{"type":"assistant/message"\n');
      await start();
      const blocked = await request('?refresh=1');
      assert.equal(blocked.status, 200);
      await until(() => counter.sessionReads > 0, 'migration source read attempted');
      await settle();
      const incomplete = await request();
      assert.equal(incomplete.json.days.reduce((sum, day) => sum + day.total, 0), 25);
      assert.equal(incomplete.json.partial, true, 'an incomplete v3 migration remains disclosed as partial');
      assert.equal(JSON.parse(bytes(statePath)).schema, 3, 'failed migration preserves its v3 input');
      writeRawSession('legacy', 'source', 'legacy-id', 25);
      const recovered = await complete();
      assert.equal(recovered.grandTotal, 25, 'the restored source explains the cache contribution instead of doubling it');
      assert.equal(recovered.partial, false);
      assert.equal(JSON.parse(bytes(statePath)).schema, 4);
    } else if (name === 'legacy-post-cache') {
      writeRawSession('legacy-new', 'source', 'post-cache-id', 10);
      fs.writeFileSync(statePath, JSON.stringify({ schema: 3, files: {} }));
      fs.writeFileSync(path.join(cache, 'usage-stats-cache.json'), JSON.stringify({
        ok: true, schemaVersion: 3, generatedAt: 1761958800000,
        sessionCount: 1, messageCount: 1,
        days: [{ date: '2025-11-01', total: 25, turns: 1, byModel: [{
          model: 'fixture-model', input: 25, output: 0, cacheRead: 0, cacheWrite: 0, total: 25,
        }] }],
      }));
      await start();
      const migrated = await complete();
      assert.equal(migrated.grandTotal, 35, 'same-day usage after the cache snapshot is added, not subtracted from its residual');
    } else if (name === 'cache-eacces') {
      const file = writeRawSession('cache', 'source', 'cache-id', 10);
      fs.writeFileSync(statePath, JSON.stringify({ schema: 3, files: {} }));
      const cachePath = path.join(cache, 'usage-stats-cache.json');
      fs.writeFileSync(cachePath, JSON.stringify({
        ok: true, schemaVersion: 3, generatedAt: 1761959000000,
        sessionCount: 1, messageCount: 1,
        days: [{ date: '2025-11-01', total: 25, turns: 1, byModel: [{
          model: 'fixture-model', input: 25, output: 0, cacheRead: 0, cacheWrite: 0, total: 25,
        }] }],
      }));
      readFaultPaths.add(path.resolve(cachePath));
      await start();
      await request('?refresh=1');
      const denied = await until(async () => {
        const result = await request();
        return result.status === 500 ? result : null;
      }, 'cache read failure surfaced');
      assert.equal(denied.status, 500, 'unreadable v3 cache must not be treated as absent history');
      assert.ok(String(denied.json.error).includes('EACCES'));
      assert.equal(fs.existsSync(snapshotPath), false, 'cache read failure cannot publish an incomplete total');
      readFaultPaths.clear();
      await start('-recovery');
      const recovered = await complete();
      assert.equal(recovered.grandTotal, 25, 'cache residual is retained after read access recovers');
    } else if (name === 'incomplete-state') {
      const file = writeRawSession('current', 'source', 'incomplete-id', 5);
      const info = fs.statSync(file);
      const rev = `${info.size}:${info.mtimeMs}:precision-audit-v6`;
      fs.writeFileSync(statePath, JSON.stringify({
        schema: 4,
        sources: { [file]: { rev, sessionKey: 'id:incomplete-id' } },
        sessions: { 'id:incomplete-id': {
          id: 'incomplete-id', cwd: '/synthetic/current', label: null, created: 1761958800000,
          last: 1761958860000, ver: 4, m: 1, t: {},
          u: { '2025-11-01': { 'fixture-model': [99, 0, 0, 0] } },
          h: { '2025-11-01': { 10: { 'fixture-model': [99, 0, 0, 0] } } },
          sourcePath: file, sourceRev: rev,
        } },
        legacy: { u: {}, t: {}, messageCount: 0, sessionCount: 0 },
        ledgerGeneration: 'uncommitted-candidate', ledgerComplete: false,
      }));
      await start();
      const recovered = await complete('');
      assert.equal(recovered.grandTotal, 5, 'an incomplete ledger without snapshot must trigger a source scan');
      assert.equal(recovered.partial, false);
    } else if (name === 'healthy-append') {
      writeSession('healthy', 'canonical', 'healthy-id', 4, 10);
      fs.mkdirSync(path.join(sessions, 'unrelated'), { recursive: true });
      await start();
      assert.equal((await complete()).grandTotal, 10);
      const previousState = bytes(statePath);
      now += 100;
      writeSession('healthy', 'canonical', 'healthy-id', 4, 20);
      faults.set(path.join(sessions, 'unrelated'), 'EACCES');
      const partial = await complete();
      assert.equal(partial.grandTotal, 10, 'serve last complete result rather than a partial refresh');
      assert.equal(partial.partial, true);
      assert.equal(bytes(statePath), previousState);
      faults.clear();
      assert.equal((await complete()).grandTotal, 20, 'unchanged file after recovery must still be parsed');
      assert.equal((await complete()).grandTotal, 20);
    } else if (name === 'migration') {
      const file = writeSession('blocked', 'current', 'new-id', 4, 8);
      const old = { schema: 3, files: { [file]: { rev: 'old', m: 1, t: {}, u: { '2025-11-01': { 'fixture-model': [5, 0, 0, 0] } }, h: {}, created: 1761958800000, last: 1761958860000, ver: 3 } } };
      const original = JSON.stringify(old);
      fs.writeFileSync(statePath, original);
      faults.set(path.join(sessions, 'blocked'), 'EACCES');
      await start();
      const first = await request('?refresh=1');
      assert.equal(first.json.pending, true);
      await until(() => counter.blocked > 0, 'blocked directory observed');
      await settle();
      assert.equal(bytes(statePath), original, 'failed migration must retain schema-3 input byte-for-byte');
      assert.equal(fs.existsSync(snapshotPath), false, 'no incomplete migration snapshot');
      faults.clear();
      const recovered = await complete();
      assert.equal(recovered.grandTotal, 8);
      assert.equal(JSON.parse(bytes(statePath)).schema, 4);
      assert.equal(recovered.partial, false);
      assert.equal((await complete()).grandTotal, 8);
    } else if (name === 'enoent') {
      fs.rmdirSync(sessions);
      await start();
      const empty = await complete();
      assert.equal(empty.grandTotal, 0);
      assert.equal(empty.partial, false);
      assert.equal(empty.scan.directoryFailures || 0, 0);
      assert.ok(empty.warnings.some((warning) => warning.includes('会话目录为空')));
    } else {
      // Cold failure cases use a root-only fixture so a single gated readdir
      // controls discovery; timeout fires before parsing, or snapshot rename fails.
      const file = writeSession('scratch', 'fixture', 'cold-id', 4, 10);
      const rootFile = path.join(sessions, 'session.v4.jsonl');
      fs.copyFileSync(file, rootFile);
      // The fixture source is verified before removing only its synthetic parents.
      const scratch = path.join(sessions, 'scratch');
      assert.equal(path.resolve(scratch), path.join(tmp, 'home', 'sessions', 'scratch'));
      fs.rmSync(scratch, { recursive: true });
      if (name === 'timeout-cooldown') process.env.USAGE_STATS_SCAN_TIMEOUT_MS = '0';
      if (name === 'write-failure-cooldown') failSnapshot = true;
      if (name === 'directory-cold') faults.set(sessions, 'EACCES');
      rootGate = deferred();
      await start();
      const initial = await request();
      assert.equal(initial.json.pending, true);
      await until(() => counter.scans === 1, 'initial scan started');
      await request(); await request('?refresh=1');
      assert.equal(counter.scans, 1, 'normal and forced requests share existing inflight');
      rootGate.resolve(); rootGate = null;
      if (name === 'write-failure-cooldown') await until(() => counter.snapshotFailure === 1, 'snapshot write failure');
      else await until(() => counter.scans === 1 && (name !== 'directory-cold' || counter.blocked === 1), 'discovery finished');
      await settle();
      assert.equal(fs.existsSync(snapshotPath), false, 'a failed cold scan must not publish an empty snapshot');
      const before = counter.scans;
      for (let i = 0; i < 3; i++) { await request(); await settle(); }
      assert.equal(counter.scans, before, 'ordinary polls within cooldown must not start another scan');
      await request('?refresh=1');
      await until(() => counter.scans === before + 1, 'forced scan bypasses cooldown');
      if (name === 'write-failure-cooldown') await until(() => counter.snapshotFailure === 2, 'forced write failure');
      await settle();
      now += 60001;
      await request();
      await until(() => counter.scans === before + 2, 'ordinary retry after cooldown');
      if (name === 'write-failure-cooldown') await until(() => counter.snapshotFailure === 3, 'automatic retry write failure');
      await settle();
      assert.equal(fs.existsSync(snapshotPath), false);
      if (name === 'directory-cold') assert.equal(fs.existsSync(statePath), false);
    }
    console.log(`scan-stability ${name}: PASS`);
  } finally {
    rootGate?.resolve();
    await settle();
    clearTimeout(watchdog);
    for (const key of ioNames) fsp[key] = originalIO[key];
    syncBuiltinESMExports();
    Date.now = originalNow; global.fetch = originalFetch;
    // Only the mkdtemp-owned test directory is removed.
    fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
}
