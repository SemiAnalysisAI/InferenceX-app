'use client';

import dynamic from 'next/dynamic';
import { useMemo, useState } from 'react';

import type { RequestChartData } from '@/hooks/api/use-request-chart-data';
import { SegmentedToggle, type SegmentedToggleOption } from '@/components/ui/segmented-toggle';
import { track } from '@/lib/analytics/analytics';
import { useLocale } from '@/lib/i18n/use-locale';

import { ChartEmpty, ChartSkeleton } from './chart-shared';
import { ExpandableChart } from './expandable-chart';
import { TimeSeriesChart } from './time-series-chart';
import {
  averageSequenceLengthInFlight,
  cachedRollingRequestMetric,
  timeRollingAverage,
  type RequestMetric,
  type RequestPercentile,
} from './time-series-math';

const Distribution = dynamic(() => import('./distribution').then((m) => m.Distribution), {
  loading: () => <ChartSkeleton />,
});

const REQUEST_PERCENTILE_OPTIONS: SegmentedToggleOption<RequestPercentile>[] = [
  { value: 'p75', label: 'P75' },
  { value: 'p90', label: 'P90' },
];

const LATENCY_METRIC_OPTIONS: SegmentedToggleOption<'ttft' | 'e2e'>[] = [
  { value: 'ttft', label: 'TTFT', testId: 'latency-metric-ttft' },
  { value: 'e2e', label: 'E2E', testId: 'latency-metric-e2e' },
];

type SequenceMetricView = 'distribution' | 'inflight';

const REQUEST_CARD_STRINGS = {
  en: {
    client: 'Client',
    latencyHelp: {
      ttft: 'TTFT measures how long the client waits for the first token. The lines show the selected percentile for the last 50 completed requests and for all completed requests so far.',
      e2e: 'E2E latency measures the time from the start of a client request to its completion. The lines show the selected percentile for the last 50 completed requests and for all completed requests so far.',
      interactivity:
        'Interactivity is the number of output tokens per second a user receives. Each line takes the reciprocal of the selected percentile of seconds per output token, using the last 50 completed requests or all completed requests so far.',
    },
    distributionHelp: {
      isl: 'Each bar counts client requests whose input token count falls within that range. The log scale excludes requests with zero input tokens.',
      osl: 'Each bar counts client requests whose output token count falls within that range. The log scale excludes requests with zero output tokens.',
    },
    inflightHelp: {
      isl: 'The chart averages input token counts across client requests still in progress. The line smooths that average over the previous 30 seconds.',
      osl: 'Each active request uses its final output token count for its entire duration. The line shows a 30-second rolling average of the mean across active requests.',
    },
    distribution: 'Distribution',
    inflight: 'In-flight avg',
    e2eLatency: 'E2E latency',
    e2eLatencyTitle: 'E2E Latency',
    interactivity: 'Interactivity',
    latencyMetric: 'Latency metric',
    points: (count?: number) =>
      count === undefined
        ? '— points'
        : `${count.toLocaleString()} ${count === 1 ? 'point' : 'points'}`,
    percentile: (metric: string) => `${metric} percentile`,
    overTime: (metric: string) => `${metric} over Time`,
    rolling: (pct: string) => `${pct} (rolling 50 req)`,
    cumulative: (pct: string, metric: string) => `Cumulative ${pct} ${metric}`,
    inverseTpot: (pct: string) => `1 / cumulative ${pct} TPOT`,
    inputLength: 'Input Sequence Length',
    outputLength: 'Output Sequence Length',
    distributionTitle: (name: string) => `${name} Distribution`,
    avgInflight: (name: string) => `Average ${name} in Flight`,
    chartView: (name: string) => `${name} chart view`,
    retrospective: "Retrospective: final observed OSL is assigned across each request's lifetime.",
    avgSeries: (name: string) => `Average ${name} in flight (30s avg)`,
    tokensPerRequest: 'Tokens / request',
  },
  zh: {
    client: '客户端',
    latencyHelp: {
      ttft: 'TTFT 是客户端从发出请求到收到首个 token 的等待时间。两条曲线分别按最近完成的 50 个请求和截至当前已完成的全部请求计算所选分位数。',
      e2e: 'E2E 延迟是客户端从发出请求到请求完成的耗时。两条曲线分别按最近完成的 50 个请求和截至当前已完成的全部请求计算所选分位数。',
      interactivity:
        '交互性表示每个用户每秒收到的输出 token 数。两条曲线分别按最近完成的 50 个请求和截至当前已完成的全部请求，计算每个输出 token 耗时（秒）的所选分位数，再取倒数。',
    },
    distributionHelp: {
      isl: '每根柱子表示输入 token 数落在该区间内的客户端请求数。对数坐标轴不显示输入 token 数为零的请求。',
      osl: '每根柱子表示输出 token 数落在该区间内的客户端请求数。对数坐标轴不显示输出 token 数为零的请求。',
    },
    inflightHelp: {
      isl: '图表按当前在途的客户端请求计算平均输入 token 数。曲线显示该均值在过去 30 秒内的滑动平均值。',
      osl: '每个在途请求在整个请求期间都按最终输出 token 数计算。曲线显示所有在途请求平均输出 token 数的 30 秒滑动平均值。',
    },
    distribution: '分布',
    inflight: '在途请求平均值',
    e2eLatency: 'E2E 延迟',
    e2eLatencyTitle: 'E2E 延迟',
    interactivity: '交互性',
    latencyMetric: '延迟指标',
    points: (count?: number) =>
      count === undefined ? '— 个数据点' : `${count.toLocaleString('zh-CN')} 个数据点`,
    percentile: (metric: string) => `${metric} 分位数`,
    overTime: (metric: string) => `${metric} 随时间变化`,
    rolling: (pct: string) => `${pct}（滚动窗口：50 个请求）`,
    cumulative: (pct: string, metric: string) => `截至当前全部请求的 ${pct} ${metric}`,
    inverseTpot: (pct: string) => `截至当前全部请求的 ${pct} TPOT 倒数`,
    inputLength: '输入序列长度',
    outputLength: '输出序列长度',
    distributionTitle: (name: string) => `${name}分布`,
    avgInflight: (name: string) => `在途请求平均 ${name}`,
    chartView: (name: string) => `${name} 图表视图`,
    retrospective: '回溯口径：按请求最终观测到的 OSL 计算，并将该值计入请求的整个存续期。',
    avgSeries: (name: string) => `在途请求平均 ${name}（30 秒滑动平均）`,
    tokensPerRequest: '每个请求的 token 数',
  },
} as const;

