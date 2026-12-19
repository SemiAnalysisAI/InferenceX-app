import type { NewsEntry } from '../news';
import { LOGO } from './logos';

// The first 21 quotes predate the public repository. Red Hat was added
// to the carousel when Michael Goin's existing quote was reattributed.
const earlySupporters: readonly NewsEntry[] = [
  {
    id: '2026-02-07-supporter-first-quotes',
    date: '2026-02-07',
    publishedAt: '2026-02-07T00:00:00Z',
    tag: 'supporter',
    logo: LOGO.semianalysis,
    href: '/quotes',
    en: {
      title: 'InferenceMAX publishes its first 20 supporter quotes',
      summary:
        'The first quotes came from people at OpenAI, AMD, NVIDIA, Microsoft, Together AI, vLLM, the PyTorch Foundation, Oracle, CoreWeave, Nebius, Crusoe, Supermicro, TensorWave and Vultr.',
    },
    zh: {
      title: 'InferenceMAX 发布首批 20 条支持者寄语',
      summary:
        '首批寄语来自 OpenAI、AMD、NVIDIA、Microsoft、Together AI、vLLM、PyTorch Foundation、Oracle、CoreWeave、Nebius、Crusoe、Supermicro、TensorWave 和 Vultr 的成员。',
    },
  },
  {
    id: '2026-03-03-supporter-gpu-mode',
    date: '2026-03-03',
    publishedAt: '2026-03-03T00:00:00Z',
    tag: 'supporter',
    logo: '/logos/gpu-mode.png',
    href: '/quotes#quote-gpu-mode',
    en: {
      title: 'GPU Mode founder Mark Saroufim joins the supporters page',
      summary: 'Saroufim highlights the importance of open source benchmarks for inference.',
    },
    zh: {
      title: '支持者页面新增 GPU Mode 创始人 Mark Saroufim 的寄语',
      summary: 'Saroufim 强调了开源基准测试对推理性能评估的重要性。',
    },
  },
  {
    id: '2026-04-10-supporter-red-hat',
    date: '2026-04-10', // #179
    publishedAt: '2026-04-10T00:00:00Z',
    tag: 'supporter',
    logo: '/logos/redhat.svg',
    href: '/quotes#quote-red-hat',
    en: {
      title: 'Red Hat joins the supporter carousel',
      summary: 'Michael Goin’s quote now lists his roles at Red Hat and as a vLLM core maintainer.',
    },
    zh: {
      title: '支持者轮播栏新增 Red Hat',
      summary: 'Michael Goin 的寄语署名现列出他在 Red Hat 的职务和 vLLM 核心维护者身份。',
    },
  },
];

