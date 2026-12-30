import { ArrowLeft } from 'lucide-react';
import { IntentPrefetchLink } from '@/components/ui/intent-prefetch-link';

import { JsonLd } from '@/components/seo/json-ld';
import { Card } from '@/components/ui/card';
import { HwVendorLogo } from '@/components/ui/hw-vendor-logo';
import { Heading } from '@/components/ui/heading';
import { READING_LINK_CLASS } from '@/components/ui/reading-layout';
import { CatalogLinkCard } from '@/components/catalog/catalog-link-card';
import { ExternalLinkIcon } from '@/components/ui/external-link-icon';
import { analyticsPlacement } from '@/lib/analytics/placement';
import { getPostBySlug } from '@/lib/blog/blog';
import {
  CHIP_VS_HIGHLIGHT_LABELS_EN,
  buildChipFaq,
  buildChipVsFaq,
  buildChipVsHighlights,
  type ChipFaqItem,
  type ChipPageEntry,
  type ChipVsPage,
  getAllChipPages,
  getAllChipVsPages,
  getChipHw,
  getChipSpec,
} from '@/lib/catalog/chip-pages';
import {
  CHIP_VS_HIGHLIGHT_LABELS_ZH,
  buildZhChipFaq,
  buildZhChipVsFaq,
  getZhChipTranslation,
  localizeVsHighlightValueZh,
} from '@/lib/catalog/chip-pages-zh';
import { getGlossaryEntry } from '@/lib/content/glossary';
import { getZhGlossaryEntry } from '@/lib/content/glossary-zh';
import { formatScaleUpTopology } from '@/lib/catalog/gpu-specs';
import { type Locale, localePath, ZH_LANG_TAG } from '@/lib/i18n/i18n';
import { DEFAULT_INFERENCE_PATH } from '@/lib/routing/dashboard-routes';
import {
  basicChipProfiles,
  relatedChipBenchmarks,
  type ChipProfile,
} from '@/lib/catalog/chip-profiles';
import {
  ACCELERATOR_MODEL_TITLE,
  ACCELERATOR_MODEL_URL,
  publishedTdp,
  SITE_URL,
  TCO_MODEL_TITLE,
  TCO_SOURCE_URL,
} from '@semianalysisai/inferencex-constants';

