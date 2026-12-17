'use client';

import { useMemo } from 'react';

import type { RequestChartData } from '@/hooks/api/use-request-chart-data';
import type {
  PointMeta,
  QueueDepthPoint,
  TimeSeriesPoint,
} from '@/hooks/api/use-trace-server-metrics';
import { SegmentedToggle, type SegmentedToggleOption } from '@/components/ui/segmented-toggle';
import { MultiSelect } from '@/components/ui/multi-select';
import { track } from '@/lib/analytics/analytics';
import type { Locale } from '@/lib/i18n/i18n';
import { useLocale } from '@/lib/i18n/use-locale';

import { ChartEmpty, ChartSkeleton } from './chart-shared';
import { ExpandableChart } from './expandable-chart';
import { METRIC_HELP } from './metric-help';
import type { PhaseSlicedSeries, ServerSeriesLike } from './phase-slice';
import { StackedAreaChart, TimeSeriesChart } from './time-series-chart';
import {
  cumulativeCompletedRequests,
  cumulativeDifferenceMonotonic,
  cumulativeTimeAverage,
  cumulativeUniqueInputTokens,
  buildThroughputChartSeries,
  inflightUniqueTokens,
  rollingAverage,
  rollingRatioFromComponents,
  rollingRatioOfSums,
  timeRollingAverage,
  type ThroughputSeriesKey,
} from './time-series-math';

// null is pending; undefined is a finished request without server telemetry.
type SlicedServerSeries = PhaseSlicedSeries<ServerSeriesLike> | null | undefined;

export type RequestActivityView = 'queue' | 'completed';

const SERVER_STRINGS = {
  en: {
    kvTitle: 'KV Cache Utilization',
    pooled: 'Reported endpoints',
    hbmAvg: 'Chip HBM (avg n=50)',
    avg: 'Avg',
    chipKv: 'Chip KV cache (avg n=50)',
    cpuPoolAvg: 'CPU offload pool (avg n=50)',
    kvAxis: 'KV cache (%)',
    queueOption: 'Queue depth',
    completedOption: 'Completed',
    queueTitle: 'Request Queue Depth (physical)',
    completedTitle: 'Cumulative Completed Requests · Client',
    queueAxis: 'Server tasks',
    activityAria: 'Request activity metric',
    completedSeries: 'Completed requests',
    requestsAxis: 'Requests',
    running: 'Running (avg n=50)',
    waiting: 'Waiting (avg n=50)',
    total: 'Total (avg n=50)',
    prefixTitle: 'Prefix Cache Hit Rate per Interval',
    noValidRates: 'Hit rate unavailable. No valid prefix cache samples remain.',
    omittedRates: (omitted: string, total: string) =>
      `Full trace: omitted ${omitted} of ${total} samples because their hit rates were invalid.`,
    reportedHit: 'Reported hit rate (avg n=50)',
    promptHit: 'Hits / prompt tokens (n=50)',
    combinedPromptHit: 'Combined hits / prompt tokens (n=50)',
    combinedHit: 'Combined cache hit rate (avg n=50)',
    matchedNote:
      'Only intervals with paired hit and prompt counters are included. Full profiling totals may differ.',
    hitAxis: 'Hit rate (%)',
    throughputSource: (source: string) => `Throughput · ${source}`,
    throughputSeriesAria: 'Throughput series',
    input: 'Input',
    decode: 'Decode',
    tokenRate: 'Tokens / sec',
    promptTitle: 'Cumulative Prompt Source Shares',
    uniqueTitle: 'Total Unique Input Tokens over Time',
    uniqueSeries: 'Cumulative unique input tokens',
    tokensAxis: 'Tokens',
    inflightTitle: 'Unique Input Tokens in Flight · Client',
    inflightSeries: 'In flight (avg 30s)',
    cumulativeAvg: 'Cumulative average',
    cachePool: (value: string) => `Server KV cache pool · ${value}`,
  },
  zh: {
    kvTitle: 'KV cache 利用率',
    pooled: '上报数据的端点',
    hbmAvg: '芯片 HBM（50 点均值）',
    avg: '平均值',
    chipKv: '芯片 KV cache（50 点均值）',
    cpuPoolAvg: 'CPU offload 池（50 点均值）',
    kvAxis: 'KV cache 利用率 (%)',
    queueOption: '队列深度',
    completedOption: '已完成',
    queueTitle: '请求队列深度（物理任务）',
    completedTitle: '累计完成请求数 · 客户端',
    queueAxis: '服务端任务数',
    activityAria: '请求活动指标',
    completedSeries: '已完成请求',
    requestsAxis: '请求数',
    running: '运行中（50 点均值）',
    waiting: '等待中（50 点均值）',
    total: '总数（50 点均值）',
    prefixTitle: '每个采样区间的 prefix cache 命中率',
    noValidRates: '命中率不可用。没有有效的 prefix cache 命中率样本。',
    omittedRates: (omitted: string, total: string) =>
      `完整 trace 共 ${total} 个样本，已排除其中 ${omitted} 个命中率无效的样本。`,
    reportedHit: '上报的命中率（50 点均值）',
    promptHit: '命中量 / prompt token 数（50 点）',
    combinedPromptHit: '综合命中量 / prompt token 数（50 点）',
    combinedHit: '综合 cache 命中率（50 点均值）',
    matchedNote:
      '仅统计命中数和 prompt token 数能配对的区间，结果可能与整个 profiling 阶段的汇总值不同。',
    hitAxis: '命中率 (%)',
    throughputSource: (source: string) => `吞吐量 · ${source}`,
    throughputSeriesAria: '吞吐量序列',
    input: '输入',
    decode: '解码',
    tokenRate: 'token/s',
    promptTitle: '累计提示 token 的来源构成',
    uniqueTitle: '累计去重输入 token 数',
    uniqueSeries: '累计去重输入 token',
    tokensAxis: 'token 数',
    inflightTitle: '在途请求的去重输入 token 数 · 客户端',
    inflightSeries: '在途去重输入 token（30 秒均值）',
    cumulativeAvg: '累计均值',
    cachePool: (value: string) => `服务端 KV cache 池 · ${value}`,
  },
} as const;

