'use client';

import { IntentPrefetchLink } from '@/components/ui/intent-prefetch-link';
import { useEffect, useMemo } from 'react';

import { TCO_SOURCE_TITLE, TCO_SOURCE_URL } from '@semianalysisai/inferencex-constants';

import type { GPUDataPoint } from '@/components/calculator/types';
import { useThroughputData } from '@/components/calculator/useThroughputData';
import { CompareTableRenderer } from '@/components/compare/compare-table-renderer';
import { LazyCompareInferenceChart } from '@/components/compare/lazy-compare-inference-chart';
import {
  GlobalFilterProvider,
  useGlobalFilterAvailability,
  useGlobalFilterRun,
  useGlobalFilterSelection,
} from '@/providers/GlobalFilterContext';
import { Card } from '@/components/ui/card';
import { track, trackOncePerPageview } from '@/lib/analytics/analytics';
import { benchmarkRowPoolHardware, mixedPoolHardware } from '@/lib/catalog/pool-specs';
import type { BenchmarkRow } from '@/lib/api/api';
import { toCalculatorBenchmarkRows } from '@/lib/benchmarks/benchmark-api-view';
import { toModel, toPrecisions, toScenario } from '@/lib/compare/compare-enum-coerce';
import type { CompareChipPageLink } from '@/lib/compare/compare-chip-link';
import {
  HERO_IMAGE_HEIGHT,
  HERO_IMAGE_SIZES,
  HERO_IMAGE_WIDTH,
  heroImageSrcSet,
} from '@/lib/compare/hero-image';
import type { AgenticScenarioIntro } from '@/lib/compare/compare-ssr';
import type { CompareTableData } from '@/lib/compare/compare-table-view';

const PER_DOLLAR_TABLE_METRICS = ['Cost ($/M tok)', 'Concurrency'];

const PER_DOLLAR_LABEL_OVERRIDES = {
  en: {
    'Cost ($/M tok)': 'Dollars per Million Tokens',
  },
  zh: {
    'Cost ($/M tok)': '每百万 token 成本（美元）',
  },
} as const;

const PER_DOLLAR_DEFAULT_Y_AXIS = 'y_costh';

const STRINGS = {
  en: {
    eyebrowSuffix: 'Performance per Dollar',
    h1Suffix: 'Performance per Dollar',
    mainChartLinkText: 'the main inference chart',
    fullComparisonLinkText: 'View full latency and throughput comparison →',
    caveatSeqFallback: 'sequence',
    caveatPrecFallback: 'precision',
    pricingLabel: 'Chip pricing (owning hyperscaler):',
    pricingSource: 'Source:',
    pricingMixed:
      'These are each chip’s own rates. A result that runs prefill and decode on different chips is priced by both chips, weighted by chip count.',
    emptyState:
      'No interpolated cost-per-token data available for the default model on this chip pair. Use the chart controls below to select a model and precision with benchmark data for both chips.',
  },
  zh: {
    eyebrowSuffix: '每美元性能',
    h1Suffix: '每美元性能',
    mainChartLinkText: '主推理图表',
    fullComparisonLinkText: '查看完整延迟与吞吐量对比 →',
    caveatSeqFallback: '序列',
    caveatPrecFallback: '精度',
    pricingLabel: '芯片价格（Hyperscaler 自有设备口径）：',
    pricingSource: '来源：',
    pricingMixed:
      '以上为各芯片单独的费率。预填充与解码使用不同芯片的结果，按两种芯片的数量加权计价。',
    emptyState:
      '默认模型在这组芯片上暂时没有可用于插值的每 token 成本数据。请在下方图表控件中选择一个在两款芯片上都有基准测试数据的模型和精度。',
  },
} as const;

interface ComparePerDollarPageClientProps {
  a: string;
  b: string;
  slug: string;
  label: string;
  modelLabel: string;
  defaultModel: string;
  defaultScenario: string | null;
  defaultPrecision: string | null;
  ssrTableData: CompareTableData;
  initialBenchmarkRows?: BenchmarkRow[];
  narrative: string[];
  agenticIntro?: AgenticScenarioIntro | null;
  aLabel: string;
  bLabel: string;
  aVendor: string;
  bVendor: string;
  aArch: string;
  bArch: string;
  aCostPerGpuHr: number;
  bCostPerGpuHr: number;
  heroImageSrc: string;
  /** `perDollarPngVersion()` of the PNG, so the optimized srcSet URLs change with its data. */
  heroImageVersion: string;
  chipPageLink?: CompareChipPageLink | null;
  locale?: 'en' | 'zh';
}

