# 卡册如何识别模型家族

卡册按模型名称中的公开品牌和系列累计用量。你可以在「使用统计 → 卡册 → 模型归属 → 全部模型」中查看每条原始名称的自动归属，或纠正某一条。已保存的手动选择始终优先，移除后恢复自动识别。统计明细里的完整模型名、Token 数和日期保持原样。

目录在本地运行。识别时无需访问网络，也不会把你的模型名或使用记录发给外部服务。中转渠道通常可能自行改名；团结 Agent 的 Codely 系列按用户确认统一归入 GLM。

## 识别示例

| 渠道提供的名称 | 归属 | 依据 |
| --- | --- | --- |
| `高速MiniMaxM2.5官转`、`relay/MiniMax-M3.1-Flash:free` | MiniMax | 品牌、版本、渠道包装可以连写 |
| `【Agnes】2.5 Flash`、`Agnes-2.5-Flash｜OpenAI兼容` | Agnes | 支持标签中的品牌，协议说明不影响型号 |
| `gemini/inclusionAI/Ling-3.2-air`、`中转-LING_3.2-AIR-高优` | Ling | 模型自身的系列优先于中转路径 |
| `codely-core`、`codely-vl`、`codely-basic` 等团结 Agent 名称 | GLM | 按用户确认，这些 Codely 名称背后调用 GLM |
| `MiniMax/Claude-3`、`MiniMax-M2.5/GPT` | Claude、MiniMax | 具体型号优先于裸品牌，路径中两端都有具体型号时先看右端 |
| `muse-spark-1.3-contributor-free` | Muse | 不凭 `spark` 一个词匹配讯飞 |
| `Kling-2.1`、`StarLing-7B` | 各自独立 | 不拆出单词内部的 `Ling` |
| `openai/anonymous`、`hungerg`、`HungerG` | 各自独立 | 匿名名称、访问路径和兼容协议不足以确定模型，手动选择只作用于一个完整 ID |

识别时统一大小写、全半角和常见分隔符。目录支持产品系列、部分厂商简称、中文名及带版本的短写。同一段同时出现多个具体系列且没有更明确的证据时，按目录顺序处理。少数短词需要上下文，例如 `seed-1.6`、`yi-large`、`phi-4`，单独的 `seed`、`yi`、`phi`、`pro`、`flash` 不会触发归并。

## 品牌和出处

本表列出家族和识别线索。链接用于核对公开命名，包含历史型号。中文简称、渠道加价标记、缩写和连写示例用于识别，实际 API 可用型号以各发布方为准。一个厂商可能有多张品牌卡，例如 Meta 的 Muse 和 Llama、Google 的 Gemini 和 Gemma。