const ZH_THROUGHPUT_SERIES_NAMES: Record<string, string> = {
  'Input (avg n=50)': '输入（50 点均值）',
  'Decode (avg n=50)': '解码（50 点均值）',
  'Total running avg (60s burn-in)': '总吞吐量平均值（剔除前 60 秒）',
};

export function localizeThroughputSeriesName(name: string, locale: Locale): string {
  return locale === 'zh' ? (ZH_THROUGHPUT_SERIES_NAMES[name] ?? name) : name;
}

const fmtTokensCompact = (n: number): string => {
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)}M tok`;
  if (n >= 1e3) return `${Math.round(n / 1e3)}K tok`;
  return `${Math.round(n)} tok`;
};

const DP_RANK_PALETTE = [
  '#3b82f6',
  '#ef4444',
  '#10b981',
  '#f59e0b',
  '#a855f7',
  '#06b6d4',
  '#f97316',
  '#84cc16',
  '#ec4899',
  '#14b8a6',
  '#8b5cf6',
  '#eab308',
];

export function engineSeriesName(engineLabel: string, index: number, locale: Locale): string {
  if (/^(?:[PD][1-9]\d*|prefill|decode|router|combined)$/u.test(engineLabel)) return engineLabel;
  const fallback = locale === 'zh' ? `引擎 ${index + 1}` : `Engine ${index + 1}`;
  // Legacy duplicate ranks can include a worker ID or host:port in parentheses.
  const [rank] = engineLabel.split(' (', 1);
  if (!rank || !/^(?:(?:DP|prefill|decode|router|combined) )?\d+(?: #\d+)?$/u.test(rank)) {
    return fallback;
  }
  const label = /^\d/u.test(rank) ? `DP ${rank}` : rank;
  return rank === engineLabel ? label : `${label} (${fallback})`;
}

interface GaugeProps {
  sliced: SlicedServerSeries;
  scopeLabel: string | null;
}
interface CacheProps {
  sliced: SlicedServerSeries;
  scopeLabel: string;
  unavailable?: string;
  combinedCache: boolean;
}

function cacheIntervalNote(sliced: SlicedServerSeries, combined: boolean, locale: Locale) {
  // Only the paired TRT fallback guarantees matched intervals, not legacy HBM labels.
  const sources = sliced?.series.promptTokensBySource;
  return combined && sources?.['cache hit']?.length && sources['compute (miss)']?.length
    ? SERVER_STRINGS[locale].matchedNote
    : undefined;
}

const validRate = ({ value }: TimeSeriesPoint) =>
  Number.isFinite(value) && value >= 0 && value <= 1;

export function KvCacheUtilizationCard({ sliced, scopeLabel }: GaugeProps) {
  const locale = useLocale();
  const t = SERVER_STRINGS[locale];
  return (
    <ExpandableChart
      title={`${t.kvTitle} · ${scopeLabel ?? t.pooled}`}
      help={METRIC_HELP[locale].kv}
      render={(size) => {
        if (!sliced) return sliced === null ? <ChartSkeleton /> : <ChartEmpty />;
        const serverSeries = sliced.series;
        const chip = serverSeries.kvCacheUsage.filter(validRate);
        const host = serverSeries.hostKvCacheUsage.filter(validRate);
        const hasHost = host.length > 0;
        const allEngines = serverSeries.kvCacheUsageByEngine ?? [];
        const hasPerEngine = allEngines.length > 1;
        const perEngine = allEngines
          .map((e, i) => ({
            name: engineSeriesName(e.engineLabel, i, locale),
            data: rollingAverage(e.points.filter(validRate), 50),
            color: DP_RANK_PALETTE[i % DP_RANK_PALETTE.length]!,
            strokeWidth: 1,
            strokeOpacity: 0.5,
          }))
          .filter((s) => s.data.length > 0);
        const series = [
          ...(hasPerEngine ? perEngine : []),
          {
            name: hasHost ? t.hbmAvg : hasPerEngine ? t.avg : t.chipKv,
            data: rollingAverage(chip, 50),
            rawData: hasPerEngine ? undefined : chip,
            color: hasPerEngine ? '#dc2626' : '#3b82f6',
            strokeWidth: hasPerEngine ? 3.5 : 2,
          },
          ...(hasHost
            ? [
                {
                  name: t.cpuPoolAvg,
                  data: rollingAverage(host, 50),
                  rawData: host,
                  color: '#f97316',
                  strokeWidth: 2,
                },
              ]
            : []),
        ];
        return (
          <TimeSeriesChart
            series={series}
            durationS={sliced.durationS}
            yMax={1}
            yFmt={(v) => `${(v * 100).toFixed(0)}%`}
            yAxisLabel={t.kvAxis}
            {...size}
          />
        );
      }}
    />
  );
}

export function RequestActivityCard({
  sliced,
  scopeLabel,
  phaseTimeline,
  timelineLoading,
  timelineError,
  view,
  onViewChange,
}: GaugeProps & {
  phaseTimeline: RequestChartData | null;
  timelineLoading: boolean;
  timelineError?: string;
  view?: RequestActivityView;
  onViewChange: (view: RequestActivityView) => void;
}) {
  const locale = useLocale();
  const t = SERVER_STRINGS[locale];
  const requestActivityOptions: SegmentedToggleOption<RequestActivityView>[] = [
    { value: 'queue', label: t.queueOption, testId: 'request-activity-queue' },
    { value: 'completed', label: t.completedOption, testId: 'request-activity-completed' },
  ];
  const completedRequests = useMemo(
    () => (phaseTimeline ? cumulativeCompletedRequests(phaseTimeline.requests) : null),
    [phaseTimeline],
  );
  return (
    <ExpandableChart
      title={view === 'queue' ? `${t.queueTitle} · ${scopeLabel ?? t.pooled}` : t.completedTitle}
      help={view === 'queue' ? METRIC_HELP[locale].queue : METRIC_HELP[locale].completed}
      testId="request-activity-chart"
      controls={
        view && (
          <SegmentedToggle
            value={view}
            options={requestActivityOptions}
            onValueChange={(value) => {
              onViewChange(value);
              track('inference_agentic_request_activity_changed', { view: value });
            }}
            ariaLabel={t.activityAria}
            testId="request-activity-toggle"
            buttonClassName="px-2 py-1 text-xs"
          />
        )
      }
      render={(size) => {
        if (view !== 'queue') {
          if (!phaseTimeline) {
            if (timelineLoading) return <ChartSkeleton />;
            return <ChartEmpty message={timelineError} />;
          }
          return (
            <TimeSeriesChart
              series={[
                {
                  name: t.completedSeries,
                  data: completedRequests ?? [],
                  color: '#3b82f6',
                  strokeWidth: 2.5,
                },
              ]}
              durationS={phaseTimeline.durationS}
              yAxisLabel={t.requestsAxis}
              {...size}
            />
          );
        }
        if (!sliced) return sliced === null ? <ChartSkeleton /> : <ChartEmpty />;
        const queue = (key: Exclude<keyof QueueDepthPoint, 't'>) =>
          rollingAverage(
            sliced.series.queueDepth
              .filter((p) => Number.isFinite(p[key]) && p[key] >= 0)
              .map((p) => ({ t: p.t, value: p[key] })),
            50,
          );
        return (
          <TimeSeriesChart
            series={[
              {
                name: t.running,
                data: queue('running'),
                color: '#22c55e',
                strokeWidth: 2,
              },
              {
                name: t.waiting,
                data: queue('waiting'),
                color: '#ef4444',
                strokeWidth: 2,
              },
              {
                name: t.total,
                data: queue('total'),
                color: '#3b82f6',
                strokeWidth: 2,
              },
            ]}
            durationS={sliced.durationS}
            yAxisLabel={t.queueAxis}
            {...size}
          />
        );
      }}
    />
  );
}

export function intervalHitRates(
  series: Pick<ServerSeriesLike, 'prefixCacheHitRate' | 'prefixCacheHitsTps' | 'prefillTps'>,
  promptDenominator: boolean,
) {
  const rates = series.prefixCacheHitRate.filter(validRate);
  const covered = new Set(rates.map((p) => p.t));
  const hits = series.prefixCacheHitsTps.filter(
    (p) => covered.has(p.t) && Number.isFinite(p.value) && p.value >= 0,
  );
  if (promptDenominator) {
    // Service and role projections use the same prompt denominator. Do not
    // interpret missing hits as zero or let a bad tick pollute adjacent windows.
    const byTime = new Map(hits.map((p) => [p.t, p.value]));
    const prompts = series.prefillTps.filter(
      ({ t, value }) => Number.isFinite(value) && value > 0 && (byTime.get(t) ?? Infinity) <= value,
    );
    return rollingRatioOfSums(hits, prompts, 50, Infinity).filter(validRate);
  }
  if (hits.length === 0) return rollingAverage(rates, 50);
  return rollingRatioFromComponents(rates, hits, series.prefillTps, 50, Infinity).filter(validRate);
}

export function PrefixCacheHitRateCard({
  sliced,
  scopeLabel,
  unavailable: fallback,
  prefixMeta,
  combinedCache,
  promptDenominator,
}: CacheProps & { promptDenominator: boolean; prefixMeta?: PointMeta }) {
  const locale = useLocale();
  const t = SERVER_STRINGS[locale];
  const unavailable =
    prefixMeta?.server_prefix_samples_reason === 'no_valid_samples' ? t.noValidRates : fallback;
  const omitted = prefixMeta?.server_prefix_samples_omitted;
  const total = prefixMeta?.server_prefix_samples_total;
  const coverage =
    omitted && total && omitted > 0 && omitted <= total
      ? t.omittedRates(omitted.toLocaleString(locale), total.toLocaleString(locale))
      : undefined;
  const hitRateData = useMemo(
    () => (sliced && !unavailable ? intervalHitRates(sliced.series, promptDenominator) : []),
    [sliced, promptDenominator, unavailable],
  );

  return (
    <ExpandableChart
      title={`${t.prefixTitle} · ${scopeLabel}`}
      help={METRIC_HELP[locale].prefix}
      noteHelp={coverage ? METRIC_HELP[locale].omitted : undefined}
      note={[coverage, unavailable ? undefined : cacheIntervalNote(sliced, combinedCache, locale)]
        .filter(Boolean)
        .join(' ')}
      render={(size) => {
        if (unavailable) return <ChartEmpty {...size} message={unavailable} />;
        if (!sliced) return sliced === null ? <ChartSkeleton /> : <ChartEmpty />;
        return (
          <TimeSeriesChart
            series={[
              {
                name: promptDenominator
                  ? combinedCache
                    ? t.combinedPromptHit
                    : t.promptHit
                  : combinedCache
                    ? t.combinedHit
                    : t.reportedHit,
                data: hitRateData,
                color: '#a855f7',
                strokeWidth: 2,
              },
            ]}
            durationS={sliced.durationS}
            yMax={1}
            yFmt={(v) => `${(v * 100).toFixed(0)}%`}
            yAxisLabel={t.hitAxis}
            {...size}
          />
        );
      }}
    />
  );
}

export function ThroughputCard({
  sliced,
  scopeLabel,
  unavailable,
  selected,
  onSelectedChange,
}: {
  sliced: SlicedServerSeries;
  scopeLabel: string;
  unavailable?: string;
  selected: ReadonlySet<ThroughputSeriesKey>;
  onSelectedChange: (next: ReadonlySet<ThroughputSeriesKey>) => void;
}) {
  const locale = useLocale();
  const t = SERVER_STRINGS[locale];
  return (
    <ExpandableChart
      title={t.throughputSource(scopeLabel)}
      help={METRIC_HELP[locale].throughput}
      controls={
        !unavailable && (
          <MultiSelect
            triggerTestId="throughput-series-select"
            size="sm"
            ariaLabel={t.throughputSeriesAria}
            options={[
              {
                value: 'input',
                label: t.input,
                testId: 'throughput-series-input',
                disabled: selected.has('input') && selected.size === 1,
                icon: <span className="size-2 rounded-full bg-blue-500" aria-hidden="true" />,
              },
              {
                value: 'decode',
                label: t.decode,
                testId: 'throughput-series-decode',
                disabled: selected.has('decode') && selected.size === 1,
                icon: <span className="size-2 rounded-full bg-orange-500" aria-hidden="true" />,
              },
            ]}
            value={[...selected]}
            onChange={(values) => {
              const next = new Set<ThroughputSeriesKey>(values as ThroughputSeriesKey[]);
              for (const key of ['input', 'decode'] as const) {
                if (selected.has(key) !== next.has(key)) {
                  track('inference_agentic_throughput_series_toggled', {
                    series: key,
                    enabled: next.has(key),
                  });
                }
              }
              onSelectedChange(next);
            }}
            minSelections={1}
            plainSelectedText
            showClearAll={false}
            searchable={false}
          />
        )
      }
      render={(size) => {
        if (unavailable) return <ChartEmpty {...size} message={unavailable} />;
        if (!sliced) return sliced === null ? <ChartSkeleton /> : <ChartEmpty />;
        const serverSeries = sliced.series;
        return (
          <TimeSeriesChart
            series={buildThroughputChartSeries(
              serverSeries.prefillTps,
              serverSeries.decodeTps,
              selected,
            ).map((series) => ({
              ...series,
              name: localizeThroughputSeriesName(series.name, locale),
            }))}
            durationS={sliced.durationS}
            yAxisLabel={t.tokenRate}
            {...size}
          />
        );
      }}
    />
  );
}

export function PromptTokenSourceCard({
  sliced,
  scopeLabel,
  unavailable,
  combinedCache,
  atom,
}: CacheProps & { atom: boolean }) {
  const locale = useLocale();
  const t = SERVER_STRINGS[locale];
  return (
    <ExpandableChart
      title={`${t.promptTitle} · ${scopeLabel}`}
      help={METRIC_HELP[locale].shares}
      note={unavailable ? undefined : cacheIntervalNote(sliced, combinedCache, locale)}
      testId="prompt-source-chart"
      render={(size) => {
        if (unavailable) return <ChartEmpty {...size} message={unavailable} />;
        if (!sliced) return sliced === null ? <ChartSkeleton /> : <ChartEmpty />;
        return (
          <StackedAreaChart
            sourceSeries={sliced.series.promptTokensBySource}
            atom={atom}
            combinedCache={combinedCache}
            durationS={sliced.durationS}
            {...size}
          />
        );
      }}
    />
  );
}

export function CumulativeUniqueInputTokensCard({ sliced }: { sliced: SlicedServerSeries }) {
  const locale = useLocale();
  const t = SERVER_STRINGS[locale];
  return (
    <ExpandableChart
      title={t.uniqueTitle}
      help={METRIC_HELP[locale].unique}
      render={(size) => {
        if (!sliced) return sliced === null ? <ChartSkeleton /> : <ChartEmpty />;
        const serverSeries = sliced.series;
        const uniqueFromBreakdown = cumulativeUniqueInputTokens(serverSeries.promptTokensBySource);
        const uniqueData =
          uniqueFromBreakdown.length > 0
            ? uniqueFromBreakdown
            : cumulativeDifferenceMonotonic(
                serverSeries.prefillTps,
                serverSeries.prefixCacheHitsTps,
              );
        return (
          <TimeSeriesChart
            series={[
              {
                name: t.uniqueSeries,
                data: uniqueData,
                color: '#3b82f6',
                strokeWidth: 2,
              },
            ]}
            durationS={sliced.durationS}
            yAxisLabel={t.tokensAxis}
            {...size}
          />
        );
      }}
    />
  );
}

export function InflightUniqueTokensCard({
  phaseTimeline,
  timelineLoading,
  kvCachePoolTokens,
}: {
  phaseTimeline: RequestChartData | null;
  timelineLoading: boolean;
  kvCachePoolTokens: number | null;
}) {
  const locale = useLocale();
  const t = SERVER_STRINGS[locale];
  const inflightSeries = useMemo(() => {
    if (!phaseTimeline) return null;
    const raw = inflightUniqueTokens(phaseTimeline.requests);
    return {
      raw,
      smoothed: timeRollingAverage(raw, 30),
      cumulative: cumulativeTimeAverage(raw),
    };
  }, [phaseTimeline]);
  return (
    <ExpandableChart
      title={t.inflightTitle}
      help={METRIC_HELP[locale].inflight}
      testId="unique-input-inflight-chart"
      render={(size) => {
        if (!phaseTimeline) {
          return timelineLoading ? <ChartSkeleton /> : <ChartEmpty />;
        }
        const raw = inflightSeries?.raw ?? [];
        const smoothed = inflightSeries?.smoothed ?? [];
        const pool = kvCachePoolTokens;
        return (
          <TimeSeriesChart
            series={[
              {
                name: t.inflightSeries,
                data: smoothed,
                rawData: raw,
                color: '#a855f7',
                strokeWidth: 2,
              },
              {
                name: t.cumulativeAvg,
                data: inflightSeries?.cumulative ?? [],
                color: '#ef4444',
                strokeWidth: 3,
              },
            ]}
            durationS={phaseTimeline.durationS}
            yAxisLabel={t.tokensAxis}
            refLines={
              pool && pool > 0
                ? [{ value: pool, label: t.cachePool(fmtTokensCompact(pool)) }]
                : undefined
            }
            {...size}
          />
        );
      }}
    />
  );
}