export function RequestMetricOverTime({
  title,
  metric,
  timeline,
  isLoading,
  latencySelector = false,
}: {
  title: string;
  metric: RequestMetric;
  timeline: RequestChartData | null | undefined;
  isLoading: boolean;
  latencySelector?: boolean;
}) {
  const locale = useLocale();
  const t = REQUEST_CARD_STRINGS[locale];
  const [percentile, setPercentile] = useState<RequestPercentile>('p90');
  const [latencyMetric, setLatencyMetric] = useState<'ttft' | 'e2e'>('ttft');
  const selectedMetric = latencySelector ? latencyMetric : metric;
  const result = useMemo(
    () =>
      timeline
        ? cachedRollingRequestMetric(timeline.requests, selectedMetric, percentile, 50)
        : null,
    [timeline, selectedMetric, percentile],
  );
  const metricLabel =
    selectedMetric === 'ttft' ? 'TTFT' : selectedMetric === 'e2e' ? t.e2eLatency : t.interactivity;
  const color =
    selectedMetric === 'ttft' ? '#f59e0b' : selectedMetric === 'e2e' ? '#a855f7' : '#06b6d4';
  const pointCount = result?.raw.length || undefined;
  const isLatency = selectedMetric !== 'interactivity';

  const controls = (
    <div className="flex items-center gap-2">
      {latencySelector && (
        <SegmentedToggle
          value={latencyMetric}
          options={LATENCY_METRIC_OPTIONS}
          onValueChange={(value) => {
            setLatencyMetric(value);
            track('inference_agentic_latency_metric_changed', { metric: value });
          }}
          ariaLabel={t.latencyMetric}
          testId="latency-metric-toggle"
        />
      )}
      <span
        className="text-xs tabular-nums text-muted-foreground"
        data-testid={`${selectedMetric}-point-count`}
      >
        {t.points(pointCount)}
      </span>
      <SegmentedToggle
        value={percentile}
        options={REQUEST_PERCENTILE_OPTIONS}
        onValueChange={(value) => {
          setPercentile(value);
          track('inference_agentic_percentile_changed', {
            metric: selectedMetric,
            percentile: value,
          });
        }}
        ariaLabel={t.percentile(metricLabel)}
        testId={`${selectedMetric}-percentile-toggle`}
      />
    </div>
  );

  return (
    <ExpandableChart
      title={`${
        latencySelector
          ? t.overTime(selectedMetric === 'e2e' ? t.e2eLatencyTitle : metricLabel)
          : title
      } · ${t.client}`}
      help={t.latencyHelp[selectedMetric]}
      controls={controls}
      testId={`${metric}-over-time-chart`}
      render={(size) => {
        if (!timeline) return isLoading ? <ChartSkeleton /> : <ChartEmpty />;
        return (
          <TimeSeriesChart
            series={[
              {
                name: t.rolling(percentile.toUpperCase()),
                data: result?.trend ?? [],
                rawData: result?.raw,
                color,
                strokeWidth: 2.5,
              },
              {
                name: isLatency
                  ? t.cumulative(percentile.toUpperCase(), metricLabel)
                  : t.inverseTpot(percentile.toUpperCase()),
                data: result?.cumulative ?? [],
                color: '#ef4444',
                strokeWidth: 3,
              },
            ]}
            durationS={timeline.durationS}
            yFmt={
              isLatency
                ? (value) => `${Number(value.toFixed(1))}s`
                : (value) => `${Number(value.toFixed(1))}`
            }
            yAxisLabel={isLatency ? `${metricLabel} (s)` : `${t.interactivity} (tok/s/user)`}
            {...size}
          />
        );
      }}
    />
  );
}

