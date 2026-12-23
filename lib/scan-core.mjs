// 会话日志解析核心（纯函数，不碰 fs）：宿主侧扫描与 worker 线程共用同一份实现。
//
// 冷扫描的主要开销是「解压 + 把每一行都 JSON.parse」。会话日志里大头是工具输出和
// 用户消息，而我们只要 4 类事件，所以在 JSON.parse 之前先按事件类型字面量做一次
// 子串过滤：命中才 parse。过滤依据是 JSON.stringify 输出的 `"type"` 值本身，
// 与冒号后的空格无关；误命中只会多 parse 一次，不会漏数据。
import { zstdDecompressSync } from "node:zlib";

// DSH 的会话 .zstd 是「每次追加一帧」的多帧拼接文件，Electron 自带的 zstd 解码
// 只解第一帧（Node 独立版能解多帧）。这里自己按帧头找边界，逐帧解压。
export const ZSTD_FRAME_MAGIC = 0xfd2fb528;
export const ZSTD_SKIPPABLE_MASK = 0xfffffff0;
export const ZSTD_SKIPPABLE_MAGIC = 0x184d2a50;

// 需要的事件类型（带引号的字面量，避免了 JSON 缩进/空格差异）
const WANTED_MARKERS = [
  '"assistant/message"',
  '"assistant/attempt"',
  '"assistant/chunk"',
  '"llm/retry"',
  '"llm/retry-started"',
  '"turn/start"',
  '"turn/end"',
  '"step/end"',
  '"request/context"',
  '"request/header"',
  '"session/end-seed"',
  '"compaction/summary"',
  '"compact/summary"',
];

const MAX_SAFE_COUNT = Number.MAX_SAFE_INTEGER;

function tokenCount(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.max(0, Math.min(MAX_SAFE_COUNT, parsed)) : 0;
}

function addTokenCount(left, right) {
  return Math.min(MAX_SAFE_COUNT, tokenCount(left) + tokenCount(right));
}

function signedTokenCount(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.max(-MAX_SAFE_COUNT, Math.min(MAX_SAFE_COUNT, parsed)) : 0;
}

function addSignedTokenCount(left, right) {
  return signedTokenCount(signedTokenCount(left) + signedTokenCount(right));
}

// id/cwd 来自会话头，是后续按项目/会话归组的身份依据；旧日志可能没有，保持 null。
export function newSessionState() {
  return { m: 0, t: {}, u: {}, h: {}, last: 0, created: 0, ver: 0, id: null, cwd: null };
}

