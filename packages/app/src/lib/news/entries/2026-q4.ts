import type { NewsEntry } from '../news';

import { LOGO } from './logos';

export const NEWS_2026_Q4: readonly NewsEntry[] = [
  {
    id: '2026-12-29-glm-54-mi355x-tokenspeed',
    date: '2026-12-29',
    publishedAt: '2026-12-29T23:42:00Z',
    tag: 'results',
    logo: LOGO.amd,
    snapshot: {
      model: 'GLM-5.4',
      precision: 'fp8',
      system: 'mi355x_tokenspeed',
      metric: 'y_tpPerGpu',
      date: '2026-12-29',
    },
    en: {
      title:
        'TokenSpeed sets new MI355X highs on GLM-5.4: 17.1K total tok/s per GPU and 226 tok/s/user',
      summary:
        'On AgentX, TokenSpeed reaches 17.1K total tok/s per GPU at 48 concurrent requests, and 226 tok/s/user at P90 with one. Both run in FP8 with MTP on eight GPUs.',
    },
    zh: {
      title:
        'TokenSpeed 刷新 GLM-5.4 在 MI355X 上的最高纪录：单卡总吞吐量 1.71 万 tok/s，单用户速度 226 tok/s',
      summary:
        '在 AgentX 测试中，48 个并发请求时，TokenSpeed 的单卡总吞吐量达到 1.71 万 tok/s；1 个并发请求时，P90 单用户速度达到 226 tok/s。两项结果均采用 FP8 和 MTP，使用 8 张 GPU。',
    },
  },
  {
    id: '2026-12-28-minimax-m4-gb300-official-preview-sglang',
    date: '2026-12-28',
    publishedAt: '2026-12-28T17:09:00Z',
    tag: 'new-model',
    logo: LOGO.minimax,
    href: '/infx/inference/minimax-m4?g_engine=sglang',
    en: {
      title: 'MiniMax M4 official preview is live on AgentX with SGLang',
      summary: 'MiniMax M4 results with SGLang on GB300 are now on the dashboard.',
    },
    zh: {
      title: 'MiniMax M4 官方预览上线 AgentX（SGLang）',
      summary: 'MiniMax M4 在 GB300 上使用 SGLang 的结果现已上线仪表板。',
    },
  },
  {
    id: '2026-12-28-minimax-m4-gb300-official-preview-vllm',
    date: '2026-12-28',
    publishedAt: '2026-12-28T17:09:00Z',
    tag: 'new-model',
    logo: LOGO.minimax,
    href: '/infx/inference/minimax-m4?g_engine=vllm',
    en: {
      title: 'MiniMax M4 official preview is live on AgentX with vLLM',
      summary: 'MiniMax M4 results with vLLM on GB300 are now on the dashboard.',
    },
    zh: {
      title: 'MiniMax M4 官方预览上线 AgentX（vLLM）',
      summary: 'MiniMax M4 在 GB300 上使用 vLLM 的结果现已上线仪表板。',
    },
  },
  {
    id: '2026-12-25-rubin-mma-shapes',
    date: '2026-12-25',
    publishedAt: '2026-12-26T03:15:00Z',
    tag: 'feature',
    logo: LOGO.nvidia,
    href: '/ubx/rubin/mma-best-k',
    en: {
      title: 'Rubin SM107 FLOPs per cycle per SM for each MMA shape in the ISA',
      summary:
        'Merry Christmas! See what MNK shapes results in peak throughput and which K is needed for peak result on Rubin',
    },
    zh: {
      title: 'Rubin SM107：ISA 中每种 MMA 形状的每周期每 SM FLOPs',
      summary: '圣诞快乐！看看在 Rubin 上哪些 MNK 形状能达到峰值吞吐，以及达到峰值需要多大的 K。',
    },
  },
  {
    id: '2026-12-25-rubin-ubenchx',
    date: '2026-12-25',
    publishedAt: '2026-12-26T01:30:00Z',
    tag: 'feature',
    logo: LOGO.nvidia,
    href: '/ubx/rubin/latency-sweep',
    en: {
      title:
        'Merry Christmas: Rubin UBenchX 400 Cycle Cross-Die Latency, Locality Domains, L2 Latency, SM to SM Latency',
      summary:
        'Merry Christmas! Here is our first Rubin UBenchX (Beta) Experiments, Up next, new SM107a tcgen05 mma shapes, HBM write & read latency & bandwidth & NVLink latency also',
    },
    zh: {
      title: '圣诞快乐：Rubin UBenchX 跨 die 400 周期延迟、局部性域、L2 延迟、SM 间延迟',
      summary:
        '圣诞快乐！这是我们首批 Rubin UBenchX（Beta）实验。接下来还有 SM107a 新的 tcgen05 mma 形状、HBM 读写延迟与带宽，以及 NVLink 延迟。',
    },
  },
  {
    id: '2026-12-25-glm-5-4-loop-transformer-agentx',
    date: '2026-12-25',
    publishedAt: '2026-12-25T05:24:00Z',
    tag: 'new-model',
    logo: LOGO.zai,
    href: '/infx/inference/glm-5-4',
    en: {
      title: 'Frontier Loop Transformer Architecture: GLM-5.4 Live on AgentX',
      summary:
        'GLM-5.4 uses the same architecture that frontier models like Anthropic Fable and OpenAI Astra use, called Loop Transformers. This is relevant for accelerator benchmarking, as Loop Transformers change the ratio of memory capacity to store weights versus memory bandwidth to load weights per forward pass.',
    },
    zh: {
      title: '前沿 Loop Transformer 架构：GLM-5.4 上线 AgentX',
      summary:
        'GLM-5.4 采用与 Anthropic Fable、OpenAI Astra 等前沿模型相同的架构，即 Loop Transformer。这对加速器基准测试很重要，因为 Loop Transformer 改变了存储权重所需的内存容量与每次前向传播加载权重所需的内存带宽之间的比例。',
    },
  },
  {
    id: '2026-12-21-sambanova-sn50-agentx',
    date: '2026-12-21',
    publishedAt: '2026-12-21T22:10:00Z',
    tag: 'preview',
    logo: LOGO.sambanova,
    accelerator: 'sn50',
    href: '/infx/inference/kimi-k31-pro?g_engine=csplash&i_active=sn50_vllm%2Cb300_vllm%2Cb200_dynamo-vllm',
    en: {
      title: 'SambaNova SN50 Submits to AgentX',
      summary:
        'Great Work on SN50 software bring up & perf for decoding side per watt! Looking forward for yall to optimize the KVCache Transfer between prefill gpus and SN50 decode chips such that the end to end performance is improved also!',
    },
    zh: {
      title: 'SambaNova SN50 提交 AgentX 结果',
      summary:
        'SN50 的软件适配和 decode 端每瓦性能做得很棒！期待你们优化 prefill GPU 与 SN50 decode 芯片之间的 KVCache 传输，让端到端性能也得到提升！',
    },
  },
  {
    id: '2026-12-21-kimi-k31-pro-gb300-gpt-ada',
    date: '2026-12-21',
    publishedAt: '2026-12-21T16:36:00Z',
    tag: 'preview',
    logo: LOGO.nvidia,
    snapshot: {
      model: 'Kimi-K3.1-Pro',
      precision: 'fp4',
      engine: 'vllm',
      metric: 'y_tokensPerDollarH',
      system: 'gb300_dynamo-gpt-ada',
      pinned: ['vr200_dynamo-vllm'],
      date: '2026-12-21',
      neon: ['gb300_dynamo-gpt-ada'],
      rulers: {
        at: [
          { x: 400, pair: ['gb300_dynamo-gpt-ada', 'vr200_dynamo-vllm'] },
          { x: 500, pair: ['gb300_dynamo-gpt-ada', 'vr200_dynamo-vllm'] },
        ],
        edge: [['gb300_dynamo-gpt-ada', 'vr200_dynamo-vllm']],
      },
    },
    en: {
      title:
        'Kimi K3.1 Pro OpenAI GPT-Ada: GB300 NVL72 2.10x higher perf per TCO than Vera Rubin NVL72 at 500 tok/s/user interactivity',
      summary:
        'Official InferenceX Preview AgentX run with GPU kernels written by OpenAI GPT-Ada puts GB300 NVL72 at 1.98x higher perf per TCO than the best public Vera Rubin NVL72 implementation at 400 tok/s/user interactivity, and 2.10x higher at 500 tok/s/user.',
    },
    zh: {
      title:
        'Kimi K3.1 Pro（OpenAI GPT-Ada）：在 500 tok/s/user 交互速度下，GB300 NVL72 的单位 TCO 性能为 Vera Rubin NVL72 的 2.10 倍',
      summary:
        '这是 InferenceX 官方预览的 AgentX 测试，GPU kernel 由 OpenAI GPT-Ada 编写。在 400 tok/s/user 交互速度下，GB300 NVL72 的单位 TCO 性能为 Vera Rubin NVL72 最佳公开实现的 1.98 倍，在 500 tok/s/user 下为 2.10 倍。',
    },
  },
  {
    id: '2026-12-21-kimi-k31-pro-mi355x-gpt-ada',
    date: '2026-12-21',
    publishedAt: '2026-12-21T16:36:00Z',
    tag: 'preview',
    logo: LOGO.amd,
    snapshot: {
      model: 'Kimi-K3.1-Pro',
      precision: 'fp4',
      engine: 'vllm',
      metric: 'y_tokensPerDollarH',
      system: 'mi355x_gpt-ada',
      pinned: ['gb300_llmd-vllm'],
      date: '2026-12-21',
      neon: ['mi355x_gpt-ada'],
      rulers: {
        at: [
          { x: 500, pair: ['mi355x_gpt-ada', 'gb300_llmd-vllm'] },
          { x: 571, pair: ['mi355x_gpt-ada', 'gb300_llmd-vllm'] },
        ],
      },
    },
    en: {
      title:
        'Kimi K3.1 Pro OpenAI GPT-Ada: MI355X 2.09x higher perf per TCO than GB300 NVL72 at 571 tok/s/user interactivity',
      summary:
        'Official InferenceX Preview AgentX run with GPU kernels written by OpenAI GPT-Ada puts AMD MI355X at 2.09x higher perf per TCO than the best public GB300 NVL72 implementation at 571 tok/s/user interactivity, and 1.99x higher than the best public MI355X implementation at 150 tok/s/user.',
    },
    zh: {
      title:
        'Kimi K3.1 Pro（OpenAI GPT-Ada）：在 571 tok/s/user 交互速度下，MI355X 的单位 TCO 性能为 GB300 NVL72 的 2.09 倍',
      summary:
        '这是 InferenceX 官方预览的 AgentX 测试，GPU kernel 由 OpenAI GPT-Ada 编写。在 571 tok/s/user 交互速度下，AMD MI355X 的单位 TCO 性能为 GB300 NVL72 最佳公开实现的 2.09 倍；在 150 tok/s/user 下为 MI355X 最佳公开实现的 1.99 倍。',
    },
  },
  {
    id: '2026-12-21-kimi-k31-pro-gb300-tokenspeed',
    date: '2026-12-21',
    publishedAt: '2026-12-21T07:04:35Z',
    tag: 'optimization',
    logo: LOGO.nvidia,
    compare: {
      model: 'Kimi-K3.1-Pro',
      precision: 'fp4',
      engine: 'vllm',
      metric: 'y_tpPerGpu',
      gpus: ['gb300_tokenspeed'],
      before: '2026-12-15',
      after: '2026-12-21',
      runs: { before: '49196020839', after: '50494313748' },
      rulers: { at: [100, 150] },
    },
    en: {
      title: 'TokenSpeed raises peak Kimi K3.1 Pro throughput per GPU by 18% on GB300 NVL72',
      summary:
        'Three new FP4 AgentX configurations with DSpark lift TokenSpeed’s measured peak from 61,029 to 71,992 tok/s/GPU. Against TokenSpeed’s December 15 curve, throughput per GPU is 1.54x higher at a P90 speed of 100 tok/s/user and 1.32x higher at 150 tok/s/user. At 100 tok/s/user, TokenSpeed on GB300 NVL72 is now SOTA.',
    },
    zh: {
      title: '在 GB300 NVL72 上，TokenSpeed 将 Kimi K3.1 Pro 的单卡峰值吞吐量提高了 18%',
      summary:
        '在采用 DSpark 的 FP4 AgentX 测试中，TokenSpeed 新增了三种配置，实测单卡峰值吞吐量从 61,029 提高到 71,992 tok/s/GPU。与 TokenSpeed 12 月 15 日的曲线相比，P90 单用户速度为 100 tok/s/user 时单卡吞吐量提升至 1.54 倍，150 tok/s/user 时提升至 1.32 倍。在 100 tok/s/user 下，GB300 NVL72 上的 TokenSpeed 目前达到 SOTA 水平。',
    },
  },
  {
    id: '2026-12-21-dsv41-flash-mi355x-vllm-dynamic-eplb',
    date: '2026-12-21',
    publishedAt: '2026-12-21T02:43:42Z',
    tag: 'results',
    logo: LOGO.amd,
    snapshot: {
      model: 'DeepSeek-V4.1-Flash',
      precision: 'fp4',
      metric: 'y_tokensPerDollarH',
      system: 'mi355x_vllm',
      pinned: ['b300_vllm', 'gb300_dynamo-vllm'],
      date: '2026-12-21',
      neon: ['mi355x_vllm'],
      rulers: {
        at: [
          { x: 150, pair: ['mi355x_vllm', 'b300_vllm'] },
          { x: 150, pair: ['gb300_dynamo-vllm', 'mi355x_vllm'] },
        ],
      },
    },
    en: {
      title:
        'DeepSeek V4.1 Flash vLLM: MI355X 1.40x higher perf per TCO than B300 at 150 tok/s/user interactivity',
      summary:
        'AMD MI355X December 21 AgentX run enables dynamic expert load balancing (EPLB) along with other optimizations, leading to 1.40x higher perf per TCO at 150 tok/s/user interactivity. Though GB300 NVL72 still maintains the lead by 2.06x higher perf per TCO compared to MI355X at that interactivity.',
    },
    zh: {
      title:
        'DeepSeek V4.1 Flash（vLLM）：在 150 tok/s/user 交互速度下，MI355X 的单位 TCO 性能为 B300 的 1.40 倍',
      summary:
        'AMD MI355X 在 12 月 21 日的 AgentX 测试中启用了动态专家负载均衡（EPLB）及其他优化，在 150 tok/s/user 交互速度下，单位 TCO 性能达到 B300 的 1.40 倍。不过在同一交互速度下，GB300 NVL72 仍保持领先，单位 TCO 性能为 MI355X 的 2.06 倍。',
    },
  },
  {
    id: '2026-12-20-glm-53-flash-b200-sglang-v1',
    date: '2026-12-20',
    publishedAt: '2026-12-20T22:45:19Z',
    tag: 'optimization',
    logo: LOGO.sglang,
    compare: {
      model: 'GLM-5.3-Flash',
      precision: 'fp4',
      metric: 'y_tpPerGpu',
      gpus: ['b200_sglang'],
      before: '2026-11-06',
      after: '2026-12-20',
      runs: { before: '42051031914', after: '50568710463' },
      rulers: { at: [200, 300, 400], edge: true },
    },
    en: {
      title: 'SGLang v1.0 increases GLM-5.3 Flash FP4 on B200 perf by up to 1.5x',
      summary:
        'AgentX B200 SGLang v1.0.1 image raises P90 speed per user by 1.2x to 1.5x at every concurrency # of sessions from 1 to 48',
    },
    zh: {
      title: 'SGLang v1.0 将 GLM-5.3 Flash FP4 在 B200 上的性能最高提升至 1.5 倍',
      summary:
        'AgentX B200 SGLang v1.0.1 镜像在 1 至 48 的各个并发会话数下，将 P90 单用户速度提升至原来的 1.2 至 1.5 倍。',
    },
  },
  {
    id: '2026-12-20-dsv41-flash-gb300-sglang-nightly-min-latency',
    date: '2026-12-20',
    publishedAt: '2026-12-20T17:10:03Z',
    tag: 'optimization',
    logo: LOGO.nvidia,
    compare: {
      model: 'DeepSeek-V4.1-Flash',
      precision: 'fp4',
      metric: 'y_tpPerGpu',
      gpus: ['gb300_dynamo-sglang'],
      before: '2026-12-01',
      after: '2026-12-20',
      runs: { before: '46147871534', after: '50381209779' },
      rulers: { at: [400, 600], edge: true },
    },
    en: {
      title: 'DeepSeek V4.1 Flash on GB300 NVL72 reaches 1,370 tok/s/user on SGLang nightly',
      summary:
        'NVIDIA’s new AgentX submission runs official SGLang nightly images built from main, not a side branch. At one session, a two-node TP8+EP2 setup raises P90 speed per user from 962 to 1,370 tok/s/user (1.42x) and cuts P90 end-to-end latency from 5.0 s to 3.3 s. The DeepSeek V4 and DSpark optimizations behind it, including PDL triggers, fused attention metadata, and CUDA graph capture and copy savings, are merged into SGLang main and on by default, alongside the NVIDIA megakernel. New and retuned points also raise throughput per GPU 2.6x at 400 tok/s/user and 2.3x at 600 tok/s/user.',
    },
    zh: {
      title: 'DeepSeek V4.1 Flash 在 GB300 NVL72 上基于 SGLang nightly 达到 1,370 tok/s/user',
      summary:
        'NVIDIA 最新的 AgentX 提交使用基于 main 构建的官方 SGLang nightly 镜像，而不是非主线分支。单会话下，双节点 TP8+EP2 配置将 P90 单用户速度从 962 tok/s 提高到 1,370 tok/s（1.42 倍），P90 端到端延迟从 5.0 s 降至 3.3 s。背后的 DeepSeek V4 与 DSpark 优化（包括 PDL 触发、attention 元数据融合，以及 CUDA Graph 捕获与拷贝的精简）均已合入 SGLang main 并默认开启，同时配合 NVIDIA megakernel。新增和重新调优的点位还让 400 tok/s/user 时的单卡吞吐量提升至 2.6 倍，600 tok/s/user 时提升至 2.3 倍。',
    },
  },
  {
    id: '2026-12-20-glm-53-mi355x-tokenspeed-kv-sharding',
    date: '2026-12-20',
    publishedAt: '2026-12-20T01:25:55Z',
    tag: 'optimization',
    logo: LOGO.amd,
    compare: {
      model: 'GLM-5.2',
      precision: 'fp4',
      gpus: ['mi355x_tokenspeed'],
      before: '2026-12-08',
      after: '2026-12-20',
      runs: { before: '47879532105', after: '50400157282' },
    },
    en: {
      title: 'GLM-5.3 on MI355X TokenSpeed: 2.4x peak throughput per GPU with KV sharding',
      summary:
        'On the FP4 AgentX benchmark, TokenSpeed now shards each request’s KV cache across the four MI355X GPUs of a TP4 setup, so the KV pool holds four times the tokens. The curve extends from 16 to 48 concurrent requests, and peak total throughput per GPU rises from 19.0K to 44.8K tok/s. At every P90 speed the two share, from 35 to 290 tok/s/user, MI355X delivers 1.12x to 1.58x the tokens per dollar of B300 on Dynamo SGLang.',
    },
    zh: {
      title: 'GLM-5.3 在 MI355X TokenSpeed 上启用 KV 分片后，单卡峰值吞吐量达到原来的 2.4 倍',
      summary:
        '在 AgentX FP4 测试中，TokenSpeed 新增了 KV 分片：TP4 配置下，每个请求的 KV cache 分布在 4 张 MI355X 上，KV 池可容纳的 token 数达到原来的 4 倍。曲线的并发上限从 16 提高到 48，单卡总吞吐量峰值从 1.90 万 tok/s 提高到 4.48 万 tok/s。在两者共有的 P90 单用户速度区间（35 至 290 tok/s）内，MI355X 每美元处理的 token 数始终为基于 Dynamo SGLang 的 B300 的 1.12 至 1.58 倍。',
    },
  },
  {
    id: '2026-12-19-rtx6000pro-vllm-deepseek-v41-flash',
    date: '2026-12-19',
    publishedAt: '2026-12-19T03:15:42Z',
    tag: 'results',
    logo: LOGO.nvidia,
    snapshot: {
      model: 'DeepSeek-V4.1-Flash',
      precision: 'fp4',
      system: 'rtx6000pro_vllm',
      pinned: ['h100_vllm', 'h200_vllm', 'a100_vllm'],
      date: '2026-12-19',
    },
    en: {
      title: 'vLLM DeepSeek V4.1 Flash RTX Pro Servers Join AgentX',
      summary: 'RTX Pro 6000 Server Functionally Works for DeepSeek V4.1 Flash on vLLM.',
    },
    zh: {
      title: '基于 vLLM 的 RTX Pro Server 加入 AgentX DeepSeek V4.1 Flash 测试',
      summary: 'RTX Pro 6000 Server 可在 vLLM 上正常运行 DeepSeek V4.1 Flash。',
    },
  },
  {
    id: '2026-12-19-rtx6000pro-sglang-deepseek-v41-flash',
    date: '2026-12-19',
    publishedAt: '2026-12-19T03:15:42Z',
    tag: 'results',
    logo: LOGO.nvidia,
    snapshot: {
      model: 'DeepSeek-V4.1-Flash',
      precision: 'fp4',
      system: 'rtx6000pro_sglang',
      pinned: ['h100_sglang', 'h200_sglang'],
      date: '2026-12-19',
    },
    en: {
      title: 'SGLang DeepSeek V4.1 Flash RTX Pro Servers Join AgentX',
      summary: 'RTX Pro 6000 Server Functionally Works for DeepSeek V4.1 Flash on SGLang.',
    },
    zh: {
      title: '基于 SGLang 的 RTX Pro Server 加入 AgentX DeepSeek V4.1 Flash 测试',
      summary: 'RTX Pro 6000 Server 可在 SGLang 上正常运行 DeepSeek V4.1 Flash。',
    },
  },
  {
    id: '2026-12-18-tpu7x-vllm-glm-52-fp4-pd',
    date: '2026-12-18',
    publishedAt: '2026-12-18T17:09:35Z',
    tag: 'results',
    logo: LOGO.google,
    snapshot: {
      model: 'GLM-5.2',
      precision: 'fp4,fp8',
      system: 'tpuv7_vllm',
      pinned: ['gb300_dynamo-trt'],
      date: '2026-12-18',
      metric: 'y_tpPerGpu',
    },
    en: {
      title: 'GLM-5.2 on TPU7x vLLM: 5x to 6x throughput per chip vs November',
      summary:
        'vLLM-TorchTPU splits prefill and decode across TPU7x chips and stores the routed expert weights in FP4. Compute and the KV cache stay in FP8. From 95 to 320 tok/s/user, throughput per chip is 5x to 6x the November FP8 result. GB300 NVL72 running GLM-5.3 on Dynamo TRT-LLM has 3.6x the throughput per chip of TPU7x at 190 tok/s/user, while TPU7x leads from 285 to 360 tok/s/user.',
    },
    zh: {
      title: 'GLM-5.2 在 TPU7x vLLM 上的单芯片吞吐量为 11 月结果的 5 至 6 倍',
      summary:
        'vLLM-TorchTPU 将预填充和解码分配到不同的 TPU7x 芯片上，并以 FP4 存储路由专家权重，计算和 KV cache 仍为 FP8。单用户速度在 95 至 320 tok/s 之间时，单芯片吞吐量为 11 月 FP8 结果的 5 至 6 倍。单用户速度为 190 tok/s 时，基于 Dynamo TRT-LLM 运行 GLM-5.3 的 GB300 NVL72 单芯片吞吐量为 TPU7x 的 3.6 倍；在 285 至 360 tok/s 之间，TPU7x 领先。',
    },
  },
  {
    id: '2026-12-18-tpu7x-vllm-deepseek-v41-flash',
    date: '2026-12-18',
    publishedAt: '2026-12-18T19:47:48Z',
    tag: 'results',
    logo: LOGO.google,
    snapshot: {
      model: 'DeepSeek-V4.1-Flash',
      precision: 'fp4',
      system: 'tpuv7_vllm',
      pinned: ['gb300_vllm', 'gb300_dynamo-vllm'],
      everySetup: true,
      date: '2026-12-18',
    },
    en: {
      title:
        'DeepSeek V4.1 Flash: single-node TPU7x vLLM up to 1.4x better tokens per dollar than single-node GB300 NVL72',
      summary:
        'On vLLM TPUv7 achieves up to 1.4x higher throughput per dollar than Single Node GB300 from 150 to 600 tok/s/user. Rack Scale GB300 NVL72 still beats TPUv7 single node.',
    },
    zh: {
      title:
        'DeepSeek V4.1 Flash：单节点 TPU7x vLLM 每美元 token 数最高为单节点 GB300 NVL72 的 1.4 倍',
      summary:
        '在 vLLM 上，单用户速度在 150 至 600 tok/s 之间时，TPUv7 的每美元吞吐量最高为单节点 GB300 的 1.4 倍。机架级 GB300 NVL72 仍然优于单节点 TPUv7。',
    },
  },
  {
    id: '2026-12-18-tpu7x-sglang-deepseek-v41-flash',
    date: '2026-12-18',
    publishedAt: '2026-12-18T21:09:10Z',
    tag: 'results',
    logo: LOGO.google,
    snapshot: {
      model: 'DeepSeek-V4.1-Flash',
      precision: 'fp4',
      system: 'tpuv7_sglang',
      pinned: ['gb300_sglang', 'gb300_dynamo-sglang'],
      everySetup: true,
      date: '2026-12-18',
    },
    en: {
      title:
        'DeepSeek V4.1 Flash: single-node TPU7x SGLang 2.2x to 3.8x better tokens per dollar than single-node GB300 NVL72',
      summary:
        'On SGLang TPUv7 achieves 2.2x to 3.8x higher throughput per dollar than Single Node GB300 from 100 to 300 tok/s/user. Rack Scale GB300 NVL72 still beats TPUv7 single node.',
    },
    zh: {
      title:
        'DeepSeek V4.1 Flash：单节点 TPU7x SGLang 每美元 token 数为单节点 GB300 NVL72 的 2.2 至 3.8 倍',
      summary:
        '在 SGLang 上，单用户速度在 100 至 300 tok/s 之间时，TPUv7 的每美元吞吐量为单节点 GB300 的 2.2 至 3.8 倍。机架级 GB300 NVL72 仍然优于单节点 TPUv7。',
    },
  },
  {
    id: '2026-12-18-fp4-fp8-rtx-pro-glm-53-flash',
    date: '2026-12-18',
    publishedAt: '2026-12-18T17:01:29Z',
    tag: 'results',
    logo: LOGO.nvidia,
    accelerator: 'rtx6000pro',
    href: '/infx/inference/glm-5-3-flash?i_best=0&i_active=h100_sglang%2Ch200_sglang%2Crtx6000pro_vllm',
    en: {
      title: 'FP4 & FP8 RTX Pro Server Benchmarked on Popular GLM-5.3 Flash',
      summary:
        'Compare H100/H200 results with RTX Pro Server: FP8 vs FP8 (apples to apples) and FP4 RTX Pro vs FP8 H100/H200.',
    },
    zh: {
      title: 'RTX Pro Server 在热门模型 GLM-5.3 Flash 上的 FP4 和 FP8 测试结果',
      summary:
        '先对比 H100、H200 和 RTX Pro Server 在 FP8 下的表现，再将 RTX Pro Server 的 FP4 结果与 H100 和 H200 的 FP8 结果对比。',
    },
  },
  {
    id: '2026-12-18-agentx-vera-rubin-qwen38-flash-next',
    date: '2026-12-18',
    publishedAt: '2026-12-18T15:37:35Z',
    tag: 'results',
    logo: LOGO.nvidia,
    accelerator: 'vr200',
    snapshot: {
      model: 'Qwen3.8-Flash-Next',
      precision: 'fp4',
      system: 'vr200_dynamo-sglang',
      date: '2026-12-18',
    },
    en: {
      title: 'Qwen3.8 Flash Next on Vera Rubin NVL72 is out of preview',
      summary:
        'The official AgentX submission replaces the FP4 preview results for Dynamo SGLang. GitHub Actions now runs CI jobs on VR200 runners.',
    },
    zh: {
      title: 'Vera Rubin NVL72 上的 Qwen3.8 Flash Next 结果结束预览',
      summary:
        'AgentX 已用正式提交的测试结果替换了 Dynamo SGLang 的 FP4 预览数据。GitHub Actions 现已在 VR200 runner 上运行 CI 任务。',
    },
  },
  {
    id: '2026-12-17-agentx-rtx6000pro-muse-spark-open-sglang',
    date: '2026-12-17',
    publishedAt: '2026-12-17T06:18:33Z',
    tag: 'results',
    logo: LOGO.nvidia,
    accelerator: 'rtx6000pro',
    href: '/infx/inference/muse-spark-open?i_best=0&i_active=h200_sglang%2Crtx6000pro_sglang',
    en: {
      title: 'AgentX adds RTX Pro 6000 Server (Muse Spark Open SGLang)',
      summary: '',
    },
    zh: {
      title: 'AgentX 新增 RTX Pro 6000 Server（Muse Spark Open，SGLang）',
      summary: '',
    },
  },
  {
    id: '2026-10-03-rocm-vllm-gating',
    date: '2026-10-03',
    publishedAt: '2026-10-03T16:00:13Z',
    tag: 'article',
    logo: LOGO.amd,
    href: 'https://x.com/SemiAnalysis_/status/2106414027064693164',
    en: {
      title: 'ROCm reaches 93% parity compared CUDA vLLM gating product quality control',
      summary:
        'AMD, vLLM, Inferact maintainers reach 93%+ parity on vLLM CI following months of SemiAnalysis trying to convince AMD AI Software Tzar Anush of contributing enough compute towards OSS vLLM',
    },
    zh: {
      title: 'ROCm 在 vLLM 产品质量门禁测试上的覆盖率达到 CUDA 的 93%',
      summary:
        'SemiAnalysis 花了数月时间，试图说服 AMD AI 软件掌门人 Anush 为开源 vLLM 提供足够的算力。如今，AMD、vLLM 和 Inferact 的维护者已将 ROCm 在 vLLM CI 上的覆盖率提升至 CUDA 的 93% 以上。',
    },
  },
  {
    id: '2026-10-09-ubenchx-bandwidth-tpc-skyline',
    date: '2026-10-09',
    publishedAt: '2026-10-09T00:00:00Z',
    tag: 'feature',
    logo: LOGO.semianalysis,
    href: '/ubx/mem-bw',
    en: {
      title: 'uBenchX adds HBM bandwidth and TPC Skyline',
      summary:
        'Two new microbenchmark pages are live. HBM Bandwidth measures device memory copy bandwidth, and TPC Skyline shows throughput for each TPC on the chip.',
    },
    zh: {
      title: 'uBenchX 新增 HBM 带宽与 TPC Skyline',
      summary:
        '新增两个微基准测试页面。HBM Bandwidth 测量显存拷贝带宽，TPC Skyline 展示芯片上每个 TPC 的吞吐。',
    },
  },
  {
    id: '2026-10-12-agentx-quickstart',
    date: '2026-10-12',
    publishedAt: '2026-10-12T00:00:00Z',
    tag: 'feature',
    logo: LOGO.semianalysis,
    href: '/infx/agentx/quickstart',
    en: {
      title: 'Benchmark your own chips with AgentX',
      summary:
        'A new quickstart shows how to install agentx-harness, point it at your own inference server and replay a public agentic workload on your own hardware.',
    },
    zh: {
      title: '用 AgentX 测试你自己的芯片',
      summary:
        '新的快速入门介绍如何安装 agentx-harness、将其指向你自己的推理服务，并在自有硬件上重放公开的智能体负载。',
    },
  },
  {
    id: '2026-10-14-tpuv7-agentx',
    date: '2026-10-13',
    publishedAt: '2026-10-13T17:34:37Z',
    tag: 'results',
    logo: LOGO.google,
    snapshot: {
      model: 'Qwen-3.5-397B-A17B',
      precision: 'fp8,fp4',
      system: 'tpuv7_vllm',
      date: '2026-10-13',
    },
    en: {
      title: 'Google TPUv7 joins AgentX',
      summary:
        'Google submitted its first TPUv7 results to AgentX, running FP8 on vLLM. On Qwen3.5-397B at 200 tok/s/user, TPUv7 delivers 1.85x the tokens per dollar of GB300 NVL72 FP8 on external TCO, while GB300 NVL72 FP4 leads at every matched point.',
    },
    zh: {
      title: 'Google TPUv7 加入 AgentX',
      summary:
        'Google 向 AgentX 提交了首批 TPUv7 结果，基于 vLLM 以 FP8 运行。在 Qwen3.5-397B、200 tok/s/user 下，按外部 TCO 计算，TPUv7 每美元可生成的 token 数是 GB300 NVL72 FP8 的 1.85 倍；而 GB300 NVL72 FP4 在所有可对比的点上均保持领先。',
    },
  },
  {
    id: '2026-10-16-muse-spark-open',
    date: '2026-10-16',
    publishedAt: '2026-10-16T21:35:02Z',
    tag: 'new-model',
    logo: LOGO.meta,
    href: '/infx/inference/muse-spark-open',
    en: {
      title: 'Muse Spark Open added',
      summary:
        'Muse Spark Open joins AgentX on SGLang with draft-model speculative decoding. Within five days it had results on B200, B300, GB200 NVL72, GB300 NVL72, H200 and MI355X.',
    },
    zh: {
      title: '新增 Muse Spark Open',
      summary:
        'Muse Spark Open 加入 AgentX，基于 SGLang 并使用 draft model 投机解码。五天内即覆盖 B200、B300、GB200 NVL72、GB300 NVL72、H200 和 MI355X。',
    },
  },
  {
    id: '2026-10-18-kimi-k3-vllm-megakernel',
    date: '2026-10-18',
    publishedAt: '2026-10-18T00:41:26Z',
    tag: 'results',
    logo: LOGO.nvidia,
    href: '/infx/inference/kimi-k3',
    en: {
      title: 'NVIDIA reaches 423 tok/s/user on Kimi K3',
      summary:
        'A new upstream vLLM optimization makes Kimi K3 2.8T 1.68x faster on the same hardware. NVIDIA’s CentML team wrote decode-specialized kernels in CuTe DSL and fused them into a megakernel of about 12,000 lines.',
    },
    zh: {
      title: 'NVIDIA 在 Kimi K3 上达到 423 tok/s/user',
      summary:
        '一项新的 vLLM 上游优化让 Kimi K3 2.8T 在相同硬件上提速 1.68 倍。NVIDIA CentML 团队用 CuTe DSL 编写了专为 decode 设计的 kernel，并将其融合成约 12,000 行的 megakernel。',
    },
  },
  {
    id: '2026-10-18-tpuv7-kimi-k3-preview',
    date: '2026-10-17',
    publishedAt: '2026-10-17T03:09:55Z',
    tag: 'results',
    logo: LOGO.google,
    snapshot: {
      model: 'Kimi-K3',
      precision: 'fp4',
      system: 'tpuv7_vllm',
      date: '2026-10-17',
    },
    en: {
      title: 'First TPUv7 results on Kimi K3',
      summary:
        'Inferact and Google submitted preliminary TPUv7 results for Kimi K3 2.8T, led end to end by Inferact on TorchTPU vLLM. With a megakernel approach, they already show strong perf per dollar against GB200 NVL72, B300 and MI355X at ultra-high interactivity.',
    },
    zh: {
      title: 'TPUv7 首批 Kimi K3 结果',
      summary:
        'Inferact 与 Google 提交了 Kimi K3 2.8T 的 TPUv7 初步结果，由 Inferact 基于 TorchTPU vLLM 全程主导。借助 megakernel 方案，在超高交互性区间已展现出相对 GB200 NVL72、B300 和 MI355X 的强劲单位成本性能。',
    },
  },
  {
    id: '2026-10-20-dsv41-flash-gb300-wide-ep',
    date: '2026-10-20',
    publishedAt: '2026-10-20T19:02:14Z',
    tag: 'optimization',
    logo: LOGO.vllm,
    compare: {
      model: 'DeepSeek-V4.1-Flash',
      precision: 'fp4',
      gpus: ['gb300_dynamo-vllm'],
      before: '2026-10-16',
      after: '2026-10-20',
    },
    en: {
      title: 'Wide EP lifts DeepSeek V4.1 Flash on GB300 NVL72',
      summary:
        'Inferact submitted a Dynamo and vLLM setup that spreads DeepSeek V4.1 Flash experts across GB300 NVL72 with ultra wide expert parallelism. Throughput per GPU rose about 1.5x at 200 tok/s/user and more than 2x at 250 tok/s/user, and the curve now reaches past 300 tok/s/user.',
    },
    zh: {
      title: 'Wide EP 大幅提升 GB300 NVL72 上的 DeepSeek V4.1 Flash',
      summary:
        'Inferact 提交了基于 Dynamo 和 vLLM 的方案，通过超宽专家并行（ultra wide EP）将 DeepSeek V4.1 Flash 的专家分布到整个 GB300 NVL72 上。在 200 tok/s/user 时每 GPU 吞吐提升约 1.5 倍，在 250 tok/s/user 时提升超过 2 倍，曲线也延伸到 300 tok/s/user 以上。',
    },
  },
  {
    id: '2026-10-21-huawei-deepseek-article',
    date: '2026-10-21',
    publishedAt: '2026-10-21T00:00:00Z',
    tag: 'article',
    logo: LOGO.huawei,
    href: '/blog/huawei-deepseek',
    en: {
      title: 'Huawei Ascend 950PR and DeepSeek',
      summary:
        'A deep dive into the Ascend 950PR architecture and microbenchmarks, DeepSeek’s Ascend software stack and the execution profile of DeepSeek V4.1 Flash.',
    },
    zh: {
      title: '华为昇腾 950PR 与 DeepSeek',
      summary:
        '深入解析昇腾 950PR 的架构与微基准测试、DeepSeek 的昇腾软件栈，以及 DeepSeek V4.1 Flash 的执行剖析。',
    },
  },
  {
    id: '2026-10-23-amazons-trainium-training-article',
    date: '2026-10-23',
    publishedAt: '2026-10-23T00:00:00Z',
    tag: 'article',
    logo: LOGO.amazon,
    href: '/blog/amazons-trainium-takes-a-strike-at',
    en: {
      title: 'Trainium takes a strike at training',
      summary:
        'Hands-on with native PyTorch on Trainium3 through TorchNeuron and TorchTitan, matmul and FlexAttention results, AWS’s automated quality testing and the Neuron Explorer profiler.',
    },
    zh: {
      title: 'Trainium 向训练发起挑战',
      summary:
        '通过 TorchNeuron 和 TorchTitan 实测 Trainium3 上的原生 PyTorch，并介绍 matmul 与 FlexAttention 结果、AWS 的自动化质量测试以及 Neuron Explorer profiler。',
    },
  },
  {
    id: '2026-10-23-minimax-m31-flash-day-0',
    date: '2026-10-23',
    publishedAt: '2026-10-23T16:43:03Z',
    tag: 'new-model',
    logo: LOGO.minimax,
    href: '/infx/inference/minimax-m31-flash',
    en: {
      title: 'MiniMax M3.1 Flash benchmarked from day 0',
      summary:
        'MiniMax M3.1 Flash has AgentX results with speculative decoding from release day, on vLLM across B200, GB200 NVL72, GB300 NVL72, H100, H200 and MI355X. B300 and SGLang results followed within days.',
    },
    zh: {
      title: 'MiniMax M3.1 Flash 首日即开始测试',
      summary:
        'MiniMax M3.1 Flash 发布当天即有启用投机解码的 AgentX 结果，基于 vLLM 覆盖 B200、GB200 NVL72、GB300 NVL72、H100、H200 和 MI355X，B300 和 SGLang 的结果也在几天内跟上。',
    },
  },
  {
    id: '2026-10-22-hardware-results-pages',
    date: '2026-10-22',
    publishedAt: '2026-10-22T00:00:00Z',
    tag: 'feature',
    logo: LOGO.nvidia,
    href: '/hardware/vera-rubin-nvl72-vs-gb300-nvl72-agentx-results',
    en: {
      title: 'Hardware results pages for Vera Rubin NVL72 and TPUv7',
      summary:
        'New hardware pages put the AgentX results for Vera Rubin NVL72 and TPUv7 side by side with GB300 NVL72, so each comparison is summarized in one place.',
    },
    zh: {
      title: '新增 Vera Rubin NVL72 与 TPUv7 硬件结果页',
      summary:
        '新的硬件页面将 Vera Rubin NVL72 和 TPUv7 的 AgentX 结果与 GB300 NVL72 并列展示，每组对比都集中在一个页面中。',
    },
  },
  {
    id: '2026-10-27-ascend-950pr-ubenchx',
    date: '2026-10-27',
    publishedAt: '2026-10-27T00:00:00Z',
    tag: 'new-accelerator',
    logo: LOGO.huawei,
    href: '/ubx/huawei/core-memory-profile',
    en: {
      title: 'Huawei Ascend 950PR on uBenchX',
      summary:
        'uBenchX now covers the Huawei Ascend 950PR. It has core and memory profiles, HBM bandwidth and small-message bandwidth results for each SKU configuration.',
    },
    zh: {
      title: '华为 Ascend 950PR 登陆 uBenchX',
      summary:
        'uBenchX 现已支持华为 Ascend 950PR，提供各 SKU 配置的核心与内存性能剖析、HBM 带宽以及小消息带宽结果。',
    },
  },
  {
    id: '2026-10-31-mi355x-vs-b200-kimi-k3',
    date: '2026-10-31',
    publishedAt: '2026-10-31T00:00:00Z',
    tag: 'results',
    logo: LOGO.amd,
    snapshot: {
      model: 'Kimi-K3',
      precision: 'fp4',
      system: 'mi355x_vllm',
      date: '2026-10-31',
    },
    en: {
      title: 'MI355X up to 2x the perf per dollar of B200 on Kimi K3',
      summary:
        'AITER kernel tuning and MonoKernel decode put MI355X at up to 2x the perf per dollar of B200 on Kimi K3 agentic inference. With 2,304 GB of HBM per server, MI355X avoids the scale-out networking that B200 needs to serve the model.',
    },
    zh: {
      title: 'MI355X 在 Kimi K3 上的单位成本性能最高达 B200 的 2 倍',
      summary:
        '通过 AITER kernel 调优和 MonoKernel decode，MI355X 在 Kimi K3 智能体推理上的单位成本性能最高达到 B200 的 2 倍。每台服务器 2,304 GB 的 HBM 让 MI355X 无需跨服务器的 scale-out 网络，而 B200 服务该模型时需要。',
    },
  },
  {
    id: '2026-11-05-tpu-strikes-the-king-article',
    date: '2026-11-05',
    publishedAt: '2026-11-05T00:00:00Z',
    tag: 'article',
    logo: LOGO.google,
    href: '/blog/tpu-strikes-the-king',
    en: {
      title: 'TPUv7 stakes its claim on inference',
      summary:
        'TPUv7 AgentX results across Muse Spark Open, GLM, Qwen3.5 and Kimi K3, and the software behind them: TorchTPU, megakernels and llm-d disaggregation.',
    },
    zh: {
      title: 'TPUv7 在推理领域站稳脚跟',
      summary:
        '解读 TPUv7 在 Muse Spark Open、GLM、Qwen3.5 和 Kimi K3 上的 AgentX 结果，以及背后的软件：TorchTPU、megakernel 和 llm-d 分离式部署。',
    },
  },
  {
    id: '2026-11-05-kimi-k31-pro',
    date: '2026-11-05',
    publishedAt: '2026-11-05T17:41:17Z',
    tag: 'new-model',
    logo: LOGO.kimi,
    href: '/infx/inference/kimi-k31-pro',
    en: {
      title: 'Kimi K3.1 Pro added',
      summary:
        'Kimi K3.1 Pro, a 2.8T parameter model, is on the dashboard and is now the default model. Results are split by engine, so vLLM and SGLang runs are never mixed on one system.',
    },
    zh: {
      title: '新增 Kimi K3.1 Pro',
      summary:
        '2.8 万亿参数的 Kimi K3.1 Pro 已上线仪表板，并成为默认模型。结果按推理引擎拆分，同一系统上的 vLLM 和 SGLang 结果不会混在一起。',
    },
  },
  {
    id: '2026-11-11-reproduce-drawer',
    date: '2026-11-11',
    publishedAt: '2026-11-11T00:00:00Z',
    tag: 'feature',
    logo: LOGO.semianalysis,
    href: '/infx/inference',
    en: {
      title: 'Reproduce any benchmark point',
      summary:
        'Click any point on an inference chart to open the Reproduce drawer. It shows the recorded recipe and worker environment, and you can copy deploy instructions for a coding agent.',
    },
    zh: {
      title: '一键复现任意基准测试数据点',
      summary:
        '点击推理图表中的任意数据点即可打开复现抽屉，查看记录的测试配置和 worker 环境，还可以复制给编程 Agent 使用的部署指令。',
    },
  },
  {
    id: '2026-11-16-vera-rubin-dsv41-flash',
    date: '2026-11-13',
    publishedAt: '2026-11-13T22:01:54Z',
    tag: 'results',
    logo: LOGO.vllm,
    snapshot: {
      model: 'DeepSeek-V4.1-Flash',
      precision: 'fp4',
      system: 'vr200_dynamo-vllm',
      date: '2026-11-13',
    },
    en: {
      title: 'First vLLM results for DeepSeek V4.1 Flash on Vera Rubin NVL72',
      summary:
        'Vera Rubin NVL72 has its first DeepSeek V4.1 Flash results on Dynamo and vLLM. Compared with GB300 NVL72 on the same stack, total token throughput per chip is 63.4x higher at 400 tok/s/user and 93.3x higher at 600 tok/s/user.',
    },
    zh: {
      title: 'vLLM 在 Vera Rubin NVL72 上运行 DeepSeek V4.1 Flash 的首批结果',
      summary:
        'Vera Rubin NVL72 首批基于 Dynamo 和 vLLM 的 DeepSeek V4.1 Flash 结果已上线。与相同软件栈的 GB300 NVL72 相比，每芯片总 token 吞吐在 400 tok/s/user 时高 63.4 倍，在 600 tok/s/user 时高 93.3 倍。',
    },
  },
  {
    id: '2026-11-20-dsv41-flash-gb300-vllm',
    date: '2026-11-20',
    publishedAt: '2026-11-20T03:20:55Z',
    tag: 'optimization',
    logo: LOGO.vllm,
    compare: {
      model: 'DeepSeek-V4.1-Flash',
      precision: 'fp4',
      gpus: ['gb300_dynamo-vllm'],
      before: '2026-10-16',
      after: '2026-11-20',
    },
    en: {
      title: 'vLLM makes DeepSeek V4.1 Flash on GB300 NVL72 1.7x faster',
      summary:
        'Five weeks of Dynamo and vLLM tuning by Inferact and NVIDIA raised DeepSeek V4.1 Flash throughput per GPU on GB300 NVL72 by 1.7x at 200 tok/s/user compared with mid-October, on the same agentic long-context workload.',
    },
    zh: {
      title: 'vLLM 让 GB300 NVL72 上的 DeepSeek V4.1 Flash 提速 1.7 倍',
      summary:
        '经过 Inferact 与 NVIDIA 五周的 Dynamo 和 vLLM 调优，在相同的智能体长上下文负载下，GB300 NVL72 上 DeepSeek V4.1 Flash 在 200 tok/s/user 时的每 GPU 吞吐比 10 月中旬提升 1.7 倍。',
    },
  },
  {
    id: '2026-12-09-a100-results',
    date: '2026-12-09',
    publishedAt: '2026-12-09T02:59:10Z',
    tag: 'new-accelerator',
    logo: LOGO.nvidia,
    compare: {
      model: 'DeepSeek-V4.1-Flash',
      precision: 'fp4',
      gpus: ['a100_vllm', 'h100_vllm'],
      before: '2026-10-21',
      after: '2026-12-09',
      focus: ['a100_vllm'],
    },
    en: {
      title: 'A100 on December software beats October’s H100 by 1.7x on DeepSeek V4.1 Flash',
      summary:
        'A100 joins AgentX on DeepSeek V4.1 Flash. On December vLLM it delivers about 1.7x the total tokens per dollar of H100 on October vLLM at 200 tok/s/user, and up to 1.85x near 250 tok/s/user. With December software on both, H100 leads by about 1.8x.',
    },
    zh: {
      title: 'A100 搭配 12 月软件，在 DeepSeek V4.1 Flash 上以 1.7 倍领先 10 月的 H100',
      summary:
        'A100 已在 AgentX 上提交 DeepSeek V4.1 Flash 结果。使用 12 月的 vLLM 时，其在 200 tok/s/user 下的每美元总 token 数约为使用 10 月 vLLM 的 H100 的 1.7 倍，在 250 tok/s/user 附近最高达 1.85 倍。若两者都使用 12 月的软件，H100 约领先 1.8 倍。',
    },
  },
  {
    id: '2026-11-12-minimax-m31-flash-mi355x-flydsl',
    date: '2026-11-12',
    publishedAt: '2026-11-12T16:53:50Z',
    tag: 'optimization',
    logo: LOGO.amd,
    compare: {
      model: 'MiniMax-M3.1-Flash',
      precision: 'fp4',
      gpus: ['mi355x_vllm'],
      before: '2026-10-23',
      after: '2026-11-12',
      runs: { before: '39929767608', after: '43171131215' },
    },
    en: {
      title: 'MiniMax M3.1 Flash on MI355X: about 4x throughput with vLLM and FlyDSL',
      summary:
        'The November 12 vLLM setup with Inferact’s FlyDSL kernels delivered about 4x the FP4 throughput per GPU of the October 23 setup at 150–250 tok/s/user.',
    },
    zh: {
      title: 'MI355X 上的 MiniMax M3.1 Flash：采用 FlyDSL 内核后，vLLM 吞吐量约为原来的 4 倍',
      summary:
        '11 月 12 日的 vLLM 配置采用了 Inferact 的 FlyDSL 内核。在单用户速度为 150–250 tok/s 时，MI355X 的 FP4 单卡吞吐量约为 10 月 23 日的 4 倍。',
    },
  },
  {
    id: '2026-11-12-minimax-m31-flash-mi355x-results',
    date: '2026-11-12',
    publishedAt: '2026-11-12T16:53:50Z',
    tag: 'results',
    logo: LOGO.amd,
    snapshot: {
      model: 'MiniMax-M3.1-Flash',
      precision: 'fp4',
      system: 'mi355x_vllm',
      date: '2026-11-12',
    },
    en: {
      title:
        'MiniMax M3.1 Flash: MI355X on vLLM delivers 2.1–2.7x the tokens per dollar of Blackwell at 500 tok/s/user',
      summary:
        'At that speed in FP4, MI355X delivered 2.1x the tokens per dollar of B200, 2.6x B300 and 2.7x both GB200 and GB300 NVL72. Across their respective runs, P90 time to first token ranged from 0.36 to 0.86 s on MI355X and 2.2 to 6.8 s on Vera Rubin NVL72.',
    },
    zh: {
      title:
        'MiniMax M3.1 Flash：单用户速度为 500 tok/s 时，MI355X 上的 vLLM 每美元处理的 token 数为 Blackwell 的 2.1–2.7 倍',
      summary:
        '在该速度下，MI355X 以 FP4 运行时每美元处理的 token 数为 B200 的 2.1 倍、B300 的 2.6 倍，约为 GB200 NVL72 和 GB300 NVL72 的 2.7 倍。在各自的测试中，MI355X 的 P90 首 token 延迟为 0.36–0.86 秒，Vera Rubin NVL72 为 2.2–6.8 秒。',
    },
  },
  {
    id: '2026-11-25-muse-spark-open-mi355x-tokenspeed',
    date: '2026-11-25',
    publishedAt: '2026-11-25T06:11:05Z',
    tag: 'results',
    logo: LOGO.amd,
    snapshot: {
      model: 'Muse-Spark-Open',
      precision: 'fp4',
      system: 'mi355x_tokenspeed',
      date: '2026-11-25',
    },
    en: {
      title: 'TokenSpeed reaches 645 tok/s/user on MI355X with Muse Spark Open',
      summary:
        'The FP4 run reached 645 tok/s/user at P90 with six concurrent requests on eight MI355X GPUs. With 40 concurrent requests on four GPUs, total throughput reached 48.9K tok/s per GPU.',
    },
    zh: {
      title: 'TokenSpeed 在 MI355X 上运行 Muse Spark Open，单用户速度达到 645 tok/s',
      summary:
        '在 FP4 测试中，8 张 MI355X 处理 6 个并发请求时，P90 单用户速度达到 645 tok/s。4 张 MI355X 处理 40 个并发请求时，单卡总吞吐量达到 4.89 万 tok/s。',
    },
  },
  {
    id: '2026-11-25-kimi-k31-pro-mi355x-tokenspeed',
    date: '2026-11-25',
    publishedAt: '2026-11-25T00:43:49Z',
    tag: 'results',
    logo: LOGO.amd,
    snapshot: {
      model: 'Kimi-K3.1-Pro',
      engine: 'vllm',
      precision: 'fp4',
      system: 'mi355x_tokenspeed',
      date: '2026-11-25',
    },
    en: {
      title:
        'Kimi K3.1 Pro: MI355X with TokenSpeed delivers more tokens per dollar than B200 and GB200 NVL72',
      summary:
        'On the FP4 AgentX benchmark with Inferact’s DSpark draft model, MI355X led both systems across their overlapping P90 per-user speeds.',
    },
    zh: {
      title:
        'Kimi K3.1 Pro：采用 TokenSpeed 的 MI355X 每美元处理的 token 数超过 B200 和 GB200 NVL72',
      summary:
        '在使用 Inferact DSpark 草稿模型的 AgentX FP4 测试中，按相同的 P90 单用户速度比较，MI355X 在与两款系统各自重叠的速度区间内均领先。',
    },
  },
  {
    id: '2026-12-01-qwen38-flash-next-mi355x-tokenspeed',
    date: '2026-12-01',
    publishedAt: '2026-12-01T08:06:19Z',
    tag: 'results',
    logo: LOGO.amd,
    snapshot: {
      model: 'Qwen3.8-Flash-Next',
      precision: 'fp4',
      system: 'mi355x_tokenspeed',
      date: '2026-12-01',
    },
    en: {
      title:
        'Qwen3.8-Flash-Next on a single MI355X delivers 1.25–1.38x the tokens per dollar of GB300 NVL72',
      summary:
        'TokenSpeed served the FP4 model on one MI355X. The comparison covers P90 speeds of 50, 100, 150 and 200 tok/s/user.',
    },
    zh: {
      title:
        '单卡 MI355X 运行 Qwen3.8-Flash-Next，每美元处理的 token 数为 GB300 NVL72 的 1.25–1.38 倍',
      summary:
        'TokenSpeed 在一张 MI355X 上运行 FP4 模型。对比选取的 P90 单用户速度为 50、100、150 和 200 tok/s。',
    },
  },
  {
    id: '2026-11-25-trainium3-results',
    date: '2026-11-25',
    publishedAt: '2026-11-25T17:24:39Z',
    tag: 'new-accelerator',
    logo: LOGO.amazon,
    snapshot: {
      model: 'GLM-5.2',
      precision: 'fp4',
      system: 'trn3_vllm',
      date: '2026-11-25',
    },
    en: {
      title: 'Amazon Trainium3 UltraServer results added',
      summary:
        'Amazon submitted its first Trainium3 UltraServer results to AgentX. With wide expert parallelism, they show 2.28x better perf per dollar than GB300 NVL72, B300 and MI355X.',
    },
    zh: {
      title: '新增 Amazon Trainium3 UltraServer 结果',
      summary:
        'Amazon 向 AgentX 提交了首批 Trainium3 UltraServer 结果。借助 wide EP（专家并行），其单位成本性能比 GB300 NVL72、B300 和 MI355X 高 2.28 倍。',
    },
  },
  {
    id: '2026-12-01-glm-53-flash',
    date: '2026-12-01',
    publishedAt: '2026-12-01T00:00:00Z',
    tag: 'new-model',
    logo: LOGO.zai,
    href: '/infx/inference/glm-5-3-flash',
    en: {
      title: 'GLM-5.3 Flash added',
      summary:
        'GLM-5.3 Flash results are on the dashboard. AgentX shows its FP4 and FP8 results side by side by default.',
    },
    zh: {
      title: '新增 GLM-5.3 Flash',
      summary: 'GLM-5.3 Flash 的结果已上线仪表板，AgentX 默认并列展示其 FP4 和 FP8 结果。',
    },
  },
  {
    id: '2026-12-04-trainium3-glm-53',
    date: '2026-12-04',
    publishedAt: '2026-12-04T01:37:35Z',
    tag: 'optimization',
    logo: LOGO.amazon,
    compare: {
      model: 'GLM-5.2',
      precision: 'fp4',
      gpus: ['trn3_vllm'],
      before: '2026-11-25',
      after: '2026-12-04',
    },
    en: {
      title: 'Trainium3 up to 1.8x faster in nine days',
      summary:
        'Amazon’s second Trainium3 UltraServer submission on GLM-5.3 keeps the ultra wide expert parallelism setup and adds further NKI kernel tuning. Throughput per GPU is up to 1.8x higher than the first submission at high interactivity.',
    },
    zh: {
      title: 'Trainium3 九天内提速最高 1.8 倍',
      summary:
        'Amazon 在 GLM-5.3 上的第二次 Trainium3 UltraServer 提交沿用超宽专家并行方案，并进一步优化了 NKI kernel。在高交互性区间，每 GPU 吞吐比首次提交最高提升 1.8 倍。',
    },
  },
  {
    id: '2026-12-03-tpuv7-glm-53-flash-sglang',
    date: '2026-11-25',
    publishedAt: '2026-11-25T00:48:25Z',
    tag: 'results',
    logo: LOGO.google,
    snapshot: {
      model: 'GLM-5.3-Flash',
      precision: 'fp8',
      system: 'tpuv7_sglang',
      date: '2026-11-25',
    },
    en: {
      title: 'TPUv7 competitive with Blackwell on GLM-5.3 Flash',
      summary:
        'TPUv7 on SGLang is competitive with Blackwell and Blackwell Ultra on GLM-5.3 Flash. Many of the model’s head dimensions are multiples of 256, which suits the TPU’s 256x256 systolic array. The SGLang team led the optimizations.',
    },
    zh: {
      title: 'TPUv7 在 GLM-5.3 Flash 上可与 Blackwell 竞争',
      summary:
        '基于 SGLang 的 TPUv7 在 GLM-5.3 Flash 上可与 Blackwell 和 Blackwell Ultra 竞争。该模型许多 head 维度是 256 的倍数，很适合 TPU 的 256x256 脉动阵列。相关优化由 SGLang 团队主导。',
    },
  },
  {
    id: '2026-12-06-tpuv7-kimi-k31-pro',
    date: '2026-12-04',
    publishedAt: '2026-12-04T01:03:18Z',
    tag: 'results',
    logo: LOGO.google,
    snapshot: {
      model: 'Kimi-K3.1-Pro',
      precision: 'fp4',
      system: 'tpuv7_vllm',
      engine: 'vllm',
      date: '2026-12-04',
    },
    en: {
      title: 'TPUv7 results on Kimi K3.1 Pro',
      summary:
        'A new TPUv7 submission covers Kimi K3.1 Pro using vLLM-TorchTPU, PD disaggregation and wide EP over ICI. It is competitive with GB300 NVL72 and delivers more than 2.3x the perf per dollar of GB200 NVL72.',
    },
    zh: {
      title: '新增 TPUv7 在 Kimi K3.1 Pro 上的结果',
      summary:
        '新的 TPUv7 提交覆盖 Kimi K3.1 Pro，采用 vLLM-TorchTPU、PD 分离以及基于 ICI 的 wide EP。其性能可与 GB300 NVL72 相当，单位成本性能是 GB200 NVL72 的 2.3 倍以上。',
    },
  },
  {
    id: '2026-12-07-tokenspeed-dsv41-flash-gb200',
    date: '2026-12-07',
    publishedAt: '2026-12-07T02:52:28Z',
    tag: 'results',
    logo: LOGO.nvidia,
    snapshot: {
      model: 'DeepSeek-V4.1-Flash',
      precision: 'fp4',
      system: 'gb200_tokenspeed',
      date: '2026-12-07',
    },
    en: {
      title: 'TokenSpeed results on GB200 NVL72',
      summary:
        'TokenSpeed with SMG submitted prefill and decode disaggregated results for DeepSeek V4.1 Flash on GB200 NVL72, and they lead the open-source submissions on that system.',
    },
    zh: {
      title: 'TokenSpeed 在 GB200 NVL72 上的结果',
      summary:
        'TokenSpeed 搭配 SMG 提交了 DeepSeek V4.1 Flash 在 GB200 NVL72 上的 prefill/decode 分离式部署结果，在该系统的开源方案中表现领先。',
    },
  },
  {
    id: '2026-12-08-vera-rubin-muse-spark',
    date: '2026-12-08',
    publishedAt: '2026-12-08T19:59:35Z',
    tag: 'optimization',
    logo: LOGO.nvidia,
    compare: {
      model: 'Muse-Spark-Open',
      precision: 'fp4',
      gpus: ['vr200_dynamo-trt'],
      before: '2026-11-03',
      after: '2026-12-08',
    },
    en: {
      title: 'Vera Rubin NVL72 up to 2.2x faster on Muse Spark in five weeks',
      summary:
        'NVIDIA’s updated Dynamo and TensorRT-LLM submission for Muse Spark on Vera Rubin NVL72 delivers 1.6x to 2.2x the throughput per GPU of its early November results across most of the interactivity range.',
    },
    zh: {
      title: 'Vera Rubin NVL72 在 Muse Spark 上五周内提速最高 2.2 倍',
      summary:
        'NVIDIA 为 Vera Rubin NVL72 上的 Muse Spark 更新了基于 Dynamo 和 TensorRT-LLM 的提交，在大部分交互性区间内，每 GPU 吞吐达到 11 月初结果的 1.6 至 2.2 倍。',
    },
  },
  {
    id: '2026-12-11-amazon-ergo',
    date: '2026-12-11',
    publishedAt: '2026-12-11T23:48:25Z',
    tag: 'new-model',
    logo: LOGO.amazon,
    accelerator: 'b200',
    href: '/infx/inference/amazon-ergo',
    en: {
      title:
        '#1 American OSS Model, Amazon Ergo 1.1T MoE, added for MI355X, GB300 NVL72, GB200 NVL72, B300, B200, H200, H100 EFA',
      summary:
        'Amazon Ergo is on the dashboard. It is a 1.1T parameter MoE model with 55B active parameters and native MXFP4 experts, and it ships with a DSpark drafter for speculative decoding.',
    },
    zh: {
      title:
        '新增美国排名第一的开源模型 Amazon Ergo 1.1T MoE，覆盖 MI355X、GB300 NVL72、GB200 NVL72、B300、B200、H200、H100 EFA',
      summary:
        'Amazon Ergo 已上线仪表板。这是一款总参数 1.1 万亿、激活参数 550 亿的 MoE 模型，专家层原生采用 MXFP4，并配套用于投机解码的 DSpark drafter。',
    },
  },
  {
    id: '2026-10-14-dspark-dsv4-pro-gb200',
    date: '2026-10-14',
    publishedAt: '2026-10-14T18:40:46Z',
    tag: 'optimization',
    logo: LOGO.nvidia,
    compare: {
      model: 'DeepSeek-V4-Pro',
      precision: 'fp4',
      gpus: ['gb200_dynamo-vllm'],
      before: '2026-08-18',
      after: '2026-10-14',
    },
    en: {
      title: 'DSpark makes DeepSeek V4 Pro up to 14x faster on GB200 NVL72',
      summary:
        'The Dynamo and vLLM setup for DeepSeek V4 Pro on GB200 NVL72 switched from MTP to the DSpark drafter. Agentic throughput per GPU rose about 14x between 81 and 99 tok/s/user, 6.4x at 121 tok/s/user and 3.8x at 148 tok/s/user.',
    },
    zh: {
      title: 'DSpark 让 GB200 NVL72 上的 DeepSeek V4 Pro 提速最高 14 倍',
      summary:
        'GB200 NVL72 上 DeepSeek V4 Pro 的 Dynamo 和 vLLM 部署从 MTP 改用 DSpark drafter。智能体负载的每 GPU 吞吐在 81 至 99 tok/s/user 区间提升约 14 倍，121 tok/s/user 时提升 6.4 倍，148 tok/s/user 时提升 3.8 倍。',
    },
  },
  {
    id: '2026-11-25-minimax-m31-flash-gb300',
    date: '2026-11-25',
    publishedAt: '2026-11-25T01:08:13Z',
    tag: 'optimization',
    logo: LOGO.vllm,
    compare: {
      model: 'MiniMax-M3.1-Flash',
      precision: 'fp4',
      gpus: ['gb300_dynamo-vllm'],
      before: '2026-11-12',
      after: '2026-11-25',
    },
    en: {
      title: 'MiniMax M3.1 Flash up to 6x faster on GB300 NVL72',
      summary:
        'New Dynamo and vLLM points for MiniMax M3.1 Flash on GB300 NVL72 use a DSpark draft length of 7, DEP16 decode and the Mooncake store. Agentic throughput per GPU rose 2.4x at 315 tok/s/user and about 6x between 379 and 549 tok/s/user.',
    },
    zh: {
      title: 'GB300 NVL72 上的 MiniMax M3.1 Flash 提速最高 6 倍',
      summary:
        'GB300 NVL72 上 MiniMax M3.1 Flash 新增的 Dynamo 和 vLLM 测试点采用长度为 7 的 DSpark 草稿、DEP16 解码和 Mooncake store。智能体负载的每 GPU 吞吐在 315 tok/s/user 时提升 2.4 倍，在 379 至 549 tok/s/user 区间提升约 6 倍。',
    },
  },
  {
    id: '2026-11-27-vllm-kimi-k31-pro-gb200',
    date: '2026-11-27',
    publishedAt: '2026-11-27T06:55:26Z',
    tag: 'optimization',
    logo: LOGO.vllm,
    compare: {
      model: 'Kimi-K3.1-Pro',
      precision: 'fp4',
      gpus: ['gb200_vllm'],
      engine: 'vllm',
      before: '2026-11-08',
      after: '2026-11-27',
    },
    en: {
      title: 'vLLM makes Kimi K3.1 Pro up to 9x faster on GB200 NVL72',
      summary:
        'A new vLLM build for Kimi K3.1 Pro with tuned parallel configurations, including decode context parallelism and pipeline parallelism, raised agentic throughput per GPU on GB200 NVL72 by 5.9x at 54 tok/s/user, 7.9x at 82 tok/s/user and 9.2x at 101 tok/s/user.',
    },
    zh: {
      title: 'vLLM 让 GB200 NVL72 上的 Kimi K3.1 Pro 提速最高 9 倍',
      summary:
        '针对 Kimi K3.1 Pro 的新 vLLM 版本调优了并行配置，包括解码上下文并行和流水线并行。GB200 NVL72 上智能体负载的每 GPU 吞吐在 54 tok/s/user 时提升 5.9 倍，82 tok/s/user 时提升 7.9 倍，101 tok/s/user 时提升 9.2 倍。',
    },
  },
  {
    id: '2026-12-08-sglang-1-0-glm-53-flash-mi325x',
    date: '2026-12-08',
    publishedAt: '2026-12-08T16:40:30Z',
    tag: 'optimization',
    logo: LOGO.sglang,
    compare: {
      model: 'GLM-5.3-Flash',
      precision: 'fp8',
      gpus: ['mi325x_sglang'],
      before: '2026-11-20',
      after: '2026-12-08',
    },
    en: {
      title: 'SGLang 1.0 makes GLM-5.3 Flash up to 12x faster on MI325X',
      summary:
        'Moving MI325X from SGLang 0.5.23 to 1.0 raised GLM-5.3 Flash FP8 agentic throughput per GPU by 4x at 29 tok/s/user, 7.4x at 39 tok/s/user and 12x at 46 tok/s/user. MI300X gained 3.3x to 9.4x from the same upgrade.',
    },
    zh: {
      title: 'SGLang 1.0 让 MI325X 上的 GLM-5.3 Flash 提速最高 12 倍',
      summary:
        'MI325X 从 SGLang 0.5.23 升级到 1.0 后，GLM-5.3 Flash FP8 智能体负载的每 GPU 吞吐在 29 tok/s/user 时提升 4 倍，39 tok/s/user 时提升 7.4 倍，46 tok/s/user 时提升 12 倍。MI300X 完成同样升级后提升 3.3 至 9.4 倍。',
    },
  },
  {
    id: '2026-12-09-sglang-muse-spark-h200',
    date: '2026-12-09',
    publishedAt: '2026-12-09T23:23:51Z',
    tag: 'optimization',
    logo: LOGO.sglang,
    compare: {
      model: 'Muse-Spark-Open',
      precision: 'fp4',
      gpus: ['h200_sglang'],
      before: '2026-10-19',
      after: '2026-12-09',
    },
    en: {
      title: 'Muse Spark Open up to 7.7x faster on H200',
      summary:
        'H200 moved from an early Muse Spark Open branch of SGLang to a current SGLang nightly build. Agentic throughput per GPU rose 4.6x at 112 tok/s/user, 6.7x at 146 tok/s/user and 7.7x at 166 tok/s/user, and peak throughput nearly doubled.',
    },
    zh: {
      title: 'H200 上的 Muse Spark Open 提速最高 7.7 倍',
      summary:
        'H200 从早期的 Muse Spark Open 专用 SGLang 分支改用最新的 SGLang nightly 版本。智能体负载的每 GPU 吞吐在 112 tok/s/user 时提升 4.6 倍，146 tok/s/user 时提升 6.7 倍，166 tok/s/user 时提升 7.7 倍，峰值接近翻倍。',
    },
  },
  {
    id: '2026-10-07-vllm-deepseek-v41-flash',
    date: '2026-10-07',
    publishedAt: '2026-10-07T00:00:00Z',
    tag: 'article',
    logo: LOGO.vllm,
    href: 'https://vllm.ai/blog/2026-10-07-deepseek-v41-flash',
    en: {
      title: 'Partner Blog: DeepSeek-V4.1-Flash on vLLM: 5x Agentic Throughput Since Day 0',
      summary:
        'The vLLM team tracked a fivefold increase in AgentX throughput for DeepSeek-V4.1-Flash between launch and October 2.',
    },
    zh: {
      title: '合作伙伴博客：vLLM 运行 DeepSeek-V4.1-Flash：智能体负载吞吐量达到发布首日的 5 倍',
      summary:
        'vLLM 团队的测试显示，截至 10 月 2 日，DeepSeek-V4.1-Flash 的 AgentX 吞吐量已达发布首日的 5 倍。',
    },
  },
  {
    id: '2026-10-09-vllm-vera-rubin-preview',
    date: '2026-10-09',
    publishedAt: '2026-10-09T00:00:00Z',
    tag: 'article',
    logo: LOGO.vllm,
    href: 'https://vllm.ai/blog/2026-10-09-vera-rubin-preview',
    en: {
      title:
        'Partner Blog: vLLM Support for NVIDIA Vera Rubin NVL72: 7.8x Throughput over GB200 NVL72',
      summary:
        'On AgentX with MiniMax M3, vLLM delivered up to 7.8× the throughput per GPU on Vera Rubin NVL72 versus GB200 NVL72 at matched per-user speed.',
    },
    zh: {
      title: '合作伙伴博客：vLLM 支持 NVIDIA Vera Rubin NVL72：吞吐量达 GB200 NVL72 的 7.8 倍',
      summary:
        'vLLM 运行 MiniMax M3 的 AgentX 测试结果显示，在相同的单用户速度下，Vera Rubin NVL72 的单卡吞吐量最高达 GB200 NVL72 的 7.8 倍。',
    },
  },
  {
    id: '2026-10-15-lmsys-muse-spark-open',
    date: '2026-10-15',
    publishedAt: '2026-10-15T00:00:00Z',
    tag: 'article',
    logo: LOGO.sglang,
    href: 'https://www.lmsys.org/blog/2026-10-15-meta-muse-spark-open/',
    en: {
      title: 'Partner Blog: SGLang and Miles Add Day‑0 Support for Muse Spark Open',
      summary:
        'LMSYS shows how to reproduce its AgentX results for Muse Spark Open on eight B300 GPUs.',
    },
    zh: {
      title: '合作伙伴博客：SGLang 和 Miles 在 Muse Spark Open 发布首日即提供支持',
      summary: 'LMSYS 介绍了如何在 8 张 B300 上复现 Muse Spark Open 的 AgentX 基准测试结果。',
    },
  },
  {
    id: '2026-10-16-lmsys-beam',
    date: '2026-10-16',
    publishedAt: '2026-10-16T00:00:00Z',
    tag: 'article',
    logo: LOGO.sglang,
    href: 'https://www.lmsys.org/blog/2026-10-16-beam/',
    en: {
      title: 'Partner Blog: SGLang Powers Beam in Production',
      summary:
        'LMSYS reports how Beam NVFP4 performs on four GB300 GPUs as concurrency rises in the AgentX coding benchmark.',
    },
    zh: {
      title: '合作伙伴博客：SGLang 为 Beam 提供生产环境推理服务',
      summary:
        'LMSYS 在 4 张 GB300 上运行 AgentX 编程基准测试，展示了 Beam NVFP4 的性能随并发量增加而变化的情况。',
    },
  },
  {
    id: '2026-10-16-vllm-kimi-k3-megakernel',
    date: '2026-10-16',
    publishedAt: '2026-10-16T00:00:00Z',
    tag: 'article',
    logo: LOGO.vllm,
    href: 'https://vllm.ai/blog/2026-10-16-kimi-k3-megakernel',
    en: {
      title: 'Partner Blog: Hyper Optimizing Kimi K3 in vLLM: Moving Fast and Responsibly',
      summary:
        'At concurrency one on AgentX, vLLM raised P90 per-user speed from 223.7 to 403.2 tokens/s/user, a 1.8× gain.',
    },
    zh: {
      title: '合作伙伴博客：vLLM 如何兼顾优化速度与可靠性，进一步加速 Kimi K3 推理',
      summary:
        '在并发数为 1 的 AgentX 测试中，vLLM 将 P90 单用户速度从 223.7 tokens/s/user 提高到 403.2 tokens/s/user，达到原来的 1.8 倍。',
    },
  },
  {
    id: '2026-10-16-vllm-kimi-k3-mi355x',
    date: '2026-10-16',
    publishedAt: '2026-10-16T00:00:00Z',
    tag: 'article',
    logo: LOGO.vllm,
    href: 'https://vllm.ai/blog/2026-10-16-kimi-k3-mi355x',
    en: {
      title:
        'Partner Blog: Scaling Kimi K3 on AMD Instinct MI355X: Matching NVIDIA HGX B300 Throughput per GPU on AgentX',
      summary:
        'At matched per-user speed on AgentX, vLLM served Kimi K3 at comparable throughput per GPU on MI355X and HGX B300.',
    },
    zh: {
      title:
        '合作伙伴博客：在 AMD Instinct MI355X 上扩展 Kimi K3 推理规模：AgentX 单卡吞吐量追平 NVIDIA HGX B300',
      summary:
        'vLLM 运行 Kimi K3 的 AgentX 测试结果显示，在相同的单用户速度下，MI355X 与 HGX B300 的单卡吞吐量相当。',
    },
  },
  {
    id: '2026-10-16-vllm-reflection-beam',
    date: '2026-10-16',
    publishedAt: '2026-10-16T00:00:00Z',
    tag: 'article',
    logo: LOGO.vllm,
    href: 'https://vllm.ai/blog/2026-10-16-reflection-beam',
    en: {
      title: 'Partner Blog: Serving Reflection Beam on vLLM from Day 0',
      summary:
        'The vLLM team benchmarked Reflection Beam in NVFP4 on GB300 across a range of AgentX concurrency levels.',
    },
    zh: {
      title: '合作伙伴博客：vLLM 在 Reflection Beam 发布首日即支持推理部署',
      summary:
        'vLLM 团队在 GB300 上运行 NVFP4 版 Reflection Beam，用 AgentX 测试了不同并发数下的推理性能。',
    },
  },
  {
    id: '2026-10-18-lmsys-low-latency-mode',
    date: '2026-10-18',
    publishedAt: '2026-10-18T00:00:00Z',
    tag: 'article',
    logo: LOGO.sglang,
    href: 'https://www.lmsys.org/blog/2026-10-18-sglang-low-latency-mode/',
    en: {
      title: 'Partner Blog: SGLang Low‑Latency Mode: Kernels and Runtime',
      summary:
        'LMSYS uses AgentX to measure how low-latency mode affects DeepSeek-V4.1-Flash token generation speed on GB300 and MI355X.',
    },
    zh: {
      title: '合作伙伴博客：SGLang 低延迟模式：kernel 与运行时',
      summary:
        'LMSYS 用 AgentX 测试了低延迟模式对 DeepSeek-V4.1-Flash 在 GB300 和 MI355X 上生成 token 速度的影响。',
    },
  },
  {
    id: '2026-10-20-inferact-tpu-megakernels',
    date: '2026-10-20',
    publishedAt: '2026-10-20T00:00:00Z',
    tag: 'article',
    logo: LOGO.inferact,
    href: 'https://inferact.ai/news/tpu-megakernels-vllm',
    en: {
      title: 'Partner Blog: Serving agentic workloads with TPU megakernels in vLLM',
      summary:
        'Inferact compares Kimi K3 on TPU v7 and GB200 using AgentX and cites InferenceX data on tokens per dollar.',
    },
    zh: {
      title: '合作伙伴博客：在 vLLM 中用 TPU megakernel 运行智能体负载',
      summary:
        'Inferact 用 AgentX 对比 Kimi K3 在 TPU v7 和 GB200 上的表现，并引用了 InferenceX 的每美元 token 数。',
    },
  },
  {
    id: '2026-10-23-vllm-deepseek-v41-flash-wide-ep',
    date: '2026-10-23',
    publishedAt: '2026-10-23T00:00:00Z',
    tag: 'article',
    logo: LOGO.vllm,
    href: 'https://vllm.ai/blog/2026-10-23-deepseek-v41-flash-pd-wide-ep',
    en: {
      title:
        'Partner Blog: Serving DeepSeek-V4.1-Flash at Scale: vLLM Matches DeepInfer and Scales to GB300 NVL72',
      summary:
        'The vLLM team used AgentX to test disaggregated prefill and decode with Wide-EP on GB300 NVL72.',
    },
    zh: {
      title:
        '合作伙伴博客：大规模部署 DeepSeek-V4.1-Flash：vLLM 性能追平 DeepInfer，并扩展至 GB300 NVL72',
      summary: 'vLLM 团队在 GB300 NVL72 上用 AgentX 测试了结合 Wide-EP 的预填充与解码分离方案。',
    },
  },
  {
    id: '2026-10-23-vllm-glm53-hisparse',
    date: '2026-10-23',
    publishedAt: '2026-10-23T00:00:00Z',
    tag: 'article',
    logo: LOGO.vllm,
    href: 'https://vllm.ai/blog/2026-10-23-glm53-part2-pcp-dcp-hisparse',
    en: {
      title:
        'Partner Blog: GLM-5.3 Optimizations, Part 2: PCP, DCP, and Hybrid HiSparse on 16 H200s',
      summary:
        'At equal AgentX throughput, vLLM with PCP8 × DCP8 prefill and Hybrid HiSparse decode delivered 1.7–3.2× the per-user speed of DP8.',
    },
    zh: {
      title: '合作伙伴博客：GLM-5.3 优化（二）：在 16 张 H200 上使用 PCP、DCP 和 Hybrid HiSparse',
      summary:
        '在 AgentX 吞吐量相同的情况下，vLLM 在预填充阶段采用 PCP8 × DCP8、解码阶段采用 Hybrid HiSparse，单用户速度达到 DP8 的 1.7 至 3.2 倍。',
    },
  },
  {
    id: '2026-10-23-vllm-minimax-m31-flash',
    date: '2026-10-23',
    publishedAt: '2026-10-23T00:00:00Z',
    tag: 'article',
    logo: LOGO.vllm,
    href: 'https://vllm.ai/blog/2026-10-23-minimax-m31-flash',
    en: {
      title: 'Partner Blog: vLLM Delivers Day-0 Support for MiniMax-M3.1-Flash',
      summary:
        'The vLLM team plotted AgentX throughput against per-user speed for MiniMax-M3.1-Flash on GB300, Rubin and MI355X.',
    },
    zh: {
      title: '合作伙伴博客：vLLM 在 MiniMax-M3.1-Flash 发布首日即提供支持',
      summary:
        'vLLM 团队用 AgentX 测试了 MiniMax-M3.1-Flash 在 GB300、Rubin 和 MI355X 上的表现，绘出了吞吐量与单用户速度的关系曲线。',
    },
  },
  {
    id: '2026-11-04-vllm-kimi-k31-pro',
    date: '2026-11-04',
    publishedAt: '2026-11-04T00:00:00Z',
    tag: 'article',
    logo: LOGO.vllm,
    href: 'https://vllm.ai/blog/2026-11-04-kimi-k31-pro',
    en: {
      title: 'Partner Blog: vLLM Delivers Day-0 Support for Kimi K3.1 Pro',
      summary:
        'The vLLM team published AgentX results for Kimi K3.1 Pro on GB300 and Vera Rubin at launch.',
    },
    zh: {
      title: '合作伙伴博客：vLLM 在 Kimi K3.1 Pro 发布首日即提供支持',
      summary:
        'vLLM 团队在 Kimi K3.1 Pro 发布当天公布了该模型在 GB300 和 Vera Rubin 上的 AgentX 测试结果。',
    },
  },
  {
    id: '2026-11-12-vllm-deepseek-v41-flash-rubin',
    date: '2026-11-12',
    publishedAt: '2026-11-12T00:00:00Z',
    tag: 'article',
    logo: LOGO.vllm,
    href: 'https://vllm.ai/blog/2026-11-12-deepseek-v41-flash-vera-rubin',
    en: {
      title:
        'Partner Blog: DeepSeek-V4.1-Flash on Vera Rubin NVL72: 58x Throughput vs. GB300 NVL72 at 387 tokens/s',
      summary:
        'At 387 tokens/s per user on AgentX, vLLM delivered 58× the throughput per GPU on Vera Rubin NVL72 versus GB300 NVL72.',
    },
    zh: {
      title:
        '合作伙伴博客：Vera Rubin NVL72 运行 DeepSeek-V4.1-Flash：单用户速度为 387 tokens/s 时，吞吐量达 GB300 NVL72 的 58 倍',
      summary:
        '在 AgentX 基准测试中，vLLM 的单用户速度达到 387 tokens/s 时，Vera Rubin NVL72 的单卡吞吐量为 GB300 NVL72 的 58 倍。',
    },
  },
  {
    id: '2026-11-18-vllm-flydsl-monokernels',
    date: '2026-11-18',
    publishedAt: '2026-11-18T00:00:00Z',
    tag: 'article',
    logo: LOGO.vllm,
    href: 'https://vllm.ai/blog/2026-11-18-flydsl-monokernels',
    en: {
      title:
        'Partner Blog: Keeping Agents Fast: High-Interactivity Decode with FlyDSL MonoKernels in vLLM',
      summary:
        'The vLLM team compared FlyDSL MonoKernels on AMD GPUs with published InferenceX baselines for AgentX.',
    },
    zh: {
      title: '合作伙伴博客：用 FlyDSL MonoKernels 加速 vLLM 解码，提升智能体交互速度',
      summary:
        'vLLM 团队在 AMD GPU 上测试了 FlyDSL MonoKernels，并与 InferenceX 公布的 AgentX 基线结果进行对比。',
    },
  },
  {
    id: '2026-11-23-vllm-mori-nvme',
    date: '2026-11-23',
    publishedAt: '2026-11-23T00:00:00Z',
    tag: 'article',
    logo: LOGO.vllm,
    href: 'https://vllm.ai/blog/2026-11-23-skip-the-dram-tier',
    en: {
      title: 'Partner Blog: Skip the DRAM Tier: MoRI UMBP Runs the Agentic KV Cache on NVMe',
      summary:
        'The authors replayed AgentX traces in vLLM to compare KV cache performance on NVMe and DRAM.',
    },
    zh: {
      title: '合作伙伴博客：跳过 DRAM 层：MoRI UMBP 直接在 NVMe 上存放智能体的 KV 缓存',
      summary: '作者在 vLLM 中回放 AgentX 请求轨迹，对比了将 KV 缓存放在 NVMe 和 DRAM 上的性能。',
    },
  },
  {
    id: '2026-12-01-arxiv-musmith',
    date: '2026-12-01',
    publishedAt: '2026-12-01T00:00:00Z',
    tag: 'article',
    logo: LOGO.arxiv,
    href: 'https://arxiv.org/html/2612.02898',
    en: {
      title:
        'Partner Paper: μSmith: An Agentic Factory for the Fastest Specialized LLM Serving Engines',
      summary:
        'In this arXiv paper, Yaoyao Ding and coauthors describe the 393 Claude Code sessions in AgentX and compare μSmith on GB300 with published InferenceX curves.',
    },
    zh: {
      title: '合作伙伴论文：μSmith：用智能体工厂打造最快的专用 LLM 推理引擎',
      summary:
        'Yaoyao Ding 等人在 arXiv 论文中介绍了 AgentX 回放的 393 个 Claude Code 会话，并将 μSmith 在 GB300 上的表现与 InferenceX 公布的性能曲线进行对比。',
    },
  },
  {
    id: '2026-12-01-lmsys-amazon-ergo',
    date: '2026-12-01',
    publishedAt: '2026-12-01T00:00:00Z',
    tag: 'article',
    logo: LOGO.sglang,
    href: 'https://www.lmsys.org/blog/2026-12-01-amazon-ergo/',
    en: {
      title: 'Partner Blog: SGLang and Miles Add Day‑0 Support for Amazon Ergo',
      summary: 'LMSYS compares Amazon Ergo on Rubin and GB300 using AgentX coding traces.',
    },
    zh: {
      title: '合作伙伴博客：SGLang 和 Miles 在 Amazon Ergo 发布首日即提供支持',
      summary: 'LMSYS 用 AgentX 回放编程任务，对比 Amazon Ergo 在 Rubin 和 GB300 上的表现。',
    },
  },
  {
    id: '2026-12-01-vllm-kimi-muse-speculative-decoding',
    date: '2026-12-01',
    publishedAt: '2026-12-01T00:00:00Z',
    tag: 'article',
    logo: LOGO.vllm,
    href: 'https://vllm.ai/blog/2026-12-01-inferact-redhat-speculative-decoding',
    en: {
      title:
        'Partner Blog: Inferact and Red Hat AI bring speculative decoding to Kimi K3.1 Pro and Muse Spark Open',
      summary:
        'The vLLM post reports AgentX results for Kimi K3.1 Pro with DSpark on 24 and 72 B300 GPUs.',
    },
    zh: {
      title:
        '合作伙伴博客：Inferact 与 Red Hat AI 为 Kimi K3.1 Pro 和 Muse Spark Open 引入投机解码',
      summary:
        'vLLM 文章列出了 Kimi K3.1 Pro 启用 DSpark 后分别在 24 张和 72 张 B300 上的 AgentX 测试结果。',
    },
  },
  {
    id: '2026-12-10-vllm-kimi-k31-pro-rubin',
    date: '2026-12-10',
    publishedAt: '2026-12-10T00:00:00Z',
    tag: 'article',
    logo: LOGO.vllm,
    href: 'https://vllm.ai/blog/2026-12-10-kimi-k31-pro-vera-rubin',
    en: {
      title:
        'Partner Blog: Optimizing Kimi K3.1 Pro on NVIDIA Vera Rubin: Up to 8× the Throughput of GB300',
      summary:
        'On AgentX, vLLM with Dynamo delivered up to 8.08× the throughput per GPU on Vera Rubin NVL72 versus GB300 NVL72 at the same per-user speed.',
    },
    zh: {
      title: '合作伙伴博客：在 NVIDIA Vera Rubin 上优化 Kimi K3.1 Pro：吞吐量最高达 GB300 的 8 倍',
      summary:
        'vLLM 与 Dynamo 配合运行 AgentX 基准测试时，在相同的单用户速度下，Vera Rubin NVL72 的单卡吞吐量最高达 GB300 NVL72 的 8.08 倍。',
    },
  },
  {
    id: '2026-12-12-mi355x-sglang-dp-attention',
    date: '2026-12-12',
    publishedAt: '2026-12-12T04:55:50Z',
    tag: 'optimization',
    logo: LOGO.amd,
    compare: {
      model: 'DeepSeek-V4.1-Flash',
      precision: 'fp4',
      gpus: ['mi355x_sglang'],
      before: '2026-11-17',
      after: '2026-12-12',
      runs: { before: '43344632854', after: '48606278809' },
    },
    en: {
      title: 'AMD SGLang MI355X 2x total throughput via DP Attention Optimization',
      summary:
        'On DeepSeek V4.1 Flash FP4, peak total throughput per MI355X more than doubled. The December 12 AgentX run peaked at 256 concurrent requests, compared with 64 on November 17.',
    },
    zh: {
      title: 'AMD MI355X 上的 SGLang 通过 DP Attention 优化将总吞吐量提升至原来的 2 倍',
      summary:
        '在 DeepSeek V4.1 Flash FP4 的 AgentX 测试中，MI355X 单卡总吞吐量峰值超过原来的两倍。12 月 12 日的测试在 256 个并发请求时达到峰值，11 月 17 日则为 64 个。',
    },
  },
  {
    id: '2026-12-13-trainium3-ubenchx',
    date: '2026-12-13',
    publishedAt: '2026-12-13T18:54:29Z',
    tag: 'feature',
    logo: LOGO.amazon,
    href: '/ubx/trainium3',
    en: {
      title: 'Trainium3 MicroBenchmark (UBenchX) now Live!',
      summary:
        'Hyperscalers and Tier 1 AI Labs have been asking us to benchmark at the ISA level, this is the answer',
    },
    zh: {
      title: 'Trainium3 微基准测试（UBenchX）现已上线！',
      summary: '超大规模云厂商和一线 AI 实验室一直请我们在 ISA 层面做基准测试，这就是我们的答案。',
    },
  },
  {
    id: '2026-12-13-blackwell-ubenchx',
    date: '2026-12-13',
    publishedAt: '2026-12-13T20:03:49Z',
    tag: 'feature',
    logo: LOGO.nvidia,
    href: '/ubx/blackwell',
    en: {
      title: 'Blackwell (SM100) MicroBenchmark (UBenchX) now Live!',
      summary:
        'Hyperscalers and Tier 1 AI Labs have been asking us to benchmark at the ISA level, this is the answer',
    },
    zh: {
      title: 'Blackwell（SM100）微基准测试（UBenchX）现已上线！',
      summary: '超大规模云厂商和一线 AI 实验室一直请我们在 ISA 层面做基准测试，这就是我们的答案。',
    },
  },
  {
    id: '2026-12-13-huawei-ubenchx',
    date: '2026-12-13',
    publishedAt: '2026-12-13T20:26:16Z',
    tag: 'feature',
    logo: LOGO.huawei,
    href: '/ubx/huawei',
    en: {
      title: 'Huawei MicroBenchmark (UBenchX) now Live!',
      summary:
        'Hyperscalers and Tier 1 AI Labs have been asking us to benchmark at the ISA level, this is the answer',
    },
    zh: {
      title: 'Huawei 微基准测试（UBenchX）现已上线！',
      summary: '超大规模云厂商和一线 AI 实验室一直请我们在 ISA 层面做基准测试，这就是我们的答案。',
    },
  },
  {
    id: '2026-12-14-qwen38-flash-next-b200-sglang',
    date: '2026-12-14',
    publishedAt: '2026-12-14T05:47:04Z',
    tag: 'optimization',
    logo: LOGO.sglang,
    compare: {
      model: 'Qwen3.8-Flash-Next',
      precision: 'fp8',
      metric: 'y_tpPerGpu',
      gpus: ['b200_sglang', 'b200_dynamo-sglang'],
      focus: ['b200_dynamo-sglang'],
      before: '2026-11-29',
      after: '2026-12-14',
      runs: { before: '46227481371', after: '48390981473' },
    },
    en: {
      title: 'Qwen3.8-Flash-Next FP8 on B200 SGLang: 1.22x throughput',
      summary:
        'At the same per-user speed on AgentX, the new B200 SGLang setup delivered 1.22x the total throughput per GPU of the previous setup.',
    },
    zh: {
      title: 'Qwen3.8-Flash-Next FP8 在 B200 SGLang 上的吞吐量达到原来的 1.22 倍',
      summary:
        '在 AgentX 测试中，单用户速度相同时，B200 SGLang 新配置的单卡总吞吐量达到原配置的 1.22 倍。',
    },
  },
  {
    id: '2026-12-14-glm-53-flash-mi355x-tokenspeed',
    date: '2026-12-11',
    publishedAt: '2026-12-11T03:37:42Z',
    tag: 'results',
    logo: LOGO.amd,
    snapshot: {
      model: 'GLM-5.3-Flash',
      precision: 'fp8',
      system: 'mi355x_tokenspeed',
      date: '2026-12-11',
    },
    en: {
      title:
        'GLM-5.3 Flash: TokenSpeed MI355X leads on FP8 in tokens per dollar for lower to medium interactivity',
      summary:
        'On the FP8 AgentX GLM5.3 Flash, TokenSpeed MI355X delivers up to 1.26x the tokens per dollar of the next best system at lower to medium interactivity.',
    },
    zh: {
      title:
        'GLM-5.3 Flash：在中低单用户速度下，MI355X 上的 TokenSpeed 每美元处理的 token 数在 FP8 系统中领先',
      summary:
        '在 GLM-5.3 Flash 的 AgentX FP8 测试中，单用户速度处于中低区间时，MI355X 上的 TokenSpeed 每美元处理的 token 数最高可达排名第二的系统的 1.26 倍。',
    },
  },
  {
    id: '2026-12-14-kimi-k31-pro-mi355x-sglang',
    date: '2026-12-14',
    publishedAt: '2026-12-14T21:16:31Z',
    tag: 'optimization',
    logo: LOGO.amd,
    compare: {
      model: 'Kimi-K3.1-Pro',
      precision: 'fp4',
      engine: 'sglang',
      metric: 'y_tpPerGpu',
      gpus: ['mi355x_sglang'],
      before: '2026-11-11',
      after: '2026-12-14',
      runs: { before: '42910486568', after: '49077843847' },
    },
    en: {
      title: 'AMD MI355X SGLang Improves Kimi K3.1 Pro Performance by up to 2.8x',
      summary:
        'At the same P90 speed of 102 tok/s/user on AgentX FP4, total throughput per MI355X rose from 5,354 to 14,980 tok/s with the new SGLang configuration.',
    },
    zh: {
      title: 'AMD MI355X 上的 SGLang 让 Kimi K3.1 Pro 性能最高达到原来的 2.8 倍',
      summary:
        '在 AgentX FP4 测试中，P90 单用户速度同为 102 tok/s 时，采用 SGLang 新配置后，MI355X 的单卡总吞吐量从 5,354 tok/s 增至 14,980 tok/s。',
    },
  },
  {
    id: '2026-12-14-agentx-jalapeno-muse-spark',
    date: '2026-12-14',
    publishedAt: '2026-12-14T19:01:43Z',
    tag: 'results',
    logo: LOGO.openai,
    snapshot: {
      model: 'Muse-Spark-Open',
      precision: 'fp4',
      system: 'jalapeno_teacup',
      pinned: ['vr200_dynamo-trt'],
      date: '2026-12-14',
      xmode: 'e2e',
      metric: 'y_tpPerMw',
    },
    en: {
      title: 'OpenAI Jalapeño: up to 17x Rubin’s performance per watt',
      summary:
        'On Muse Spark 1.3/Open 816B in AgentX FP4, OpenAI Jalapeño delivered 22.1 million tok/s per MW of provisioned utility power at 4.36 s P90 end-to-end latency. NVIDIA Vera Rubin NVL72 delivered 1.29 million tok/s per MW at 4.39 s.',
    },
    zh: {
      title: 'OpenAI Jalapeño 每瓦性能最高达 Rubin 的 17 倍',
      summary:
        '在 Muse Spark 1.3/Open 816B 的 AgentX FP4 测试中，按每兆瓦预配市电功率计算，OpenAI Jalapeño 在 P90 端到端延迟为 4.36 秒时的吞吐量为 2,210 万 tok/s，NVIDIA Vera Rubin NVL72 在 4.39 秒时为 129 万 tok/s。',
    },
  },
  {
    id: '2026-12-15-qwen38-flash-next-tpuv7-vllm',
    date: '2026-12-15',
    publishedAt: '2026-12-15T17:42:42Z',
    tag: 'optimization',
    logo: LOGO.google,
    compare: {
      model: 'Qwen3.8-Flash-Next',
      precision: 'fp8',
      metric: 'y_tpPerGpu',
      gpus: ['tpuv7_vllm'],
      before: '2026-12-12',
      after: '2026-12-15',
    },
    en: {
      title: 'Google TPU7x on vLLM: 3.27x peak throughput on Qwen3.8-Flash-Next',
      summary:
        'With prefill and decode running on separate TPU7x chips, vLLM-TorchTPU reached 137,338 tok/s per chip on Qwen3.8-Flash-Next in AgentX FP8, up from a peak of 41,948 tok/s on December 12.',
    },
    zh: {
      title: 'Qwen3.8-Flash-Next：Google TPU7x 上的 vLLM 峰值吞吐量达到原来的 3.27 倍',
      summary:
        '在 Qwen3.8-Flash-Next 的 AgentX FP8 测试中，vLLM-TorchTPU 将预填充和解码分配到不同的 TPU7x 芯片上，单芯片峰值吞吐量从 12 月 12 日的 41,948 tok/s 提升至 137,338 tok/s。',
    },
  },
  {
    id: '2026-12-16-amazon-ergo-mi355x-gb300-vllm',
    date: '2026-12-16',
    publishedAt: '2026-12-16T00:59:17Z',
    tag: 'results',
    logo: LOGO.amd,
    snapshot: {
      model: 'Ergo',
      precision: 'fp4',
      system: 'mi355x_vllm',
      pinned: ['gb300_vllm'],
      date: '2026-12-16',
      metric: 'y_tokensPerDollarH',
    },
    en: {
      title: 'Amazon Ergo 1.1T on vLLM: MI355X is competitive perf per TCO against GB300 NVL72',
      summary:
        'After AMD team fixed their broken vLLM Ergo image (https://github.com/vllm-project/vllm/issues/73556) and added decode specialized kernels, it is now competitive against GB300 NVL72.',
    },
    zh: {
      title: 'Amazon Ergo 1.1T（vLLM）：MI355X 的单位总拥有成本（TCO）性能可与 GB300 NVL72 媲美',
      summary:
        'AMD 团队修复了 vLLM Ergo 镜像的问题（https://github.com/vllm-project/vllm/issues/73556），并加入了解码专用内核。现在 MI355X 的表现可与 GB300 NVL72 媲美。',
    },
  },
  {
    id: '2026-12-16-tpuv7-glm-53-flash-sglang-gb300-fp8',
    date: '2026-12-16',
    publishedAt: '2026-12-16T20:25:12Z',
    tag: 'results',
    logo: LOGO.google,
    snapshot: {
      model: 'GLM-5.3-Flash',
      precision: 'fp8',
      system: 'tpuv7_sglang',
      pinned: ['gb300_sglang'],
      date: '2026-12-16',
    },
    en: {
      title: 'TPU7x on SGLang beats GB300 NVL72 FP8 on GLM-5.3 Flash',
      summary:
        'New SGLang results put TPU7x ahead of GB300 NVL72 on AgentX GLM-5.3 Flash when both run at FP8. From 110 to 310 tok/s/user, TPU7x delivers 1.2x to 1.6x the total tokens per chip and 2.3x to 3.0x the tokens per dollar. However, for FP4, GB300 NVL72 with Dynamo SGLang still leads, at 1.2x to 2.2x the tokens per dollar of TPU7x.',
    },
    zh: {
      title: '基于 SGLang 的 TPU7x 在 GLM-5.3 Flash 上领先 GB300 NVL72 FP8',
      summary:
        '在 GLM-5.3 Flash 的 AgentX 测试中，同为 FP8 精度时，基于 SGLang 的 TPU7x 新结果领先 GB300 NVL72。单用户速度在 110 至 310 tok/s 之间时，TPU7x 的单芯片总 token 吞吐量为后者的 1.2 至 1.6 倍，每美元处理的 token 数为 2.3 至 3.0 倍。不过在 FP4 精度下，采用 Dynamo SGLang 的 GB300 NVL72 仍然领先，每美元处理的 token 数为 TPU7x 的 1.2 至 2.2 倍。',
    },
  },
  {
    id: '2026-12-17-glm-53-flash-mi355x-tokenspeed-fp4',
    date: '2026-12-17',
    publishedAt: '2026-12-17T21:08:27Z',
    tag: 'results',
    logo: LOGO.amd,
    snapshot: {
      model: 'GLM-5.3-Flash',
      precision: 'fp4,fp8',
      system: 'mi355x_tokenspeed',
      date: '2026-12-17',
      xmode: 'e2e',
    },
    en: {
      title:
        'GLM-5.3 Flash: TokenSpeed MI355X FP4 leads in tokens per dollar from 7.5 to 15.5 s end-to-end latency',
      summary:
        'On the AgentX GLM-5.3 Flash, TokenSpeed MI355X with MXFP4 delivers 1.2x to 1.7x the tokens per dollar of the next best FP4 or FP8 system at P90 end-to-end latencies from 7.5 to 15.5 seconds.',
    },
    zh: {
      title:
        'GLM-5.3 Flash：在 7.5 至 15.5 秒端到端延迟区间内，MI355X 上的 TokenSpeed FP4 每美元 token 数领先',
      summary:
        '在 GLM-5.3 Flash 的 AgentX 测试中，P90 端到端延迟为 7.5 至 15.5 秒时，采用 MXFP4 的 MI355X TokenSpeed 每美元处理的 token 数为排名第二的 FP4 或 FP8 系统的 1.2 至 1.7 倍。',
    },
  },
  {
    id: '2026-12-18-glm-53-flash-gb300-dynamo-sglang-megakernel',
    date: '2026-12-18',
    publishedAt: '2026-12-18T00:28:04Z',
    tag: 'optimization',
    logo: LOGO.sglang,
    compare: {
      model: 'GLM-5.3-Flash',
      precision: 'fp4',
      metric: 'y_tpPerGpu',
      gpus: ['gb300_dynamo-sglang'],
      before: '2026-12-03',
      after: '2026-12-14',
      runs: { before: '47017275805', after: '49285399141' },
    },
    en: {
      title: 'GLM-5.3 Flash FP4 on GB300 NVL72 Dynamo SGLang: up to 1.26x faster per user',
      summary:
        'With the NVIDIA megakernel on low-latency decodes and new SM103 kernels on DEP8 decodes, GB300 NVL72 Dynamo SGLang serves AgentX GLM-5.3 Flash up to 1.26x faster per user at the same concurrency, while total throughput per GPU holds or improves.',
    },
    zh: {
      title: 'GLM-5.3 Flash FP4 在 GB300 NVL72 Dynamo SGLang 上单用户速度最高提升至 1.26 倍',
      summary:
        '低延迟 decode 启用 NVIDIA megakernel、DEP8 decode 启用新的 SM103 kernel 后，在 GLM-5.3 Flash 的 AgentX 测试中，GB300 NVL72 Dynamo SGLang 在相同并发下的单用户速度最高提升至原来的 1.26 倍，单卡总吞吐量持平或有所提升。',
    },
  },
  {
    id: '2026-12-17-kimi-k31-pro-mi355x-tokenspeed-disagg',
    date: '2026-12-17',
    publishedAt: '2026-12-17T00:49:49Z',
    tag: 'optimization',
    logo: LOGO.amd,
    compare: {
      model: 'Kimi-K3.1-Pro',
      precision: 'fp4',
      engine: 'vllm',
      gpus: ['mi355x_tokenspeed'],
      before: '2026-12-05',
      after: '2026-12-17',
      runs: { before: '47467230529', after: '49383464951' },
    },
    en: {
      title: 'AMD MI355X TokenSpeed Improves Kimi K3.1 Pro Tokens per Dollar by up to 1.67x',
      summary:
        'On the FP4 AgentX benchmark with Inferact’s DSpark draft model, TokenSpeed now runs prefill and decode on separate MI355X nodes. At the same P90 speed of 243 tok/s/user, the disaggregated setup delivers 1.67x the tokens per dollar of TokenSpeed’s single-node setup.',
    },
    zh: {
      title: 'AMD MI355X 上的 TokenSpeed 让 Kimi K3.1 Pro 的每美元 token 数最高达到原来的 1.67 倍',
      summary:
        '在使用 Inferact DSpark 草稿模型的 AgentX FP4 测试中，TokenSpeed 新增了在不同 MI355X 节点上分别运行 prefill 和 decode 的分离式部署。P90 单用户速度同为 243 tok/s 时，分离式部署的每美元 token 数达到单节点部署的 1.67 倍。',
    },
  },
];