export function SequenceMetricCard({
  metric,
  timeline,
  timelineLoading,
}: {
  metric: 'isl' | 'osl';
  timeline: RequestChartData | null | undefined;
  timelineLoading: boolean;
}) {
  const locale = useLocale();
  const t = REQUEST_CARD_STRINGS[locale];
  const [view, setView] = useState<SequenceMetricView>('distribution');
  const acronym = metric.toUpperCase();
  const fullName = metric === 'isl' ? t.inputLength : t.outputLength;
  const sequenceOptions: SegmentedToggleOption<SequenceMetricView>[] = [
    { value: 'distribution', label: t.distribution },
    { value: 'inflight', label: t.inflight },
  ];
  const testPrefix = `${metric}-metric`;
  const values = useMemo(
    () =>
      timeline
        ? timeline.requests
            .map((r) => r[metric])
            .filter((v): v is number => typeof v === 'number' && Number.isFinite(v))
        : undefined,
    [timeline, metric],
  );
  const inflightData = useMemo(
    () =>
      timeline && view === 'inflight'
        ? averageSequenceLengthInFlight(timeline.requests, metric)
        : null,
    [timeline, metric, view],
  );
  return (
    <ExpandableChart
      title={`${view === 'distribution' ? t.distributionTitle(fullName) : t.avgInflight(acronym)} · ${t.client}`}
      help={view === 'distribution' ? t.distributionHelp[metric] : t.inflightHelp[metric]}
      testId={`${testPrefix}-chart`}
      controls={
        <SegmentedToggle
          value={view}
          options={sequenceOptions.map((option) => ({
            ...option,
            testId: `${testPrefix}-${option.value}`,
          }))}
          onValueChange={(value) => {
            setView(value);
            track('inference_agentic_sequence_metric_view_changed', { metric, view: value });
          }}
          ariaLabel={t.chartView(acronym)}
          testId={`${testPrefix}-toggle`}
          buttonClassName="px-2 py-1 text-xs"
        />
      }
      render={(size) => {
        if (view === 'distribution') {
          if (values && values.length > 0)
            return (
              <Distribution values={values} unit={locale === 'zh' ? 'token' : 'tokens'} {...size} />
            );
          return timelineLoading ? <ChartSkeleton /> : <ChartEmpty />;
        }
        if (!timeline) return timelineLoading ? <ChartSkeleton /> : <ChartEmpty />;
        const raw = inflightData ?? [];
        return (
          <div>
            {metric === 'osl' && (
              <p className="mb-2 text-xs text-muted-foreground">{t.retrospective}</p>
            )}
            <TimeSeriesChart
              series={[
                {
                  name: t.avgSeries(acronym),
                  data: timeRollingAverage(raw, 30),
                  rawData: raw,
                  color: metric === 'isl' ? '#3b82f6' : '#a855f7',
                  strokeWidth: 2.5,
                },
              ]}
              durationS={timeline.durationS}
              yAxisLabel={t.tokensPerRequest}
              {...size}
            />
          </div>
        );
      }}
    />
  );
}
