// 模型卡册：自适应等级门槛 adaptive-v1（纯计算，无状态写入）。
import { createHash } from "node:crypto";
import { MODEL_FAMILIES, resolveModelFamily } from "./model-family-catalog.mjs";
// 规格：docs/superpowers/specs/2026-12-01-adaptive-tier-and-album-design.md
//   B = 全部模型「有用量的日子」单日总量中位数（个人基准）
//   d = 该家族单日用量 ≥ 1% B 的天数（活跃天数）
//   e = 该家族累计用量 ÷ B（等效天数）
// d、e 同时达标才有资格升到该级；每个家族从 N 起步，用户手动一次升一级，只升不降。

export const ALGORITHM = "adaptive-v1";
export const TIER_CODES = ["N", "R", "SR", "SSR", "UR"];
export const THRESHOLDS = [
  { code: "N", days: 1, equiv: 0 },
  { code: "R", days: 7, equiv: 5 },
  { code: "SR", days: 15, equiv: 15 },
  { code: "SSR", days: 40, equiv: 50 },
  { code: "UR", days: 90, equiv: 150 },
];
export const ACTIVE_DAY_FLOOR = 0.01;
// 已完成正式卡面的家族；其余显示待制作卡背并暂不可升级
export const ARTWORK_FAMILIES = new Set(["deepseek", "claude", "gpt", "kimi", "gemini"]);
const MAX_SAFE_COUNT = Number.MAX_SAFE_INTEGER;

function positiveCount(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.min(MAX_SAFE_COUNT, parsed) : 0;
}

function addMetric(left, right) {
  return Math.min(MAX_SAFE_COUNT, left + right);
}

export const FAMILY_OPTIONS = MODEL_FAMILIES.map(({ key, label }) => ({ key, label }));
const FAMILY_OPTION_BY_KEY = new Map(FAMILY_OPTIONS.map((option) => [option.key, option]));
// Persisted Codely choices now share GLM's card and history.
const FAMILY_KEY_ALIASES = new Map([['codely', 'glm']]);
const canonicalFamilyKey = (key) => FAMILY_KEY_ALIASES.get(key) || key;
const MAX_MODEL_ID_LENGTH = 512;

function splitModel(model) {
  const raw = String(model || "");
  const cleaned = raw
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/^.*\//, "")
    .replace(/:.*$/, "")
    .trim();
  return { raw, cleaned };
}

function legacyUnknownFamilyKey(model) {
  const { cleaned } = splitModel(model);
  const match = cleaned.match(/[a-z]+/i);
  return match ? match[0].toLowerCase().slice(0, 40) : "unknown";
}

function isolatedUnknownFamilyKey(model) {
  return "model-" + createHash("sha256").update(String(model || ""), "utf8").digest("hex");
}

function automaticFamilyOf(model) {
  const raw = String(model || "");
  if (!raw) return { key: "unknown", label: "Unknown", known: false };
  const family = resolveModelFamily(raw);
  if (family) return { key: family.key, label: family.label, known: true };
  // Unknown IDs remain isolated: never merge two anonymous names on a guessed prefix.
  return { key: isolatedUnknownFamilyKey(raw), label: raw, known: false };
}

function safeModelFamilies(value) {
  const out = Object.create(null);
  if (!value || typeof value !== "object" || Array.isArray(value)) return out;
  for (const [model, family] of Object.entries(value)) {
    if (typeof model !== "string" || model.length === 0 || model.length > MAX_MODEL_ID_LENGTH) continue;
    const target = canonicalFamilyKey(family);
    if (!FAMILY_OPTION_BY_KEY.has(target)) continue;
    out[model] = target;
  }
  return out;
}

function effectiveFamilyOf(model, modelFamilies) {
  const automatic = automaticFamilyOf(model);
  const override = modelFamilies && Object.hasOwn(modelFamilies, model)
    ? canonicalFamilyKey(modelFamilies[model])
    : null;
  const family = FAMILY_OPTION_BY_KEY.get(override);
  return family ? { key: family.key, label: family.label, manual: true, automatic } :
    { ...automatic, manual: false, automatic };
}

// 模型 ID → 家族。人工映射按未经规范化的完整 ID 精确匹配，并优先于自动识别规则。
export function familyOf(model, modelFamilies = null) {
  const result = effectiveFamilyOf(String(model || ""), modelFamilies);
  return { key: result.key, label: result.label };
}

