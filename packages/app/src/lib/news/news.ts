import { SITE_URL } from '@semianalysisai/inferencex-constants';

import { blogDescription, type BlogPostMeta, getAllPosts } from '@/lib/blog/blog';
import { type Locale, localePath } from '@/lib/i18n/i18n';

export interface NewsCopy {
  title: string;
  summary: string;
}

export type NewsKind = 'article' | 'x-post';

export interface NewsEntry {
  /** Stable anchor and notification key. Never rename one after it ships. */
  id: string;
  date: string;
  kind: NewsKind;
  /** Site path (`/infx/...`) or absolute URL the entry points to. */
  href?: string;
  en: NewsCopy;
  zh: NewsCopy;
}

function xPost(id: string, date: string, en: NewsCopy, zh: NewsCopy): NewsEntry {
  return {
    id: `x-${id}`,
    date,
    kind: 'x-post',
    href: `https://x.com/SemiAnalysis_/status/${id}`,
    en,
    zh,
  };
}

const NEWS_ENTRIES: readonly NewsEntry[] = [
  xPost(
    '2053520440589451720',
    '2026-05-10',
    {
      title: 'AMD ROCm speeds up DeepSeek V4 by over 75x in 14 days',
      summary:
        'Fused mHC operations and RoPE Hadamard transforms, plus TileLang and Triton kernels for the attention indexer and KV cache compressor, drove the gains since launch.',
    },
    {
      title: 'AMD ROCm 在 14 天内将 DeepSeek V4 性能提升 75 倍以上',
      summary:
        '融合 mHC 操作和 RoPE Hadamard 变换，并用 TileLang 与 Triton 重写 attention indexer 和 KV cache 压缩 kernel，带来了自发布以来的性能提升。',
    },
  ),
  xPost(
    '2091208991271420076',
    '2026-08-22',
    {
      title: 'Measuring inference in tok/s per provisioned megawatt',
      summary:
        'A B300 serving DeepSeek V4 at one concurrent user generates roughly 7,400 output tok/s for each megawatt of all-in provisioned power.',
    },
    {
      title: '用每兆瓦配置功率的 tok/s 衡量推理效率',
      summary:
        '在单并发用户下运行 DeepSeek V4 时，B300 每兆瓦全口径配置功率约可生成 7,400 个输出 tok/s。',
    },
  ),
  xPost(
    '2109841575547211955',
    '2026-10-13',
    {
      title: 'AMD lands megakernel decode in upstream vLLM ahead of NVIDIA',
      summary:
        'Megakernels cut kernel launches by about 10x for high-interactivity decoding, and this is one of the first major vLLM features available on ROCm before CUDA.',
    },
    {
      title: 'AMD 先于 NVIDIA 在上游 vLLM 中支持 megakernel decode',
      summary:
        'Megakernel 可将高交互场景下的 kernel 启动次数减少约 10 倍。这是首批先在 ROCm 而非 CUDA 上可用的 vLLM 重要特性之一。',
    },
  ),
  xPost(
    '2110496505031192895',
    '2026-10-14',
    {
      title: 'GB300 NVL72 reaches 7.2x better perf per TCO with wide EP',
      summary:
        'vLLM, Inferact and NVIDIA co-designed a wide expert parallelism optimization that takes full advantage of the NVL72 backplane.',
    },
    {
      title: 'GB300 NVL72 借助 wide EP 实现 7.2 倍单位 TCO 性能',
      summary:
        'vLLM、Inferact 与 NVIDIA 联合设计了 wide EP（专家并行）优化，充分利用 NVL72 背板互连。',
    },
  ),
  xPost(
    '2110560412907262343',
    '2026-10-15',
    {
      title: 'Google submits its first TPUv7 FP8 vLLM results',
      summary:
        'The first TPUv7 submission to the agentic inference benchmark shows 1.67x better perf per dollar than GB300 NVL72 FP4.',
    },
    {
      title: 'Google 提交首批 TPUv7 FP8 vLLM 结果',
      summary: 'TPUv7 首次提交智能体推理基准测试结果，单位成本性能比 GB300 NVL72 FP4 高 1.67 倍。',
    },
  ),
  xPost(
    '2111627094878790023',
    '2026-10-18',
    {
      title: 'NVIDIA hits 423 tok/s/user on Kimi K3 with a vLLM megakernel',
      summary:
        'A 12,000-line Cute DSL decode megakernel makes the 2.8T parameter model 1.68x faster on the same hardware.',
    },
    {
      title: 'NVIDIA 借助 vLLM megakernel 在 Kimi K3 上达到 423 tok/s/user',
      summary:
        '一个 12,000 行的 Cute DSL decode megakernel 让这款 2.8T 参数模型在相同硬件上提速 1.68 倍。',
    },
  ),
  xPost(
    '2111938013852762351',
    '2026-10-18',
    {
      title: 'Inferact and Google submit the first TPUv7 Kimi K3 results',
      summary:
        'The preliminary submission, built end to end on the TorchTPU vLLM stack, already shows strong perf per TCO against GB200 NVL72, B300 and MI355X at ultra-high interactivity.',
    },
    {
      title: 'Inferact 与 Google 提交首批 TPUv7 Kimi K3 结果',
      summary:
        '这份初步提交完全基于 TorchTPU vLLM 技术栈完成，在超高交互场景下的单位 TCO 性能已优于 GB200 NVL72、B300 和 MI355X。',
    },
  ),
  xPost(
    '2112258243372146742',
    '2026-10-19',
    {
      title: 'First GB300 FP4 counter-submission still trails TPUv7 on perf per dollar',
      summary:
        "NVIDIA's response to the TPUv7 FP8 results remains 1.64x behind across most of the end-to-end latency Pareto frontier.",
    },
    {
      title: '首个 GB300 FP4 反击提交在单位成本性能上仍落后于 TPUv7',
      summary:
        'NVIDIA 针对 TPUv7 FP8 结果的回应提交，在端到端延迟 Pareto 前沿的大部分区间仍落后 1.64 倍。',
    },
  ),
  xPost(
    '2112379877621919877',
    '2026-10-20',
    {
      title: 'Vera Rubin NVL72 is up to 7.3x better perf per dollar than GB300 NVL72',
      summary: 'The gap shows up on agentic inference workloads with 1 million token context.',
    },
    {
      title: 'Vera Rubin NVL72 的单位成本性能最高可达 GB300 NVL72 的 7.3 倍',
      summary: '这一差距出现在 100 万 token 上下文的智能体推理工作负载上。',
    },
  ),
  xPost(
    '2116606900271788210',
    '2026-10-31',
    {
      title: 'MI355X reaches up to 2x the perf per dollar of B200 on Kimi K3',
      summary:
        'Tuned AITER kernels, MonoKernel decode and 2304 GB of HBM per server keep agentic inference off the slower scale-out network.',
    },
    {
      title: 'MI355X 在 Kimi K3 上的单位成本性能最高可达 B200 的 2 倍',
      summary:
        '经过调优的 AITER kernel、MonoKernel decode 以及每台服务器 2304 GB 的 HBM，让智能体推理无需跨越较慢的 scale-out 网络。',
    },
  ),
  xPost(
    '2118049538157969917',
    '2026-11-04',
    {
      title: 'Together Compiler result validated on InferenceX and AgentX',
      summary:
        'TKCC keeps improving performance automatically while preserving accuracy, and one of its results is now validated on the benchmark.',
    },
    {
      title: 'Together Compiler 的结果已在 InferenceX 与 AgentX 上完成验证',
      summary: 'TKCC 能在保证精度的前提下持续自动提升性能，其中一项结果已在本基准测试上得到验证。',
    },
  ),
  xPost(
    '2125658708357128703',
    '2026-11-25',
    {
      title: 'Amazon submits its first Trainium3 UltraServer results',
      summary:
        'Using a wide EP approach, Trainium3 shows 2.28x better perf per dollar than GB300 NVL72, B300 and MI355X on agentic inference.',
    },
    {
      title: 'Amazon 提交首批 Trainium3 UltraServer 结果',
      summary:
        '借助 wide EP 方案，Trainium3 在智能体推理上的单位成本性能比 GB300 NVL72、B300 和 MI355X 高 2.28 倍。',
    },
  ),
  xPost(
    '2127813287974781205',
    '2026-12-01',
    {
      title: 'Trainium3 InferenceX results presented at AWS re:Invent',
      summary: 'AWS showed the new Trainium3 benchmark results on stage at re:Invent.',
    },
    {
      title: 'Trainium3 的 InferenceX 结果亮相 AWS re:Invent',
      summary: 'AWS 在 re:Invent 上展示了 Trainium3 的最新基准测试结果。',
    },
  ),
  xPost(
    '2129411529778798984',
    '2026-12-06',
    {
      title: 'vLLM speeds up DeepSeek V4.1 Flash on GB300 NVL72 by 1.7x in six weeks',
      summary:
        'Inferact and the NVIDIA CentML team improved agentic long-context inference performance by more than 1.7x.',
    },
    {
      title: 'vLLM 在六周内将 GB300 NVL72 上的 DeepSeek V4.1 Flash 提速 1.7 倍',
      summary: 'Inferact 与 NVIDIA CentML 团队将智能体长上下文推理性能提升了 1.7 倍以上。',
    },
  ),
  xPost(
    '2129657234112090589',
    '2026-12-06',
    {
      title: 'TPUv7 delivers 2.3x the perf per dollar of GB200 NVL72 on Kimi K3.1 Pro',
      summary:
        'The submission uses vLLM-TorchTPU, TPU-Sync KV cache offload, PD disaggregation and wide EP over ICI, and is competitive with GB300 NVL72.',
    },
    {
      title: 'TPUv7 在 Kimi K3.1 Pro 上的单位成本性能达到 GB200 NVL72 的 2.3 倍',
      summary:
        '该提交采用 vLLM-TorchTPU、基于 TPU-Sync 的 KV cache offload、PD 分离和基于 ICI 的 wide EP，性能可与 GB300 NVL72 相当。',
    },
  ),
];

