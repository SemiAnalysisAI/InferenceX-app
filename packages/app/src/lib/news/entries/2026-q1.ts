import type { NewsEntry } from '../news';

import { LOGO } from './logos';

export const NEWS_2026_Q1: readonly NewsEntry[] = [
  {
    id: '2026-01-28-b300-results',
    date: '2026-01-28',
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
    tag: 'optimization',
    logo: LOGO.nvidia,
    compare: {
      model: 'DeepSeek-R1-0528',
      sequence: '1k/8k',
      precision: 'fp8',
      gpus: ['b200_trt', 'h200_trt'],
      before: '2025-12-15',
      after: '2026-01-14',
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
    tag: 'optimization',
    logo: LOGO.amd,
    compare: {
      model: 'DeepSeek-R1-0528',
      sequence: '1k/8k',
      precision: 'fp8',
      gpus: ['mi355x_atom'],
      before: '2026-01-14',
      after: '2026-02-11',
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
