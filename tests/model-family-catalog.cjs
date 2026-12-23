/* Independent, public model IDs and synthetic relay labels. No profile or network access. */
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { test } = require('node:test');
const core = import('../lib/tier-core.mjs');

const examples = {
  minimax: ['MiniMax-M4', 'minimax', 'MiniMaxAI/MiniMax-M2.5', 'MiniMax-M3.1-Flash', 'Mini-Max M2', '稀宇科技-M3', 'MiniMaxM2.7-highspeed', '海螺AI-02'],
  agnes: ['agnes-2.5-flash', 'Agnes', 'agnes-ai/Agnes-1.5-Flash', 'AgnesAI', 'AGNES2.0flash', 'agnes-image-2.1-flash'],
  ling: ['Ling-3.2-air', 'ling', 'inclusionai/ling-flash-2.0', 'Ling-1T', 'AntLing3.2', '蚂蚁百灵-旗舰', '百灵-3.1', 'LingCoder', 'Ring-1T', 'Ring-flash-2.0', 'Ming-3.0-tts-0.5B'],
  deepseek: ['deepseek-chat', 'DeepSeek-R1-Distill-Qwen-32B', '深度求索-V4', 'deep-seek-v3.2'],
  glm: ['glm-4.7', 'THUDM/chatglm3-6b', '智谱清言-4', 'ZhipuAI', 'zai-org/GLM-4.7-FlashX',
    'Codely', 'codely-core', 'codely-vl', 'codely-flash', 'codely-basic', 'codely-agent-v2'],
  kimi: ['kimi-k2', 'moonshot-v1-8k', '月之暗面-K2', 'MoonshotAI/Kimi-K2.5'],
  qwen: ['qwen-plus', 'QwQ-32B', '通义千问3', '千问3.5', 'Qwen3-Coder-Plus'],
  gpt: ['gpt-5.3-codex', 'gpt-oss-120b', 'gpt4o-mini', 'ChatGPT', 'openai/o3', 'o4-mini', 'codex-mini-latest', 'OpenAI'],
  claude: ['claude-sonnet-4-6', 'us.anthropic.claude-opus-4-5-v1:0', 'Quick Opus 5.5 · quick2', 'sonnet', 'Haiku', 'Anthropic'],
  gemini: ['gemini-2.5-flash', 'Gemini3Pro', 'Google DeepMind'],
  ernie: ['ernie-4.5', '文心一言', 'Wenxin-4'],
  hunyuan: ['hunyuan-role-latest', 'hy3', 'hy4-flash', 'hy-mt3-pro', 'hy-role', '腾讯混元'],
  muse: ['muse-spark-1.3-contributor-free', 'Muse Glimmer', 'muse-large'],
  step: ['step-3.5-flash', 'StepFun', '阶跃星辰'],
  doubao: ['doubao-seed-2-0-pro-260215', '豆包-旗舰', 'dola-seed-2-1-turbo-260628', 'seed-1-8-251228', 'bytedance/seed-1.6'],
  mimo: ['MiMo-V2-Flash', 'xiaomimimo/mimo-v2-pro', '小米MiMo-V2', 'XiaomiMiMo'],
  longcat: ['LongCat-Flash-Chat', 'meituan-longcat/LongCat-Flash-Thinking', '美团LongCat'],
  kat: ['KAT-Coder-Pro-V2.5', 'KAT-Dev-72B-Exp', 'Keye-VL-2.0-30B-A3B'],
  yi: ['Yi-1.5-34B-Chat', '01-ai/Yi-1.5-9B-Chat', '零一万物', 'yi-large'],
  spark: ['spark-x', 'Xinghuo', '讯飞星火', 'sparkdesk-v4'],
  baichuan: ['Baichuan4-Turbo', 'Baichuan-M3-Plus', '百川智能-4'],
  sensenova: ['sensenova-6.8-flash', '商汤日日新', 'SenseNova-6.8-Flash-Lite'],
  grok: ['grok-4.7', 'x-ai/grok-4.20-0309-reasoning', 'grok-build-latest', 'xAI'],
  llama: ['Llama-4-Maverick', 'meta-llama/llama-3.3-70b-instruct', 'llama3.2:8b', 'CodeLlama-34b'],
  mistral: ['mistral-large-4-0', 'open-mixtral-8x22b', 'codestral-2508', 'devstral-2512', 'ministral-8b', 'magistral-medium', 'pixtral-12b', 'voxtral-mini'],
  cohere: ['command-a-03-2025', 'command-r-plus-08-2024', 'command-r7b-12-2024', 'cohere/command-a', 'c4ai-aya-expanse-32b'],
  nova: ['global.amazon.nova-2-lite-v1:0', 'amazon.nova-pro-v1:0', 'nova-micro-v1:0'],
  gemma: ['gemma-4-31b-it', 'google/gemma-3-27b-it', 'CodeGemma-7b', 'PaliGemma-3b'],
  sonar: ['sonar-pro', 'perplexity/sonar', 'sonar-reasoning-pro'],
  granite: ['granite-4.0-h-small', 'ibm-granite/granite-4-h-small'],
  phi: ['phi-4', 'microsoft/Phi-4-mini-instruct', 'phi3:mini'],
  nemotron: ['nemotron-3.5-super-vl', 'nvidia/NVIDIA-Nemotron-3-Ultra-550B-A55B', 'Llama-3.1-Nemotron-70B-Instruct'],
  olmo: ['Olmo-3-7B-Instruct', 'allenai/OLMo-3-32B-Think'],
};

