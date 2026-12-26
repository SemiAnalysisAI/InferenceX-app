import { getOptimizationFramework } from '@/lib/agentx/agentx-optimizations';
import { EXPLORER_SECTION_META } from '@/lib/agentic-workload-explorer/page-meta';
import { getChipVsPage } from '@/lib/catalog/chip-pages';
import { chipProfile } from '@/lib/catalog/chip-profiles';
import { getLocalizedModelPage } from '@/lib/catalog/model-pages-zh';
import { toModel } from '@/lib/compare/compare-enum-coerce';
import { type GlossaryCategory, getGlossaryEntry } from '@/lib/content/glossary';
import { getZhGlossaryEntry } from '@/lib/content/glossary-zh';
import { getWhitepaper, whitepaperCopy } from '@/lib/content/whitepapers';
import type { Locale } from '@/lib/i18n/i18n';
import { getRankingPageEntry, rankingPageHeading } from '@/lib/live-seo/rankings';
import { rankingPageHeadingZh } from '@/lib/live-seo/rankings-zh';
import { getRunPageEntry } from '@/lib/live-seo/run-pages';
import { runPageHeadingZh } from '@/lib/live-seo/run-pages-zh';
import { type NewsTag, getAllNews } from '@/lib/news/news';
import { getInferenceModelBySlug } from '@/lib/routing/inference-model-slug';
import { isFeatureGatedModelPath } from '@/lib/routing/model-feature-visibility';
import { DASHBOARD_ROUTES, type DashboardRouteKey } from '@/lib/routing/dashboard-routes';
import { TAB_META } from '@/lib/routing/tab-meta';
import { TAB_META_ZH } from '@/lib/routing/tab-meta-zh';
import {
  modelRouteAvailableForTab,
  parseModelRoutePathname,
  resolveModelRouteSlug,
} from '@/lib/routing/model-routes';
import { OPERATORX_CATEGORIES } from '@/lib/routing/operatorx-category';
import type { BlackwellTestSlug } from '@/components/ubenchx/blackwell/tests';
import type { HuaweiTestSlug } from '@/components/ubenchx/huawei/tests';
import type { RubinTestSlug } from '@/components/ubenchx/rubin/tests';
import type { Trainium3TestSlug } from '@/components/ubenchx/trainium3/tests';

import { articleCard } from './article-card';
import { chipCard, chipComparisonCard, inferenceCard, modelCard } from './catalog-cards';
import type { SocialArt, SocialCard } from './og-image-render';

type Localized = Record<Locale, string>;
interface PageCard {
  art: SocialArt;
  title: Localized;
  caption?: Localized;
}

function section(art: SocialArt, en: string, zh: string): PageCard {
  return { art, title: { en, zh } };
}

function brand(art: SocialArt, name: string, en: string, zh: string): PageCard {
  return { art, title: { en: name, zh: name }, caption: { en, zh } };
}

