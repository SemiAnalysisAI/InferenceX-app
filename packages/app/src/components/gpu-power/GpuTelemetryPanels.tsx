'use client';

import { emphasizeSeries } from '@/lib/d3-chart/series-emphasis';
import { useMemo, useRef, useState, type ReactNode } from 'react';

import type { ParsedPoint } from '@/components/gpu-power/chart-data';
import GpuMetricsChart, {
  allInWattsForHardware,
  GPU_COLORS,
  type TelemetryOverlaySeries,
} from '@/components/gpu-power/GpuPowerChart';
import GpuStatsTable from '@/components/gpu-power/GpuStatsTable';
import { TelemetryDisplayControls } from '@/components/gpu-power/TelemetryDisplayControls';
import {
  DEFAULT_TELEMETRY_DISPLAY,
  type TelemetryDisplayState,
} from '@/components/gpu-power/telemetry-smoothing';
import type { GpuMetricSeries } from '@semianalysisai/inferencex-db/queries/gpu-metrics';
import {
  type GpuMetricKey,
  ALL_METRIC_OPTIONS,
  getAvailableMetrics,
  getGpuMetricLabel,
} from '@/components/gpu-power/types';
import { Card } from '@/components/ui/card';
import ChartLegend from '@/components/ui/chart-legend';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { track } from '@/lib/analytics/analytics';
import { useLocale } from '@/lib/i18n/use-locale';
import { computeHiddenToggle } from '@/lib/shared/toggle-set';

const STRINGS = {
  en: {
    metric: 'Metric',
    vendor: 'Collector',
    samples: 'Samples',
    chips: 'Chips',
    interval: 'Sample interval',
    window: 'Recorded window',
    perGpuStats: 'Per-Chip Statistics',
    chip: 'Chip',
    secondsUnit: 's',
    allInLine: 'All-in provisioned line',
    allInHelp:
      'Dashed reference at the all-in provisioned utility power per chip from the hardware registry (SemiAnalysis Datacenter Industry Model). Off by default because it compresses the traces.',
  },
  zh: {
    metric: '指标',
    vendor: '采集器',
    samples: '样本数',
    chips: '芯片数',
    interval: '采样间隔',
    window: '记录时间窗口',
    perGpuStats: '单芯片统计信息',
    chip: '芯片',
    secondsUnit: '秒',
    allInLine: '整体预配功耗参考线',
    allInHelp:
      '以虚线标出硬件注册表中每芯片的整体预配功耗，即市电侧的 all-in 功率（SemiAnalysis 数据中心行业模型）。默认关闭，因为它会压缩曲线的纵向分辨率。',
  },
} as const;

/**
 * One telemetry series as these panels draw it: a stored AgentX series, or a series adapted from
 * another source such as a VideoGenX power document. Without `stats` the per-chip table computes
 * them from `data`.
 */
export type TelemetrySeries = Pick<
  GpuMetricSeries,
  | 'artifactName'
  | 'vendor'
  | 'sampleIntervalS'
  | 'sampleCount'
  | 'gpuCount'
  | 'startedAt'
  | 'endedAt'
  | 'sidecars'
  | 'data'
> & { id: number | string; stats?: GpuMetricSeries['stats'] };

const VENDOR_LABEL: Record<string, string> = { nvidia: 'nvidia-smi', amd: 'amd-smi' };

export function collectorLabel(series: Pick<TelemetrySeries, 'vendor' | 'sidecars'>): string {
  const context = series.sidecars?.context;
  const producer =
    context && typeof context === 'object' ? (context as { producer?: unknown }).producer : null;
  if (typeof producer === 'string' && producer.trim() !== '') return producer;
  return VENDOR_LABEL[series.vendor] ?? series.vendor;
}

/** Reader-facing collector name; the raw producer id stays in the title attribute. */
function collectorDisplayName(producer: string): string {
  if (/dcgm/iu.test(producer)) return 'NVIDIA DCGM';
  if (/amd-smi|amdsmi|rocm-smi/iu.test(producer)) return 'AMD SMI';
  if (/amd_device_metrics_exporter|amd-device-metrics-exporter/iu.test(producer))
    return 'AMD Device Metrics Exporter';
  if (/nvidia-smi|nvml/iu.test(producer)) return 'nvidia-smi';
  return producer;
}