const STRINGS = {
  en: {
    breadcrumbRoot: 'AI Chips',
    backToIndex: 'All AI Inference Chips',
    indexTitle: 'AI Chips for LLM Inference',
    indexIntro:
      'Chip guides cover specifications, cloud pricing and inference benchmarks. Profiles list the hardware details available for other accelerators.',
    chipPages: 'Chip Guides',
    profiles: 'More Accelerators',
    updates: 'Related Benchmarks',
    vsPages: 'Head-to-Head Comparisons',
    specsHeading: 'Specifications',
    pricingHeading: 'Power & Cloud Pricing',
    faqHeading: 'Frequently Asked Questions',
    relatedArticles: 'Benchmark Analyses',
    relatedTerms: 'Glossary',
    relatedChips: 'Related Chips',
    liveCta: 'See Live Benchmark Results',
    liveCtaBody:
      'Every number above is static hardware data. Delivered tokens per second, cost per million tokens and energy per token are measured continuously on the dashboard:',
    liveLinkInference: 'Live inference dashboard',
    liveLinkCompare: 'Chip-vs-chip model comparisons',
    liveLinkPerDollar: 'Performance per dollar',
    liveLinkOverview: 'Agentic inference costs across models and chips',
    modelsHeading: 'Go Deeper with the SemiAnalysis Models',
    modelsBody:
      'InferenceX measures delivered inference performance. The SemiAnalysis institutional models cover the market behind these chips: who ships them, who buys them, and what they cost to own.',
    modelsAccDesc:
      'SKU-level AI accelerator shipments, pricing and specifications, from foundry wafer starts and HBM supply through customer-level installed base, quarterly with multi-year forecasts.',
    modelsTcoDesc:
      'The source of the hourly rates on this page: all-in GPU cost of ownership built up from server capex, power, colocation and cost of capital, with rental price scenarios and a full cluster finance suite.',
    pricingSource: 'Source: $/chip/hr rate tiers from the SemiAnalysis',
    specLabels: {
      vendor: 'Vendor',
      arch: 'Architecture',
      memory: 'Memory (usable)',
      memoryBandwidth: 'Memory bandwidth',
      fp4: 'FP4 dense TFLOP/s',
      fp8: 'FP8 dense TFLOP/s',
      bf16: 'BF16 dense TFLOP/s',
      scaleUp: 'Scale-up interconnect',
      scaleUpBandwidth: 'Scale-up bandwidth per chip',
      worldSize: 'Scale-up world size',
      scaleUpTopology: 'Scale-up topology',
      scaleOut: 'Scale-out network',
      nic: 'NIC',
      tdp: 'TDP per chip',
      allInPower: 'All-in power per chip',
      costHyperscaler: 'Owning at Large Hyperscaler Volume $/chip/hr',
      costRetail: 'Retail $/chip/hr',
    },
    notSupported: 'Not supported',
    none: 'N/A (NVLink domain only)',
    vsRatioNote: 'Ratios are spec-sheet values; see the live compare pages for measured deltas.',
    vsRatioNa: 'n/a',
    vsSpecTableCaption: 'Spec-Sheet Comparison',
    specScrollHint: 'Swipe horizontally to view all specification values',
    overviewHeading: 'Overview',
    benchmarkHeading: 'How InferenceX Benchmarks It',
    vsIntroPrefix: 'Spec-sheet and pricing comparison of',
    vsIntroAnd: 'and',
    vsIntroSuffix:
      'with links to continuously measured LLM inference benchmarks on identical workloads.',
  },
  zh: {
    breadcrumbRoot: 'AI 芯片',
    backToIndex: '全部 AI 推理芯片',
    indexTitle: '面向 LLM 推理的 AI 芯片',
    indexIntro: '芯片指南介绍规格、云端价格和推理基准测试。其他加速器的页面列出已公布的硬件信息。',
    chipPages: '芯片指南',
    profiles: '其他加速器',
    updates: '相关基准测试',
    vsPages: '芯片对比',
    specsHeading: '规格参数',
    pricingHeading: '功耗与云端价格',
    faqHeading: '常见问题',
    relatedArticles: '基准测试分析',
    relatedTerms: '术语表',
    relatedChips: '相关芯片',
    liveCta: '查看实时基准测试结果',
    liveCtaBody:
      '以上都是静态硬件数据。实测每秒 token 数、每百万 token 成本和每 token 能耗在仪表板上持续测量：',
    liveLinkInference: '实时推理仪表板',
    liveLinkCompare: '对比不同芯片运行同一模型的表现',
    liveLinkPerDollar: '每美元性能',
    liveLinkOverview: '各模型与芯片的智能体推理成本',
    modelsHeading: '通过 SemiAnalysis 行业模型深入研究',
    modelsBody:
      'InferenceX 测量实际交付的推理性能，而 SemiAnalysis 机构级行业模型覆盖这些芯片背后的市场：谁在出货、谁在采购、拥有成本是多少。',
    modelsAccDesc:
      '按 SKU 跟踪 AI 加速器的出货量、价格与规格，覆盖从晶圆代工投片、HBM 供应到客户级装机量的完整链路，按季度更新并包含多年预测。',
    modelsTcoDesc:
      '本页小时费率来自这一模型。它汇总服务器资本开支、电力、托管和资金成本，计算 GPU 总拥有成本，并提供不同租赁价格情景及完整的集群财务分析功能。',
    pricingSource: '来源：$/芯片/小时 费率取自 SemiAnalysis',
    specLabels: {
      vendor: '厂商',
      arch: '架构',
      memory: '显存（可用）',
      memoryBandwidth: '显存带宽',
      fp4: 'FP4 稠密 TFLOP/s',
      fp8: 'FP8 稠密 TFLOP/s',
      bf16: 'BF16 稠密 TFLOP/s',
      scaleUp: 'Scale-up 互联',
      scaleUpBandwidth: '单芯片 scale-up 带宽',
      worldSize: 'Scale-up 域规模',
      scaleUpTopology: 'Scale-up 拓扑',
      scaleOut: 'Scale-out 网络',
      nic: '网卡',
      tdp: '单芯片 TDP',
      allInPower: '单芯片综合功耗',
      costHyperscaler: '自有 · 超大规模云厂商批量采购 $/芯片/小时',
      costRetail: '零售档 $/芯片/小时',
    },
    notSupported: '不支持',
    none: '无（仅 NVLink 域内互联）',
    vsRatioNote: '倍数为纸面规格对比；实测差距请见实时对比页面。',
    vsRatioNa: '不适用',
    vsSpecTableCaption: '纸面规格对比',
    specScrollHint: '左右滑动可查看全部规格参数',
    overviewHeading: '概览',
    benchmarkHeading: 'InferenceX 如何测试这款芯片',
    vsIntroPrefix: '本页对比',
    vsIntroAnd: '与',
    vsIntroSuffix: '的纸面规格与价格，并链接到相同工作负载上持续测量的 LLM 推理基准测试。',
  },
} as const;

