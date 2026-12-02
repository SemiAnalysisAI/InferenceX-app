'use client';

import { IntentPrefetchLink } from '@/components/ui/intent-prefetch-link';
import { useEffect, useMemo } from 'react';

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
import type { BenchmarkRow } from '@/lib/api/api';
import { toCalculatorBenchmarkRows } from '@/lib/benchmarks/benchmark-api-view';
import { toModel, toPrecisions, toScenario } from '@/lib/compare/compare-enum-coerce';
import type { CompareChipPageLink } from '@/lib/compare/compare-chip-link';
import type { AgenticScenarioIntro } from '@/lib/compare/compare-ssr';
import type { CompareTableData } from '@/lib/compare/compare-table-view';

const STRINGS = {
  en: {
    eyebrowSuffix: 'Chip Comparison',
    mainChartLinkText: 'the main inference chart',
    perDollarLinkText: 'View performance per dollar →',
    caveatSeqFallback: 'sequence',
    caveatPrecFallback: 'precision',
    emptyState:
      'No interpolated comparison data available for the default model. Use the chart controls below to select a model with benchmark data for both chips.',
  },
  zh: {
    eyebrowSuffix: '芯片对比',
    mainChartLinkText: '主推理图表',
    perDollarLinkText: '查看每美元性能对比 →',
    caveatSeqFallback: '序列',
    caveatPrecFallback: '精度',
    emptyState:
      '默认模型暂时没有可用于插值对比的数据。请在下方图表控件中选择一个在两款芯片上都有基准测试数据的模型。',
  },
} as const;

interface ComparePageClientProps {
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
  chipPageLink?: CompareChipPageLink | null;
  locale?: 'en' | 'zh';
}

export default function ComparePageClient({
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
  chipPageLink = null,
  locale = 'en',
}: ComparePageClientProps) {
  useEffect(() => {
    trackOncePerPageview('compare_page_view', { slug, gpus: [a, b], model: defaultModel }, slug);
  }, [slug, a, b, defaultModel]);

  const compareGpuPair = useMemo(() => [a, b] as const, [a, b]);
  const initialModel = toModel(defaultModel);
  const initialScenario = toScenario(defaultScenario);
  const benchmarkQueryScope = `compare-pair:${a}:${b}`;
  const initialCalculatorRows = useMemo(
    () =>
      initialBenchmarkRows && defaultScenario
        ? toCalculatorBenchmarkRows(initialBenchmarkRows, defaultScenario)
        : undefined,
    [defaultScenario, initialBenchmarkRows],
  );
  const initialPrecisions = toPrecisions(defaultPrecision);
  const t = STRINGS[locale];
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
        <Card className="flex flex-col gap-3">
          <header>
            <p className="text-sm text-muted-foreground">
              {modelLabel} · {t.eyebrowSuffix}
            </p>
            <h1 className="vt-compare-title mt-1 text-2xl font-semibold text-balance lg:text-3xl">
              {label}
            </h1>
            {isZh ? (
              <p className="mt-2 text-sm text-muted-foreground max-w-3xl">
                对比 <strong>{aLabel}</strong>（{aVendor} {aArch}）与 <strong>{bLabel}</strong>（
                {bVendor} {bArch}）在 <strong>{modelLabel}</strong> 上的 AI
                推理基准测试结果，涵盖不同 LLM
                工作负载下的延迟、吞吐量和成本。可通过下方图表控件切换序列长度、精度和指标，操作方式与
                <IntentPrefetchLink href="/zh" className="underline hover:text-primary">
                  {t.mainChartLinkText}
                </IntentPrefetchLink>
                相同。
              </p>
            ) : (
              <p className="mt-2 text-sm text-muted-foreground max-w-3xl">
                Head-to-head AI inference benchmark comparison of <strong>{aLabel}</strong> (
                {aVendor} {aArch}) and <strong>{bLabel}</strong> ({bVendor} {bArch}) on{' '}
                <strong>{modelLabel}</strong>. Latency, throughput, and cost across LLM workloads.
                Use the chart controls below to switch sequences, precisions, and metrics — same
                interactions as{' '}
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
              <div className="mt-3 flex flex-col gap-2 max-w-3xl" data-testid="compare-narrative">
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
            <p className="mt-2 text-sm">
              <IntentPrefetchLink
                href={isZh ? `/zh/compare-per-dollar/${slug}` : `/compare-per-dollar/${slug}`}
                className="text-muted-foreground underline hover:text-foreground"
                onClick={() => track('compare_cross_link_to_per_dollar', { slug })}
              >
                {t.perDollarLinkText}
              </IntentPrefetchLink>
            </p>
            {chipPageLink && (
              <p className="mt-2 text-sm" data-testid="compare-chip-page-link">
                <IntentPrefetchLink
                  href={chipPageLink.href}
                  className="underline hover:text-primary text-muted-foreground"
                  onClick={() =>
                    track('compare_cross_link_to_chip_page', {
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
          />
        </Card>
        <LazyCompareInferenceChart
          activeTab="compare"
          initialActiveHwTypes={[a, b]}
          compareGpuPair={compareGpuPair}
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
    />
  );
}
