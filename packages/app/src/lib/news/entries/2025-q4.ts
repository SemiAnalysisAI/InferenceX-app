import type { NewsEntry } from '../news';

import { LOGO } from './logos';

export const NEWS_2025_Q4: readonly NewsEntry[] = [
  {
    id: '2025-10-15-llama-70b-mi355x-vllm',
    date: '2025-10-15',
    publishedAt: '2025-10-15T00:00:00Z',
    tag: 'optimization',
    logo: LOGO.vllm,
    compare: {
      model: 'Llama-3.3-70B-Instruct-FP8',
      sequence: '1k/1k',
      precision: 'fp8',
      gpus: ['mi355x_vllm'],
      before: '2025-10-09',
      after: '2025-10-14',
    },
    en: {
      title: 'Llama 3.3 70B throughput rises 6–10% on MI355X',
      summary:
        'With vLLM running Llama 3.3 70B in FP8, MI355X delivered 6–10% more tokens per second than at the InferenceMAX launch.',
    },
    zh: {
      title: 'MI355X 上 Llama 3.3 70B 的吞吐提升 6%–10%',
      summary:
        '用 vLLM 运行 FP8 版 Llama 3.3 70B 时，MI355X 的吞吐比 InferenceMAX 发布时高出 6%–10%。',
    },
  },
  {
    id: '2025-10-22-gpt-oss-b200-trt',
    date: '2025-10-22',
    publishedAt: '2025-10-22T00:00:00Z',
    tag: 'optimization',
    logo: LOGO.openai,
    compare: {
      model: 'gpt-oss-120b',
      sequence: '8k/1k',
      precision: 'fp4',
      gpus: ['b200_trt'],
      before: '2025-10-09',
      after: '2025-10-21',
    },
    en: {
      title: 'B200 gains 10–20% on gpt-oss 120B with TensorRT-LLM',
      summary:
        'Two weeks after InferenceMAX launched, B200 served gpt-oss 120B in MXFP4 at 10–20% higher throughput than at launch.',
    },
    zh: {
      title: 'B200 用 TensorRT-LLM 运行 gpt-oss 120B，吞吐提升 10%–20%',
      summary:
        'InferenceMAX 发布两周后，B200 运行 MXFP4 版 gpt-oss 120B 的吞吐比发布时高出 10%–20%。',
    },
  },
  {
    id: '2025-10-28-gtc-dc-inferencemax',
    date: '2025-10-28',
    publishedAt: '2025-10-28T19:09:07Z',
    tag: 'results',
    logo: LOGO.semianalysis,
    href: 'https://www.linkedin.com/posts/semianalysis_at-gtc-dc-today-jensen-huang-presented-semianalysiss-activity-7389015377114034177--UxC',
    en: {
      title: 'Jensen Huang presents InferenceMAX results at GTC DC',
      summary:
        'Huang showed how throughput per megawatt changes with per-user token speed on a single H200 node in FP8 and a GB200 NVL72 rack in FP4.',
    },
    zh: {
      title: '黄仁勋在 GTC DC 展示 InferenceMAX 测试结果',
      summary:
        '黄仁勋对比了 H200 单节点（FP8）与 GB200 NVL72 整机柜（FP4）在不同单用户生成速度下的每兆瓦吞吐。',
    },
  },
  {
    id: '2025-11-02-custom-tco',
    date: '2025-11-02',
    publishedAt: '2025-11-03T01:26:06Z',
    tag: 'feature',
    logo: LOGO.semianalysis,
    href: 'https://www.linkedin.com/posts/semianalysis_new-feature-drop-inferencemax-now-supports-activity-7390922187647512576-u4pH',
    en: {
      title: 'InferenceMAX adds custom GPU costs',
      summary:
        'You can enter an hourly cost for each GPU and compare cost per million tokens at the same per-user speed.',
    },
    zh: {
      title: 'InferenceMAX 支持自定义 GPU 成本',
      summary:
        '可为不同型号的 GPU 分别设置每卡每小时成本，比较相同单用户生成速度下的每百万 token 成本。',
    },
  },
  {
    id: '2025-10-09-inferencemax-v1-launch',
    date: '2025-10-09',
    publishedAt: '2025-10-09T00:00:00Z',
    tag: 'feature',
    logo: LOGO.semianalysis,
    href: '/blog/inferencemax-open-source-inference-benchmarking',
    en: {
      title: 'InferenceMAX v1 launches',
      summary:
        'InferenceMAX, now InferenceX, launches as an open-source benchmark that reruns inference workloads continuously as software improves. It covers GB200 NVL72, B200, H200, H100, MI355X, MI325X and MI300X on DeepSeek R1, gpt-oss 120B and Llama 3.3 70B, with perf per dollar, cost per million tokens and tokens per provisioned megawatt.',
    },
    zh: {
      title: 'InferenceMAX v1 发布',
      summary:
        'InferenceMAX（现名 InferenceX）作为开源基准发布，随软件迭代持续重跑推理负载。覆盖 GB200 NVL72、B200、H200、H100、MI355X、MI325X 和 MI300X，测试模型为 DeepSeek R1、gpt-oss 120B 和 Llama 3.3 70B，并提供单位成本性能、每百万 token 成本以及每兆瓦供电的 token 产出。',
    },
  },
  {
    id: '2025-12-31-sglang-0-5-6-b200-dsr1',
    date: '2025-12-31',
    publishedAt: '2025-12-31T15:18:00Z',
    tag: 'optimization',
    logo: LOGO.sglang,
    compare: {
      model: 'DeepSeek-R1-0528',
      sequence: '8k/1k',
      precision: 'fp4',
      gpus: ['b200_sglang'],
      before: '2025-12-15',
      after: '2025-12-31',
    },
    en: {
      title: 'SGLang 0.5.6 speeds up DeepSeek R1 on B200 by up to 1.8x',
      summary:
        'Moving B200 from SGLang 0.5.5 to 0.5.6 raised DeepSeek R1 NVFP4 throughput on 8K/1K from 508 to 907 tok/s/GPU at concurrency 4, on the same 16 GPUs. Piecewise CUDA graphs, a unified event loop and JIT kernels drove the gain.',
    },
    zh: {
      title: 'SGLang 0.5.6 让 B200 上的 DeepSeek R1 提速最高 1.8 倍',
      summary:
        'B200 从 SGLang 0.5.5 升级到 0.5.6 后，在同样 16 张 GPU 上，DeepSeek R1 NVFP4 在 8K/1K、并发 4 时的吞吐从每 GPU 508 tok/s 提升到 907 tok/s。提升来自分段 CUDA graph、统一事件循环和 JIT kernel。',
    },
  },
  {
    id: '2025-10-09-vllm-blackwell-inferencemax',
    date: '2025-10-09',
    publishedAt: '2025-10-09T00:00:00Z',
    tag: 'article',
    logo: LOGO.vllm,
    href: 'https://vllm.ai/blog/2025-10-09-blackwell-inferencemax',
    en: {
      title:
        'Partner Blog: SemiAnalysis InferenceMAX: vLLM and NVIDIA Accelerate Blackwell Inference',
      summary:
        'The vLLM team compares Blackwell and Hopper on GPT-OSS and Llama using InferenceMAX results.',
    },
    zh: {
      title: '合作伙伴博客：SemiAnalysis InferenceMAX：vLLM 与 NVIDIA 携手加速 Blackwell 推理',
      summary:
        'vLLM 团队根据 InferenceMAX 测试结果，对比了 Blackwell 和 Hopper 运行 GPT-OSS 与 Llama 时的推理性能。',
    },
  },
  {
    id: '2025-10-14-lmsys-inference-max',
    date: '2025-10-14',
    publishedAt: '2025-10-14T00:00:00Z',
    tag: 'article',
    logo: LOGO.sglang,
    href: 'https://www.lmsys.org/blog/2025-10-14-sa-inference-max/',
    en: {
      title:
        'Partner Blog: SGLang and NVIDIA Accelerating SemiAnalysis InferenceMAX and GB200 Together',
      summary:
        'LMSYS explains which SGLang optimizations improved GB200 performance in SemiAnalysis’s InferenceMAX v1 benchmark.',
    },
    zh: {
      title:
        '合作伙伴博客：SGLang 与 NVIDIA 携手提升 GB200 在 SemiAnalysis InferenceMAX 基准测试中的性能',
      summary:
        'LMSYS 介绍了哪些 SGLang 优化提升了 GB200 在 SemiAnalysis InferenceMAX v1 基准测试中的性能。',
    },
  },
  {
    id: '2025-12-02-lmsys-modelopt-quantization',
    date: '2025-12-02',
    publishedAt: '2025-12-02T00:00:00Z',
    tag: 'article',
    logo: LOGO.sglang,
    href: 'https://www.lmsys.org/blog/2025-12-02-modelopt-quantization/',
    en: {
      title:
        'Partner Blog: Boost SGLang Inference: Native NVIDIA Model Optimizer Integration for Seamless Quantization and Deployment',
      summary:
        'LMSYS cites InferenceMAX results to illustrate how NVIDIA Model Optimizer quantization affects SGLang inference performance.',
    },
    zh: {
      title: '合作伙伴博客：SGLang 原生集成 NVIDIA Model Optimizer，简化量化和部署并加速推理',
      summary:
        'LMSYS 引用 InferenceMAX 的测试结果，说明使用 NVIDIA Model Optimizer 量化模型对 SGLang 推理性能的影响。',
    },
  },
  {
    id: '2025-12-04-aws-trainium3-deep-dive-article',
    date: '2025-12-04',
    publishedAt: '2025-12-04T00:00:00Z',
    tag: 'article',
    logo: LOGO.amazon,
    href: '/blog/aws-trainium3-deep-dive-a-potential',
    en: {
      title: 'Amazon Trainium3 deep dive',
      summary:
        'A deep dive into Trainium3 silicon and microarchitecture, the NL32x2 and NL72x2 switched rack designs, scale-up and scale-out networking, the native PyTorch and NKI software stack, and the Trainium4 roadmap.',
    },
    zh: {
      title: 'Amazon Trainium3 深度分析',
      summary:
        '深入解析 Trainium3 的芯片与微架构、NL32x2 和 NL72x2 交换式机架设计、scale-up 与 scale-out 网络、原生 PyTorch 与 NKI 软件栈，以及 Trainium4 路线图。',
    },
  },
  {
    id: '2025-12-17-vllm-deepseek-wide-ep',
    date: '2025-12-17',
    publishedAt: '2025-12-17T00:00:00Z',
    tag: 'article',
    logo: LOGO.vllm,
    href: 'https://vllm.ai/blog/2025-12-17-large-scale-serving',
    en: {
      title: 'Partner Blog: vLLM Large Scale Serving: DeepSeek @ 2.2k tok/s/H200 with Wide-EP',
      summary:
        'The article notes that SemiAnalysis includes vLLM in its open-source InferenceMAX benchmarks.',
    },
    zh: {
      title: '合作伙伴博客：vLLM 大规模推理：DeepSeek 借助 Wide-EP 达到 2.2k tok/s/H200',
      summary: '文中提到，SemiAnalysis 的开源基准测试 InferenceMAX 已将 vLLM 纳入测试范围。',
    },
  },
];