/** One entry per published article, with the Chinese copy taken from its translation. */
export function articleNewsEntries(
  posts: readonly BlogPostMeta[],
  zhPosts: readonly BlogPostMeta[],
): NewsEntry[] {
  const zhBySlug = new Map(zhPosts.map((post) => [post.slug, post]));
  return posts.map((post) => {
    const zh = zhBySlug.get(post.slug) ?? post;
    return {
      id: `article-${post.slug}`,
      date: post.date,
      kind: 'article',
      href: `/blog/${post.slug}`,
      en: { title: post.title, summary: blogDescription(post) },
      zh: { title: zh.title, summary: blogDescription(zh) },
    };
  });
}

export function getAllNews(
  entries: readonly NewsEntry[] = [
    ...NEWS_ENTRIES,
    ...articleNewsEntries(getAllPosts('en'), getAllPosts('zh')),
  ],
): NewsEntry[] {
  return entries.toSorted((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
}

export function newsAnchorUrl(id: string, locale: Locale = 'en'): string {
  return `${SITE_URL}${localePath('/news', locale)}#${id}`;
}

/** Where a feed item or Slack message sends the reader: the entry's target, else its anchor. */
export function newsEntryUrl(entry: NewsEntry): string {
  if (!entry.href) return newsAnchorUrl(entry.id);
  return entry.href.startsWith('/') ? `${SITE_URL}${entry.href}` : entry.href;
}
