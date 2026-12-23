// 只用于卡册。sample 是维护用例，详情和公开出处见 docs/model-vendor-catalog.md。
// 型号词优先于厂商词。字母边界允许紧跟版本号、中文和渠道符号。
function family(key, label, sample, series, vendor) {
  const token = (re) => new RegExp(`(?:^|[^a-z])(?:${re.source})(?=$|[^a-z])`, 'i');
  return { key, label, sample, series: token(series), vendor: vendor && token(vendor) };
}

export const MODEL_FAMILIES = [
  family('deepseek', 'DeepSeek', 'deepseek-chat', /deep-?seek(?:ai|[vr](?=\d))?|深度求索/),
  // 团结 Agent 的 Codely 系列按用户确认归入 GLM。
  family('glm', 'GLM', 'glm-4.7', /(?:chat|code)?glm|智谱(?:清言)?|codely(?:-[a-z0-9]+)*/, /zhipu(?:ai)?|z-?ai|zai-org/),
  family('kimi', 'Kimi', 'kimi-k2', /kimi(?:k(?=\d))?|moonshot(?:ai)?|月之暗面/),
  family('qwen', 'Qwen', 'qwen-plus', /qwen(?:vl|coder|plus|max|turbo)?|qwq|qvq|(?:通义)?千问/, /tongyi/),
  family('gpt', 'GPT', 'gpt-5.3-codex', /(?:chat)?gpt|codex|o[1-9](?!\d)/, /open-?ai/),
  family('claude', 'Claude', 'claude-sonnet-4-6', /claude(?:opus|sonnet|haiku)?|opus|sonnet|haiku/, /anthropic/),
  family('gemini', 'Gemini', 'gemini-2.5-flash', /gemini|双子座/, /deep-?mind/),
  family('ernie', 'ERNIE', 'ernie-4.5', /ernie|wenxin|文心(?:一言)?/),
  family('hunyuan', 'Hunyuan', 'hy4-flash', /hun-?yuan|hy(?=\d)|hy-(?:mt|role)|混元/),
  family('muse', 'Muse', 'muse-spark', /muse(?:spark|glimmer|wonder|ember)?/),
  family('step', 'Step', 'step-3.5-flash', /step(?:fun|chat)?|阶跃星辰/),

  family('minimax', 'MiniMax', 'MiniMax-M4', /mini-?max(?:ai|[mhv](?=\d)|text)?|hailuo|海螺AI|abab(?=\d)/, /稀宇(?:科技)?/),
  family('agnes', 'Agnes', 'agnes-2.5-flash', /agnes(?:ai|flash|code|image|video|v(?=\d))?/),
  family('ling', 'Ling', 'Ling-3.2-air', /(?:ant|bai)?ling(?:ai|flash|mini|coder|plus|air|pro|v(?=\d))?|百灵|(?:ring|ming)(?=-?(?:\d|v\d|flash|mini|image|omni|lite|tts|asr))/, /inclusion-?ai/),
  family('doubao', 'Doubao', 'doubao-seed-2-0-pro-260215', /dou-?bao(?:seed)?|豆包|(?:dola|bytedance)-seed|seed-oss|seed(?=-?\d)/),
  family('mimo', 'MiMo', 'MiMo-V2-Flash', /(?:xiaomi)?mimo(?:v(?=\d))?/),
  family('longcat', 'LongCat', 'LongCat-Flash-Chat', /long-?cat(?:flash)?/),
  family('kat', 'KAT', 'KAT-Coder-Pro-V2.5', /kat-?(?:coder|dev)|keye-?vl/, /kwai-?pilot/),
  family('yi', 'Yi', 'Yi-1.5-34B-Chat', /yi(?=-?(?:\d|large|lightning|medium|vision|spark|turbo|vl))|零一万物/, /01-?ai/),
  family('spark', 'Spark', 'spark-x', /spark-?(?:x|desk|lite|pro|max|ultra)|xing-?huo|讯飞星火/, /iflytek|科大讯飞/),
  family('baichuan', 'Baichuan', 'Baichuan4-Turbo', /bai-?chuan|百川(?:智能)?/),
  family('sensenova', 'SenseNova', 'sensenova-6.8-flash', /sense-?nova|日日新/, /sense-?time|商汤/),
  family('grok', 'Grok', 'grok-4.7', /grok/, /x-?ai/),
  // Llama-Nemotron 这类派生型号优先认其公开发布系列。
  family('nemotron', 'Nemotron', 'nemotron-3.5-super-vl', /nemotron/),
  family('llama', 'Llama', 'Llama-4-Maverick', /(?:code|meta)?llama/),
  family('mistral', 'Mistral', 'mistral-large-4-0', /mistral|mixtral|codestral|devstral|ministral|magistral|pixtral|voxtral/, /mistralai/),
  family('cohere', 'Cohere', 'command-a-03-2025', /command-?(?:a|r7b|r)|(?:c4ai|tiny)-aya|aya-?(?:23|expanse|vision)/, /cohere(?:labs|forai)?/),
  family('nova', 'Nova', 'amazon.nova-pro-v1:0', /amazon-?nova|nova(?=-?(?:\d|pro|lite|micro|premier|sonic))/),
  family('gemma', 'Gemma', 'gemma-3-27b-it', /(?:code|pali|shield|function|embedding)?gemma/),
  family('sonar', 'Sonar', 'sonar-reasoning-pro', /sonar/, /perplexity/),
  family('granite', 'Granite', 'granite-4.0-h-small', /granite/),
  family('phi', 'Phi', 'Phi-4-mini-instruct', /phi(?=-?\d)/),
  family('olmo', 'OLMo', 'Olmo-3-7B-Instruct', /olmo/),
];

