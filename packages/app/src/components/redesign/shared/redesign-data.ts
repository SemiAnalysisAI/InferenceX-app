import { GITHUB_OWNER, GITHUB_REPO } from '@semianalysisai/inferencex-constants';

import { LANDING_HARDWARE_RESULTS } from '@/components/compare/agentx-compare-hero';
import { NEWS_ABOUT_ENDORSERS, NEWS_ABOUT_FACTS } from '@/components/news/news-about';
import { QUOTES, type Quote } from '@/components/quotes/quotes-data';
import { localePath, type Locale } from '@/lib/i18n/i18n';
import { getAllNews, newsEntryHref, type NewsEntry } from '@/lib/news/news';
import {
  AGENTX_ROUTE,
  DEFAULT_INFERENCE_MODEL_SLUG,
  getDashboardRoute,
} from '@/lib/routing/dashboard-routes';

export const REPO_URL = `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}`;
export const WEEKLY_DATAPOINTS = 1000;

export const REDESIGN_FACTS = {
  chips: NEWS_ABOUT_FACTS.chips,
  models: NEWS_ABOUT_FACTS.models,
  weeklyDatapoints: WEEKLY_DATAPOINTS,
} as const;

export const REDESIGN_ENDORSERS = NEWS_ABOUT_ENDORSERS;
export const REDESIGN_HARDWARE_RESULTS = LANDING_HARDWARE_RESULTS;

export const VENDOR_LOGO_SRC: Record<string, string> = {
  OpenAI: '/logos/openai.svg',
  Huawei: '/logos/huawei-color.svg',
  Amazon: '/logos/amazon.svg',
  Google: '/logos/google-color.svg',
  NVIDIA: '/logos/nvidia-color.svg',
  AMD: '/logos/amd-mark.svg',
};

export interface PlatformSuite {
  id: string;
  href: string;
  image: string;
  tag: { en: string; zh: string };
  title: { en: string; zh: string };
  description: { en: string; zh: string };
}

export const PLATFORM_SUITES: readonly PlatformSuite[] = [
  {
    id: 'inference',
    href: `${getDashboardRoute('inference').path}/${DEFAULT_INFERENCE_MODEL_SLUG}`,
    image: '/brand/social/inference.jpg',
    tag: { en: 'Speed Curves', zh: '速度曲线' },
    title: { en: 'Inference Performance', zh: '推理性能' },
    description: {
      en: 'Compare throughput per chip, interactivity, and cost across NVIDIA, AMD, Google TPU, Amazon Trainium, and more.',
      zh: '对比 NVIDIA、AMD、Google TPU、Amazon Trainium 等平台在吞吐量、交互延迟与成本上的表现。',
    },
  },
  {
    id: 'agentx',
    href: AGENTX_ROUTE.path,
    image: '/brand/social/agentx.jpg',
    tag: { en: 'Multi-Turn Traces', zh: '多轮智能体轨迹' },
    title: { en: 'AgentX Workloads', zh: 'AgentX 工作负载' },
    description: {
      en: 'Long-context, multi-turn agentic coding benchmarks measuring context growth and prefix-cache reuse.',
      zh: '面向长上下文、多轮智能体编程负载的基准测试，衡量上下文增长与前缀缓存复用。',
    },
  },
  {
    id: 'ubenchx',
    href: '/ubx/mem-bw',
    image: '/brand/social/ubenchx.jpg',
    tag: { en: 'Microarchitecture', zh: '微架构剖析' },
    title: { en: 'UBenchX', zh: 'UBenchX' },
    description: {
      en: 'Cycle-level core, memory bandwidth, and interconnect microbenchmarks across AI accelerators.',
      zh: '面向 AI 加速器的周期级计算核心、内存带宽与互联微基准测试。',
    },
  },
  {
    id: 'powerx',
    href: getDashboardRoute('powerx').path,
    image: '/brand/social/powerx.jpg',
    tag: { en: 'Measured Power', zh: '实测功耗' },
    title: { en: 'PowerX', zh: 'PowerX' },
    description: {
      en: 'Hardware-level power telemetry and tokens-per-megawatt normalization across real inference sweeps.',
      zh: '真实推理扫描下的硬件级功耗遥测与每兆瓦 token 效率归一化。',
    },
  },
  {
    id: 'economics',
    href: getDashboardRoute('profit-estimator').path,
    image: '/brand/social/economics.jpg',
    tag: { en: 'Unit Economics', zh: '单位经济性' },
    title: { en: 'Token Revenue Calculator', zh: 'Token 收入计算器' },
    description: {
      en: 'Normalize accelerator throughput by total cost of ownership, power, and target token pricing.',
      zh: '结合总拥有成本（TCO）、功耗与目标定价对加速器吞吐进行收益核算。',
    },
  },
  {
    id: 'hardware',
    href: '/hardware',
    image: '/brand/social/hardware.jpg',
    tag: { en: 'System Catalog', zh: '硬件目录' },
    title: { en: 'Hardware Results', zh: '硬件结果' },
    description: {
      en: 'Browse verified system results, specs, and head-to-head comparisons across every tested SKU.',
      zh: '按加速器型号浏览经验证的系统实测结果、规格与横向对比。',
    },
  },
] as const;