function chipFaq(entry: ChipPageEntry, locale: Locale): readonly ChipFaqItem[] {
  return locale === 'zh' ? buildZhChipFaq(entry) : buildChipFaq(entry);
}

function vsFaq(page: ChipVsPage, locale: Locale): readonly ChipFaqItem[] {
  return locale === 'zh' ? buildZhChipVsFaq(page) : buildChipVsFaq(page);
}

function faqJsonLd(faq: readonly ChipFaqItem[], url: string, locale: Locale) {
  return {
    '@type': 'FAQPage',
    '@id': `${url}#faq`,
    ...(locale === 'zh' ? { inLanguage: ZH_LANG_TAG } : {}),
    mainEntity: faq.map((item) => ({
      '@type': 'Question',
      name: item.question,
      acceptedAnswer: { '@type': 'Answer', text: item.answer },
    })),
  };
}

function breadcrumbJsonLd(locale: Locale, leafName: string, leafPath: string) {
  const t = STRINGS[locale];
  return {
    '@type': 'BreadcrumbList',
    itemListElement: [
      {
        '@type': 'ListItem',
        position: 1,
        name: t.breadcrumbRoot,
        item: `${SITE_URL}${localePath('/chips', locale)}`,
      },
      {
        '@type': 'ListItem',
        position: 2,
        name: leafName,
        item: `${SITE_URL}${localePath(leafPath, locale)}`,
      },
    ],
  };
}

const FaqSection = ({ faq, locale }: { faq: readonly ChipFaqItem[]; locale: Locale }) => (
  <section aria-labelledby="chip-faq" className="mt-10 border-t border-border/30 pt-10">
    <h2 id="chip-faq" className="text-xl font-semibold">
      {STRINGS[locale].faqHeading}
    </h2>
    <dl className="mt-4 space-y-6">
      {faq.map((item) => (
        <div key={item.question}>
          <dt className="font-medium">{item.question}</dt>
          <dd className="mt-2 leading-7 text-muted-foreground">{item.answer}</dd>
        </div>
      ))}
    </dl>
  </section>
);