// Dates are the UTC merge dates of the first PR publishing each quote.
// Keep IDs independent of later edits to the quote or its attribution.
const supporters = [
  {
    date: '2026-03-20', // #38
    publishedAt: '2026-03-20T00:00:00Z',
    slug: 'prime-intellect',
    org: 'Prime Intellect',
    logo: '/logos/prime-intellect.svg',
    contributor: false,
    en: 'Jack Min Ong explains how open benchmarks complement research on post-training.',
    zh: 'Jack Min Ong 谈到，公开的推理基准测试能为后训练研究提供参考。',
  },
  {
    date: '2026-03-20', // #39
    publishedAt: '2026-03-20T00:00:00Z',
    slug: 'firmus',
    org: 'Firmus',
    logo: '/logos/firmus.svg',
    contributor: false,
    en: 'Tim Rosenfield discusses how to measure GPU performance per watt.',
    zh: 'Tim Rosenfield 介绍如何衡量 GPU 的每瓦性能。',
  },
  {
    date: '2026-03-20', // #39
    publishedAt: '2026-03-20T00:00:00Z',
    slug: 'datologyai',
    org: 'DatologyAI',
    logo: '/logos/datologyai.svg',
    contributor: false,
    en: 'Matthew Leavitt shares his experience with InferenceMAX.',
    zh: 'Matthew Leavitt 分享了使用 InferenceMAX 的感受。',
  },
  {
    date: '2026-03-20', // #39
    publishedAt: '2026-03-20T00:00:00Z',
    slug: 'stas-bekman',
    org: 'Stas Bekman',
    logo: LOGO.semianalysis,
    contributor: false,
    en: 'Stas Bekman looks at the gap between theoretical and measured system performance.',
    zh: 'Stas Bekman 谈到系统理论性能与实测性能之间的差距。',
  },
  {
    date: '2026-03-20', // #40
    publishedAt: '2026-03-20T00:00:00Z',
    slug: 'sglang',
    org: 'SGLang',
    logo: LOGO.sglang,
    contributor: true,
    en: 'Mingyi Lu describes how SGLang performance varies across hardware and model configurations.',
    zh: 'Mingyi Lu 介绍了不同硬件和模型配置下 SGLang 的性能差异。',
  },
  {
    date: '2026-03-21', // #43
    publishedAt: '2026-03-21T00:00:00Z',
    slug: 'adaptive-ml',
    org: 'Adaptive ML',
    logo: '/logos/adaptive-ml.svg',
    contributor: false,
    en: 'Julien Launay explains how inference speed affects infrastructure choices for large-scale RL.',
    zh: 'Julien Launay 介绍推理速度如何影响大规模强化学习的基础设施选型。',
  },
  {
    date: '2026-03-21', // #47
    publishedAt: '2026-03-21T00:00:00Z',
    slug: 'baseten',
    org: 'Baseten',
    logo: '/logos/baseten.svg',
    contributor: false,
    en: 'Alex Ker discusses the cost per million tokens when serving open models in production.',
    zh: 'Alex Ker 谈到在生产环境中部署开放模型时的每百万 token 成本。',
  },
  {
    date: '2026-03-21', // #53
    publishedAt: '2026-03-21T00:00:00Z',
    slug: 'verda',
    org: 'Verda',
    logo: '/logos/verda.svg',
    contributor: false,
    en: 'Ruben Bryon explains how teams can compare GPUs on real inference workloads.',
    zh: 'Ruben Bryon 介绍团队如何用实际推理负载比较 GPU 性能。',
  },
  {
    date: '2026-03-21', // #54
    publishedAt: '2026-03-21T00:00:00Z',
    slug: 'weka',
    org: 'WEKA',
    logo: '/logos/weka.svg',
    contributor: true,
    en: 'Val Bercovici discusses keeping benchmarks current as storage and accelerators change.',
    zh: 'Val Bercovici 谈到基准测试如何跟上存储系统和加速器的更新。',
  },
  {
    date: '2026-03-23', // #71
    publishedAt: '2026-03-23T00:00:00Z',
    slug: 'voltage-park',
    org: 'Voltage Park',
    logo: '/logos/voltage-park.svg',
    contributor: false,
    en: 'Saurabh Giri discusses comparing inference performance across GPU stacks.',
    zh: 'Saurabh Giri 介绍如何比较不同 GPU 软硬件组合的推理性能。',
  },
  {
    date: '2026-03-23', // #72
    publishedAt: '2026-03-23T00:00:00Z',
    slug: 'periodic-labs',
    org: 'Periodic Labs',
    logo: '/logos/periodic-labs.png',
    contributor: false,
    en: 'Xander Dunn explains why AI scientists need GPU measurements beyond spec sheets.',
    zh: 'Xander Dunn 解释了为什么开发 AI 科学家需要参考 GPU 实测数据。',
  },
  {
    date: '2026-03-23', // #76
    publishedAt: '2026-03-23T00:00:00Z',
    slug: 'stanford',
    org: 'Stanford',
    logo: '/logos/stanford.svg',
    contributor: false,
    en: 'Simon Guo discusses measuring how inference optimizations interact across hardware and software.',
    zh: 'Simon Guo 介绍如何测量软硬件各层推理优化之间的相互影响。',
  },
  {
    date: '2026-03-24', // #81
    publishedAt: '2026-03-24T00:00:00Z',
    slug: 'core42',
    org: 'Core42',
    logo: '/logos/core42.webp',
    contributor: false,
    en: 'Talal M. Al Kaissi discusses comparing inference costs across vendors and regions.',
    zh: 'Talal M. Al Kaissi 谈到如何跨厂商、跨地区比较推理成本。',
  },
  {
    date: '2026-03-24', // #82
    publishedAt: '2026-03-24T00:00:00Z',
    slug: 'meta-superintelligence-labs',
    org: 'Meta Superintelligence Labs',
    logo: LOGO.meta,
    contributor: false,
    en: 'Joseph Spisak connects the open tooling behind PyTorch with reproducible hardware benchmarks.',
    zh: 'Joseph Spisak 从 PyTorch 的开放工具谈到可复现的硬件基准测试。',
  },
  {
    date: '2026-03-24', // #87
    publishedAt: '2026-03-24T00:00:00Z',
    slug: 'hugging-face',
    org: 'Hugging Face',
    logo: '/logos/huggingface.svg',
    contributor: false,
    en: 'Clement Delangue describes how InferenceX benchmarks models from the Hub across accelerators.',
    zh: 'Clement Delangue 介绍 InferenceX 如何在不同加速器上测试来自 Hugging Face Hub 的模型。',
  },
  {
    date: '2026-03-24', // #90
    publishedAt: '2026-03-24T00:00:00Z',
    slug: 'uc-berkeley',
    org: 'UC Berkeley',
    logo: '/logos/sky-berkeley.webp',
    contributor: false,
    en: 'Cao Shiyi discusses testing inference engines on real workloads across hardware platforms.',
    zh: 'Cao Shiyi 谈到如何用实际负载在不同硬件平台上测试推理引擎。',
  },
  {
    date: '2026-03-26', // #110
    publishedAt: '2026-03-26T00:00:00Z',
    slug: 'lambda',
    org: 'Lambda',
    logo: '/logos/lambda.svg',
    contributor: false,
    en: 'Stephen Balaban explains why GPU users need reproducible throughput measurements.',
    zh: 'Stephen Balaban 解释了为什么 GPU 用户需要可复现的吞吐量测试。',
  },
  {
    date: '2026-03-30', // #127
    publishedAt: '2026-03-30T00:00:00Z',
    slug: 'uc-san-diego',
    org: 'UC San Diego',
    logo: '/logos/uc-san-diego.svg',
    contributor: false,
    en: 'Hao Zhang discusses benchmarking disaggregated prefill and decode after DistServe.',
    zh: 'Hao Zhang 从 DistServe 谈到如何测试预填充与解码分离的推理架构。',
  },
  {
    date: '2026-04-21', // #217
    publishedAt: '2026-04-21T00:00:00Z',
    slug: 'gmi-cloud',
    org: 'GMI Cloud',
    logo: '/logos/gmi-cloud.svg',
    contributor: false,
    en: 'Alex Yeh discusses what continuous measurements reveal about production inference.',
    zh: 'Alex Yeh 介绍如何通过持续测量了解生产环境中的推理表现。',
  },
  {
    date: '2026-06-04', // #417
    publishedAt: '2026-06-04T00:00:00Z',
    slug: 'embeddedllm',
    org: 'EmbeddedLLM',
    logo: '/logos/embeddedllm.webp',
    contributor: false,
    en: 'Pin Siang Tan explains how scheduling and kernels affect production inference performance.',
    zh: 'Pin Siang Tan 介绍调度策略和 kernel 如何影响生产环境中的推理性能。',
  },
  {
    date: '2026-06-26', // #501
    publishedAt: '2026-06-26T00:00:00Z',
    slug: 'minimax',
    org: 'MiniMax',
    logo: LOGO.minimax,
    contributor: false,
    en: 'Ryan Lee discusses MiniMax M3 deployment efficiency and day-one vLLM support.',
    zh: 'Ryan Lee 谈到 MiniMax M3 的部署效率以及 vLLM 在模型发布首日提供的支持。',
  },
  {
    date: '2026-06-29', // #508
    publishedAt: '2026-06-29T00:00:00Z',
    slug: 'moonshot-ai',
    org: 'Moonshot AI',
    logo: '/logos/moonshot-ai.svg',
    contributor: false,
    en: 'Moonshot AI discusses tracking inference performance as the Kimi K2 series evolves.',
    zh: 'Moonshot AI 介绍如何跟踪 Kimi K2 系列迭代过程中的推理性能变化。',
  },
  {
    date: '2026-06-30', // #511
    publishedAt: '2026-06-30T00:00:00Z',
    slug: 'alibaba-qwen',
    org: 'Alibaba Qwen',
    logo: LOGO.qwen,
    contributor: false,
    en: 'The Qwen team explains why inference efficiency matters for large-scale deployment.',
    zh: 'Qwen 团队解释了推理效率为何影响模型的大规模部署。',
  },
  {
    date: '2026-07-07', // #536
    publishedAt: '2026-07-07T00:00:00Z',
    slug: 'tensormesh',
    org: 'Tensormesh',
    logo: '/logos/tensormesh.svg',
    contributor: true,
    en: 'Kuntai Du discusses the latency and GPU cost of recomputing prefixes in agent workflows.',
    zh: 'Kuntai Du 谈到智能体工作流中重复计算前缀带来的延迟和 GPU 成本。',
  },
  {
    date: '2026-07-07', // #536
    publishedAt: '2026-07-07T00:00:00Z',
    slug: 'lmcache',
    org: 'LMCache',
    logo: '/logos/lmcache.webp',
    contributor: true,
    en: 'Yihua Cheng explains why the serving system should manage the KV cache across requests.',
    zh: 'Yihua Cheng 解释了为何应由推理服务系统跨请求管理 KV 缓存。',
  },
  {
    date: '2026-07-19', // #592
    publishedAt: '2026-07-19T00:00:00Z',
    slug: 'zhipu-glm',
    org: 'Zhipu GLM',
    logo: LOGO.zai,
    contributor: false,
    en: 'The GLM team discusses measuring GLM-5.2 across accelerators for coding agents.',
    zh: 'GLM 团队介绍如何在不同加速器上测试 GLM-5.2 在编程智能体中的表现。',
  },
  {
    date: '2026-07-30', // #652
    publishedAt: '2026-07-30T00:00:00Z',
    slug: 'sambanova',
    org: 'SambaNova',
    logo: '/logos/sambanova.webp',
    contributor: false,
    en: 'Rodrigo Liang discusses balancing interactive response speed with throughput per chip.',
    zh: 'Rodrigo Liang 介绍如何在交互响应速度和单芯片吞吐量之间取舍。',
  },
  {
    date: '2026-08-12', // #724
    publishedAt: '2026-08-12T00:00:00Z',
    slug: 'tilert',
    org: 'TileRT',
    logo: LOGO.tilert,
    contributor: true,
    en: 'The TileRT team describes testing a persistent Engine Kernel on a single B200 node.',
    zh: 'TileRT 团队介绍了在单个 B200 节点上测试常驻式 Engine Kernel 的过程。',
  },
  {
    date: '2026-08-14', // #737
    publishedAt: '2026-08-14T00:00:00Z',
    slug: 'mooncake',
    org: 'Mooncake',
    logo: '/logos/kvcache-ai.svg',
    contributor: true,
    en: 'The Mooncake team discusses KV cache management in disaggregated inference.',
    zh: 'Mooncake 团队介绍如何在分离式推理架构中管理 KV 缓存。',
  },
  {
    date: '2026-09-22', // #1204
    publishedAt: '2026-09-22T00:00:00Z',
    slug: 'anyscale',
    org: 'Anyscale',
    logo: '/logos/anyscale.svg',
    contributor: true,
    en: 'Seiji Eicher explains how published engine configurations help evaluate Ray Serve LLM.',
    zh: 'Seiji Eicher 介绍如何借助公开的引擎配置评估 Ray Serve LLM 的性能。',
  },
  {
    date: '2026-11-03', // #1624
    publishedAt: '2026-11-03T00:00:00Z',
    slug: 'google',
    org: 'Google',
    logo: LOGO.google,
    contributor: true,
    en: 'Bill Jia discusses measuring TPU performance on multi-turn workloads with prefix cache reuse.',
    zh: 'Bill Jia 介绍如何在复用前缀缓存的多轮负载下测量 TPU 性能。',
  },
  {
    date: '2026-11-03', // #1634
    publishedAt: '2026-11-03T00:00:00Z',
    slug: 'morph',
    org: 'Morph',
    logo: '/logos/morph.svg',
    contributor: false,
    en: 'Nicholas Khami explains how serving choices affect margins for providers that own their hardware.',
    zh: 'Nicholas Khami 介绍推理部署方案如何影响自有硬件服务商的利润率。',
  },
  {
    date: '2026-11-03', // #1636
    publishedAt: '2026-11-03T00:00:00Z',
    slug: 'doubleword',
    org: 'Doubleword',
    logo: '/logos/doubleword.png',
    contributor: false,
    en: 'Meryem Arik discusses using throughput and latency curves to estimate the cost of long-running agents.',
    zh: 'Meryem Arik 介绍如何利用吞吐量与延迟曲线估算长时间运行智能体的成本。',
  },
  {
    date: '2026-11-05', // #1670
    publishedAt: '2026-11-05T00:00:00Z',
    slug: 'fireworks-ai',
    org: 'Fireworks AI',
    logo: '/logos/fireworks-purple.svg',
    contributor: false,
    en: 'Dmytro Dzhulgakov discusses the cost of trading throughput for lower latency across clouds.',
    zh: 'Dmytro Dzhulgakov 谈到跨云部署中以吞吐量换取低延迟的成本。',
  },
  {
    date: '2026-11-06', // #1695
    publishedAt: '2026-11-06T00:00:00Z',
    slug: 'wafer',
    org: 'Wafer',
    logo: '/logos/wafer.svg',
    contributor: false,
    en: 'Emilio Andere describes tuning serving configurations for AMD Instinct and NVIDIA GPUs after deployment.',
    zh: 'Emilio Andere 介绍部署后如何持续调整 AMD Instinct 和 NVIDIA GPU 的推理服务配置。',
  },
  {
    date: '2026-11-25', // #1864
    publishedAt: '2026-11-25T00:00:00Z',
    slug: 'amazon',
    org: 'Amazon',
    logo: LOGO.amazon,
    contributor: true,
    en: 'Nafea Bshara discusses comparing Trainium with other accelerators by tokens per dollar.',
    zh: 'Nafea Bshara 介绍如何按每美元可生成的 token 数比较 Trainium 和其他加速器。',
  },
  {
    date: '2026-12-07', // #1973
    publishedAt: '2026-12-07T00:00:00Z',
    slug: 'tokenspeed',
    org: 'TokenSpeed',
    logo: '/logos/tokenspeed.svg',
    contributor: true,
    en: 'Yineng Zhang discusses public TokenSpeed benchmarks on NVIDIA and AMD hardware.',
    zh: 'Yineng Zhang 谈到 TokenSpeed 在 NVIDIA 和 AMD 硬件上的公开基准测试。',
  },
  {
    date: '2026-12-17', // #2213
    publishedAt: '2026-12-17T00:55:40Z',
    slug: 'perplexity',
    org: 'Perplexity',
    logo: '/logos/perplexity-mark.svg',
    contributor: false,
    en: 'Denis Yarats describes how Perplexity Teammate agents run most of the InferenceX engineering workflow.',
    zh: 'Denis Yarats 介绍 Perplexity Teammate 智能体如何承担 InferenceX 的大部分工程工作流。',
  },
];

const quoteAnnouncements: readonly NewsEntry[] = supporters.map(
  ({ date, publishedAt, slug, org, logo, contributor, en, zh }) => ({
    id: `${date}-supporter-${slug}`,
    date,
    publishedAt,
    tag: 'supporter',
    logo,
    href: `/quotes#quote-${slug}`,
    en: {
      title: `${org} Joins InferenceX as an Supporter${contributor ? ' & Contributor' : ''}`,
      summary: en,
    },
    zh: {
      title: `${org} 成为 InferenceX 支持者${contributor ? '和贡献者' : ''}`,
      summary: zh,
    },
  }),
);

export const NEWS_SUPPORTERS: readonly NewsEntry[] = [...earlySupporters, ...quoteAnnouncements];