test('每个可选家族均有独立样例，渠道包装后依然命中', async () => {
  const { familyOf, FAMILY_OPTIONS } = await core;
  const { MODEL_FAMILIES } = await import('../lib/model-family-catalog.mjs');
  for (const { key, sample } of MODEL_FAMILIES) assert.equal(familyOf(sample).key, key, sample);
  const misses = [];
  let checked = 0;
  for (const [key, ids] of Object.entries(examples)) {
    for (const id of ids) {
      for (const model of [id, `【特价】relay/${id}:free`, `route-02_${id.toUpperCase()}-official（满血）`, `渠道A：${id} · 高速`]) {
        checked++;
        if (familyOf(model).key !== key) misses.push(`${model} → ${key}`);
      }
    }
  }
  assert.equal(misses.length, 0, `${misses.length} misses, e.g. ${misses.slice(0, 7).join(', ')}`);
  assert.deepEqual(FAMILY_OPTIONS.map(f => f.key).sort(), Object.keys(examples).sort());
  assert.equal(new Set(FAMILY_OPTIONS.map(f => f.label)).size, FAMILY_OPTIONS.length);
  assert.ok(FAMILY_OPTIONS.every(f => /^[a-z][a-z0-9_-]*$/.test(f.key)));
  console.log(`${FAMILY_OPTIONS.length} families, ${checked} plain and wrapped names checked`);
});