const LiveResultsSection = ({ locale }: { locale: Locale }) => {
  const t = STRINGS[locale];
  const links = [
    { href: localePath(DEFAULT_INFERENCE_PATH, locale), label: t.liveLinkInference },
    { href: localePath('/compare', locale), label: t.liveLinkCompare },
    { href: localePath('/compare-per-dollar', locale), label: t.liveLinkPerDollar },
    { href: localePath('/overview', locale), label: t.liveLinkOverview },
  ];
  return (
    <section aria-labelledby="chip-live-results" className="mt-10 border-t border-border/30 pt-10">
      <h2 id="chip-live-results" className="text-xl font-semibold">
        {t.liveCta}
      </h2>
      <p className="mt-2 leading-7 text-muted-foreground">{t.liveCtaBody}</p>
      <ul className="mt-3 space-y-2">
        {links.map((link) => (
          <li key={link.href}>
            <IntentPrefetchLink
              href={link.href}
              className={`text-sm font-medium ${READING_LINK_CLASS}`}
            >
              {link.label}
            </IntentPrefetchLink>
          </li>
        ))}
      </ul>
    </section>
  );
};

const SEMIANALYSIS_MODELS = [
  {
    href: ACCELERATOR_MODEL_URL,
    title: ACCELERATOR_MODEL_TITLE,
    descKey: 'modelsAccDesc',
  },
  {
    href: TCO_SOURCE_URL,
    title: TCO_MODEL_TITLE,
    descKey: 'modelsTcoDesc',
  },
] as const;

const ModelsSection = ({ locale }: { locale: Locale }) => {
  const t = STRINGS[locale];
  return (
    <section aria-labelledby="chip-models" className="mt-10 border-t border-border/30 pt-10">
      <h2 id="chip-models" className="text-xl font-semibold">
        {t.modelsHeading}
      </h2>
      <p className="mt-2 leading-7 text-muted-foreground">{t.modelsBody}</p>
      <div className="-mx-4 mt-4 grid gap-2 sm:grid-cols-2">
        {SEMIANALYSIS_MODELS.map((model) => (
          <a
            key={model.href}
            href={model.href}
            target="_blank"
            rel="noreferrer"
            className="group block h-full rounded-lg p-4 transition-colors hover:bg-muted/60"
          >
            <h3 className="font-medium text-foreground">
              SemiAnalysis {model.title}
              <ExternalLinkIcon />
            </h3>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">{t[model.descKey]}</p>
          </a>
        ))}
      </div>
    </section>
  );
};