function median(values) {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

// days: summary.days（[{ date, total, byModel: [{ model, total }] }]）
export function familyMetrics(days, modelFamilies = null) {
  const list = Array.isArray(days) ? days : [];
  const overrides = safeModelFamilies(modelFamilies);
  const base = median(list.map((d) => positiveCount(d && d.total)).filter((value) => value > 0));
  const families = new Map();
  const byId = new Map(); // 同一份统计中，每个完整型号只解析一次。
  for (const day of list) {
    if (!day || !Array.isArray(day.byModel)) continue;
    const perFamily = new Map();
    for (const m of day.byModel) {
      const total = positiveCount(m && m.total);
      if (total <= 0) continue;
      const id = String(m.model || "");
      if (!byId.has(id)) byId.set(id, familyOf(id, overrides));
      const fam = byId.get(id);
      let f = families.get(fam.key);
      if (!f) {
        f = { key: fam.key, label: fam.label, total: 0, activeDays: 0, models: new Set() };
        families.set(fam.key, f);
      }
      f.total = addMetric(f.total, total);
      f.models.add(String(m.model));
      perFamily.set(fam.key, addMetric(perFamily.get(fam.key) || 0, total));
    }
    for (const [key, total] of perFamily) {
      if (base > 0 && total >= base * ACTIVE_DAY_FLOOR) families.get(key).activeDays += 1;
    }
  }
  const out = [...families.values()].map((f) => ({
    key: f.key,
    label: f.label,
    total: f.total,
    activeDays: f.activeDays,
    equivDays: base > 0 ? f.total / base : 0,
    models: [...f.models].sort(),
  }));
  out.sort((a, b) => b.total - a.total);
  return { base, families: out };
}

export function tierIndex(code) {
  const i = TIER_CODES.indexOf(code);
  return i < 0 ? 0 : i;
}

export function meets(metrics, index) {
  const t = THRESHOLDS[index];
  if (!t || !metrics) return false;
  return metrics.activeDays >= t.days && metrics.equivDays >= t.equiv;
}

// 当前数据下有资格到达的最高等级（仅用于展示「可升到」，不写状态）
export function eligibleIndex(metrics) {
  let i = 0;
  while (i + 1 < THRESHOLDS.length && meets(metrics, i + 1)) i += 1;
  return i;
}

// 手动升级校验：只允许 current+1，且条件满足
export function checkUpgrade(currentCode, targetCode, metrics) {
  const cur = tierIndex(currentCode);
  const target = TIER_CODES.indexOf(targetCode);
  if (target < 0) return { ok: false, reason: "unknown-tier" };
  if (target <= cur) return { ok: false, reason: "already" };
  if (target !== cur + 1) return { ok: false, reason: "skip" };
  if (!meets(metrics, target)) return { ok: false, reason: "not-eligible" };
  return { ok: true };
}

export function emptyCardState() {
  return {
    algorithm: ALGORITHM,
    revision: 0,
    families: Object.create(null),
    modelFamilies: Object.create(null),
    mappedModels: [],
  };
}

// 读盘结果的防御性规整：未知字段丢弃；保留精确人工归属与曾归属集合。
export function normalizeCardState(raw) {
  const state = emptyCardState();
  if (!raw || typeof raw !== "object") return state;
  state.revision = Number.isSafeInteger(raw.revision) && raw.revision >= 0 ? raw.revision : 0;
  if (raw.families && typeof raw.families === "object" && !Array.isArray(raw.families)) {
    for (const [rawKey, v] of Object.entries(raw.families)) {
      if (!v || typeof v !== "object" || !/^[a-z0-9_-]{1,80}$/.test(rawKey)) continue;
      const key = canonicalFamilyKey(rawKey);
      const tier = TIER_CODES.includes(v.tier) ? v.tier : "N";
      const history = Array.isArray(v.history)
        ? v.history
            .filter((h) => h && TIER_CODES.includes(h.tier) && Number.isFinite(Number(h.at)))
            .map((h) => ({ tier: h.tier, at: Number(h.at) }))
        : [];
      const record = { tier, history };
      state.families[key] = Object.hasOwn(state.families, key)
        ? mergeFamilyRecords([state.families[key], record])
        : record;
    }
  }
  state.modelFamilies = safeModelFamilies(raw.modelFamilies);
  const seen = new Set();
  const mapped = Array.isArray(raw.mappedModels) ? raw.mappedModels : [];
  for (const model of [...mapped, ...Object.keys(state.modelFamilies)]) {
    if (typeof model !== "string" || model.length === 0 || model.length > MAX_MODEL_ID_LENGTH || seen.has(model)) continue;
    seen.add(model);
    state.mappedModels.push(model);
  }
  return state;
}

// 固定历史版本的顺序和匹配方式。扩充在线下使用的新目录时，旧卡来源不能跟着变。
const LEGACY_RULES = [
  ["deepseek", /deepseek/i], ["glm", /glm|zhipu|chatglm/i],
  ["kimi", /kimi|moonshot/i], ["qwen", /qwen|qwq/i],
  ["gpt", /(^|[^a-z])(gpt|o[1-9](-|$)|chatgpt)/i], ["claude", /claude/i],
  ["gemini", /gemini/i], ["ernie", /ernie|wenxin/i],
  ["hunyuan", /hunyuan|(^|[^a-z])hy\d/i], ["step", /(^|[^a-z])step/i],
];
const LEGACY_TARGETS = new Set([...LEGACY_RULES.map(([key]) => key), "muse"]);

function previousFamilyKeys(model) {
  const { raw, cleaned } = splitModel(model);
  let legacyKey, modelKey;
  for (const [key, previousRe] of LEGACY_RULES) {
    if (!legacyKey && (previousRe.test(cleaned) || previousRe.test(raw))) legacyKey = key;
    if (!modelKey && previousRe.test(cleaned)) modelKey = key;
  }
  if (!legacyKey) return [{ key: legacyUnknownFamilyKey(model), fallback: true }];
  return [...new Set([legacyKey, modelKey || legacyKey])].map((key) => ({ key, fallback: false }));
}

// 模型重新归类时，把旧家族已经手动获得的最高等级带到新家族，避免历史进度因命名规则变化而降回 N。
// 原家族记录保留；只有当前数据里出现发生过重分类的模型，才应用这份兼容映射。
export function preserveReclassifiedCardTiers(days, rawState) {
  const state = normalizeCardState(rawState);
  if (!Object.keys(state.families).length) return state;
  const families = familyMetrics(days, state.modelFamilies).families;
  const previouslyMapped = new Set(state.mappedModels);
  const rawModels = [...observedModels(days).keys()];
  const legacyUnknownCounts = new Map();
  for (const model of rawModels) {
    const previous = previousFamilyKeys(model);
    if (previous[0]?.fallback) legacyUnknownCounts.set(previous[0].key, (legacyUnknownCounts.get(previous[0].key) || 0) + 1);
  }
  const saved = { ...state.families };
  for (const family of families) {
    const sources = new Set();
    for (const model of family.models) {
      if (previouslyMapped.has(model)) continue;
      if (FAMILY_OPTION_BY_KEY.has(family.key)) sources.add(isolatedUnknownFamilyKey(model));
      for (const { key, fallback } of previousFamilyKeys(model)) {
        // 历史首词只有在独占且不与当今家族键重名时才可靠。新家族不得从旧渠道借级。
        if (fallback ? legacyUnknownCounts.get(key) === 1 && !FAMILY_OPTION_BY_KEY.has(key)
                     : LEGACY_TARGETS.has(family.key)) sources.add(key);
      }
    }
    sources.delete(family.key);
    const records = [...sources].filter(key => Object.hasOwn(saved, key)).map(key => saved[key]);
    if (records.length) {
      if (Object.hasOwn(saved, family.key)) records.unshift(saved[family.key]);
      state.families[family.key] = mergeFamilyRecords(records);
    }
  }
  return state;
}

function mergeFamilyRecords(records) {
  if (!records.length) return null;
  const highest = Math.max(...records.map((record) => tierIndex(record.tier)));
  const history = [...new Map(records.flatMap((record) => record.history || [])
    .map((entry) => [`${entry.tier}:${entry.at}`, entry])).values()]
    .sort((a, b) => a.at - b.at);
  return { tier: TIER_CODES[highest], history };
}

function observedModels(days) {
  const totals = new Map();
  for (const day of Array.isArray(days) ? days : []) {
    for (const row of Array.isArray(day && day.byModel) ? day.byModel : []) {
      const model = typeof row?.model === "string" ? row.model : String(row?.model || "");
      if (!model) continue;
      totals.set(model, addMetric(totals.get(model) || 0, positiveCount(row.total)));
    }
  }
  return totals;
}

// 首次手动归属可以合并精确 ID 的旧卡级，家族记录仅在该模型独占时迁移。
export function setModelFamily(days, rawState, model, family) {
  if (typeof model !== "string" || model.length === 0 || model.length > MAX_MODEL_ID_LENGTH) {
    return { ok: false, error: "invalid-model" };
  }
  const targetFamily = family === null ? null : canonicalFamilyKey(family);
  if (targetFamily !== null && !FAMILY_OPTION_BY_KEY.has(targetFamily)) return { ok: false, error: "unknown-family" };
  const state = normalizeCardState(rawState);
  const observed = observedModels(days);
  if (!observed.has(model) && !Object.hasOwn(state.modelFamilies, model)) return { ok: false, error: "unknown-model" };
  const currentFamily = Object.hasOwn(state.modelFamilies, model) ? state.modelFamilies[model] : null;
  if (currentFamily === targetFamily) return { ok: true, state, unchanged: true };

  const wasMapped = state.mappedModels.includes(model);
  if (targetFamily === null) delete state.modelFamilies[model];
  else state.modelFamilies[model] = targetFamily;
  if (!wasMapped && targetFamily !== null) {
    const automatic = automaticFamilyOf(model);
    const source = familyMetrics(days).families.find((entry) => entry.key === automatic.key);
    // The exact full-ID hash always belongs to this model, even if its newly
    // recognized automatic family now contains other versions or model names.
    const sourceKeys = new Set([isolatedUnknownFamilyKey(model)]);
    if (source?.models.length === 1 && source.models[0] === model) sourceKeys.add(automatic.key);
    if (!automatic.known) {
      const legacyKey = legacyUnknownFamilyKey(model);
      const legacySourceModels = [...observed.keys()].filter((candidate) => {
        const candidateFamily = automaticFamilyOf(candidate);
        return !candidateFamily.known && legacyUnknownFamilyKey(candidate) === legacyKey;
      });
      if (legacySourceModels.length === 1 && !FAMILY_OPTION_BY_KEY.has(legacyKey)) sourceKeys.add(legacyKey);
    }
    const sourceCards = [...sourceKeys]
      .filter((key) => key !== targetFamily && Object.hasOwn(state.families, key))
      .map((key) => state.families[key]);
    if (sourceCards.length) {
      state.families[targetFamily] = mergeFamilyRecords([state.families[targetFamily], ...sourceCards].filter(Boolean));
    }
  }
  if (targetFamily !== null && !wasMapped) state.mappedModels.push(model);
  state.revision += 1;
  return { ok: true, state };
}

function modelMappingView(days, state) {
  const totals = observedModels(days);
  for (const model of Object.keys(state.modelFamilies)) if (!totals.has(model)) totals.set(model, 0);
  const models = [...totals.entries()].map(([model, total]) => {
    const current = effectiveFamilyOf(model, state.modelFamilies);
    const { automatic } = current;
    return {
      model,
      total,
      automatic: { key: automatic.key, label: automatic.label, known: automatic.known },
      family: { key: current.key, label: current.label },
      manual: current.manual,
    };
  }).sort((a, b) => a.model.localeCompare(b.model));
  return { families: FAMILY_OPTIONS.map((option) => ({ ...option })), models };
}

// 卡册视图：家族指标 + 已升等级 + 下一级进度 + 精确人工归属列表
export function buildCards(days, state) {
  const normalized = normalizeCardState(state);
  const { base, families } = familyMetrics(days, normalized.modelFamilies);
  const s = preserveReclassifiedCardTiers(days, normalized);
  const cards = families.map((f) => {
    const saved = Object.hasOwn(s.families, f.key) ? s.families[f.key] : null;
    const tier = saved ? saved.tier : "N";
    const cur = tierIndex(tier);
    const next = cur + 1 < THRESHOLDS.length ? THRESHOLDS[cur + 1] : null;
    return {
      ...f,
      tier,
      artwork: ARTWORK_FAMILIES.has(f.key),
      eligible: TIER_CODES[eligibleIndex(f)],
      next: next
        ? { tier: next.code, days: next.days, equiv: next.equiv, ready: meets(f, cur + 1) }
        : null,
    };
  });
  return {
    algorithm: ALGORITHM,
    revision: s.revision || 0,
    base,
    thresholds: THRESHOLDS,
    cards,
    mapping: modelMappingView(days, s),
  };
}