test('厂商、型号与渠道前后缀共存时优先看实际系列，保留完整名称', async () => {
  const { buildCards } = await core;
  const samples = {
    'cohere/aya-23-8B': 'cohere', 'CohereForAI/aya-23-8B': 'cohere',
    'gemini/ling-3.2-air': 'ling', 'MiniMax/claude-sonnet-4-6': 'claude', 'mistral/GLM-4.7': 'glm',
    'inclusionai/agnes-2.5-flash:free': 'agnes', 'gpt/route:MIniMax-M3.1-fast': 'minimax',
    'claude:ling-3.1-flash:free': 'ling', 'openai-compatible-Agnes-2.5-flash': 'agnes',
    '[GPT]MiniMax-M2.5': 'minimax', 'gemini-2.5-flash[MiniMax]': 'gemini', 'perplexity/kimi-k3': 'kimi',
    '高速MiniMaxM2.5官转': 'minimax', 'vipminimax-m2.5-fast': 'minimax', 'apiAgnes2.5Flash': 'agnes',
    'relayLing3.2Air': 'ling', '中转-LING_3.2-AIR-高优': 'ling', '[官转]relay/蚂蚁百灵/Ling-1T:free': 'ling',
    'minimax/M2.5': 'minimax', 'MiniMax-M3/高速': 'minimax', '【Agnes】2.5 Flash': 'agnes',
    '［特价］ＭｉｎｉＭａｘ－Ｍ３': 'minimax', 'openai/gpt-5.3-codex-spark': 'gpt',
    'google/gemma-3-27b-it': 'gemma', 'meta-llama/muse-spark': 'muse', 'gpt/minimax/Ling-3.2-Flash': 'ling',
    'cherryai-subscription:deepseek-v4.1-flash(free)': 'deepseek', '代理-Agnes-2.5-Flash-OpenAI兼容': 'agnes',
    'deepseek/gemini-opus': 'claude', 'gpt-minimax-m2.5': 'minimax', 'anthropic:claude-opus-4.5:fast': 'claude',
    '代理/agenS/Agnes:official': 'agnes', 'ling:official': 'ling', 'fast/Agnes/free': 'agnes',
    'openrouter/minimax/Minimax-M2.1:thinking': 'minimax', 'provider/Ling-3.2-Air:fast:free': 'ling',
    'AgentMinimax-M4': 'minimax', 'AGNES-v2.5-Flash (中转)': 'agnes', '通道B/百灵3.2:free': 'ling',
    '专线/［MiniMax］M2.5:免费': 'minimax', 'Agnes AI 2.5 Flash｜官转': 'agnes',
    'provider/relay-minimax-m2.5-fast-official': 'minimax', 'api/anthropic.claude-3-5-sonnet-20241022-v2:0': 'claude',
    '官转/ANTGROUP-Ling-2.5-1T': 'ling', '国产高速/ant-ling/ling-3.2-flash/free': 'ling',
    'relay/claude-sonnet-4.5:openai': 'claude', 'gpt-5.1:anthropic': 'gpt', 'agnes-2.5-flash:openai': 'agnes',
    '【官转】中转站/［Ling］3.1-flash:free': 'ling', 'Agnes-2.5-Flash｜OpenAI兼容': 'agnes',
    'relay/[MiniMax-M2.7]': 'minimax', '网关/LingAI-3.2-Air': 'ling', 'relay/LingV3-Flash': 'ling',
    'gateway/AgnesV2.5Flash': 'agnes', 'global.us-east/MinimaxAI-M2.1:free': 'minimax',
    'api/DeepSeek-V3.2-Exp:fast': 'deepseek', 'route/StepFun/step-3.5-flash:free': 'step',
    'cloud/MiMoV2Flash': 'mimo', 'provider/GLM4.7Flash': 'glm', 'VIP-SiliconFlow-DeepSeekV4': 'deepseek',
    'myproxyLing-2.5-1T': 'ling', 'BailingLing-3.0': 'ling', 'Ming-TTS-0.5B': 'ling',
    'ByteDance-Seed/Seed-OSS-36B-Instruct': 'doubao', '中转/Seed-OSS-36B:free': 'doubao',
    '专线/AGNES-2.5-FLASH:openai-compatible': 'agnes', '高速/MiniMax-M2.7:anthropic': 'minimax',
    'qwen-3.5-plus/Anthropic兼容': 'qwen', 'claude-opus-4.5（OpenAI 兼容）': 'claude',
    'cdn-mirrored-MiniMaxM2.5-Fast': 'minimax', 'antgroupLing-3.2-air(官转)': 'ling',
    'MiniMax-M2.5/GPT': 'minimax', 'MiniMax-M2.5:claude': 'minimax', 'Ling-1T/Claude': 'ling',
    'Agnes-2.5-Flash|gemini': 'agnes', 'MiniMaxV2': 'minimax', 'gpt-6.1-sol/Claude-Code': 'gpt',
    'MiniMax/Claude-3': 'claude', 'gpt-4/Agnes-2.5-flash': 'agnes', 'relay/AGNES-2.5-flash/免费': 'agnes',
    'LiteLLM:Agnes-2.5-flash-upstream': 'agnes', 'relay/Ling-3.2-air/节点-2': 'ling',
    '代理/Minimax-M2.5|滞后线路': 'minimax', 'MiniMax-M2.5:OpenAI兼容': 'minimax',
    'OpenAI兼容-Agnes-2.5-flash': 'agnes', '中转-Minimax-M2.7[GPT]': 'minimax',
  };
  const byModel = Object.keys(samples).map(model => ({ model, total: 5 }));
  const view = buildCards([{ date: '2026-12-01', total: byModel.length * 5, byModel }], null);
  assert.equal(view.mapping.models.length, byModel.length);
  for (const row of view.mapping.models) {
    assert.equal(row.automatic.key, samples[row.model], row.model);
    assert.equal(row.automatic.known, true);
    assert.equal(row.manual, false);
  }
});

