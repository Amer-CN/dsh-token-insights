'use strict';

const assert = require('node:assert/strict');
const zlib = require('node:zlib');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const CORE_URL = pathToFileURL(path.join(__dirname, '..', 'lib', 'scan-core.mjs')).href;
const DAY = '2026-01-02';
const DAY2 = '2026-01-03';
const T0 = new Date(2026, 0, 2, 10, 0, 0).getTime();

(async () => {
  const core = await import(CORE_URL);
  const header = {
    type: 'session',
    version: 4,
    id: 'seeded-child',
    createdAt: T0,
    cwd: process.cwd(),
    parentSession: 'seed-parent',
    isSeeded: true,
    origin: 'subagent',
    delegationDepth: 1,
  };
  const inherited = {
    type: 'assistant/message',
    seq: 1,
    time: T0,
    data: {
      turn: 1,
      step: 1,
      message: { role: 'assistant', source: { provider: 'p', model: 'parent-model' } },
      usage: { inputTokens: 100, outputTokens: 10, cacheReadTokens: 20, cacheWriteTokens: 0 },
    },
  };
  const endSeed = {
    type: 'session/end-seed',
    seq: 2,
    time: T0 + 1,
    data: { inherited: true },
  };
  const inheritedCloser = {
    type: 'step/end',
    seq: 3,
    time: T0 + 2,
    data: { turn: 1, step: 1 },
  };
  const inheritedTurnEnd = { type: 'turn/end', seq: 4, time: T0 + 3, data: { turn: 1, reason: { kind: 'forked' } } };
  const ownTurnStart = { type: 'turn/start', seq: 5, time: T0 + 4, data: { turn: 2 } };
  const ownContext = {
    type: 'request/context',
    seq: 6,
    time: T0 + 5,
    data: { model: 'child-model' },
  };
  const ownAttempt = {
    type: 'assistant/attempt',
    seq: 7,
    time: T0 + 6,
    data: {
      turn: 2,
      step: 1,
      stream: [{ type: 'chunk', time: T0 + 2, chunk: {
        type: 'usage',
        usage: { inputTokens: 5, outputTokens: 1, cacheReadTokens: 0, cacheWriteTokens: 0 },
      } }],
    },
  };
  const own = {
    type: 'assistant/message',
    seq: 8,
    time: T0 + 7,
    data: {
      turn: 2,
      step: 1,
      message: { role: 'assistant', source: { provider: 'p', model: 'child-model' } },
      usage: { inputTokens: 7, outputTokens: 2, cacheReadTokens: 1, cacheWriteTokens: 0 },
    },
  };
  const ownStep = { type: 'step/end', seq: 9, time: T0 + 8, data: { turn: 2, step: 1 } };
  const ownStreamMessage = {
    type: 'assistant/message',
    seq: 10,
    time: T0 + 9,
    data: {
      turn: 2,
      step: 2,
      message: { role: 'assistant', source: { provider: 'p', model: 'child-model' } },
      usage: { inputTokens: 3, outputTokens: 1, totalTokens: 12 },
      stream: [{ type: 'chunk', time: T0 + 6, chunk: {
        type: 'usage',
        usage: { inputTokens: 3, outputTokens: 1, totalTokens: 12, cacheReadTokens: 0, cacheWriteTokens: 0 },
      } }],
    },
  };
  const mismatchedExactTotal = {
    type: 'assistant/message', seq: 11, time: T0 + 10,
    data: {
      turn: 2, step: 3,
      message: { role: 'assistant', source: { provider: 'p', model: 'negative-adjustment-model' } },
      usage: { inputTokens: 10, outputTokens: 1, totalTokens: 3 },
    },
  };
  const compaction = {
    type: 'compaction/summary', seq: 12, time: T0 + 11,
    data: {
      model: 'summary-model', provider: 'p', shadowedTokenCount: 9999,
      usage: { inputTokens: 2, outputTokens: 1, cacheReadTokens: 0, cacheWriteTokens: 0 },
    },
  };
  const nextDay = T0 + 24 * 60 * 60 * 1000;
  const emptyTurnStart = { type: 'turn/start', seq: 13, time: nextDay, data: { turn: 3 } };
  const emptyTurnEnd = { type: 'turn/end', seq: 14, time: nextDay + 1, data: { turn: 3, reason: { kind: 'blocked' } } };
  const text = [header, inherited, endSeed, inheritedCloser, inheritedTurnEnd, ownTurnStart, ownContext, ownAttempt, own,
    ownStep, ownStreamMessage, mismatchedExactTotal, compaction, emptyTurnStart, emptyTurnEnd]
    .map(JSON.stringify).join('\n') + '\n';
  const state = core.newSessionState();
  const ctx = { header: null, currentModel: 'other', lastTurn: null, badLines: 0 };
  core.parseSessionBuffer(zlib.zstdCompressSync(Buffer.from(text, 'utf8')), ctx, state);

  assert.equal(state.id, 'seeded-child');
  assert.equal(state.m, 3, 'inherited assistant messages are not counted in the child');
  assert.deepEqual(state.u[DAY], {
    'child-model': [15, 4, 1, 0, 8, 1, 0],
    'negative-adjustment-model': [10, 1, 0, 0, 0, 1, 1],
    'summary-model': [2, 1, 0, 0],
  }, 'provider exact totals reconcile known buckets without relabeling cache fields');
  assert.deepEqual(state.t[DAY], 1, 'inherited fork closer is not counted as child work');
  assert.deepEqual(state.t[DAY2], 1, 'a child-owned turn with no step is still counted at turn/end');
  assert.deepEqual(state.h[DAY][10], {
    'child-model': [15, 4, 1, 0, 8, 1, 0],
    'negative-adjustment-model': [10, 1, 0, 0, 0, 1, 1],
    'summary-model': [2, 1, 0, 0],
  });
  assert.equal(ctx.badLines, 0);

  const legacyHeader = {
    type: 'session', version: 1, id: 'legacy-v1-child', createdAt: T0,
    cwd: process.cwd(), parentSession: 'legacy-parent', seedLength: 4, delegationDepth: 1,
  };
  const legacyPrefix = [
    { type: 'turn/start', seq: 0, time: T0, data: { turn: 1 } },
    { type: 'request/context', seq: 1, time: T0, data: { model: 'legacy-parent-model' } },
    { type: 'assistant/chunk', seq: 2, time: T0, data: { turn: 1, step: 1, chunk: {
      type: 'usage', usage: { inputTokens: 100, outputTokens: 10 },
    } } },
    { type: 'assistant/message', seq: 3, time: T0, data: { turn: 1, step: 1, sourceEventSeqs: [2],
      message: { role: 'assistant', source: { provider: 'p', model: 'legacy-parent-model' } } } },
  ];
  const legacyOwn = [
    { type: 'user/message', seq: 4, time: T0 + 10, data: { role: 'user', content: [{ type: 'text', text: 'child prompt' }] } },
    { type: 'turn/start', seq: 5, time: T0 + 11, data: { turn: 2 } },
    { type: 'request/context', seq: 6, time: T0 + 12, data: { model: 'legacy-child-model' } },
    { type: 'assistant/chunk', seq: 7, time: T0 + 13, data: { turn: 2, step: 1, chunk: {
      type: 'usage', usage: { inputTokens: 5, outputTokens: 1 },
    } } },
    { type: 'llm/retry', seq: 8, time: T0 + 14, data: { turn: 2, step: 1 } },
    { type: 'assistant/chunk', seq: 9, time: T0 + 15, data: { turn: 2, step: 1, chunk: {
      type: 'usage', usage: { inputTokens: 7, outputTokens: 2 },
    } } },
    { type: 'assistant/message', seq: 10, time: T0 + 16, data: { turn: 2, step: 1, sourceEventSeqs: [9],
      message: { role: 'assistant', source: { provider: 'p', model: 'legacy-child-model' } } } },
    { type: 'step/end', seq: 11, time: T0 + 17, data: { turn: 2, step: 1 } },
    { type: 'turn/end', seq: 12, time: T0 + 18, data: { turn: 2, reason: { kind: 'completed' } } },
  ];
  const legacyState = core.newSessionState();
  const legacyCtx = { header: null, currentModel: 'other', lastTurn: null, badLines: 0 };
  core.parseSessionText([legacyHeader, ...legacyPrefix, ...legacyOwn].map(JSON.stringify).join('\n') + '\n', legacyCtx, legacyState);
  assert.deepEqual(legacyState.u[DAY], { 'legacy-child-model': [12, 3, 0, 0, 0, 2, 0] },
    'v1 seedLength cuts inherited usage and chunks preserve failed/retried attempt usage');
  console.log('scan-core: PASS (seed cuts, retry attempts, and turn boundaries)');
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