const pages: Record<string, PageCard> = {
  '/': brand('home', 'AcceleratorX', 'AI accelerator benchmarks', 'AI 加速器基准测试'),
  '/infx/agentx': brand('agentx', 'AgentX', 'Agentic inference benchmarks', '智能体推理基准测试'),
  '/vgx/quality': brand('quality', 'VideoGenX', 'Video quality scoring guide', '视频质量评分方法'),
  '/pwx/tutorial': brand('powerx', 'PowerX', 'GPU power measurement guide', 'GPU 功耗测量指南'),
  '/about': section('reference', 'About InferenceX', '关于 InferenceX'),
  '/api': brand('reference', 'InferenceX API', 'Public benchmark data', '公开的基准测试数据'),
  '/overview': section('economics', 'Agentic Inference Costs', '智能体推理成本'),
  '/news': section('trends', 'InferenceX News', 'InferenceX 动态'),
  '/blog': section('research', 'InferenceX Articles', 'InferenceX 文章'),
  '/glossary': section('reference', 'AI Inference Glossary', 'AI 推理术语表'),
  '/whitepaper': section('research', 'Whitepapers', '白皮书'),
  '/hardware': section('hardware', 'Hardware Results', '硬件实测结果'),
  '/chips': section('hardware', 'AI Chips for LLM Inference', 'LLM 推理芯片'),
  '/model': section('model', 'Model Architectures', '模型架构'),
  '/run': section('inference', 'Model and GPU Results', '模型与 GPU 实测结果'),
  '/rankings': section('inference', 'GPU Rankings for LLM Inference', 'LLM 推理 GPU 排行榜'),
  '/compare': section('compare', 'AgentX Chip Comparisons', 'AgentX 芯片对比'),
  '/compare-per-dollar': section('compare', 'Performance per Dollar', '每美元推理性能'),
  '/compare-precision': section('compare', 'Precision Comparisons', '数值精度对比'),
  '/compare-spec-decode': section('compare', 'Speculative Decoding', '投机解码对比'),
  '/quotes': section('reference', 'Supporters', '业界与社区评价'),
  '/land-acknowledgement': section('reference', 'Land Acknowledgement', '原住民传统领地声明'),
  '/infx/agentx/methodology': brand('agentx', 'AgentX', 'Benchmark methodology', '测试方法'),
  '/infx/agentx/quickstart': brand('agentx', 'AgentX', 'Benchmark quickstart', '基准测试入门指南'),
  '/infx/agentx/telemetry': brand('agentx', 'AgentX', 'Telemetry chart guide', '遥测图表解读'),
  '/infx/agentx/optimizations': brand('agentx', 'AgentX', 'Serving optimizations', '推理服务优化'),
  '/infx/inference/agentic': section('agentx', 'AgentX Telemetry', 'AgentX 遥测数据'),
};

const dashboardCards = {
  video: null,
  inference: brand('inference', 'InferenceX', 'AI inference benchmarks', 'AI 推理基准测试'),
  powerx: brand('powerx', 'PowerX', 'GPU power and energy per token', 'GPU 功耗与每 token 能耗'),
  operatorx: brand('operatorx', 'OperatorX', 'GPU operator benchmarks', 'GPU 算子性能测试'),
  collectivex: brand(
    'collectivex',
    'CollectiveX',
    'GPU communication benchmarks',
    'GPU 通信性能测试',
  ),
  historical: 'trends',
  fleet: 'economics',
  calculator: 'economics',
  'profit-estimator': 'economics',
  'profit-estimator-per-gigawatt': 'economics',
  'first-token': 'inference',
  'cache-reuse': 'inference',
  'gpu-specs': 'hardware',
  evaluation: 'model',
  submissions: 'inference',
  'current-inferencex-image': 'reference',
  'agentic-workload-explorer': 'agentx',
  feedback: null,
} satisfies Record<DashboardRouteKey, PageCard | SocialArt | null>;

type UbenchPath =
  | 'mem-bw'
  | 'tpc-skyline'
  | `blackwell/${BlackwellTestSlug}`
  | `rubin/${RubinTestSlug}`
  | `trainium3/${Trainium3TestSlug}`
  | `huawei/${HuaweiTestSlug}`;