export default function ComparePerDollarPageClient({
  a,
  b,
  slug,
  label,
  modelLabel,
  defaultModel,
  defaultScenario,
  defaultPrecision,
  ssrTableData,
  initialBenchmarkRows,
  narrative,
  agenticIntro = null,
  aLabel,
  bLabel,
  aVendor,
  bVendor,
  aArch,
  bArch,
  aCostPerGpuHr,
  bCostPerGpuHr,
  heroImageSrc,
  heroImageVersion,
  chipPageLink = null,
  locale = 'en',
}: ComparePerDollarPageClientProps) {
  useEffect(() => {
    trackOncePerPageview(
      'compare_per_dollar_page_view',
      { slug, gpus: [a, b], model: defaultModel },
      slug,
    );
  }, [slug, a, b, defaultModel]);

  const compareGpuPair = useMemo(() => [a, b] as const, [a, b]);
  const initialModel = toModel(defaultModel);
  const initialScenario = toScenario(defaultScenario);
  const initialPrecisions = toPrecisions(defaultPrecision);
  const benchmarkQueryScope = `compare-pair:${a}:${b}`;
  const initialCalculatorRows = useMemo(
    () =>
      initialBenchmarkRows && defaultScenario
        ? toCalculatorBenchmarkRows(initialBenchmarkRows, defaultScenario)
        : undefined,
    [defaultScenario, initialBenchmarkRows],
  );
  const t = STRINGS[locale];
  const heroSrcSet = heroImageSrcSet(heroImageSrc, heroImageVersion);
  const isZh = locale === 'zh';

  return (
    <GlobalFilterProvider
      // Compare pages chart every engine together, so their options cover every row.
      engineSplit={false}
      initialModel={initialModel}
      initialScenario={initialScenario}
      initialPrecisions={initialPrecisions}
    >
      <div className="flex flex-col gap-4">
        <Card className="flex w-full min-w-0 flex-col gap-3">
          <header>
            <p className="text-sm text-muted-foreground">
              {modelLabel} · {t.eyebrowSuffix}
            </p>
            <h1 className="mt-1 text-2xl font-semibold text-balance lg:text-3xl">
              {label} {t.h1Suffix}
            </h1>
            {isZh ? (
              <p className="mt-2 max-w-3xl text-sm text-muted-foreground">
                对比 <strong>{aLabel}</strong>（{aVendor} {aArch}）与 <strong>{bLabel}</strong>（
                {bVendor} {bArch}）在 <strong>{modelLabel}</strong> 上的每百万 token
                成本。该指标采用 Hyperscaler 自有设备 TCO 口径，并按总 token 数归一化，用于比较不同
                LLM 工作负载下的每美元性能。可在任一目标交互性下找出成本更低的
                SKU，并通过下方图表控件切换序列长度、精度和指标；操作方式与
                <IntentPrefetchLink href="/zh" className="underline hover:text-primary">
                  {t.mainChartLinkText}
                </IntentPrefetchLink>
                相同。
              </p>
            ) : (
              <p className="mt-2 max-w-3xl text-sm text-muted-foreground">
                Cost per million tokens of <strong>{aLabel}</strong> ({aVendor} {aArch}) versus{' '}
                <strong>{bLabel}</strong> ({bVendor} {bArch}) on <strong>{modelLabel}</strong>.
                Large-hyperscaler-volume ownership TCO normalized by total tokens — performance per
                dollar across LLM workloads. Pick the more cost-efficient SKU at every target
                interactivity level. Use the chart controls below to switch sequences, precisions,
                and metrics — same interactions as{' '}
                <IntentPrefetchLink href="/" className="underline hover:text-primary">
                  {t.mainChartLinkText}
                </IntentPrefetchLink>
                .
              </p>
            )}
            {agenticIntro && (
              <p
                className="mt-3 max-w-3xl text-sm text-foreground"
                data-testid="compare-agentic-intro"
              >
                {agenticIntro.paragraph}{' '}
                <IntentPrefetchLink
                  href={agenticIntro.href}
                  data-testid="compare-agentic-intro-link"
                  className="font-medium text-brand underline underline-offset-4 hover:no-underline"
                >
                  {agenticIntro.linkLabel} →
                </IntentPrefetchLink>
              </p>
            )}
            {narrative.length > 0 && (
              <div
                className="mt-3 flex max-w-3xl flex-col gap-2"
                data-testid="compare-per-dollar-narrative"
              >
                {narrative.map((para, i) => (
                  <p key={i} className="text-sm text-foreground">
                    {para}
                    {i === narrative.length - 1 && (
                      <>
                        {' '}
                        <span className="text-muted-foreground">
                          {isZh
                            ? `（以上数据基于此 URL 对应的默认 ${defaultScenario ?? t.caveatSeqFallback} · ${defaultPrecision ?? t.caveatPrecFallback} 配置；在控件中切换序列长度、精度或模型后，下方表格和图表会同步更新。）`
                            : `(Numbers reflect the default ${defaultScenario ?? t.caveatSeqFallback} · ${defaultPrecision ?? t.caveatPrecFallback} selection for this URL — table and chart below update if you change sequence, precision, or model in the controls.)`}
                        </span>
                      </>
                    )}
                  </p>
                ))}
              </div>
            )}
            {(aCostPerGpuHr > 0 || bCostPerGpuHr > 0) && (
              <p
                className="mt-2 text-xs text-muted-foreground"
                data-testid="compare-per-dollar-pricing"
              >
                {t.pricingLabel} <strong>{aLabel}</strong>{' '}
                {aCostPerGpuHr > 0 ? `$${aCostPerGpuHr.toFixed(2)}/chip/hr` : '—'} ·{' '}
                <strong>{bLabel}</strong>{' '}
                {bCostPerGpuHr > 0 ? `$${bCostPerGpuHr.toFixed(2)}/chip/hr` : '—'}.{' '}
                {t.pricingSource}{' '}
                <a
                  href={TCO_SOURCE_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline hover:text-primary"
                  onClick={() => track('compare_per_dollar_tco_source_clicked', { slug })}
                >
                  {TCO_SOURCE_TITLE}
                </a>
                .
                {initialBenchmarkRows?.some(
                  (row) => row.metrics && mixedPoolHardware(benchmarkRowPoolHardware(row)),
                ) && <span data-testid="compare-per-dollar-pricing-mixed"> {t.pricingMixed}</span>}
              </p>
            )}
            <p className="mt-2 text-sm">
              <IntentPrefetchLink
                href={isZh ? `/zh/compare/${slug}` : `/compare/${slug}`}
                className="text-muted-foreground underline hover:text-foreground"
                onClick={() => track('compare_per_dollar_cross_link_to_full', { slug })}
              >
                {t.fullComparisonLinkText}
              </IntentPrefetchLink>
            </p>
            {chipPageLink && (
              <p className="mt-2 text-sm" data-testid="compare-chip-page-link">
                <IntentPrefetchLink
                  href={chipPageLink.href}
                  className="underline hover:text-primary text-muted-foreground"
                  onClick={() =>
                    track('compare_per_dollar_cross_link_to_chip_page', {
                      slug,
                      chip_slug: chipPageLink.slug,
                    })
                  }
                >
                  {chipPageLink.label} →
                </IntentPrefetchLink>
              </p>
            )}
          </header>
          <CompareTableSection
            a={a}
            b={b}
            aLabel={aLabel}
            bLabel={bLabel}
            ssrTableData={ssrTableData}
            ssrScenario={defaultScenario}
            ssrPrecisions={initialPrecisions}
            initialModel={initialModel}
            initialScenario={initialScenario}
            initialCalculatorRows={initialCalculatorRows}
            emptyStateText={t.emptyState}
            isZh={isZh}
          />
          <figure
            className="mt-2 flex max-w-sm flex-col gap-2"
            data-testid="compare-per-dollar-indexed-image"
          >
            <a href={heroImageSrc} target="_blank" rel="noopener noreferrer">
              {/* Often the page's LCP image, so it loads eagerly. The PNG URL stays the src
                  so search engines index the image itself, while browsers pick a webp sized
                  for the 24rem figure from srcSet instead of the 1200px PNG. */}
              <img
                src={heroImageSrc}
                srcSet={heroSrcSet}
                sizes={HERO_IMAGE_SIZES}
                alt={
                  isZh
                    ? `${modelLabel}：${aLabel} 与 ${bLabel} 在相同交互性水平下的每百万 token 成本`
                    : `${modelLabel}: ${aLabel} versus ${bLabel} cost per million tokens at matched interactivity levels`
                }
                width={HERO_IMAGE_WIDTH}
                height={HERO_IMAGE_HEIGHT}
                decoding="async"
                className="w-full rounded-lg"
              />
            </a>
            <figcaption className="text-xs text-muted-foreground">
              {isZh
                ? `${aLabel} 与 ${bLabel} 在此对比默认工作负载下的每百万 token 成本。成本越低表示每美元性能越高。`
                : `${aLabel} versus ${bLabel} cost per million tokens for this comparison's canonical default workload. Lower cost indicates better performance per dollar.`}
            </figcaption>
            <a
              href={heroImageSrc}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs text-foreground underline underline-offset-2"
            >
              {isZh ? '查看大图 ↗' : 'Open full-size image ↗'}
            </a>
          </figure>
        </Card>
        <LazyCompareInferenceChart
          activeTab="compare"
          initialActiveHwTypes={[a, b]}
          compareGpuPair={compareGpuPair}
          initialYAxisMetric={PER_DOLLAR_DEFAULT_Y_AXIS}
          benchmarkQueryScope={benchmarkQueryScope}
          initialBenchmarkModel={initialModel}
          initialBenchmarkRows={initialBenchmarkRows}
          initialBenchmarkScenario={defaultScenario ?? undefined}
        />
      </div>
    </GlobalFilterProvider>
  );
}

function CompareTableSection({
  a,
  b,
  aLabel,
  bLabel,
  ssrTableData,
  ssrScenario,
  initialModel,
  initialScenario,
  initialCalculatorRows,
  ssrPrecisions,
  emptyStateText,
  isZh,
}: {
  a: string;
  b: string;
  aLabel: string;
  bLabel: string;
  ssrTableData: CompareTableData;
  ssrScenario: string | null;
  ssrPrecisions: string[] | undefined;
  initialModel: ReturnType<typeof toModel>;
  initialScenario: ReturnType<typeof toScenario>;
  initialCalculatorRows?: BenchmarkRow[];
  emptyStateText: string;
  isZh: boolean;
}) {
  const {
    selectedScenario,
    effectiveScenario,
    effectivePrecisions,
    selectedModel,
    selectedPrecisions,
    scenarioResolved,
  } = useGlobalFilterSelection();
  const { availableDates } = useGlobalFilterAvailability();
  const { selectedRunDate } = useGlobalFilterRun();
  const latestAvailableDate = availableDates.at(-1) ?? '';
  const calculatorRunDate =
    selectedRunDate && selectedRunDate === latestAvailableDate ? '' : selectedRunDate;
  const initialRows =
    initialCalculatorRows &&
    scenarioResolved &&
    selectedModel === initialModel &&
    effectiveScenario === initialScenario &&
    calculatorRunDate === ''
      ? initialCalculatorRows
      : undefined;

  const { gpuDataByGroupKey, ranges, hasData, loading, error } = useThroughputData(
    selectedModel,
    effectiveScenario,
    effectivePrecisions,
    calculatorRunDate,
    undefined,
    undefined,
    initialRows,
    scenarioResolved,
  );

  const { pointsA, pointsB } = useMemo(() => {
    const pA: GPUDataPoint[] = [];
    const pB: GPUDataPoint[] = [];
    for (const [groupKey, points] of Object.entries(gpuDataByGroupKey)) {
      const hwKey = groupKey.split('__')[0];
      if (hwKey === a || hwKey.startsWith(`${a}_`)) pA.push(...points);
      else if (hwKey === b || hwKey.startsWith(`${b}_`)) pB.push(...points);
    }
    return { pointsA: pA, pointsB: pB };
  }, [gpuDataByGroupKey, a, b]);

  return (
    <CompareTableRenderer
      aLabel={aLabel}
      bLabel={bLabel}
      ssrTableData={ssrTableData}
      ssrScenario={ssrScenario}
      ssrModel={initialModel}
      ssrPrecisions={ssrPrecisions ?? []}
      selectedScenario={selectedScenario}
      effectiveScenario={effectiveScenario}
      scenarioResolved={scenarioResolved}
      selectedModel={selectedModel}
      selectedPrecisions={selectedPrecisions}
      effectivePrecisions={effectivePrecisions}
      latestRun={calculatorRunDate === ''}
      pointsA={pointsA}
      pointsB={pointsB}
      clientInteractivityRange={hasData ? ranges.interactivity : null}
      loading={loading}
      error={error}
      emptyStateText={emptyStateText}
      metricLabelOverrides={PER_DOLLAR_LABEL_OVERRIDES[isZh ? 'zh' : 'en']}
      visibleMetricLabels={PER_DOLLAR_TABLE_METRICS}
    />
  );
}