// 带版本号的型号比同一段里的裸品牌更具体。相同强度按目录顺序消歧。
const MODEL_SUFFIX = /^-?(?:[vrkmh]?\d|(?:flash|mini|coder|turbo|pro|air|chat|instruct|latest)(?![a-z]))/;

function matchSeries(name) {
  let firstSeries;
  for (const entry of MODEL_FAMILIES) {
    const hit = entry.series.exec(name);
    if (!hit) continue;
    const tail = name.slice(hit.index + hit[0].length);
    if (MODEL_SUFFIX.test(tail) || entry.key === 'nemotron' ||
        (entry.key === 'claude' && /^-(?:opus|sonnet|haiku)/.test(tail))) {
      return { family: entry, specific: true };
    }
    firstSeries ??= entry;
  }
  return firstSeries && { family: firstSeries, specific: false };
}

function normalize(text) {
  return text
    .replace(/([a-z])(?=(?:MiniMax|Minimax|Agnes|DeepSeek|Claude|Qwen|Gemini|Grok|MiMo|GLM|GPT|LongCat|Baichuan)(?![a-z]))/g, '$1-')
    // 短系列词不按任意大小写切分，避免 kLing、StarLing 变成 Ling。
    .replace(/(proxy|relay|channel|gateway|bailing|antgroup|inclusionai)(?=(?:ling|ming|ring)(?![a-z]))/gi, '$1-')
    .toLowerCase()
    .replace(/[\s_.‐‑‒–—−-]+/g, '-')
    .replace(/([a-z])(?=(?:minimax-?[mh]|agnes-?v?|deepseek-?[vr]|claude-?|gemini-?|qwen-?)\d)/g, '$1-')
    .replace(/(^|[^a-z])(?:vip|api|proxy|relay|route|free|official|fast|auto|inclusionai)(?=[a-z])/g, '$1-');
}

const CHANNEL_TAG = /^(?:(?:free|latest|preview|online|thinking|official|fast|turbo|highspeed|high|low|vip|nitro|extended)\b|高速|免费|官转|直连|低价|特价)/;
const SHORT_MODEL = /^(?:[vmhrk]?\d|(?:flash|air|mini|pro)\b|旗舰)/;
const PROTOCOL_SUFFIX = /[:|]\s*(?:open-?ai|anthropic)(?:[-\s]?(?:compatible|api|兼容))?\s*(?=$|[:|])/gi;
const COMPATIBILITY_TAG = /\b(?:open-?ai|anthropic)[-\s]?(?:compatible\b|兼容)/gi;

// 从右向左跳过价格和渠道标签，遇到匿名型号即停止。网关单独出现不能证明归属。
// 例如 minimax/M2.5 能还原型号，minimax/anonymous:free 则保留完整独立 ID。
export function resolveModelFamily(raw) {
  // OpenAI 本身可以是品牌，匿名型号后的 :openai 则只是接口格式。
  const parts = raw.normalize('NFKC').replace(PROTOCOL_SUFFIX, '').replace(COMPATIBILITY_TAG, ' ').split(/[/:\\|]+/);
  let series, vendor;
  for (let i = parts.length - 1; i >= 0; i--) {
    const part = parts[i].trim();
    if (!part) continue;
    const untagged = part.replace(/\[[^[\]]*\]|【[^【】]*】/g, ' ').trim();
    const name = normalize(untagged);
    const hit = matchSeries(name);
    if (hit?.specific) return hit.family;
    if (hit) {
      // 如 MiniMax-M2.5/GPT，完整型号优先于裸系列。两边都有型号时取靠右的一段。
      series ??= hit.family;
      continue;
    }
    // 如 [MiniMax]M2.5，标签和剩余版本一起提供证据。保留 [GPT]匿名代号 的独立性。
    const modifier = !name || CHANNEL_TAG.test(name) || SHORT_MODEL.test(name);
    if (part !== untagged && modifier) {
      const tagged = matchSeries(normalize(part));
      if (tagged) return series || tagged.family;
    }
    // 兼容协议有时写在尾部，例如 claude-sonnet-4.5:openai。厂商名只作次选。
    const brand = MODEL_FAMILIES.find(f => f.vendor?.test(name));
    vendor ??= brand;
    if (modifier || brand) continue;
    // 自定义后缀前仍可能保留完整的带版本型号。
    if (!series && i) {
      const previous = matchSeries(normalize(parts[i - 1]));
      if (previous?.specific) return previous.family;
    }
    break;
  }
  return series || vendor;
}