const ubenchTopics: Record<UbenchPath, Localized> = {
  'mem-bw': { en: 'HBM bandwidth benchmarks', zh: 'HBM 带宽测试' },
  'tpc-skyline': { en: 'TPC Skyline and SKU configurations', zh: 'TPC Skyline 与 SKU 配置' },
  'blackwell/tpc-skyline': { en: 'SM-to-SM latency', zh: 'SM 间延迟' },
  'blackwell/async-copy-vs-tma': { en: 'Asynchronous copy vs TMA', zh: '异步拷贝与 TMA 对比' },
  'blackwell/async-copy': { en: 'Asynchronous copy', zh: '异步拷贝' },
  'blackwell/tma': { en: 'TMA load performance', zh: 'TMA 加载性能' },
  'blackwell/tma-multicast': { en: 'TMA multicast', zh: 'TMA 多播' },
  'blackwell/mma': { en: 'MMA throughput and latency', zh: 'MMA 吞吐量与延迟' },
  'blackwell/mma-in-flight': { en: 'MMA instructions in flight', zh: 'MMA 并发指令数' },
  'rubin/sm-l2-latency': { en: 'SM-to-SM latency', zh: 'SM 间延迟' },
  'rubin/latency-sweep': { en: 'Latency sweep', zh: '延迟扫描' },
  'rubin/mma-shapes': { en: 'MMA shapes', zh: 'MMA 形状' },
  'rubin/mma-best-k': { en: 'MMA best per K', zh: '各 K 最佳 MMA' },
  'rubin/power-throttling': { en: 'Power throttling', zh: '功耗降频' },
  'trainium3/matmul-performance': { en: 'Matrix multiplication performance', zh: '矩阵乘法性能' },
  'trainium3/systolic-array': { en: 'Systolic array model', zh: '脉动阵列模型' },
  'trainium3/power-throttling': { en: 'Power throttling', zh: '功耗降频' },
  'trainium3/transcendental-functions': { en: 'Transcendental functions', zh: '超越函数' },
  'trainium3/hbm-bandwidth': { en: 'HBM bandwidth', zh: 'HBM 带宽' },
  'trainium3/psum-sbuf-bandwidth': { en: 'PSUM and SBUF bandwidth', zh: 'PSUM 与 SBUF 带宽' },
  'trainium3/intra-lnc-communication': { en: 'Intra-LNC communication', zh: 'LNC 内部通信' },
  'trainium3/collectives': { en: 'Collectives', zh: '集合通信' },
  'trainium3/topology': { en: 'UltraServer topology', zh: 'UltraServer 拓扑' },
  'trainium3/heatmap': { en: 'Latency and bandwidth heatmaps', zh: '延迟与带宽热力图' },
  'huawei/concurrent-pointer-chases': { en: 'Concurrent pointer chases', zh: '并发指针链访存' },
  'huawei/core-memory-profile': { en: 'Core memory access', zh: 'Cube 与 Vector 核访存特征' },
  'huawei/die-sharing-groups': { en: 'Die sharing groups', zh: 'Die 共享组' },
  'huawei/gemm': { en: 'GEMM throughput', zh: 'GEMM 吞吐量' },
  'huawei/aicpu-offload': { en: 'AICPU vs host CPU', zh: 'AICPU 与主机 CPU 对比' },
};

function localize(page: PageCard, locale: Locale): SocialCard {
  return {
    art: page.art,
    title: page.title[locale],
    caption: page.caption?.[locale],
    locale,
  };
}

function detail(art: SocialArt, title: string, locale: Locale, caption?: string): SocialCard {
  return { art, title, caption, locale };
}

const glossaryArt: Record<GlossaryCategory, SocialArt> = {
  'Benchmark metrics': 'inference',
  Serving: 'home',
  'Agentic inference': 'agentx',
  Parallelism: 'collectivex',
  Hardware: 'hardware',
  'Numerical precision': 'operatorx',
  'Model architecture': 'model',
  Software: 'reference',
};

const newsArt: Record<NewsTag, SocialArt> = {
  preview: 'trends',
  optimization: 'inference',
  'new-model': 'model',
  'new-accelerator': 'hardware',
  results: 'trends',
  feature: 'trends',
  article: 'research',
  supporter: 'reference',
};