test('匿名、同形词、无型号的网关和普通形容词保持逐个独立', async () => {
  const { familyOf, buildCards } = await core;
  const names = ['hungerg', 'HungerG', 'hungerg-preview', '匿名测试-01', '匿名测试-02', 'Kling-2.1', 'starling-7b',
    'translation', 'reasoning', 'scaling-2', 'modeling-v1', 'Darling', 'linguistics', 'agnesia', 'magnest', 'MiniMaximal',
    'amusement', 'museum', 'muses', 'qwenish', 'steppe', 'ollama', 'groq', 'seedance-1.5', 'seedream', 'sonnetary', 'octopus',
    'codelyish', 'notcodely',
    'command', 'flash', 'pro', 'turbo', 'mini', 'max', 'm2.5', 'nova', 'spark', 'yi', 'ring', 'ming', 'phi', 'seed', 'kat',
    'auto/sol', 'openai/anonymous', 'gemini/hungerg', 'muse/anonymous', 'minimax/anonymous', '[GPT]alias-042', 'other', 'constructor',
    'gemini/anonymous:free', 'mistral/anonymous:free', 'minimax/anonymous:free', 'qwen/hungerg:free', 'claude/anon-1:fast',
    'relay/gpt/anonymous:preview', 'openai/stealth:latest', 'route/[Agnes]test-alias:free', 'Minimaximal:official', 'slow-notling',
    'openai/unknown-x:free', 'openai/anon-v1:free', 'kLing-3.0', 'grokker', 'vendor/alias-01', 'gemini/phantom:preview',
    'relay/anon-test:openai', 'blind-test-v3:anthropic', 'alias-042:openai-compatible', 'hub/opaque｜OpenAI兼容',
    '未知模型-123 (OpenAI兼容)', 'blind-7 (anthropic-compatible)', 'openai-compatible', 'openai-compatible/anon',
    'route-02-gpt/unknown', 'route-02-minimax/anonymous', 'StarLing-7B', 'KLiNg-2.5'];
  const days = [{date:'2026-12-01', total:names.length, byModel:names.map(model => ({model, total:1}))}];
  const view = buildCards(days, {families: { gemini: {tier:'UR'}, gpt:{tier:'SR'}, step:{tier:'SSR'}, minimax:{tier:'R'} }});
  assert.deepEqual(view.mapping.models.filter(m => m.automatic.known).map(m => m.model), []);
  assert.equal(view.cards.length, names.length);
  assert.ok(view.cards.every(c => c.tier === 'N'));
  for (const id of names) assert.deepEqual(familyOf(id), {key:'model-' + createHash('sha256').update(id).digest('hex'), label:id}, id);
});