// 把 UNIX 毫秒时间戳折叠成本地日期键 YYYY-MM-DD
export function dateKey(ms) {
  try {
    const d = new Date(ms);
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${d.getFullYear()}-${m}-${day}`;
  } catch {
    return null;
  }
}

// 本地小时 0-23
export function hourOf(ms) {
  try {
    return new Date(ms).getHours();
  } catch {
    return null;
  }
}

function ensureBucket(map, key) {
  let value = map[key];
  if (!value) value = map[key] = {};
  return value;
}

function bumpUsage(byModel, model, arr) {
  let metrics = byModel[model];
  if (!metrics) metrics = byModel[model] = [0, 0, 0, 0];
  metrics[0] = addTokenCount(metrics[0], arr[0]);
  metrics[1] = addTokenCount(metrics[1], arr[1]);
  metrics[2] = addTokenCount(metrics[2], arr[2]);
  metrics[3] = addTokenCount(metrics[3], arr[3]);
  if (arr.length > 4) metrics[4] = addSignedTokenCount(metrics[4] || 0, arr[4]);
  if (arr.length > 5) metrics[5] = addTokenCount(metrics[5] || 0, arr[5]);
  if (arr.length > 6) metrics[6] = addTokenCount(metrics[6] || 0, arr[6]);
}

// 从 assistant/message 事件里识别模型：消息源优先（逐条准确），
// 其次事件自带 model，最后回退到最近一次 request/context 的模型。
function eventModel(ev, currentModel) {
  const source = ev.data?.message?.source;
  if (source && typeof source.model === "string" && source.model) return source.model;
  if (ev.data && typeof ev.data.model === "string" && ev.data.model) return ev.data.model;
  return currentModel || "other";
}

function streamUsageOf(ev) {
  const stream = ev.data?.stream;
  if (!Array.isArray(stream)) return undefined;
  for (let i = stream.length - 1; i >= 0; i--) {
    const record = stream[i];
    if (record?.type === "chunk" && record.chunk?.type === "usage") return record.chunk.usage;
  }
  return undefined;
}

function legacyChunkUsageOf(ev) {
  return ev.type === "assistant/chunk" && ev.data?.chunk?.type === "usage"
    ? ev.data.chunk.usage
    : undefined;
}

// 首行会话头：{"type":"session", version, id, createdAt, cwd...}
function parseHeaderLine(line, ctx, state) {
  let ev;
  try {
    ev = JSON.parse(line);
  } catch {
    ctx.badLines += 1;
    return;
  }
  if (ev && typeof ev === "object" && ev.type === "session") {
    ctx.header = ev;
    ctx.isLegacyFormat = Number(ev.version) <= 1;
    ctx.legacyVersion = Number(ev.version);
    ctx.legacySeedCut = ctx.isLegacyFormat && Object.hasOwn(ev, "seedLength")
      ? tokenCount(ev.seedLength) : null;
    ctx.isSeeded = ev.isSeeded === true || ctx.legacySeedCut !== null;
    ctx.seedMarkerSeen = false;
    ctx.seedModelAtMarker = null;
    ctx.seededEvents = [];
    ctx.legacyAttempt = null;
    ctx.legacyLastSeq = -1;
    if (ctx.legacySeedCut === 0) {
      ctx.seedMarkerSeen = true;
      ctx.seedModelAtMarker = ctx.currentModel || "other";
    }
    state.created = typeof ev.createdAt === "number" ? ev.createdAt : 0;
    state.ver = Number.isFinite(ev.version) ? ev.version : 0;
    // 只接受非空字符串；缺失/类型不对一律保持 null（不猜、不把数字转成字符串）。
    state.id = typeof ev.id === "string" && ev.id ? ev.id : null;
    state.cwd = typeof ev.cwd === "string" && ev.cwd ? ev.cwd : null;
  }
}

function updateModelContext(ev, ctx) {
  if (ev.type === "request/context") {
    if (typeof ev.data?.model === "string") ctx.currentModel = ev.data.model;
    return;
  }
  if (ev.type === "request/header") {
    const model = ev.data?.header?.config?.model;
    if (typeof model === "string" && model) ctx.currentModel = model;
    return;
  }
  if (ev.type === "assistant/message") {
    ctx.currentModel = eventModel(ev, ctx.currentModel);
  }
}

function trackLegacySeedPosition(line, ctx) {
  if (ctx.legacySeedCut === null) return;
  if (ctx.legacyVersion === 1) {
    const match = /"seq"\s*:\s*(\d+)/.exec(line);
    if (match) ctx.legacyLastSeq = Number(match[1]);
    return;
  }
  if (ctx.legacyVersion !== 0 || !line.includes('"seq0"')) return;
  try {
    const row = JSON.parse(line);
    const seq0 = Number(row.seq0);
    const payload = row.data?.texts || row.data?.args;
    if (Number.isSafeInteger(seq0) && Array.isArray(payload) && payload.length > 0) {
      ctx.legacyLastSeq = seq0 + payload.length - 1;
    }
  } catch { /* the normal selected-row parser reports malformed billable rows */ }
}

function resetContribution(state) {
  const { created, ver, id, cwd } = state;
  const trackPreCache = state.preCacheU !== undefined;
  state.m = 0;
  state.t = {};
  state.u = {};
  state.h = {};
  if (trackPreCache) state.preCacheU = {};
  else delete state.preCacheU;
  state.last = 0;
  state.created = created;
  state.ver = ver;
  state.id = id;
  state.cwd = cwd;
}

function countTurn(ctx, state, turn, time) {
  if (typeof turn !== "number") return;
  if (!ctx.countedTurns) ctx.countedTurns = new Set();
  if (ctx.countedTurns.has(turn)) return;
  ctx.countedTurns.add(turn);
  const key = dateKey(time);
  if (key) state.t[key] = (state.t[key] || 0) + 1;
}

function recordUsage(state, model, time, usage, ctx) {
  const key = dateKey(time);
  if (!key || !usage) return;
  const arr = [
    tokenCount(usage.inputTokens),
    tokenCount(usage.outputTokens),
    tokenCount(usage.cacheReadTokens),
    tokenCount(usage.cacheWriteTokens),
  ];
  const exactTotal = Number(usage.totalTokens);
  let adjustment = 0;
  let totalConflict = 0;
  if (Number.isSafeInteger(exactTotal) && exactTotal >= 0) {
    const known = arr.reduce((sum, value) => sum + value, 0);
    if (exactTotal >= known) adjustment = signedTokenCount(exactTotal - known);
    else totalConflict = 1;
  }
  const cacheUnknown = usage.cacheReadTokens === undefined || usage.cacheWriteTokens === undefined ? 1 : 0;
  if (adjustment || cacheUnknown || totalConflict) {
    arr.push(adjustment, cacheUnknown, totalConflict);
  }
  if (!arr.slice(0, 5).some((value) => value !== 0)) return;
  bumpUsage(ensureBucket(state.u, key), model || "other", arr);
  if (ctx && Number.isFinite(ctx.migrationCutoff) && time <= ctx.migrationCutoff) {
    bumpUsage(ensureBucket(state.preCacheU || (state.preCacheU = {}), key), model || "other", arr);
  }
  const hour = hourOf(time);
  if (typeof hour === "number") {
    bumpUsage(ensureBucket(ensureBucket(state.h, key), hour), model || "other", arr);
  }
}

function flushLegacyAttempt(ctx, state) {
  const attempt = ctx.legacyAttempt;
  if (!attempt) return;
  recordUsage(state, attempt.model, attempt.time, attempt.usage, ctx);
  ctx.legacyAttempt = null;
}

function processEvent(ev, ctx, state) {
  if (!ev || typeof ev !== "object") return;
  if (typeof ev.time === "number") state.last = ev.time;
  switch (ev.type) {
    case "turn/start":
      if (ctx.isSeeded === true && typeof ev.data?.turn === "number") {
        if (!ctx.ownedTurns) ctx.ownedTurns = new Set();
        ctx.ownedTurns.add(ev.data.turn);
      }
      break;
    case "turn/end": {
      const turn = ev.data?.turn;
      if (ctx.isSeeded === true && !ctx.ownedTurns?.has(turn)) break;
      if (ctx.isLegacyFormat) flushLegacyAttempt(ctx, state);
      countTurn(ctx, state, turn, ev.time);
      break;
    }
    case "llm/retry":
    case "llm/retry-started":
      if (ctx.isLegacyFormat) flushLegacyAttempt(ctx, state);
      break;
    case "assistant/chunk": {
      const usage = legacyChunkUsageOf(ev);
      if (!usage) break;
      const turn = ev.data?.turn;
      const step = ev.data?.step;
      if (ctx.legacyAttempt && (ctx.legacyAttempt.turn !== turn || ctx.legacyAttempt.step !== step)) {
        flushLegacyAttempt(ctx, state);
      }
      ctx.legacyAttempt = { turn, step, model: ctx.currentModel || "other", time: ev.time, usage };
      break;
    }
    case "request/context":
    case "request/header":
      updateModelContext(ev, ctx);
      break;
    case "step/end": {
      // turns 官方口径:一个新 turn 记 1 次。以 step/end 为权威——每个 step 必然发出,
      // 覆盖 completed/failed/cancelled/max-tokens;而 assistant/message 会漏 cancelled。
      const turn = ev.data?.turn;
      if (ctx.isSeeded === true && !ctx.ownedTurns?.has(turn)) break;
      if (ctx.isLegacyFormat) flushLegacyAttempt(ctx, state);
      countTurn(ctx, state, turn, ev.time);
      break;
    }
    case "assistant/attempt": {
      const usage = streamUsageOf(ev);
      if (!usage) break;
      recordUsage(state, ctx.currentModel || "other", ev.time, usage, ctx);
      break;
    }
    case "assistant/message": {
      state.m += 1;
      const usage = ev.data?.usage ?? streamUsageOf(ev);
      updateModelContext(ev, ctx);
      if (ctx.isLegacyFormat && ctx.legacyAttempt
        && (ctx.legacyAttempt.turn !== ev.data?.turn || ctx.legacyAttempt.step !== ev.data?.step)) {
        flushLegacyAttempt(ctx, state);
      }
      const pending = ctx.legacyAttempt
        && ctx.legacyAttempt.turn === ev.data?.turn
        && ctx.legacyAttempt.step === ev.data?.step
        ? ctx.legacyAttempt
        : null;
      recordUsage(state, ctx.currentModel || "other", ev.time, usage || pending?.usage, ctx);
      if (pending) ctx.legacyAttempt = null;
      break;
    }
    case "compaction/summary":
    case "compact/summary":
      recordUsage(state, typeof ev.data?.model === "string" ? ev.data.model : ctx.currentModel,
        ev.time, ev.data?.usage, ctx);
      break;
    default:
      break;
  }
}

function finishSeededSession(ctx, state) {
  if (ctx.isSeeded !== true) {
    if (ctx.isLegacyFormat) flushLegacyAttempt(ctx, state);
    return;
  }
  if (ctx.legacySeedCut !== null && !ctx.seedMarkerSeen
    && ctx.legacyLastSeq + 1 >= ctx.legacySeedCut) {
    ctx.seedMarkerSeen = true;
    ctx.seedModelAtMarker = ctx.currentModel || "other";
  }
  // A seeded log's durable prefix is copied from its parent. The last tagged
  // marker is the exact inherited cut; only events after that cut belong to
  // this session. Invalid/incomplete seeded logs fail closed rather than
  // charging copied history as new work.
  if (!ctx.seedMarkerSeen) {
    resetContribution(state);
    ctx.lastTurn = null;
    return;
  }
  resetContribution(state);
  ctx.currentModel = ctx.seedModelAtMarker || "other";
  ctx.lastTurn = null;
  ctx.countedTurns = new Set();
  ctx.ownedTurns = new Set();
  ctx.legacyAttempt = null;
  for (const ev of ctx.seededEvents || []) processEvent(ev, ctx, state);
  if (ctx.isLegacyFormat) flushLegacyAttempt(ctx, state);
}

export function parseSessionLine(line, ctx, state) {
  if (!line) return;
  if (!ctx.header) {
    parseHeaderLine(line, ctx, state);
    return;
  }
  trackLegacySeedPosition(line, ctx);
  // 快速预过滤：绝大多数行（工具输出/用户消息/推理增量）在这里就被跳过
  let wanted = false;
  for (let i = 0; i < WANTED_MARKERS.length; i++) {
    if (line.includes(WANTED_MARKERS[i])) {
      wanted = true;
      break;
    }
  }
  if (!wanted) return;

  let ev;
  try {
    ev = JSON.parse(line);
  } catch {
    ctx.badLines += 1;
    return;
  }
  if (!ev || typeof ev !== "object") return;
  if (ctx.isSeeded === true) {
    if (ctx.legacySeedCut !== null) {
      if (Number.isSafeInteger(ev.seq)) ctx.legacyLastSeq = ev.seq;
      if (Number(ev.seq) < ctx.legacySeedCut) {
        updateModelContext(ev, ctx);
        return;
      }
      if (!ctx.seedMarkerSeen) {
        ctx.seedMarkerSeen = true;
        ctx.seedModelAtMarker = ctx.currentModel || "other";
      }
      updateModelContext(ev, ctx);
      ctx.seededEvents.push(ev);
      return;
    }
    if (ev.type === "session/end-seed" && ev.data?.inherited === true) {
      // A copied ancestor may already contain an older marker. Keep replacing
      // the pending suffix so the final tagged marker wins, as DSH does.
      ctx.seedMarkerSeen = true;
      ctx.seedModelAtMarker = ctx.currentModel;
      ctx.seededEvents = [];
      return;
    }
    updateModelContext(ev, ctx);
    if (ctx.seedMarkerSeen) ctx.seededEvents.push(ev);
    return;
  }
  processEvent(ev, ctx, state);
}

// 按 zstd 帧头切出每帧的字节范围；末尾半帧（正在追加）与损坏尾部直接忽略。
export function zstdFrameRanges(buf) {
  const ranges = [];
  let off = 0;
  while (off + 4 <= buf.length) {
    const magic = buf.readUInt32LE(off);
    if ((magic & ZSTD_SKIPPABLE_MASK) === ZSTD_SKIPPABLE_MAGIC) {
      if (off + 8 > buf.length) break;
      const size = buf.readUInt32LE(off + 4);
      if (off + 8 + size > buf.length) break;
      off += 8 + size;
      continue;
    }
    if (magic !== ZSTD_FRAME_MAGIC) break;
    const start = off;
    let p = off + 4;
    try {
      if (p >= buf.length) break;
      const descriptor = buf[p++];
      const fcsFlag = descriptor >>> 6;
      const singleSegment = (descriptor >>> 5) & 1;
      const checksum = (descriptor >>> 2) & 1;
      const dictFlag = descriptor & 3;
      if (!singleSegment) p += 1; // 保留 window descriptor
      if (dictFlag === 1) p += 1;
      else if (dictFlag === 2) p += 2;
      else if (dictFlag === 3) p += 4;
      let fcsSize;
      if (fcsFlag === 0) fcsSize = singleSegment ? 1 : 0;
      else if (fcsFlag === 1) fcsSize = 2;
      else if (fcsFlag === 2) fcsSize = 4;
      else fcsSize = 8;
      p += fcsSize;
      while (true) {
        if (p + 3 > buf.length) throw new Error("zstd 块头截断");
        const header = buf[p] | (buf[p + 1] << 8) | (buf[p + 2] << 16);
        p += 3;
        const last = header & 1;
        const type = (header >>> 1) & 3;
        const size = header >>> 3;
        if (type === 0 || type === 2) p += size;
        else if (type === 1) p += 1;
        else throw new Error("zstd 保留块类型");
        if (last) break;
      }
      if (checksum) p += 4;
      if (p > buf.length) throw new Error("zstd 帧截断");
      ranges.push([start, p]);
      off = p;
    } catch {
      break; // 末尾半帧/损坏尾部：保留前面完整帧
    }
  }
  return ranges;
}

// 用最后一帧的文本补 session 结束时间：被过滤掉的行（工具结果等）不会更新
// state.last，这里对最后一帧的 "time": 做一次正则取最大值，成本可忽略。
function applyTailTime(text, state) {
  if (!text) return;
  const re = /"time":\s*(\d{10,})/g;
  let match;
  let max = 0;
  while ((match = re.exec(text)) !== null) {
    const value = Number(match[1]);
    if (value > max) max = value;
  }
  if (max > 0) state.last = max;
}

// 逐帧解压并把跨帧的行接起来，避免把整份解压结果 + 拼接副本同时留在内存
export function parseSessionBuffer(buf, ctx, state) {
  const ranges = zstdFrameRanges(buf);
  let carry = "";
  let lastText = "";
  for (let i = 0; i < ranges.length; i++) {
    const [start, end] = ranges[i];
    const text = zstdDecompressSync(buf.subarray(start, end)).toString("utf8");
    lastText = text;
    const lines = (carry + text).split("\n");
    carry = lines.pop() ?? "";
    for (let j = 0; j < lines.length; j++) parseSessionLine(lines[j], ctx, state);
  }
  if (carry) parseSessionLine(carry, ctx, state);
  finishSeededSession(ctx, state);
  applyTailTime(lastText, state);
}

// 明文会话日志（少量旧库或测试数据）
export function parseSessionText(text, ctx, state) {
  const lines = text.split("\n");
  for (let i = 0; i < lines.length; i++) parseSessionLine(lines[i], ctx, state);
  finishSeededSession(ctx, state);
  applyTailTime(text, state);
}