/** Only published or registry-validated page data can become card text. */
export function socialCardForPath(enPath: string, locale: Locale): SocialCard | null {
  const staticCard = pages[enPath];
  if (staticCard) return localize(staticCard, locale);

  const dashboard = DASHBOARD_ROUTES.find((route) => route.path === enPath);
  if (dashboard) {
    const card = dashboardCards[dashboard.key];
    if (!card) return null;
    if (typeof card !== 'string') return localize(card, locale);
    return detail(card, (locale === 'zh' ? TAB_META_ZH : TAB_META)[dashboard.key].title, locale);
  }

  const parts = enPath.slice(1).split('/');
  if (isFeatureGatedModelPath(enPath)) return null;

  if (parts[0] === 'infx' && parts[1] === 'inference' && parts.length === 3) {
    const model = getInferenceModelBySlug(parts[2]);
    return model && inferenceCard(model, locale);
  }
  const modelRoute = parseModelRoutePathname(enPath);
  if (modelRoute?.slug && !modelRoute.zh && modelRoute.filters.length === 0) {
    const model = resolveModelRouteSlug(modelRoute.slug)?.route;
    if (!model || !modelRouteAvailableForTab(modelRoute.tab, model.model)) return null;
    const base = (locale === 'zh' ? TAB_META_ZH : TAB_META)[modelRoute.tab].title;
    return detail(dashboardCards[modelRoute.tab], model.seoName, locale, base);
  }
  if (parts[0] === 'opx' && parts.length === 2) {
    const category = OPERATORX_CATEGORIES.find((item) => item.slug === parts[1]);
    if (!category) return null;
    const caption =
      category.slug === 'model'
        ? { en: 'Operator timings by layer', zh: '模型各层的算子耗时' }
        : {
            en: `${category.label.en} throughput and latency`,
            zh: `${category.label.zh} 吞吐量与延迟`,
          };
    return detail('operatorx', 'OperatorX', locale, caption[locale]);
  }
  if (parts[0] === 'news' && parts.length === 2) {
    const entry = getAllNews().find((item) => item.id === parts[1]);
    return entry
      ? articleCard(
          { slug: entry.id, title: entry[locale].title, date: entry.date },
          locale,
          newsArt[entry.tag],
        )
      : null;
  }
  if (parts[0] === 'model' && parts.length === 2) {
    const page = getLocalizedModelPage(parts[1], locale);
    return page && modelCard(page.meta.title, toModel(page.entry.displayName), locale);
  }
  if (parts[0] === 'whitepaper' && parts.length === 2) {
    const paper = getWhitepaper(parts[1]);
    return paper ? detail('research', whitepaperCopy(paper, locale).title, locale) : null;
  }
  if (parts[0] === 'glossary' && parts.length === 2) {
    const entry = locale === 'zh' ? getZhGlossaryEntry(parts[1]) : getGlossaryEntry(parts[1]);
    return entry
      ? detail(
          glossaryArt[entry.category],
          entry.term,
          locale,
          entry.expansion ?? (locale === 'zh' ? '推理术语' : 'Inference glossary'),
        )
      : null;
  }
  if (parts[0] === 'chips' && parts.length === 2) {
    const chip = chipProfile(parts[1]);
    if (chip) return chipCard(chip, locale);
    const pair = getChipVsPage(parts[1]);
    return pair ? chipComparisonCard(pair, locale) : null;
  }
  if (parts[0] === 'run' && parts.length === 2) {
    const run = getRunPageEntry(parts[1]);
    return run
      ? detail(
          'inference',
          locale === 'zh' ? runPageHeadingZh(run) : `${run.model.seoName} on ${run.chip.label}`,
          locale,
          locale === 'zh' ? '推理吞吐量与成本' : 'Inference throughput and cost',
        )
      : null;
  }
  if (parts[0] === 'rankings' && parts.length === 2) {
    const ranking = getRankingPageEntry(parts[1]);
    return ranking
      ? detail(
          'inference',
          locale === 'zh' ? rankingPageHeadingZh(ranking) : rankingPageHeading(ranking),
          locale,
        )
      : null;
  }
  if (
    parts[0] === 'infx' &&
    parts[1] === 'agentx' &&
    parts[2] === 'optimizations' &&
    parts.length === 4
  ) {
    const framework = getOptimizationFramework(parts[3]);
    return framework
      ? detail(
          'agentx',
          `${framework.name} · AgentX`,
          locale,
          locale === 'zh' ? '智能体推理优化' : 'Agentic inference optimizations',
        )
      : null;
  }
  if (parts[0] === 'infx' && parts[1] === 'agentic-workload-explorer' && parts.length === 3) {
    const key = `/${parts[2]}` as keyof typeof EXPLORER_SECTION_META;
    const copy = EXPLORER_SECTION_META[key]?.[locale];
    return copy
      ? detail(
          'agentx',
          copy.title,
          locale,
          locale === 'zh' ? '智能体工作负载分析' : 'Agentic Workload Explorer',
        )
      : null;
  }
  if (parts[0] === 'ubx') {
    const key = parts.slice(1).join('/');
    if (!Object.hasOwn(ubenchTopics, key)) return null;
    const topic = ubenchTopics[key as UbenchPath][locale];
    const vendor = {
      blackwell: 'Blackwell',
      rubin: 'Rubin',
      trainium3: 'Trainium3',
      huawei: 'Ascend 950PR',
    };
    const prefix = vendor[parts[1] as keyof typeof vendor];
    return detail('ubenchx', 'uBenchX', locale, prefix ? `${prefix} ${topic}` : topic);
  }
  return null;
}
