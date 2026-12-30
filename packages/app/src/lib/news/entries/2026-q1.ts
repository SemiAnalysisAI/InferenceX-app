import type { NewsEntry } from '../news';

import { LOGO } from './logos';

export const NEWS_2026_Q1: readonly NewsEntry[] = [
  {
    id: '2026-01-07-gpt-oss-gb200-disagg',
    date: '2026-01-07',
    publishedAt: '2026-01-07T15:36:44Z',
    tag: 'results',
    logo: LOGO.openai,
    snapshot: {
      model: 'gpt-oss-120b',
      sequence: '8k/1k',
      precision: 'fp4',
      system: 'gb200_dynamo-trt',
      date: '2026-01-07',
    },
    en: {
      title: 'GB200 NVL72 adds disaggregated gpt-oss 120B results',
      summary:
        'Dynamo and TensorRT-LLM ran prefill and decode on separate GPUs. The first results cover 1K and 8K input tokens, both with 1K output tokens.',
    },
    zh: {
      title: '新增 GB200 NVL72 上 gpt-oss 120B 的分离式部署结果',
      summary:
        'Dynamo 和 TensorRT-LLM 将预填充与解码分配到不同的 GPU。首批测试的输入长度分别为 1K 和 8K token，输出均为 1K token。',
    },
  },
  {
    id: '2026-01-08-dsr1-mi355x-mori-sglang',
    date: '2026-01-08',
    publishedAt: '2026-01-08T21:32:45Z',
    tag: 'results',
    logo: LOGO.sglang,
    snapshot: {
      model: 'DeepSeek-R1-0528',
      sequence: '8k/1k',
      precision: 'fp8',
      system: 'mi355x_mori-sglang',
      date: '2026-01-08',
    },
    en: {
      title: 'MoRI and SGLang run DeepSeek R1 on MI355X with separate prefill and decode',
      summary:
        'The first FP8 results cover 1K/1K, 1K/8K and 8K/1K workloads, each with and without multi-token prediction (MTP).',
    },
    zh: {
      title: 'MI355X 上新增 MoRI 与 SGLang 的 DeepSeek R1 分离式部署结果',
      summary:
        '首批 FP8 测试将预填充与解码分开部署，在 1K/1K、1K/8K 和 8K/1K 三种负载下分别测试了开启和关闭多 token 预测（MTP）的性能。',
    },
  },
  {
    id: '2026-02-21-gb200-dynamo-trt-wide-ep',
    date: '2026-02-21',
    publishedAt: '2026-02-21T00:00:00Z',
    tag: 'optimization',
    logo: LOGO.deepseek,
    compare: {
      model: 'DeepSeek-R1-0528',
      sequence: '8k/1k',
      precision: 'fp4',
      gpus: ['gb200_dynamo-trt'],
      before: '2025-12-19',
      after: '2026-01-31',
    },
    en: {
      title: 'GB200 NVL72 delivers up to 2x its earlier throughput on DeepSeek R1 FP4',
      summary:
        'With separate prefill and decode and wide expert parallelism, output throughput per GPU rose by up to 2x in about 45 days. The Dynamo TensorRT-LLM image moved from 0.5.1-rc0.pre3 to 0.8.1.post2.',
    },
    zh: {
      title: 'GB200 NVL72 运行 DeepSeek R1 FP4，吞吐最高达到原来的 2 倍',
      summary:
        '在预填充与解码分离并采用宽专家并行的配置下，约 45 天内每张 GPU 的输出吞吐最高达到原来的 2 倍。期间 Dynamo TensorRT-LLM 镜像从 0.5.1-rc0.pre3 升至 0.8.1.post2。',
    },
  },
  {
    id: '2026-02-21-mori-mi355x-dsr1',
    date: '2026-02-21',
    publishedAt: '2026-02-21T00:00:00Z',
    tag: 'results',
    logo: LOGO.sglang,
    href: 'https://x.com/SemiAnalysis_/status/2028953697388994787',
    en: {
      title: 'DeepSeek R1 throughput on MI355X reaches 1.5x its level a month earlier',
      summary:
        'Changes to MoRI and SGLang kernels raised throughput by 50% in 30 days on MI355X with disaggregated prefill and decode.',
    },
    zh: {
      title: 'MI355X 上 DeepSeek R1 的吞吐在 30 天内提升 50%',
      summary:
        '在预填充与解码分离的部署中，MoRI 和 SGLang 算子的优化让 MI355X 的吞吐达到一个月前的 1.5 倍。',
    },
  },
  {
    id: '2026-03-02-dsr1-b200-fp4',
    date: '2026-03-02',
    publishedAt: '2026-03-02T00:00:00Z',
    tag: 'results',
    logo: LOGO.deepseek,
    href: 'https://www.linkedin.com/posts/semianalysis_nvidia-moat-alert-the-performance-of-blackwell-activity-7438343428247257088-b3bv',
    en: {
      title: 'B200 reaches 3.25x its October throughput on DeepSeek R1 FP4',
      summary:
        'At 95 tok/s per user, SGLang output throughput rose from 400 to 1,300 tok/s per GPU in four months.',
    },
    zh: {
      title: 'B200 上 DeepSeek R1 FP4 的吞吐在四个月内达到原来的 3.25 倍',
      summary:
        '单用户生成速度为 95 tok/s 时，SGLang 的单卡输出吞吐在四个月内从 400 tok/s 增至 1,300 tok/s。',
    },
  },
  {
    id: '2026-03-16-gtc-inference-sweep',
    date: '2026-03-16',
    publishedAt: '2026-03-16T00:00:00Z',
    tag: 'results',
    logo: LOGO.semianalysis,
    href: 'https://www.nvidia.com/gtc/keynote/transcript.md',
    en: {
      title: 'Jensen Huang cites SemiAnalysis inference benchmarks at GTC 2026',
      summary:
        'In his keynote, Huang credited Dylan Patel and the SemiAnalysis team for measuring inference performance across a range of operating points.',
    },
    zh: {
      title: '黄仁勋在 GTC 2026 引用 SemiAnalysis 的推理测试结果',
      summary:
        '黄仁勋在主题演讲中肯定了 Dylan Patel 和 SemiAnalysis 团队的工作，称他们在多个运行点上实测了推理性能。',
    },
  },
  {
    id: '2026-03-18-mi355x-b200-dsr1-fp8',
    date: '2026-03-18',
    publishedAt: '2026-03-18T18:57:15Z',
    tag: 'results',
    logo: LOGO.deepseek,
    href: 'https://x.com/SemiAnalysis_/status/2034343392503583021',
    en: {
      title: 'MI355X widens its lead over B200 on DeepSeek R1 FP8',
      summary:
        'With prefill and decode on separate GPUs, MI355X delivered higher throughput and lower cost per million tokens than B200, both with and without MTP.',
    },
    zh: {
      title: 'MI355X 在 DeepSeek R1 FP8 上进一步拉开与 B200 的差距',
      summary:
        '在预填充与解码分离的部署中，无论是否开启 MTP，MI355X 的吞吐都高于 B200，每百万 token 成本也更低。',
    },
  },
  {
    id: '2026-03-23-dashboard-open-source',
    date: '2026-03-23',
    publishedAt: '2026-03-23T00:00:00Z',
    tag: 'feature',
    logo: LOGO.semianalysis,
    href: 'https://github.com/SemiAnalysisAI/InferenceX-app',
    en: {
      title: 'SemiAnalysis open-sources the InferenceX dashboard',
      summary:
        'The dashboard code is now on GitHub. You can run it locally, inspect how the charts use benchmark data and submit changes by pull request.',
    },
    zh: {
      title: 'SemiAnalysis 开源 InferenceX 仪表板',
      summary:
        '仪表板代码已在 GitHub 上公开。可以在本地运行，查看图表如何使用基准测试数据，也可以通过 Pull Request提交修改。',
    },
  },
  {
    id: '2026-01-28-b300-results',
    date: '2026-01-28',
    publishedAt: '2026-01-28T16:27:02Z',
    tag: 'new-accelerator',
    logo: LOGO.nvidia,
    snapshot: {
      model: 'DeepSeek-R1-0528',
      sequence: '8k/1k',
      precision: 'fp4',
      system: 'b300_dynamo-trt',
      date: '2026-01-28',
    },
    en: {
      title: 'NVIDIA B300 results added',
      summary:
        'B300 joins the dashboard with DeepSeek R1 results on Dynamo and TensorRT-LLM, so Blackwell Ultra can be compared directly with B200, GB200 NVL72 and AMD systems on the same workloads.',
    },
    zh: {
      title: '新增 NVIDIA B300 结果',
      summary:
        'B300 已上线仪表板，首批结果为基于 Dynamo 和 TensorRT-LLM 的 DeepSeek R1，可在相同负载下与 B200、GB200 NVL72 及 AMD 系统直接对比 Blackwell Ultra。',
    },
  },
  {
    id: '2026-02-03-gb300-nvl72-results',
    date: '2026-02-03',
    publishedAt: '2026-02-03T17:15:06Z',
    tag: 'new-accelerator',
    logo: LOGO.nvidia,
    snapshot: {
      model: 'DeepSeek-R1-0528',
      sequence: '8k/1k',
      precision: 'fp4',
      system: 'gb300_dynamo-trt',
      date: '2026-02-03',
    },
    en: {
      title: 'GB300 NVL72 added and benchmarked continuously',
      summary:
        'GB300 NVL72 is on the dashboard and is now rerun continuously like every other system. The first results cover DeepSeek R1 with disaggregated serving on Dynamo and TensorRT-LLM, followed by Dynamo and SGLang.',
    },
    zh: {
      title: '新增 GB300 NVL72 并持续测试',
      summary:
        'GB300 NVL72 已上线仪表板，并与其他系统一样持续重跑。首批结果为基于 Dynamo 和 TensorRT-LLM 的 DeepSeek R1 分离式部署，随后加入 Dynamo 和 SGLang。',
    },
  },
  {
    id: '2026-02-16-inferencex-v2-launch',
    date: '2026-02-16',
    publishedAt: '2026-02-16T00:00:00Z',
    tag: 'feature',
    logo: LOGO.semianalysis,
    href: '/blog/inferencex-v2-nvidia-blackwell-vs-amd-vs-hopper',
    en: {
      title: 'InferenceX v2 launches',
      summary:
        'InferenceMAX becomes InferenceX with v2, comparing NVIDIA Blackwell, AMD and Hopper. It adds GB300 NVL72 and benchmarks disaggregated serving and wide expert parallelism for large MoE models on SGLang, vLLM and TensorRT-LLM.',
    },
    zh: {
      title: 'InferenceX v2 发布',
      summary:
        'InferenceMAX 随 v2 更名为 InferenceX，对比 NVIDIA Blackwell、AMD 和 Hopper。新版加入 GB300 NVL72，并在 SGLang、vLLM 和 TensorRT-LLM 上测试大型 MoE 模型的分离式部署和 wide EP（宽专家并行）。',
    },
  },
  {
    id: '2026-02-17-qwen35-day-0',
    date: '2026-02-17',
    publishedAt: '2026-02-17T05:02:16Z',
    tag: 'new-model',
    logo: LOGO.qwen,
    href: '/infx/inference/qwen-3-5',
    en: {
      title: 'Qwen3.5 397B benchmarked from day 0',
      summary:
        'Qwen3.5 397B results landed the day after the model’s release, starting with B200 and MI355X on SGLang, and the model has been benchmarked continuously since.',
    },
    zh: {
      title: 'Qwen3.5 397B 首日即开始测试',
      summary:
        'Qwen3.5 397B 发布次日即有结果上线，首批覆盖基于 SGLang 的 B200 和 MI355X，此后一直持续测试。',
    },
  },
  {
    id: '2026-03-07-kimi-k25-glm5-minimax-m25',
    date: '2026-03-07',
    publishedAt: '2026-03-07T00:00:00Z',
    tag: 'new-model',
    logo: LOGO.semianalysis,
    accelerator: 'mi355x',
    href: '/infx/inference/kimi-k26',
    en: {
      title: 'Kimi K2.5, GLM-5 and MiniMax M2.5 added',
      summary:
        'Three more frontier open models are on the dashboard: Kimi K2.5, GLM-5 and MiniMax M2.5. They share their architectures with Kimi K2.7-Code, GLM-5.1 and MiniMax M2.7.',
    },
    zh: {
      title: '新增 Kimi K2.5、GLM-5 和 MiniMax M2.5',
      summary:
        '仪表板新增三款前沿开源模型：Kimi K2.5、GLM-5 和 MiniMax M2.5。它们分别与 Kimi K2.7-Code、GLM-5.1 和 MiniMax M2.7 架构相同。',
    },
  },
  {
    id: '2026-03-26-mi355x-kimi-k25-vllm',
    date: '2026-03-26',
    publishedAt: '2026-03-26T19:44:32Z',
    tag: 'optimization',
    logo: LOGO.amd,
    compare: {
      model: 'Kimi-K2.5',
      sequence: '8k/1k',
      precision: 'fp4',
      gpus: ['mi355x_vllm'],
      before: '2026-03-01',
      after: '2026-03-26',
    },
    en: {
      title: 'MI355X up to 7.7x faster on Kimi K2.5 in 25 days',
      summary:
        'A vLLM fix that routes Kimi K2.5 attention to AMD’s AITER MLA kernel at TP=8 shipped in vLLM 0.18. On 8K/1K, MI355X peak throughput rose 7.7x and interactivity at matched concurrency went from 6.6 to 78.9 tok/s/user.',
    },
    zh: {
      title: 'MI355X 在 Kimi K2.5 上 25 天内提速最高 7.7 倍',
      summary:
        'vLLM 修复了 TP=8 时 Kimi K2.5 注意力无法调用 AMD AITER MLA kernel 的问题，并随 vLLM 0.18 发布。在 8K/1K 下，MI355X 峰值吞吐提升 7.7 倍，相同并发下的交互性从 6.6 tok/s/user 提升到 78.9 tok/s/user。',
    },
  },
  {
    id: '2026-03-31-dissecting-blackwell',
    date: '2026-03-31',
    publishedAt: '2026-03-31T00:00:00Z',
    tag: 'article',
    logo: LOGO.nvidia,
    href: '/blog/dissecting-nvidia-blackwell-tensor',
    en: {
      title: 'Blackwell microbenchmarks deep dive',
      summary:
        'A deep dive into Blackwell SM100 with microbenchmarks of PTX and SASS instructions, tensor core shapes, memory copies, cluster scheduling and floorsweeping.',
    },
    zh: {
      title: 'Blackwell 微基准测试深度解析',
      summary:
        '深入解析 Blackwell SM100，涵盖 PTX 与 SASS 指令、Tensor Core 形状、内存拷贝、cluster 调度以及 floorsweeping 的微基准测试。',
    },
  },
  {
    id: '2026-01-14-trt-llm-mtp-dsr1-b200-h200',
    date: '2026-01-14',
    publishedAt: '2026-01-14T22:26:21Z',
    tag: 'optimization',
    logo: LOGO.nvidia,
    compare: {
      model: 'DeepSeek-R1-0528',
      sequence: '1k/8k',
      precision: 'fp8',
      gpus: ['b200_trt', 'b200_trt_mtp', 'h200_trt', 'h200_trt_mtp'],
      before: '2025-12-15',
      after: '2026-01-14',
      runs: { before: '20216754736', after: '21012094241' },
    },
    en: {
      title: 'MTP makes DeepSeek R1 up to 7x faster on B200 with TensorRT-LLM',
      summary:
        'Multi-token prediction came to the single-node TensorRT-LLM recipes on the same TensorRT-LLM 1.1 image. On DeepSeek R1 FP8 1K/8K, B200 throughput per GPU rose 5.6x to 7.2x between 48 and 62 tok/s/user, from 214 to 1,547 tok/s/GPU at 48 tok/s/user. H200 rose 4x to 4.8x.',
    },
    zh: {
      title: 'MTP 让 B200 上 TensorRT-LLM 运行 DeepSeek R1 提速最高 7 倍',
      summary:
        '单节点 TensorRT-LLM 方案加入了多 token 预测（MTP），镜像仍为 TensorRT-LLM 1.1。在 DeepSeek R1 FP8 1K/8K 上，B200 在 48 至 62 tok/s/user 区间的每 GPU 吞吐提升 5.6 至 7.2 倍，48 tok/s/user 时从 214 提升到 1,547 tok/s/GPU。H200 提升 4 至 4.8 倍。',
    },
  },
  {
    id: '2026-02-11-atom-mtp-dsr1-mi355x',
    date: '2026-02-11',
    publishedAt: '2026-02-11T00:30:02Z',
    tag: 'optimization',
    logo: LOGO.amd,
    compare: {
      model: 'DeepSeek-R1-0528',
      sequence: '1k/8k',
      precision: 'fp8',
      gpus: ['mi355x_atom', 'mi355x_atom_mtp'],
      before: '2026-01-14',
      after: '2026-02-11',
      runs: { before: '21012127808', after: '21887879373' },
    },
    en: {
      title: 'ATOM with MTP makes DeepSeek R1 up to 4.5x faster on MI355X',
      summary:
        'AMD’s ATOM recipe for DeepSeek R1 added multi-token prediction and moved to ROCm 7.2. On FP8 1K/8K, MI355X throughput per GPU rose 1.9x at 37 tok/s/user, 3.3x at 59 tok/s/user and 4.5x at 75 tok/s/user.',
    },
    zh: {
      title: 'ATOM 加入 MTP，让 MI355X 上的 DeepSeek R1 提速最高 4.5 倍',
      summary:
        'AMD 的 DeepSeek R1 ATOM 方案加入了多 token 预测（MTP），并升级到 ROCm 7.2。在 FP8 1K/8K 上，MI355X 的每 GPU 吞吐在 37 tok/s/user 时提升 1.9 倍，59 tok/s/user 时提升 3.3 倍，75 tok/s/user 时提升 4.5 倍。',
    },
  },
  {
    id: '2026-02-01-vllm-gpt-oss-blackwell',
    date: '2026-02-01',
    publishedAt: '2026-02-01T00:00:00Z',
    tag: 'article',
    logo: LOGO.vllm,
    href: 'https://vllm.ai/blog/2026-02-01-gpt-oss-optimizations',
    en: {
      title:
        'Partner Blog: GPT-OSS Performance Optimizations on NVIDIA Blackwell: Pushing the Pareto Frontier',
      summary:
        'The vLLM team links to ongoing InferenceMAX benchmarks in its analysis of GPT-OSS performance on Blackwell.',
    },
    zh: {
      title: '合作伙伴博客：在 NVIDIA Blackwell 上优化 GPT-OSS 性能，拓展帕累托前沿',
      summary:
        'vLLM 团队分析了 GPT-OSS 在 Blackwell 上的性能，并附上了 InferenceMAX 持续更新的基准测试结果链接。',
    },
  },
  {
    id: '2026-02-20-lmsys-gb300-inferencex',
    date: '2026-02-20',
    publishedAt: '2026-02-20T00:00:00Z',
    tag: 'article',
    logo: LOGO.sglang,
    href: 'https://www.lmsys.org/blog/2026-02-20-gb300-inferencex/',
    en: {
      title: 'Partner Blog: Unlocking 25x Inference Performance with SGLang on NVIDIA GB300 NVL72',
      summary:
        'LMSYS examines the SGLang optimizations behind the performance gap between GB300 and H200 in InferenceX v2.',
    },
    zh: {
      title: '合作伙伴博客：SGLang 在 NVIDIA GB300 NVL72 上的推理性能达到 H200 的 25 倍',
      summary: 'LMSYS 分析了哪些 SGLang 优化让 GB300 在 InferenceX v2 基准测试中领先于 H200。',
    },
  },
];
