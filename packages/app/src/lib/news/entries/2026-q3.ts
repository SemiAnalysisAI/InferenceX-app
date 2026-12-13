import type { NewsEntry } from '../news';

import { LOGO } from './logos';

export const NEWS_2026_Q3: readonly NewsEntry[] = [
  {
    id: '2026-07-04-simplified-chinese-site',
    date: '2026-07-04',
    tag: 'feature',
    logo: LOGO.semianalysis,
    href: '/zh',
    en: {
      title: 'InferenceX in Simplified Chinese',
      summary:
        'The whole site now has a Simplified Chinese version under /zh, including the dashboard, articles and supporting pages, so it can be read and searched natively in Chinese.',
    },
    zh: {
      title: 'InferenceX 推出简体中文版',
      summary:
        '全站现已在 /zh 下提供简体中文版，包括仪表板、文章和相关页面，可直接以中文阅读和搜索。',
    },
  },
  {
    id: '2026-07-23-vera-rubin-vs-gb200-article',
    date: '2026-07-23',
    tag: 'article',
    logo: LOGO.nvidia,
    href: '/blog/vera-rubin-nvl72-vs-gb200-nvl72-inference',
    en: {
      title: 'Vera Rubin NVL72 vs GB200 NVL72 on inference',
      summary:
        'Early engineering samples of Vera Rubin NVL72 deliver 5.4x the performance per megawatt and 5x the performance per dollar of GB200 NVL72 on DeepSeek R1. The analysis also covers the Rubin architecture and its first public software stack.',
    },
    zh: {
      title: 'Vera Rubin NVL72 对比 GB200 NVL72 的推理表现',
      summary:
        'Vera Rubin NVL72 的早期工程样品在 DeepSeek R1 上的每兆瓦性能达到 GB200 NVL72 的 5.4 倍，单位成本性能达到 5 倍。文章还分析了 Rubin 架构及其首个公开软件栈。',
    },
  },
  {
    id: '2026-07-29-kimi-k3-day-0',
    date: '2026-07-29',
    tag: 'new-model',
    logo: LOGO.kimi,
    href: '/infx/inference/kimi-k3',
    en: {
      title: 'Kimi K3 2.8T benchmarked from day 0',
      summary:
        'Kimi K3, a 2.8T parameter model, has agentic results from day 0, starting with B200 on Dynamo and vLLM. A deep dive into its architecture, including compressed memory, attention across depth and latent expert routing, followed on August 3.',
    },
    zh: {
      title: 'Kimi K3 2.8T 首日即开始测试',
      summary:
        '总参数 2.8 万亿的 Kimi K3 从发布首日起就有智能体负载结果，首批为基于 Dynamo 和 vLLM 的 B200。8 月 3 日又发布了架构深度解析，涵盖压缩记忆、跨层注意力和潜空间专家路由。',
    },
  },
  {
    id: '2026-08-07-glm-52-agentic',
    date: '2026-08-07',
    tag: 'new-model',
    logo: LOGO.zai,
    href: '/infx/inference/glm-5-3',
    en: {
      title: 'GLM-5.2 added with agentic results',
      summary:
        'GLM-5.2 joins the dashboard with agentic long-context results, starting with B300 on SGLang. The same model page also covers GLM-5.3, which shares its 744B architecture.',
    },
    zh: {
      title: '新增 GLM-5.2 及其智能体负载结果',
      summary:
        'GLM-5.2 已上线仪表板，提供长上下文智能体负载结果，首批为基于 SGLang 的 B300。同一模型页面也涵盖架构相同的 744B 模型 GLM-5.3。',
    },
  },
  {
    id: '2026-08-10-tilert-ultra-high-interactivity',
    date: '2026-08-10',
    tag: 'article',
    logo: LOGO.nvidia,
    href: '/blog/ultra-high-interactivity-on-nvidia',
    en: {
      title: 'TileRT brings ultra-high interactivity to NVIDIA GPUs',
      summary:
        'TileRT results are on InferenceX. Running at batch size 1 with a separate high-throughput prefill engine and a high-interactivity decode engine, it tests whether NVIDIA GPUs can compete with Cerebras, Groq and SambaNova on speed per user.',
    },
    zh: {
      title: 'TileRT 让 NVIDIA GPU 实现超高交互性',
      summary:
        'TileRT 的结果已上线 InferenceX。它以 batch size 1 运行，并拆分出高吞吐的 prefill 引擎和高交互性的 decode 引擎，检验 NVIDIA GPU 能否在单用户速度上与 Cerebras、Groq 和 SambaNova 竞争。',
    },
  },
  {
    id: '2026-08-24-agentx-launch',
    date: '2026-08-24',
    tag: 'feature',
    logo: LOGO.semianalysis,
    href: '/blog/agentx-inferencexv3-does-cuda-moat',
    en: {
      title: 'AgentX launches: agentic inference benchmarks',
      summary:
        'InferenceX v3 adds AgentX, which benchmarks long-context, multi-turn agentic sessions instead of single fixed-length requests. Results cover GB300 NVL72, B300, B200, MI355X and more, normalized for perf per dollar and perf per watt.',
    },
    zh: {
      title: 'AgentX 上线：智能体推理基准测试',
      summary:
        'InferenceX v3 推出 AgentX，测试对象从固定长度的单次请求扩展到长上下文、多轮的智能体会话。结果覆盖 GB300 NVL72、B300、B200、MI355X 等平台，并按单位成本性能和单位功耗性能归一化。',
    },
  },
  {
    id: '2026-08-25-agentx-deep-dives',
    date: '2026-08-25',
    tag: 'article',
    logo: LOGO.semianalysis,
    href: '/blog',
    en: {
      title: 'Ten AgentX deep dives',
      summary:
        'Ten articles break down the first AgentX results by model: DeepSeek V4 Pro, GLM 5.3, Kimi K3, MiniMax M3 and Qwen3.5 397B, comparing B200, B300, GB200 NVL72, GB300 NVL72, H100 and MI355X on performance per dollar.',
    },
    zh: {
      title: '十篇 AgentX 深度分析',
      summary:
        '十篇文章按模型解读首批 AgentX 结果，涵盖 DeepSeek V4 Pro、GLM 5.3、Kimi K3、MiniMax M3 和 Qwen3.5 397B，从单位成本性能角度对比 B200、B300、GB200 NVL72、GB300 NVL72、H100 和 MI355X。',
    },
  },
  {
    id: '2026-08-25-model-architecture-pages',
    date: '2026-08-25',
    tag: 'feature',
    logo: LOGO.semianalysis,
    href: '/model',
    en: {
      title: 'Model architecture pages',
      summary:
        'Every benchmarked model now has its own page with its MoE and attention design, the vendor’s eval scores and live inference results embedded from the dashboard.',
    },
    zh: {
      title: '模型架构页面上线',
      summary:
        '每个参与测试的模型现在都有独立页面，介绍其 MoE 与注意力设计、厂商公布的评测分数，并嵌入来自仪表板的实时推理结果。',
    },
  },
  {
    id: '2026-08-26-gpu-rankings',
    date: '2026-08-26',
    tag: 'feature',
    logo: LOGO.semianalysis,
    href: '/rankings',
    en: {
      title: 'Live GPU rankings',
      summary:
        'New leaderboards rank the fastest and cheapest chips for each open model by measured tokens per second per GPU and dollars per million tokens, with a results page for every model on every chip.',
    },
    zh: {
      title: 'GPU 实时排行榜上线',
      summary:
        '新的排行榜按实测的每 GPU 每秒 token 数和每百万 token 成本，为每款开源模型列出最快和最便宜的芯片，并为每款模型在每种芯片上的结果提供独立页面。',
    },
  },
  {
    id: '2026-08-27-qwen38-flash-next',
    date: '2026-08-27',
    tag: 'new-model',
    logo: LOGO.qwen,
    href: '/infx/inference/qwen-3-8-flash-next',
    en: {
      title: 'Qwen3.8 Flash Next added',
      summary:
        'Qwen3.8 Flash Next joins AgentX with native multi-token prediction, starting with SGLang results on B300 in FP4 and on H100 and H200 in FP8.',
    },
    zh: {
      title: '新增 Qwen3.8 Flash Next',
      summary:
        'Qwen3.8 Flash Next 加入 AgentX，原生支持多 token 预测（MTP），首批为基于 SGLang 的 B300 FP4 以及 H100 和 H200 FP8 结果。',
    },
  },
  {
    id: '2026-07-01-vera-rubin-nvl72-results',
    date: '2026-07-01',
    tag: 'new-accelerator',
    logo: LOGO.nvidia,
    snapshot: {
      model: 'DeepSeek-R1-0528',
      sequence: '8k/1k',
      precision: 'fp4',
      gpus: ['vr200_rubin-july', 'gb300_dynamo-sglang', 'gb300_dynamo-trt'],
      metric: 'y_outputTputPerGpu',
      date: '2026-07-01',
    },
    en: {
      title: 'NVIDIA Vera Rubin NVL72 results added',
      summary:
        'Vera Rubin NVL72 is on the dashboard, with first results for DeepSeek R1 at 8K/1K in FP4. Agentic results followed in September, starting with DeepSeek V4 Pro on TensorRT-LLM.',
    },
    zh: {
      title: '新增 NVIDIA Vera Rubin NVL72 结果',
      summary:
        'Vera Rubin NVL72 已上线仪表板，首批结果为 FP4 精度下 8K/1K 的 DeepSeek R1。9 月起又加入智能体推理结果，首个为基于 TensorRT-LLM 的 DeepSeek V4 Pro。',
    },
  },
  {
    id: '2026-07-30-rtx-pro-6000-results',
    date: '2026-07-30',
    tag: 'new-accelerator',
    logo: LOGO.nvidia,
    snapshot: {
      model: 'Qwen-3.5-397B-A17B',
      sequence: '8k/1k',
      precision: 'fp4',
      gpus: ['rtx6000pro_sglang', 'b200_sglang', 'b200_trt'],
      date: '2026-07-30',
    },
    en: {
      title: 'NVIDIA RTX PRO 6000 results added',
      summary:
        'RTX PRO 6000 Blackwell is on the dashboard with Qwen3.5 397B results at 8K/1K in FP4 on SGLang, with and without MTP, so it can be compared with B200 and other datacenter systems on the same workload.',
    },
    zh: {
      title: '新增 NVIDIA RTX PRO 6000 结果',
      summary:
        'RTX PRO 6000 Blackwell 已上线仪表板，结果为基于 SGLang、FP4 精度下 8K/1K 的 Qwen3.5 397B，并分别测试了启用与不启用 MTP 的配置，可在相同工作负载下与 B200 等数据中心系统直接对比。',
    },
  },
  {
    id: '2026-08-17-jalapeno-results',
    date: '2026-08-17',
    tag: 'new-accelerator',
    logo: LOGO.openai,
    snapshot: {
      model: 'DeepSeek-R1-0528',
      sequence: '8k/1k',
      precision: 'fp4',
      gpus: ['jalapeno_teacup', 'gb300_dynamo-sglang', 'gb300_dynamo-trt'],
      date: '2026-08-17',
    },
    en: {
      title: 'OpenAI Jalapeño results added',
      summary:
        'OpenAI’s Jalapeño accelerator is on the dashboard. Its first results cover DeepSeek R1 at 8K/1K in FP4, followed days later by gpt-oss 120B and Kimi K2.5, so it can be compared with Blackwell and AMD systems on the same workloads.',
    },
    zh: {
      title: '新增 OpenAI Jalapeño 结果',
      summary:
        'OpenAI 的 Jalapeño 加速器已上线仪表板。首批结果为 FP4 精度下 8K/1K 的 DeepSeek R1，几天后又加入 gpt-oss 120B 和 Kimi K2.5，可在相同工作负载下与 Blackwell 和 AMD 系统直接对比。',
    },
  },
  {
    id: '2026-08-26-tpuv7-results',
    date: '2026-08-26',
    tag: 'new-accelerator',
    logo: LOGO.google,
    snapshot: {
      model: 'Qwen-3.5-397B-A17B',
      sequence: '8k/1k',
      precision: 'fp8',
      gpus: ['tpuv7_vllm', 'gb300_dynamo-sglang'],
      date: '2026-08-26',
    },
    en: {
      title: 'Google TPUv7 Ironwood results added',
      summary:
        'Google TPUv7 Ironwood is on the dashboard, with first results for Qwen3.5 397B at 8K/1K in FP8 on vLLM. Perf per dollar can use either Google’s internal cost to own and run the chip or the owning cost for an external buyer.',
    },
    zh: {
      title: '新增 Google TPUv7 Ironwood 结果',
      summary:
        'Google TPUv7 Ironwood 已上线仪表板，首批结果为基于 vLLM、FP8 精度下 8K/1K 的 Qwen3.5 397B。单位成本性能可按 Google 自身拥有和运行芯片的内部成本计算，也可按外部买家的拥有成本计算。',
    },
  },
  {
    id: '2026-09-11-deepseek-v41-flash',
    date: '2026-09-11',
    tag: 'new-model',
    logo: LOGO.deepseek,
    href: '/infx/inference/deepseek-v41-flash',
    en: {
      title: 'DeepSeek V4.1 Flash added',
      summary:
        'DeepSeek V4.1 Flash results are on the dashboard. The profit estimators now include it too, with DeepSeek Flash list prices as the default revenue per token.',
    },
    zh: {
      title: '新增 DeepSeek V4.1 Flash',
      summary:
        'DeepSeek V4.1 Flash 的结果已上线仪表板。利润估算器也已支持该模型，并默认按 DeepSeek Flash 官方价格计算每 token 收入。',
    },
  },
  {
    id: '2026-09-14-vera-rubin-agentic-results',
    date: '2026-09-09',
    tag: 'results',
    logo: LOGO.nvidia,
    snapshot: {
      model: 'DeepSeek-V4-Pro',
      precision: 'fp4',
      gpus: ['vr200_trt', 'gb300_dynamo-trt'],
      date: '2026-09-09',
    },
    en: {
      title: 'First verified Vera Rubin NVL72 agentic results',
      summary:
        'Vera Rubin NVL72 has its first verified agentic inference results on AgentX. At 170 tok/s/user it delivers about 67x the throughput per dollar of GB300 NVL72 on TensorRT-LLM, and even on early software it is estimated to earn over 2x the profit per gigawatt of Blackwell.',
    },
    zh: {
      title: 'Vera Rubin NVL72 首批经验证的智能体推理结果',
      summary:
        'Vera Rubin NVL72 首批经验证的智能体推理结果已在 AgentX 上发布。在 170 tok/s/user 下，其单位成本吞吐约为基于 TensorRT-LLM 的 GB300 NVL72 的 67 倍；即使运行早期软件，预计每吉瓦利润也超过 Blackwell 的 2 倍。',
    },
  },
  {
    id: '2026-09-18-first-token-limits',
    date: '2026-09-18',
    tag: 'feature',
    logo: LOGO.semianalysis,
    href: '/infx/first-token',
    en: {
      title: 'First-token limits view',
      summary:
        'A new view shows the cheapest measured configuration from each chip vendor under each time-to-first-token cap, at a minimum interactivity. It uses measured points only, with no interpolation.',
    },
    zh: {
      title: '新增首 token 延迟约束视图',
      summary:
        '新视图展示在满足最低交互性的前提下，各芯片厂商在每个首 token 延迟（TTFT）上限内成本最低的实测配置。只使用实测数据点，不做插值。',
    },
  },
  {
    id: '2026-09-18-engrams-article',
    date: '2026-09-18',
    tag: 'article',
    logo: LOGO.semianalysis,
    href: '/blog/engrams-embedding-entendre-codesign',
    en: {
      title: 'Engrams and DRAM and SSD offloading',
      summary:
        'How engram-style multi-token embedding lookups change the memory needs of new models, with DeepSeek V4.1 Flash results from AgentX and NVMe offloading experiments.',
    },
    zh: {
      title: 'Engram 与 DRAM、SSD 卸载',
      summary:
        '分析 engram 式多 token 嵌入查找如何改变新模型的内存需求，并结合 AgentX 上的 DeepSeek V4.1 Flash 结果和 NVMe 卸载实验。',
    },
  },
  {
    id: '2026-09-28-glm-53-sparse-attention',
    date: '2026-09-28',
    tag: 'article',
    logo: LOGO.zai,
    href: '/blog/sparse-savings-persistent-demand-inside-glm53',
    en: {
      title: 'How GLM-5.3 sparse attention affects HBM',
      summary:
        'Sparse attention reads fewer tokens per step but still needs the full context in HBM for top-k selection. The analysis covers KV cache offloading, HiSparse and TileRT results on AgentX.',
    },
    zh: {
      title: 'GLM-5.3 稀疏注意力如何影响 HBM',
      summary:
        '稀疏注意力每步读取的 token 更少，但 top-k 选择仍需要完整上下文驻留在 HBM 中。文章还分析了 KV cache 卸载、HiSparse 以及 AgentX 上的 TileRT 结果。',
    },
  },
  {
    id: '2026-09-26-operatorx-launch',
    date: '2026-09-26',
    tag: 'feature',
    logo: LOGO.semianalysis,
    href: '/opx',
    en: {
      title: 'OperatorX launches: kernel performance across hardware',
      summary:
        'OperatorX compares GEMM, attention and routed MoE kernel performance across accelerators. Each result shows its shard shapes, and kernel timelines show where the time goes.',
    },
    zh: {
      title: 'OperatorX 上线：跨硬件的 kernel 性能对比',
      summary:
        'OperatorX 可跨加速器对比 GEMM、attention 和 routed MoE kernel 的性能。每项结果都会标注分片形状，kernel 时间线则展示耗时分布。',
    },
  },
  {
    id: '2026-07-26-mtp-qwen35-gb200-dynamo-sglang',
    date: '2026-07-26',
    tag: 'optimization',
    logo: LOGO.sglang,
    compare: {
      model: 'Qwen-3.5-397B-A17B',
      sequence: '8k/1k',
      precision: 'fp8',
      gpus: ['gb200_dynamo-sglang'],
      before: '2026-06-22',
      after: '2026-07-26',
    },
    en: {
      title: 'MTP makes Qwen3.5 up to 4.8x faster on GB200 NVL72',
      summary:
        'A disaggregated Dynamo and SGLang setup with EAGLE speculative decoding and Mooncake KV transfer came to Qwen3.5 397B FP8 on GB200 NVL72. On 8K/1K, throughput per GPU rose 2.7x at 67 tok/s/user, 4.3x at 92 tok/s/user and 4.8x at 126 tok/s/user.',
    },
    zh: {
      title: 'MTP 让 GB200 NVL72 上的 Qwen3.5 提速最高 4.8 倍',
      summary:
        'GB200 NVL72 上的 Qwen3.5 397B FP8 加入了基于 Dynamo 和 SGLang 的分离式部署，采用 EAGLE 投机解码和 Mooncake KV 传输。在 8K/1K 上，每 GPU 吞吐在 67 tok/s/user 时提升 2.7 倍，92 tok/s/user 时提升 4.3 倍，126 tok/s/user 时提升 4.8 倍。',
    },
  },
  {
    id: '2026-08-04-eagle3-minimax-m3-gb300',
    date: '2026-08-04',
    tag: 'optimization',
    logo: LOGO.vllm,
    compare: {
      model: 'MiniMax-M3',
      sequence: '8k/1k',
      precision: 'fp8',
      gpus: ['gb300_dynamo-vllm'],
      before: '2026-07-29',
      after: '2026-08-04',
    },
    en: {
      title: 'EAGLE3 makes MiniMax M3 up to 5x faster on GB300 NVL72',
      summary:
        'A disaggregated Dynamo and vLLM setup with EAGLE3 speculative decoding and the CUTLASS sparse attention decode backend came to MiniMax M3 FP8 on GB300 NVL72. On 8K/1K, throughput per GPU rose 3.1x at 62 tok/s/user, 4.7x at 82 tok/s/user and 5x at 108 tok/s/user.',
    },
    zh: {
      title: 'EAGLE3 让 GB300 NVL72 上的 MiniMax M3 提速最高 5 倍',
      summary:
        'GB300 NVL72 上的 MiniMax M3 FP8 加入了基于 Dynamo 和 vLLM 的分离式部署，采用 EAGLE3 投机解码和 CUTLASS 稀疏 attention 解码后端。在 8K/1K 上，每 GPU 吞吐在 62 tok/s/user 时提升 3.1 倍，82 tok/s/user 时提升 4.7 倍，108 tok/s/user 时提升 5 倍。',
    },
  },
  {
    id: '2026-08-07-mtp-dsv4-pro-b200-dynamo-vllm',
    date: '2026-08-07',
    tag: 'optimization',
    logo: LOGO.vllm,
    compare: {
      model: 'DeepSeek-V4-Pro',
      sequence: '8k/1k',
      precision: 'fp4',
      gpus: ['b200_dynamo-vllm'],
      before: '2026-07-01',
      after: '2026-08-07',
    },
    en: {
      title: 'Disaggregated MTP makes DeepSeek V4 Pro up to 22x faster on B200',
      summary:
        'A disaggregated Dynamo and vLLM setup with multi-token prediction came to DeepSeek V4 Pro FP4 on B200. On 8K/1K, throughput per GPU rose 6.5x at 37 tok/s/user, 11x at 46 tok/s/user and 22x at 58 tok/s/user, and peak throughput doubled to 10,261 tok/s/GPU.',
    },
    zh: {
      title: '分离式 MTP 让 B200 上的 DeepSeek V4 Pro 提速最高 22 倍',
      summary:
        'B200 上的 DeepSeek V4 Pro FP4 加入了基于 Dynamo 和 vLLM、带多 token 预测（MTP）的分离式部署。在 8K/1K 上，每 GPU 吞吐在 37 tok/s/user 时提升 6.5 倍，46 tok/s/user 时提升 11 倍，58 tok/s/user 时提升 22 倍，峰值翻倍至 10,261 tok/s/GPU。',
    },
  },
  {
    id: '2026-08-19-kimi-k3-b200',
    date: '2026-08-19',
    tag: 'optimization',
    logo: LOGO.vllm,
    compare: {
      model: 'Kimi-K3',
      precision: 'fp4',
      gpus: ['b200_dynamo-vllm'],
      before: '2026-07-29',
      after: '2026-08-19',
    },
    en: {
      title: 'Kimi K3 up to 15x faster on B200 three weeks after launch',
      summary:
        'New multi-node Dynamo and vLLM configurations with pipeline parallelism and decode context parallelism, on a vLLM nightly build, raised Kimi K3 agentic throughput per GPU on B200 by 11x to 15x between 9 and 51 tok/s/user compared with the launch-day results.',
    },
    zh: {
      title: 'Kimi K3 发布三周后，B200 上提速最高 15 倍',
      summary:
        '基于 vLLM nightly 的多节点 Dynamo 和 vLLM 新配置采用流水线并行和解码上下文并行。与发布当天的结果相比，B200 上 Kimi K3 智能体负载在 9 至 51 tok/s/user 区间的每 GPU 吞吐提升 11 至 15 倍。',
    },
  },
  {
    id: '2026-08-31-sglang-0-5-18-qwen35-mi355x-agentic',
    date: '2026-08-31',
    tag: 'optimization',
    logo: LOGO.sglang,
    compare: {
      model: 'Qwen-3.5-397B-A17B',
      precision: 'fp4',
      gpus: ['mi355x_sglang'],
      before: '2026-08-20',
      after: '2026-08-31',
    },
    en: {
      title: 'SGLang 0.5.18 makes Qwen3.5 agentic inference up to 6.6x faster on MI355X',
      summary:
        'Moving MI355X from SGLang 0.5.17 to 0.5.18 and routing collectives through INT8 quick all-reduce raised Qwen3.5 397B MXFP4 agentic throughput per GPU by 2.9x at 35 tok/s/user, 5.1x at 53 tok/s/user and 6.6x at 65 tok/s/user. Peak throughput rose 2.4x.',
    },
    zh: {
      title: 'SGLang 0.5.18 让 MI355X 上的 Qwen3.5 智能体推理提速最高 6.6 倍',
      summary:
        'MI355X 从 SGLang 0.5.17 升级到 0.5.18，并改用 INT8 quick all-reduce 处理集合通信。Qwen3.5 397B MXFP4 智能体负载的每 GPU 吞吐在 35 tok/s/user 时提升 2.9 倍，53 tok/s/user 时提升 5.1 倍，65 tok/s/user 时提升 6.6 倍，峰值提升 2.4 倍。',
    },
  },
  {
    id: '2026-09-17-dspark-dsv4-pro-mi355x',
    date: '2026-09-17',
    tag: 'optimization',
    logo: LOGO.amd,
    compare: {
      model: 'DeepSeek-V4-Pro',
      precision: 'fp4',
      gpus: ['mi355x_mori-sglang'],
      before: '2026-08-21',
      after: '2026-09-17',
    },
    en: {
      title: 'DSpark makes DeepSeek V4 Pro up to 8.7x faster on MI355X',
      summary:
        'AMD’s disaggregated MoRI and SGLang setup for DeepSeek V4 Pro switched from EAGLE to the DSpark drafter on a newer SGLang ROCm build. Agentic throughput per GPU rose 3.9x at 45 tok/s/user, 6.2x at 70 tok/s/user and 8.7x at 88 tok/s/user, and peak throughput doubled.',
    },
    zh: {
      title: 'DSpark 让 MI355X 上的 DeepSeek V4 Pro 提速最高 8.7 倍',
      summary:
        'AMD 基于 MoRI 和 SGLang 的 DeepSeek V4 Pro 分离式部署从 EAGLE 改用 DSpark drafter，并升级了 SGLang ROCm 版本。智能体负载的每 GPU 吞吐在 45 tok/s/user 时提升 3.9 倍，70 tok/s/user 时提升 6.2 倍，88 tok/s/user 时提升 8.7 倍，峰值翻倍。',
    },
  },
];