export const SpecTable = ({ entry, locale }: { entry: ChipPageEntry; locale: Locale }) => {
  const t = STRINGS[locale];
  const spec = getChipSpec(entry);
  const hw = getChipHw(entry);
  const rows: readonly [string, string][] = [
    [t.specLabels.vendor, hw.vendor],
    [t.specLabels.arch, hw.arch],
    [t.specLabels.memory, `${spec.memory} ${spec.memoryType}`],
    [t.specLabels.memoryBandwidth, spec.memoryBandwidth],
    [t.specLabels.fp4, spec.fp4 ? spec.fp4.toLocaleString('en-US') : t.notSupported],
    [t.specLabels.fp8, spec.fp8.toLocaleString('en-US')],
    [t.specLabels.bf16, spec.bf16.toLocaleString('en-US')],
    [t.specLabels.scaleUp, spec.scaleUpTech],
    [t.specLabels.scaleUpBandwidth, spec.scaleUpBandwidth],
    [t.specLabels.worldSize, String(spec.scaleUpWorldSize)],
    [t.specLabels.scaleUpTopology, formatScaleUpTopology(spec.scaleUpTopology, locale)],
    [t.specLabels.scaleOut, spec.scaleOutTech ?? t.none],
    [t.specLabels.nic, spec.nic ?? t.none],
    [t.specLabels.tdp, `${hw.tdp.toLocaleString('en-US')} W`],
    [t.specLabels.allInPower, `${hw.power} kW`],
    [t.specLabels.costHyperscaler, `$${hw.costh.toFixed(2)}`],
    [t.specLabels.costRetail, `$${hw.costr.toFixed(2)}`],
  ];
  return (
    <div className="relative mt-4">
      <div className="overflow-x-auto rounded-lg border border-border/30">
        <table className="w-full text-sm">
          <tbody className="divide-y divide-border/30">
            {rows.map(([label, value]) => (
              <tr key={label}>
                <th
                  scope="row"
                  className="px-3 py-2.5 text-left font-medium text-muted-foreground sm:px-4"
                >
                  {label}
                </th>
                <td className="px-3 py-2.5 text-right whitespace-nowrap tabular-nums sm:px-4">
                  {value}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-sm text-muted-foreground">
        {t.pricingSource}{' '}
        <a
          href={TCO_SOURCE_URL}
          target="_blank"
          rel="noreferrer"
          className="group underline hover:text-foreground"
        >
          {TCO_MODEL_TITLE}
          <ExternalLinkIcon />
        </a>
      </p>
    </div>
  );
};

const RelatedLinks = ({ entry, locale }: { entry: ChipPageEntry; locale: Locale }) => {
  const t = STRINGS[locale];
  const posts = entry.relatedBlogSlugs.flatMap((slug) => {
    const post = getPostBySlug(slug, locale === 'zh' ? 'zh' : undefined) ?? getPostBySlug(slug);
    return post ? [{ slug, title: post.meta.title }] : [];
  });
  const terms = entry.relatedGlossarySlugs.flatMap((slug) => {
    const term = locale === 'zh' ? getZhGlossaryEntry(slug) : getGlossaryEntry(slug);
    return term ? [{ slug, term: term.term }] : [];
  });
  const chips = entry.relatedChipSlugs.flatMap((slug) => {
    const chip = getAllChipPages().find((page) => page.slug === slug);
    return chip ? [chip] : [];
  });
  return (
    <div className="mt-10 grid gap-8 border-t border-border/30 pt-10 md:grid-cols-3">
      <section aria-label={t.relatedArticles}>
        <h2 className="text-sm font-medium text-muted-foreground">{t.relatedArticles}</h2>
        <ul className="mt-3 space-y-2">
          {posts.map((post) => (
            <li key={post.slug}>
              <IntentPrefetchLink
                href={localePath(`/blog/${post.slug}`, locale)}
                className="text-sm text-foreground hover:underline"
              >
                {post.title}
              </IntentPrefetchLink>
            </li>
          ))}
        </ul>
      </section>
      <section aria-label={t.relatedTerms}>
        <h2 className="text-sm font-medium text-muted-foreground">{t.relatedTerms}</h2>
        <ul className="mt-3 space-y-2">
          {terms.map((term) => (
            <li key={term.slug}>
              <IntentPrefetchLink
                href={localePath(`/glossary/${term.slug}`, locale)}
                className="text-sm text-foreground hover:underline"
              >
                {term.term}
              </IntentPrefetchLink>
            </li>
          ))}
        </ul>
      </section>
      <section aria-label={t.relatedChips}>
        <h2 className="text-sm font-medium text-muted-foreground">{t.relatedChips}</h2>
        <ul className="mt-3 space-y-2">
          {chips.map((chip) => (
            <li key={chip.slug}>
              <IntentPrefetchLink
                href={localePath(`/chips/${chip.slug}`, locale)}
                className="text-sm text-foreground hover:underline"
              >
                {chip.title}
              </IntentPrefetchLink>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
};

export const ChipDetailContent = ({ entry, locale }: { entry: ChipPageEntry; locale: Locale }) => {
  const t = STRINGS[locale];
  const translation = locale === 'zh' ? getZhChipTranslation(entry.slug) : undefined;
  const overview = translation?.overview ?? entry.overview;
  const benchmarkContext = translation?.benchmarkContext ?? entry.benchmarkContext;
  const faq = chipFaq(entry, locale);
  const url = `${SITE_URL}${localePath(`/chips/${entry.slug}`, locale)}`;
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      breadcrumbJsonLd(locale, entry.title, `/chips/${entry.slug}`),
      faqJsonLd(faq, url, locale),
    ],
  };
  const hw = getChipHw(entry);

  return (
    <main className="relative" {...analyticsPlacement('chips')}>
      <JsonLd data={jsonLd} />
      <div className="container mx-auto px-4 lg:px-8">
        <article className="mx-auto max-w-5xl">
          <Card className="overflow-hidden p-0 md:p-0">
            <header className="relative border-b border-border/30 px-5 py-8 md:px-10 md:py-12">
              <IntentPrefetchLink
                href={localePath('/chips', locale)}
                className="inline-flex items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
              >
                <ArrowLeft aria-hidden="true" className="size-4" />
                {t.backToIndex}
              </IntentPrefetchLink>
              <p className="mt-8 flex items-center gap-2 text-sm text-muted-foreground">
                <HwVendorLogo vendor={hw.vendor} />
                {hw.vendor} · {hw.arch}
              </p>
              <Heading as="h1" level="display" className="mt-3 max-w-4xl">
                {entry.title}
              </Heading>
            </header>
            <div className="px-5 py-8 md:px-10 md:py-12">
              <section aria-labelledby="chip-overview">
                <h2 id="chip-overview" className="text-xl font-semibold">
                  {t.overviewHeading}
                </h2>
                {overview.map((paragraph) => (
                  <p key={paragraph.slice(0, 32)} className="mt-3 leading-7 text-muted-foreground">
                    {paragraph}
                  </p>
                ))}
              </section>
              <section
                aria-labelledby="chip-specs"
                className="mt-10 border-t border-border/30 pt-10"
              >
                <h2 id="chip-specs" className="text-xl font-semibold">
                  {t.specsHeading}
                </h2>
                <SpecTable entry={entry} locale={locale} />
              </section>
              <section
                aria-labelledby="chip-benchmarks"
                className="mt-10 border-t border-border/30 pt-10"
              >
                <h2 id="chip-benchmarks" className="text-xl font-semibold">
                  {t.benchmarkHeading}
                </h2>
                <p className="mt-3 leading-7 text-muted-foreground">{benchmarkContext}</p>
              </section>
              <FaqSection faq={faq} locale={locale} />
              <LiveResultsSection locale={locale} />
              <ModelsSection locale={locale} />
              <RelatedLinks entry={entry} locale={locale} />
            </div>
          </Card>
        </article>
      </div>
    </main>
  );
};

export const ChipVsContent = ({ page, locale }: { page: ChipVsPage; locale: Locale }) => {
  const t = STRINGS[locale];
  const highlights = buildChipVsHighlights(page);
  const labels = locale === 'zh' ? CHIP_VS_HIGHLIGHT_LABELS_ZH : CHIP_VS_HIGHLIGHT_LABELS_EN;
  const faq = vsFaq(page, locale);
  const title = `${page.a.label} vs ${page.b.label}`;
  const url = `${SITE_URL}${localePath(`/chips/${page.slug}`, locale)}`;
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [breadcrumbJsonLd(locale, title, `/chips/${page.slug}`), faqJsonLd(faq, url, locale)],
  };
  const localizeValue = locale === 'zh' ? localizeVsHighlightValueZh : (value: string) => value;

  return (
    <main className="relative" {...analyticsPlacement('chips')}>
      <JsonLd data={jsonLd} />
      <div className="container mx-auto px-4 lg:px-8">
        <article className="mx-auto max-w-5xl">
          <Card className="overflow-hidden p-0 md:p-0">
            <header className="relative border-b border-border/30 px-5 py-8 md:px-10 md:py-12">
              <IntentPrefetchLink
                href={localePath('/chips', locale)}
                className="inline-flex items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
              >
                <ArrowLeft aria-hidden="true" className="size-4" />
                {t.backToIndex}
              </IntentPrefetchLink>
              <Heading as="h1" level="display" className="mt-8 max-w-4xl">
                {title}
              </Heading>
              <p className="mt-4 max-w-3xl leading-7 text-muted-foreground">
                {t.vsIntroPrefix}{' '}
                <IntentPrefetchLink
                  href={localePath(`/chips/${page.a.slug}`, locale)}
                  className={READING_LINK_CLASS}
                >
                  {page.a.title}
                </IntentPrefetchLink>{' '}
                {t.vsIntroAnd}{' '}
                <IntentPrefetchLink
                  href={localePath(`/chips/${page.b.slug}`, locale)}
                  className={READING_LINK_CLASS}
                >
                  {page.b.title}
                </IntentPrefetchLink>{' '}
                {t.vsIntroSuffix}
              </p>
            </header>
            <div className="px-5 py-8 md:px-10 md:py-12">
              <section aria-labelledby="vs-table">
                <h2 id="vs-table" className="text-xl font-semibold">
                  {t.vsSpecTableCaption}
                </h2>
                <div className="mt-4 overflow-x-auto rounded-lg border border-border/30">
                  <table className="w-full min-w-xl text-sm">
                    <thead>
                      <tr className="border-b border-border/30 text-xs text-muted-foreground">
                        <th scope="col" className="px-4 py-2.5 text-left font-medium">
                          <span className="sr-only">{t.vsSpecTableCaption}</span>
                        </th>
                        <th
                          scope="col"
                          className="px-4 py-2.5 text-right font-medium text-foreground"
                        >
                          {page.a.label}
                        </th>
                        <th
                          scope="col"
                          className="px-4 py-2.5 text-right font-medium text-foreground"
                        >
                          {page.b.label}
                        </th>
                        <th scope="col" className="px-4 py-2.5 text-right font-medium">
                          {page.a.label} / {page.b.label}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/30">
                      {highlights.map((row) => (
                        <tr key={row.key}>
                          <th
                            scope="row"
                            className="px-4 py-2.5 text-left font-medium text-muted-foreground"
                          >
                            {labels[row.key]}
                          </th>
                          <td className="px-4 py-2.5 text-right whitespace-nowrap tabular-nums">
                            {localizeValue(row.aValue)}
                          </td>
                          <td className="px-4 py-2.5 text-right whitespace-nowrap tabular-nums">
                            {localizeValue(row.bValue)}
                          </td>
                          <td className="px-4 py-2.5 text-right whitespace-nowrap tabular-nums text-muted-foreground">
                            {row.ratio ?? t.vsRatioNa}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="mt-2 text-xs text-muted-foreground md:hidden">{t.specScrollHint}</p>
                <p className="mt-3 text-sm text-muted-foreground">{t.vsRatioNote}</p>
              </section>
              <FaqSection faq={faq} locale={locale} />
              <LiveResultsSection locale={locale} />
              <ModelsSection locale={locale} />
            </div>
          </Card>
        </article>
      </div>
    </main>
  );
};

export function ChipProfileContent({ profile, locale }: { profile: ChipProfile; locale: Locale }) {
  const { hw } = profile;
  const t = STRINGS[locale];
  // An assumed power figure is not a vendor rating, so it is not shown as the chip TDP.
  const ratedTdp = publishedTdp(hw);
  const links = relatedChipBenchmarks(profile, locale);
  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-8 lg:px-8" {...analyticsPlacement('chips')}>
      <IntentPrefetchLink
        href={localePath('/chips', locale)}
        className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        {t.backToIndex}
      </IntentPrefetchLink>
      <header className="mt-6 rounded-2xl bg-black bg-[linear-gradient(90deg,#101416bf_50%,transparent),url('/brand/social/hardware.jpg')] bg-cover bg-left px-6 py-12 text-white md:px-10 md:py-16">
        <Heading
          as="h1"
          level="display"
          className="max-w-[80%] text-balance break-words text-white sm:max-w-[58%]"
        >
          {profile.title}
        </Heading>
        <dl className="mt-8 flex flex-wrap gap-x-6 gap-y-3 text-sm sm:gap-x-10">
          <div>
            <dt>{t.specLabels.arch}</dt>
            <dd className="text-lg font-semibold">{hw.arch}</dd>
          </div>
          {ratedTdp !== null && (
            <div>
              <dt>{t.specLabels.tdp}</dt>
              <dd className="text-lg font-semibold">{ratedTdp.toLocaleString('en-US')} W</dd>
            </div>
          )}
        </dl>
      </header>
      {links.length > 0 && (
        <section className="mt-8">
          <Heading level="section">{t.updates}</Heading>
          <ul className="mt-3 divide-y divide-border/30">
            {links.map(({ href, title, date }) => (
              <li key={href} className="flex flex-col gap-x-6 gap-y-1 py-3 sm:flex-row">
                {date && (
                  <time className="shrink-0 text-sm text-muted-foreground tabular-nums">
                    {date}
                  </time>
                )}
                <IntentPrefetchLink href={href} className={READING_LINK_CLASS}>
                  {title}
                </IntentPrefetchLink>
              </li>
            ))}
          </ul>
        </section>
      )}
      <IntentPrefetchLink
        href={localePath(DEFAULT_INFERENCE_PATH, locale)}
        className={`mt-6 inline-block ${READING_LINK_CLASS}`}
      >
        {t.liveLinkInference}
      </IntentPrefetchLink>
    </main>
  );
}

export const ChipsIndexContent = ({ locale }: { locale: Locale }) => {
  const t = STRINGS[locale];
  const chips = getAllChipPages();
  const profiles = basicChipProfiles();
  const vsPages = getAllChipVsPages();
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: t.indexTitle,
    itemListElement: chips.map((chip, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: chip.title,
      url: `${SITE_URL}${localePath(`/chips/${chip.slug}`, locale)}`,
    })),
  };
  return (
    <main className="relative" {...analyticsPlacement('chips')}>
      <JsonLd data={jsonLd} />
      <div className="container mx-auto px-4 lg:px-8">
        <div className="mx-auto max-w-5xl">
          <header className="py-8 md:py-12">
            <Heading as="h1" level="display" className="break-keep">
              {t.indexTitle}
            </Heading>
            <p className="mt-4 max-w-3xl leading-7 text-muted-foreground">{t.indexIntro}</p>
          </header>
          <section aria-labelledby="chips-list">
            <h2 id="chips-list" className="text-xl font-semibold">
              {t.chipPages}
            </h2>
            <div className="-mx-3 mt-3 grid gap-x-4 gap-y-1 sm:grid-cols-2 lg:grid-cols-3">
              {chips.map((chip) => {
                const translation = locale === 'zh' ? getZhChipTranslation(chip.slug) : undefined;
                const summary = translation?.summary ?? chip.summary;
                return (
                  <CatalogLinkCard
                    key={chip.slug}
                    href={localePath(`/chips/${chip.slug}`, locale)}
                    title={chip.title}
                    description={summary}
                    slug={chip.slug}
                    locale={locale}
                    event="chip_index_entry_clicked"
                  />
                );
              })}
            </div>
          </section>
          {profiles.length > 0 && (
            <section aria-labelledby="chip-profiles" className="mt-12">
              <h2 id="chip-profiles" className="text-xl font-semibold">
                {t.profiles}
              </h2>
              <div className="-mx-3 mt-3 grid gap-x-4 gap-y-1 sm:grid-cols-2 lg:grid-cols-3">
                {profiles.map((profile) => (
                  <CatalogLinkCard
                    key={profile.slug}
                    href={localePath(`/chips/${profile.slug}`, locale)}
                    title={profile.title}
                    slug={profile.slug}
                    locale={locale}
                    event="chip_index_entry_clicked"
                  />
                ))}
              </div>
            </section>
          )}
          <section aria-labelledby="vs-list" className="mt-12 pb-12">
            <h2 id="vs-list" className="text-xl font-semibold">
              {t.vsPages}
            </h2>
            <ul className="-mx-3 mt-3 grid gap-x-4 gap-y-1 sm:grid-cols-2 lg:grid-cols-3">
              {vsPages.map((page) => (
                <li key={page.slug}>
                  <CatalogLinkCard
                    href={localePath(`/chips/${page.slug}`, locale)}
                    title={`${page.a.label} vs ${page.b.label}`}
                    slug={page.slug}
                    locale={locale}
                    event="chip_index_entry_clicked"
                  />
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </main>
  );
};