| 卡片 | 代表型号或识别线索 | 公开资料 |
| --- | --- | --- |
| MiniMax | MiniMax-M4、MiniMax-M3.1-Flash、MiniMaxAI、Hailuo、稀宇 | [MiniMax 模型列表](https://platform.minimax.io/docs/guides/models-intro) |
| Agnes | Agnes AI、agnes-1.5-flash、agnes-2.0-flash、agnes-2.5-flash | [Agnes AI 模型目录](https://github.com/AgnesAI-Labs/AgnesAI-Models/blob/main/MODEL_CATALOG.md) |
| Ling | 蚂蚁百灵、Ling、InclusionAI、Ring-1T、Ming-3.0-tts | [蚂蚁百灵](https://www.ant-ling.com/zh/) · [Ring-1T 模型卡](https://huggingface.co/inclusionAI/Ring-1T) |
| Doubao | 豆包、Doubao Seed、Dola Seed、Seed-OSS、带版本号的 Seed | [火山方舟](https://docs.volcengine.com/docs/zh/ark/agent-model-invocation-practice.md) · [字节 Seed](https://huggingface.co/ByteDance-Seed) |
| MiMo | XiaomiMiMo、MiMo-V2-Flash | [小米模型卡](https://huggingface.co/XiaomiMiMo/MiMo-V2-Flash) |
| LongCat | 美团 LongCat、LongCat-Flash-Chat | [美团模型卡](https://huggingface.co/meituan-longcat/LongCat-Flash-Chat) |
| KAT | 快手 KAT-Coder、KAT-Dev、Keye-VL | [快手万擎](https://www.streamlake.com/document/WANQING/mdptas54hptu5uvllco) |
| Yi | 零一万物、01.AI、Yi-1.5、Yi-Large | [01.AI 模型卡](https://huggingface.co/01-ai/Yi-1.5-34B-Chat) |
| Spark | 讯飞星火、Spark-X、SparkDesk、Xinghuo | [讯飞开放平台](https://www.xfyun.cn/doc/spark/X1http.html) |
| Baichuan | 百川、Baichuan4-Turbo、Baichuan-M3-Plus | [百川开放平台](https://platform.baichuan-ai.com/prices) |
| SenseNova | 商汤、日日新、SenseNova-6.8-Flash | [商汤 TokenPlan](https://token.sensetime.com/docs/guides/llm/overview) |
| DeepSeek | DeepSeek、深度求索、deepseek-chat | [DeepSeek API](https://api-docs.deepseek.com/) |
| GLM | 智谱、ZhipuAI、Z.AI、ChatGLM、GLM-4.7；团结 Agent 的 Codely 系列 | [智谱开放平台](https://docs.bigmodel.cn/cn/guide/models/text/glm-4.7.md) · [TJ Codely 模型配置](https://codely-docs.tuanjie.cn/features-introduction/model-config/) |
| Kimi | 月之暗面、Moonshot、Kimi-K2 | [Kimi](https://www.kimi.com/) |
| Qwen | 通义千问、Qwen、QwQ、QVQ | [阿里云百炼](https://help.aliyun.com/zh/model-studio/qwen-plus) · [QwQ](https://help.aliyun.com/zh/pai/use-cases/qwq-32b-model-deployment-fine-tuning-evaluation) |
| ERNIE | 百度文心、ERNIE、Wenxin | [百度 ERNIE](https://ernie.baidu.com/) |
| Hunyuan | 腾讯混元、hy3、hy4、hy-mt、hy-role | [腾讯云模型列表](https://cloud.tencent.com/document/product/1823/130051) |
| Step | 阶跃星辰、StepFun、Step-3.5-Flash | [阶跃星辰](https://www.stepfun.com/) |
| GPT | OpenAI、GPT、ChatGPT、Codex、o 系列 | [OpenAI 模型目录](https://developers.openai.com/api/docs/models/all.md) |
| Claude | Anthropic、Claude、Opus、Sonnet、Haiku | [Anthropic 模型总览](https://platform.claude.com/docs/en/about-claude/models/overview) |
| Gemini | Google DeepMind、Gemini Flash、Gemini Pro | [Google 开发者博客](https://developers.googleblog.com/en/gemini-api-io-updates/) |
| Gemma | Gemma、CodeGemma、PaliGemma、ShieldGemma | [Google Gemma](https://gemma.ai/models/releases/) |
| Muse | Meta Muse Spark、Muse Glimmer | [Meta 模型目录](https://huggingface.co/meta-models) |
| Llama | Meta Llama、CodeLlama | [Meta Llama](https://huggingface.co/meta-llama) |
| Grok | xAI、Grok、Grok Build | [xAI 模型目录](https://docs.x.ai/api/models) |
| Mistral | Mistral、Mixtral、Codestral、Devstral、Magistral、Ministral、Pixtral、Voxtral | [Mistral 模型目录](https://docs.mistral.ai/models) |
| Cohere | Command A/R、Aya 23、Aya Expanse、Aya Vision | [Cohere 模型目录](https://docs.cohere.com/docs/models) · [Aya 23](https://huggingface.co/CohereLabs/aya-23-8B) |
| Nova | Amazon Nova、Nova Pro、Nova 2 Lite | [AWS Nova 2](https://docs.aws.amazon.com/nova/latest/nova2-userguide/core-inference.html) |
| Sonar | Perplexity Sonar、Sonar Pro、Sonar Reasoning | [Perplexity](https://docs.perplexity.ai/docs/agent-api/models) |
| Granite | IBM Granite、Granite-4.0-H-Small | [IBM 模型卡](https://huggingface.co/ibm-granite/granite-4.0-h-small) |
| Phi | Microsoft Phi-4、Phi-4-mini-instruct | [微软 Phi-4](https://huggingface.co/collections/microsoft/phi-4) |
| Nemotron | NVIDIA Nemotron、Llama-Nemotron | [NVIDIA 开发者目录](https://developer.nvidia.com/topics/ai/nemotron) |
| OLMo | Allen AI Olmo-3-7B-Instruct、Olmo-3-32B-Think | [Allen AI 模型卡](https://huggingface.co/allenai/Olmo-3-7B-Instruct) |

## 维护和验证

新增品牌时，在 [本地目录](../lib/model-family-catalog.mjs) 增加一个稳定的 `key`、卡册显示名、代表型号和匹配表达式。用 `series` 写型号特征，`vendor` 作较弱的厂商提示。多个品牌同用一家中转站时，接入点名不能取代明确型号。已有家族键用于保存卡级和手动归属，请保持稳定；历史 `codely` 键会合并到既有 `glm` 键，手动模型归属与卡级记录一并保留。新增品牌会自动出现在可选名单，有使用记录才显示卡片。未制作卡面时仍显示待制作，不能升级。

在 [目录测试](../tests/model-family-catalog.cjs) 独立列出官方名称、容易混淆的负例和实际渠道变体。保留 [卡册核心](../lib/tier-core.mjs) 中的旧版匹配快照。历史用量按当前归属展示，多个型号在同一天只累计一次活跃日。此前以完整型号独立保存的记录按最高已获等级合并，历史去重，保留原记录。曾经手动指定过的型号不会反复转移等级。

```sh
node tests/model-family-catalog.cjs
node tests/tier-core.cjs
node tests/model-mapping-core.cjs
node tests/model-mapping-host.cjs
node tests/model-mapping-ui.cjs
```

规则随插件的宿主模块加载。更新后需要正常重启相应 DSH，已保存的手动选择继续生效。
