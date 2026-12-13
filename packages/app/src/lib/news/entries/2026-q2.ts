import type { NewsEntry } from '../news';

import { LOGO } from './logos';

export const NEWS_2026_Q2: readonly NewsEntry[] = [
  {
    id: '2026-04-23-gb200-nvl72-kimi-k25-wide-ep',
    date: '2026-04-23',
    tag: 'article',
    logo: LOGO.nvidia,
    href: '/blog/gb200-nvl72-kimi-k2-5-vllm-wide-ep-3x-vs-b200',
    en: {
      title: 'GB200 NVL72 reaches 3.1x the throughput of B200 on Kimi K2.5',
      summary:
        'With wide expert parallelism over the rack’s NVLink fabric, Dynamo and vLLM on GB200 NVL72 peak at 12,587 tok/s/GPU on Kimi K2.5 NVFP4 8K/1K. The best single-node B200 recipe peaks at 4,021 tok/s/GPU.',
    },
    zh: {
      title: 'GB200 NVL72 在 Kimi K2.5 上的吞吐达到 B200 的 3.1 倍',
      summary:
        '借助机架级 NVLink 上的 wide EP（宽专家并行），GB200 NVL72 上的 Dynamo 和 vLLM 在 Kimi K2.5 NVFP4 8K/1K 下峰值达到每 GPU 12,587 tok/s，而 B200 单节点最佳方案的峰值为每 GPU 4,021 tok/s。',
    },
  },
  {
    id: '2026-04-24-dsv4-pro-day-0',
    date: '2026-04-24',
    tag: 'new-model',
    logo: LOGO.deepseek,
    accelerator: 'b200',
    href: '/infx/inference/deepseek-v4',
    en: {
      title: 'DeepSeek V4 Pro benchmarked from day 0',
      summary:
        'DeepSeek V4 Pro 1.6T results landed on release day on B200, B300 and H200, with GB200 NVL72 and MI355X within two days. When the GB300 cluster went down that day, CoreWeave found two spare GB300 development racks so benchmarking could continue.',
    },
    zh: {
      title: 'DeepSeek V4 Pro 首日即开始测试',
      summary:
        'DeepSeek V4 Pro 1.6T 发布当天即有 B200、B300 和 H200 的结果上线，GB200 NVL72 和 MI355X 也在两天内跟上。当天 GB300 集群宕机，CoreWeave 找来两个空闲的 GB300 开发机架，让测试得以继续。',
    },
  },
  {
    id: '2026-05-19-mi355x-qwen35-sglang',
    date: '2026-05-19',
    tag: 'optimization',
    logo: LOGO.amd,
    compare: {
      model: 'Qwen-3.5-397B-A17B',
      sequence: '8k/1k',
      precision: 'fp8',
      gpus: ['mi355x_sglang'],
      before: '2026-02-20',
      after: '2026-05-19',
    },
    en: {
      title: 'MI355X up to 19x faster on Qwen3.5 in three months',
      summary:
        'Three SGLang releases and three AITER MoE kernel landings raised MI355X Qwen3.5 397B FP8 throughput on 8K/1K from 192 to 3,660 tok/s/GPU at 40 tok/s/user, a 19x gain since the first results in February.',
    },
    zh: {
      title: 'MI355X 在 Qwen3.5 上三个月内提速最高 19 倍',
      summary:
        '经过三个 SGLang 版本和三次 AITER MoE kernel 更新，MI355X 上 Qwen3.5 397B FP8 在 8K/1K、40 tok/s/user 时的吞吐从每 GPU 192 tok/s 提升到 3,660 tok/s，较 2 月首批结果提升 19 倍。',
    },
  },
  {
    id: '2026-05-21-mi355x-dsv4-pro-sglang',
    date: '2026-05-21',
    tag: 'optimization',
    logo: LOGO.amd,
    compare: {
      model: 'DeepSeek-V4-Pro',
      sequence: '8k/1k',
      precision: 'fp4,fp8',
      gpus: ['mi355x_sglang'],
      before: '2026-04-25',
      after: '2026-05-21',
    },
    en: {
      title: 'MI355X 110x faster on DeepSeek V4 Pro in 26 days',
      summary:
        'AMD’s SGLang branch for DeepSeek V4 Pro took MI355X from 20.4 tok/s/GPU at 2.4 tok/s/user to 2,256 tok/s/GPU at 9.4 tok/s/user on 8K/1K. More than 30 optimization PRs landed, including a TileLang attention indexer, Triton sparse MLA, fused RoPE and Hadamard, and FP4 weights.',
    },
    zh: {
      title: 'MI355X 在 DeepSeek V4 Pro 上 26 天提速 110 倍',
      summary:
        'AMD 为 DeepSeek V4 Pro 维护的 SGLang 分支，让 MI355X 在 8K/1K 下从 2.4 tok/s/user 时的每 GPU 20.4 tok/s，提升到 9.4 tok/s/user 时的每 GPU 2,256 tok/s。期间合入了 30 多个优化 PR，包括 TileLang 注意力 indexer、Triton 稀疏 MLA、融合的 RoPE 与 Hadamard 变换以及 FP4 权重。',
    },
  },
  {
    id: '2026-05-23-gb200-nvl72-vs-b200-dsr1-disagg',
    date: '2026-05-23',
    tag: 'article',
    logo: LOGO.nvidia,
    href: '/blog/gb200-nvl72-vs-b200-disagg-deepseek-r1-fp4-dynamo-trt',
    en: {
      title: 'GB200 NVL72 up to 4.4x the throughput of B200 on DeepSeek R1',
      summary:
        'With disaggregated Dynamo and TensorRT-LLM on both systems, GB200 NVL72 delivers up to 4.39x the throughput per GPU of B200 on DeepSeek R1 FP4 1K/1K at 125 tok/s/user. Its 72-GPU NVLink domain lets decode run wide EP up to EP32, where B200 stops at EP8.',
    },
    zh: {
      title: 'GB200 NVL72 在 DeepSeek R1 上的吞吐最高达 B200 的 4.4 倍',
      summary:
        '两套系统均采用 Dynamo 和 TensorRT-LLM 分离式部署。在 DeepSeek R1 FP4 1K/1K、125 tok/s/user 下，GB200 NVL72 的每 GPU 吞吐最高达到 B200 的 4.39 倍。72 卡 NVLink 域让 decode 可以把 wide EP 扩展到 EP32，而 B200 最多只能到 EP8。',
    },
  },
  {
    id: '2026-05-25-mi355x-vs-b200-glm5',
    date: '2026-05-25',
    tag: 'article',
    logo: LOGO.amd,
    href: '/blog/mi355x-glm5-fp8-sglang-40-cheaper-than-b200',
    en: {
      title: 'MI355X up to 30% cheaper per token than B200 on GLM-5',
      summary:
        'With new SGLang FP8 recipes, MI355X serves GLM-5 on 8K/1K at a lower cost per million tokens than B200 across much of the curve. With MTP, the largest saving is about 29.6% near 24 tok/s/user.',
    },
    zh: {
      title: 'MI355X 在 GLM-5 上每 token 成本比 B200 低最多 30%',
      summary:
        '借助新的 SGLang FP8 方案，MI355X 在 8K/1K 下服务 GLM-5 的每百万 token 成本在大部分区间低于 B200。开启 MTP 时，最大节省约 29.6%，出现在 24 tok/s/user 附近。',
    },
  },
  {
    id: '2026-05-26-b200-nvfp4-perf-per-dollar',
    date: '2026-05-26',
    tag: 'article',
    logo: LOGO.nvidia,
    href: '/blog/b200-minimax-m2-5-vllm-nvfp4-vs-h100-fp8-perf-per-dollar',
    en: {
      title: 'B200 NVFP4 up to 8.2x the perf per dollar of Hopper',
      summary:
        'Three studies measure what B200 with NVFP4 buys over Hopper at the same interactivity: up to 8.2x the perf per dollar of H100 FP8 on MiniMax M2.5, 3.65x of H200 FP8 on GLM-5, and 2.95x of H200 INT4 on Kimi K2.5.',
    },
    zh: {
      title: 'B200 NVFP4 的单位成本性能最高达 Hopper 的 8.2 倍',
      summary:
        '三项研究对比了相同交互性下 B200 NVFP4 相对 Hopper 的优势：在 MiniMax M2.5 上单位成本性能最高达 H100 FP8 的 8.2 倍，在 GLM-5 上达 H200 FP8 的 3.65 倍，在 Kimi K2.5 上达 H200 INT4 的 2.95 倍。',
    },
  },
  {
    id: '2026-05-27-gb300-vs-gb200-dsv4-pro',
    date: '2026-05-27',
    tag: 'article',
    logo: LOGO.nvidia,
    href: '/blog/gb300-nvl72-vs-gb200-nvl72-dsv4-pro-vllm-fp4',
    en: {
      title: 'GB300 NVL72 up to 2.8x the throughput of GB200 NVL72 on DeepSeek V4 Pro',
      summary:
        'On DeepSeek V4 Pro FP4 8K/1K with disaggregated Dynamo and vLLM, GB300 NVL72 reaches up to 2.83x the throughput per GPU of GB200 NVL72. Its extra HBM fits a wider prefill and decode recipe, lifting mid-curve perf per dollar 2.31x despite a higher cost per GPU.',
    },
    zh: {
      title: 'GB300 NVL72 在 DeepSeek V4 Pro 上的吞吐最高达 GB200 NVL72 的 2.8 倍',
      summary:
        '在 DeepSeek V4 Pro FP4 8K/1K、Dynamo 和 vLLM 分离式部署下，GB300 NVL72 的每 GPU 吞吐最高达到 GB200 NVL72 的 2.83 倍。更大的 HBM 容量可容纳更宽的 prefill 和 decode 配置，尽管每 GPU 成本更高，曲线中段的单位成本性能仍提升 2.31 倍。',
    },
  },
  {
    id: '2026-06-09-dsv4-day-0-to-day-43',
    date: '2026-06-09',
    tag: 'article',
    logo: LOGO.deepseek,
    href: '/blog/deepseekv4-16t-day-0-to-day-43-performance',
    en: {
      title: 'DeepSeek V4 Pro from day 0 to day 43',
      summary:
        'How DeepSeek V4 Pro inference performance changed over its first 43 days on Huawei, GB300 NVL72, MI355X and B200, including a 100x improvement in 26 days, cost per million tokens and a Huawei 950DT trace analysis.',
    },
    zh: {
      title: 'DeepSeek V4 Pro 从第 0 天到第 43 天',
      summary:
        '回顾 DeepSeek V4 Pro 发布后 43 天内在华为、GB300 NVL72、MI355X 和 B200 上的推理性能变化，包括 26 天内 100 倍的提升、每百万 token 成本以及华为 950DT 的 trace 分析。',
    },
  },
  {
    id: '2026-06-12-minimax-m3-day-0',
    date: '2026-06-12',
    tag: 'new-model',
    logo: LOGO.minimax,
    accelerator: 'b300',
    href: '/infx/inference/minimax-m3',
    en: {
      title: 'MiniMax M3 benchmarked from day 0',
      summary:
        'MiniMax M3 results landed on release day on B300, and within two days on B200, H100, H200, MI300X, MI325X and MI355X, all on vLLM FP8 with and without multi-token prediction. The model has been benchmarked continuously since.',
    },
    zh: {
      title: 'MiniMax M3 首日即开始测试',
      summary:
        'MiniMax M3 发布当天即有 B300 的结果上线，两天内又覆盖 B200、H100、H200、MI300X、MI325X 和 MI355X，均基于 vLLM FP8，并分别测试开启和关闭多 token 预测（MTP）的情况。此后一直持续测试。',
    },
  },
  {
    id: '2026-05-17-sglang-0-5-12-dsr1-b300',
    date: '2026-05-17',
    tag: 'optimization',
    logo: LOGO.sglang,
    compare: {
      model: 'DeepSeek-R1-0528',
      sequence: '8k/1k',
      precision: 'fp8',
      gpus: ['b300_sglang'],
      before: '2026-05-13',
      after: '2026-05-17',
    },
    en: {
      title: 'SGLang 0.5.12 makes DeepSeek R1 up to 4.6x faster on B300',
      summary:
        'Moving B300 from SGLang 0.5.11 to 0.5.12 raised DeepSeek R1 FP8 throughput per GPU on 8K/1K by 4.2x to 4.6x across the whole curve, from 8 to 71 tok/s/user. Peak throughput rose from 582 to 2,829 tok/s/GPU. Without MTP the gain is still 3.8x to 4.4x.',
    },
    zh: {
      title: 'SGLang 0.5.12 让 B300 上的 DeepSeek R1 提速最高 4.6 倍',
      summary:
        'B300 从 SGLang 0.5.11 升级到 0.5.12 后，DeepSeek R1 FP8 在 8K/1K 上的每 GPU 吞吐在 8 至 71 tok/s/user 的整条曲线上提升 4.2 至 4.6 倍，峰值从 582 提升到 2,829 tok/s/GPU。不开启 MTP 时也提升了 3.8 至 4.4 倍。',
    },
  },
  {
    id: '2026-05-18-vllm-0-21-kimi-k25-mi325x',
    date: '2026-05-18',
    tag: 'optimization',
    logo: LOGO.vllm,
    compare: {
      model: 'Kimi-K2.5',
      sequence: '1k/1k',
      precision: 'int4',
      gpus: ['mi325x_vllm'],
      before: '2026-03-27',
      after: '2026-05-18',
    },
    en: {
      title: 'vLLM 0.21 makes Kimi K2.5 up to 7.5x faster on MI325X',
      summary:
        'Moving the ROCm vLLM image from 0.18 to 0.21 raised Kimi K2.5 INT4 throughput per GPU on 1K/1K by 5.8x to 7.5x on MI325X, between 15 and 24 tok/s/user. MI300X gained 4.5x to 5.8x from the same upgrade a day earlier.',
    },
    zh: {
      title: 'vLLM 0.21 让 MI325X 上的 Kimi K2.5 提速最高 7.5 倍',
      summary:
        'ROCm vLLM 镜像从 0.18 升级到 0.21 后，MI325X 上 Kimi K2.5 INT4 在 1K/1K、15 至 24 tok/s/user 区间的每 GPU 吞吐提升 5.8 至 7.5 倍。前一天完成同样升级的 MI300X 提升 4.5 至 5.8 倍。',
    },
  },
  {
    id: '2026-05-28-lmsys-mori',
    date: '2026-05-28',
    tag: 'article',
    logo: LOGO.sglang,
    href: 'https://www.lmsys.org/blog/2026-05-28-mori/',
    en: {
      title:
        'Partner Blog: Win on TCO: How AMD Instinct™ MI355X Achieves Cost‑Competitive Distributed Inference Through SGLang with MoRI',
      summary:
        'LMSYS uses InferenceX data to compare the cost of serving DeepSeek-R1 on MI355X with MoRI and on B200 with Dynamo.',
    },
    zh: {
      title:
        '合作伙伴博客：在总拥有成本（TCO）上胜出：AMD Instinct™ MI355X 如何借助 SGLang 和 MoRI 让分布式推理更具成本竞争力',
      summary:
        'LMSYS 根据 InferenceX 数据，对比了两种 DeepSeek-R1 推理方案的成本：MI355X 搭配 MoRI 和 B200 搭配 Dynamo。',
    },
  },
];