export function getFeaturedQuotes(count = 3): readonly Quote[] {
  const preferredOrgs = ['OpenAI', 'Google', 'Perplexity', 'MiniMax'];
  const picked: Quote[] = [];
  for (const org of preferredOrgs) {
    const match = QUOTES.find((quote) => quote.org === org);
    if (match) picked.push(match);
    if (picked.length >= count) break;
  }
  return picked;
}

export function getRecentNews(count = 5): readonly NewsEntry[] {
  return getAllNews().slice(0, count);
}

export function formatFactNumber(value: number, locale: Locale): string {
  return value.toLocaleString(locale === 'zh' ? 'zh-CN' : 'en-US');
}

export function resolveNewsHref(entry: NewsEntry, locale: Locale): string {
  const raw = newsEntryHref(entry);
  if (!raw) return localePath(`/news/${entry.id}`, locale);
  if (raw.startsWith('/')) return localePath(raw, locale);
  return raw;
}

export const REDESIGN_COPY = {
  en: {
    eyebrow: 'Open-Source Accelerator Benchmarking',
    headline: 'The Industry Standard for Accelerator System Benchmarking',
    subhead:
      'InferenceX is the open standard for accelerator system benchmarking universally endorsed by major buyers & renters of compute globally. Compare accelerator systems across the full speed curve, normalized by power and total cost of ownership (TCO).',
    chipsLabel: 'Accelerators tested',
    modelsLabel: 'Models benchmarked',
    weeklyLabel: 'New data points / week',
    endorsedLine:
      'Endorsed by compute capacity planning teams at OpenAI, Microsoft, Oracle, Meta, Amazon and more.',
    openDashboard: 'Open Dashboard',
    revenueCalculator: 'Token Revenue Calculator',
    methodology: 'AgentX Methodology',
    githubRepo: 'GitHub',
    featuredHardware: 'Latest Accelerator Results',
    featuredHardwareDesc:
      'Verified long-context, multi-turn inference and microarchitecture profiles across frontier systems.',
    platformSuites: 'Benchmark Suites',
    platformSuitesDesc:
      'Full-stack measurement from cycle-level kernels and measured power to multi-turn agentic serving economics.',
    latestNews: 'Latest News & Releases',
    allNews: 'All news',
    viewResults: 'View results',
    readMore: 'Details',
    newBadge: 'New',
    endorsementsHeading: 'Trusted by AI Infrastructure Leaders',
    allQuotes: 'All endorsements',
    aboutLink: 'Methodology & FAQ',
    quickLinks: 'Quick Launch',
    statusTag: 'CONTINUOUS OPEN BENCHMARK',
  },
  zh: {
    eyebrow: '开源加速器系统基准测试',
    headline: '加速器系统基准测试的行业标准',
    subhead:
      'InferenceX 是加速器系统基准测试的开放标准，获得全球主要算力买家与租用方的广泛认可。我们在完整的速度曲线上比较加速器系统，并按功耗与总拥有成本（TCO）进行归一化。',
    chipsLabel: '款已测加速器',
    modelsLabel: '个已测模型',
    weeklyLabel: '每周新增数据点',
    endorsedLine: '获得 OpenAI、Microsoft、Oracle、Meta、Amazon 等公司算力容量规划团队的认可。',
    openDashboard: '打开仪表板',
    revenueCalculator: 'Token 收入计算器',
    methodology: 'AgentX 测试方法',
    githubRepo: 'GitHub',
    featuredHardware: '最新硬件实测结果',
    featuredHardwareDesc: '覆盖前沿加速器系统的长上下文多轮推理与微架构剖析结果。',
    platformSuites: '基准测试套件',
    platformSuitesDesc: '从周期级内核与实测功耗到多轮智能体推理经济性的全栈测量。',
    latestNews: '最新动态与发布',
    allNews: '全部动态',
    viewResults: '查看结果',
    readMore: '详情',
    newBadge: '新',
    endorsementsHeading: '获全球 AI 基础设施团队信赖',
    allQuotes: '全部业界评价',
    aboutLink: '测试方法与常见问题',
    quickLinks: '快速入口',
    statusTag: '持续开源基准测试',
  },
} as const;