interface Props {
  series: TelemetrySeries;
  /** The chip every trace runs on; omit it when the traces may be on different chips. */
  hardware?: string;
  /** False to draw no rated reference lines (a mixed-hardware run lists only one chip). */
  ratedReferences?: boolean;
  /** Event prefix (`<prefix>_metric_changed`, …) and properties every event carries. */
  analyticsPrefix: string;
  analyticsProps: Record<string, string | number>;
  /** Caption after the metric name: what span of the job the series covers. */
  note: string;
  /** Label of the recorded-window summary field; defaults to "Recorded window". */
  windowLabel?: string;
  /** Scope line above the per-chip table; defaults to the table's full-record note. */
  statsScope?: string;
  /** Rendered before the metric select, such as a series picker. */
  selector?: ReactNode;
  /** Rendered after the display controls, such as a server-metric overlay picker. */
  footer?: ReactNode;
  overlay?: TelemetryOverlaySeries | null;
}

/**
 * The PowerX per-chip telemetry view of one series: summary, metric and smoothing controls, the
 * per-chip chart with its legend, and per-chip statistics. Data-agnostic, so AgentX points and
 * VideoGenX deployments draw the same view.
 */
export function GpuTelemetryPanels({
  series,
  hardware,
  ratedReferences,
  analyticsPrefix,
  analyticsProps,
  note,
  windowLabel,
  statsScope,
  selector,
  footer,
  overlay = null,
}: Props) {
  const locale = useLocale();
  const t = STRINGS[locale];
  const data = series.data;
  const availableMetrics = useMemo(() => getAvailableMetrics(data), [data]);

  const [metricSelection, setMetricSelection] = useState<GpuMetricKey>('power');
  const metricKey: GpuMetricKey = availableMetrics.some((m) => m.key === metricSelection)
    ? metricSelection
    : (availableMetrics[0]?.key ?? 'power');
  const metricConfig = ALL_METRIC_OPTIONS.find((m) => m.key === metricKey)!;
  const plot = useRef<HTMLDivElement>(null);
  const gpuKeys = useMemo(
    () =>
      [...new Set(data.filter((row) => Number.isFinite(row[metricKey])).map((row) => row.index))]
        .toSorted((a, b) => a - b)
        .map(String),
    [data, metricKey],
  );
  const [hiddenSelection, setHiddenSelection] = useState<{
    seriesId: TelemetrySeries['id'];
    hidden: Set<string>;
  } | null>(null);
  const hiddenGpus = useMemo(() => {
    const hidden = hiddenSelection?.seriesId === series.id ? hiddenSelection.hidden : null;
    return hidden && gpuKeys.some((key) => !hidden.has(key)) ? hidden : new Set<string>();
  }, [hiddenSelection, series.id, gpuKeys]);
  const visibleGpus = useMemo(
    () => new Set(gpuKeys.filter((key) => !hiddenGpus.has(key)).map(Number)),
    [gpuKeys, hiddenGpus],
  );
  const highlight = (key: string | null) => {
    emphasizeSeries(plot.current, key);
    emphasizeSeries<ParsedPoint>(
      plot.current,
      key,
      '.point',
      (point, _, id) => String(point.gpuIndex) === id,
    );
  };
  const toggleGpu = (key: string, hide = false) => {
    highlight(null);
    track(`${analyticsPrefix}_gpu_toggled`, { ...analyticsProps, gpu_index: Number(key) });
    setHiddenSelection({
      seriesId: series.id,
      hidden: computeHiddenToggle(gpuKeys, hiddenGpus, key, hide),
    });
  };
  const [isLegendExpanded, setIsLegendExpanded] = useState(true);
  const [display, setDisplay] = useState<TelemetryDisplayState>(DEFAULT_TELEMETRY_DISPLAY);
  const [showAllIn, setShowAllIn] = useState(false);

  const durationS = Math.max(
    0,
    (new Date(series.endedAt).getTime() - new Date(series.startedAt).getTime()) / 1000,
  );
  const numberLocale = locale === 'zh' ? 'zh-CN' : undefined;

  return (
    <>
      <Card>
        <dl className="mb-4 grid grid-cols-2 gap-x-4 gap-y-3 text-sm sm:grid-cols-3 lg:grid-cols-5">
          <div className="min-w-0">
            <dt className="text-xs text-muted-foreground">{t.vendor}</dt>
            <dd className="font-medium break-words" title={collectorLabel(series)}>
              {collectorDisplayName(collectorLabel(series))}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-xs text-muted-foreground">{t.samples}</dt>
            <dd className="font-medium tabular-nums" data-testid="power-telemetry-sample-count">
              {series.sampleCount.toLocaleString(numberLocale)}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-xs text-muted-foreground">{t.chips}</dt>
            <dd className="font-medium tabular-nums">{series.gpuCount}</dd>
          </div>
          <div className="min-w-0">
            <dt className="text-xs text-muted-foreground">{t.interval}</dt>
            <dd className="font-medium tabular-nums">
              {series.sampleIntervalS === null
                ? '—'
                : `${series.sampleIntervalS.toFixed(2)} ${t.secondsUnit}`}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-xs text-muted-foreground">{windowLabel ?? t.window}</dt>
            <dd className="font-medium tabular-nums">
              {new Date(series.startedAt).toLocaleTimeString(numberLocale)} ·{' '}
              {Math.round(durationS).toLocaleString(numberLocale)} {t.secondsUnit}
            </dd>
          </div>
        </dl>
        <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] items-end gap-3">
          {selector}
          <div className="space-y-1">
            <Label htmlFor="power-telemetry-metric-select">{t.metric}</Label>
            <Select
              value={metricKey}
              onValueChange={(value) => {
                track(`${analyticsPrefix}_metric_changed`, { ...analyticsProps, metric: value });
                setMetricSelection(value as GpuMetricKey);
              }}
            >
              <SelectTrigger
                id="power-telemetry-metric-select"
                data-testid="power-telemetry-metric-select"
                size="sm"
                className="w-full sm:w-56"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {availableMetrics.map((m) => (
                  <SelectItem key={m.key} value={m.key}>
                    {getGpuMetricLabel(m, locale)} ({m.unit})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <TelemetryDisplayControls
          value={display}
          onChange={setDisplay}
          analyticsPrefix={analyticsPrefix}
          idPrefix="power-telemetry-display"
          className="mt-3 border-t border-border/60 pt-3"
        />
        {footer}
      </Card>

      <Card ref={plot} className="relative" data-testid="power-telemetry-chart">
        <GpuMetricsChart
          data={data}
          visibleGpus={visibleGpus}
          metricKey={metricKey}
          artifactName={series.artifactName}
          hardware={hardware}
          ratedReferences={ratedReferences}
          maxPoints={2000}
          display={display}
          overlay={overlay}
          showAllIn={showAllIn}
          legendElement={
            <ChartLegend
              variant="sidebar"
              legendItems={gpuKeys.map((key) => ({
                name: `${t.chip} ${key}`,
                hw: key,
                label: `${t.chip} ${key}`,
                color: GPU_COLORS[Number(key) % GPU_COLORS.length],
                lineDasharray: 'none',
                isActive: !hiddenGpus.has(key),
                onClick: toggleGpu,
              }))}
              onItemHover={display.series === 'mean' ? undefined : highlight}
              onItemHoverEnd={() => highlight(null)}
              onItemRemove={(key) => toggleGpu(key, true)}
              isLegendExpanded={isLegendExpanded}
              onExpandedChange={(expanded) => {
                setIsLegendExpanded(expanded);
                track(`${analyticsPrefix}_legend_expanded`, {
                  ...analyticsProps,
                  enabled: expanded,
                });
              }}
              switches={
                metricKey === 'power' && hardware && allInWattsForHardware(hardware) !== null
                  ? [
                      {
                        id: 'power-telemetry-all-in',
                        label: t.allInLine,
                        checked: showAllIn,
                        onCheckedChange: (checked) => {
                          setShowAllIn(checked);
                          track(`${analyticsPrefix}_all_in_toggled`, {
                            ...analyticsProps,
                            enabled: checked,
                          });
                        },
                        infoTooltip: t.allInHelp,
                      },
                    ]
                  : undefined
              }
              reset={{
                id: 'power-telemetry-show-all-chips',
                disabled: visibleGpus.size === gpuKeys.length,
                onClick: () => {
                  highlight(null);
                  track(`${analyticsPrefix}_gpu_reset_filter`, analyticsProps);
                  setHiddenSelection(null);
                },
              }}
            />
          }
          caption={
            <span className="text-xs text-muted-foreground">
              {getGpuMetricLabel(metricConfig, locale)} · {note}
            </span>
          }
        />
      </Card>

      <Card>
        <h3 className="mb-2 text-sm font-medium">{t.perGpuStats}</h3>
        <GpuStatsTable
          data={data}
          metricKey={metricKey}
          storedStats={series.stats}
          scope={statsScope}
        />
      </Card>
    </>
  );
}
