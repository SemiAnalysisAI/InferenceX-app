'use client';

import { useMemo, useState } from 'react';

import type { TelemetryOverlaySeries } from '@/components/gpu-power/GpuPowerChart';
import { GpuTelemetryPanels } from '@/components/gpu-power/GpuTelemetryPanels';
import { toAbsoluteMs } from '@/components/gpu-power/telemetry-smoothing';
import { EmptyState } from '@/components/ui/empty-state';
import { Label } from '@/components/ui/label';
import { RetryableQueryError } from '@/components/ui/retryable-query-error';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useGpuMetricsPoint, type GpuMetricSeries } from '@/hooks/api/use-gpu-metrics-point';
import { useTraceServerMetrics } from '@/hooks/api/use-trace-server-metrics';

import { availableOverlaySources } from './overlay-sources';
import { useInferenceAnalyticsContext } from '@/components/inference/InferenceContext';
import { track } from '@/lib/analytics/analytics';
import { useLocale } from '@/lib/i18n/use-locale';

const STRINGS = {
  en: {
    loading: 'Loading PowerX telemetry…',
    error: 'Failed to load PowerX telemetry',
    missing:
      'No PowerX telemetry is stored for benchmark point #{id}. Telemetry may not have been collected or ingested.',
    series: 'Telemetry series',
    sharedNote:
      'This series covers the whole benchmark job, including server start-up and warm-up, so summary rows below span more than the measured serving window.',
    overlayToggle: 'Overlay server metric',
    overlayNone: 'None',
    overlayLoading: 'Loading server metrics…',
    overlayError: 'Server metrics failed to load; overlays are unavailable.',
    overlayUnavailable: 'This point has no server-metric series to overlay',
    overlayAligned: 'The overlay is aligned to the telemetry by wall-clock timestamps.',
    overlayRelative:
      'The trace has no wall-clock timestamps, so the overlay and the telemetry are both aligned at their own t=0.',
  },
  zh: {
    loading: '正在加载 PowerX 遥测数据……',
    error: 'PowerX 遥测数据加载失败',
    missing: '基准测试数据点 #{id} 没有存储的 PowerX 遥测数据。遥测数据可能尚未采集或入库。',
    series: '遥测序列',
    sharedNote:
      '该序列覆盖整个基准测试任务，包括服务启动与 warmup 阶段，因此下方统计范围大于实际测量的服务窗口。',
    overlayToggle: '叠加服务端指标',
    overlayNone: '无',
    overlayLoading: '正在加载服务端指标……',
    overlayError: '服务端指标加载失败，无法叠加显示。',
    overlayUnavailable: '该数据点没有可叠加的服务端指标序列',
    overlayAligned: '叠加曲线已按绝对时间戳与遥测数据对齐。',
    overlayRelative: 'trace 缺少绝对时间戳，因此叠加曲线与遥测数据均从各自的 t=0 开始对齐。',
  },
} as const;

interface Props {
  id: number;
  enabled: boolean;
  /** Omitted for a run whose pools are on different chips: its traces draw no rated lines. */
  hardware?: string;
  serverMetricsEnabled?: boolean;
}

function seriesLabel(series: GpuMetricSeries, total: number): string {
  return total > 1 ? `${series.artifactName} · ${series.fileName}` : series.artifactName;
}

export function PowerTelemetryView({ id, enabled, hardware, serverMetricsEnabled = true }: Props) {
  const locale = useLocale();
  const analyticsContext = useInferenceAnalyticsContext();
  const t = STRINGS[locale];
  const query = useGpuMetricsPoint(id, enabled);
  const seriesList = query.data?.series ?? [];

  const [seriesSelection, setSeriesSelection] = useState<{ id: number; seriesId: number } | null>(
    null,
  );
  const selectedSeries =
    (seriesSelection?.id === id
      ? seriesList.find((series) => series.id === seriesSelection.seriesId)
      : undefined) ?? seriesList[0];

  const metricsQuery = useTraceServerMetrics(id, enabled && serverMetricsEnabled);
  const serverMetrics = metricsQuery.data;
  const overlaySources = useMemo(() => availableOverlaySources(serverMetrics), [serverMetrics]);
  const [overlaySelection, setOverlaySelection] = useState<{ id: number; key: string } | null>(
    null,
  );
  const overlayKey = overlaySelection?.id === id ? overlaySelection.key : 'none';
  const overlaySource = overlaySources.find((source) => source.key === overlayKey) ?? null;
  const overlayAbsolute = Boolean(serverMetrics && serverMetrics.startNs > 0);
  const overlay = useMemo<TelemetryOverlaySeries | null>(() => {
    if (!overlaySource || !serverMetrics || !selectedSeries) return null;
    const originMs = overlayAbsolute
      ? serverMetrics.startNs / 1e6
      : new Date(selectedSeries.startedAt).getTime();
    return {
      label: overlaySource.label[locale],
      unit: overlaySource.unit,
      color: overlaySource.color,
      points: toAbsoluteMs(overlaySource.points(serverMetrics), originMs),
    };
  }, [overlaySource, serverMetrics, selectedSeries, overlayAbsolute, locale]);
  const overlayNote = ((): string | null => {
    if (metricsQuery.isLoading) return t.overlayLoading;
    if (metricsQuery.isError) return t.overlayError;
    if (overlaySources.length === 0) return t.overlayUnavailable;
    if (!overlay) return null;
    return overlayAbsolute ? t.overlayAligned : t.overlayRelative;
  })();

  if (!enabled) return null;

  if (query.isLoading) {
    return <EmptyState data-testid="power-telemetry-loading">{t.loading}</EmptyState>;
  }
  if (query.isError && !query.data) {
    return (
      <RetryableQueryError
        message={t.error}
        analyticsEvent="inference_agentic_power_telemetry_retry_clicked"
        onRetry={query.refetch}
        testId="power-telemetry-query-error"
      />
    );
  }
  if (!selectedSeries) {
    return (
      <EmptyState data-testid="power-telemetry-missing">
        {t.missing.replace('{id}', String(id))}
      </EmptyState>
    );
  }

  return (
    <div className="flex flex-col gap-4" data-testid="power-telemetry-view">
      <GpuTelemetryPanels
        series={selectedSeries}
        hardware={hardware}
        ratedReferences={hardware !== undefined}
        analyticsPrefix="inference_agentic_power"
        analyticsProps={{ id }}
        note={t.sharedNote}
        overlay={overlay}
        selector={
          seriesList.length > 1 && (
            <div className="space-y-1 min-w-0">
              <Label htmlFor="power-telemetry-series-select">{t.series}</Label>
              <Select
                value={String(selectedSeries.id)}
                onValueChange={(value) => {
                  track('inference_agentic_power_series_selected', {
                    ...analyticsContext,
                    id,
                    series_id: Number(value),
                  });
                  setSeriesSelection({ id, seriesId: Number(value) });
                }}
              >
                <SelectTrigger
                  id="power-telemetry-series-select"
                  size="sm"
                  className="w-full truncate"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {seriesList.map((series) => (
                    <SelectItem key={series.id} value={String(series.id)}>
                      {seriesLabel(series, seriesList.length)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )
        }
        footer={
          serverMetricsEnabled && (
            <div className="mt-3 flex flex-wrap items-end gap-x-3 gap-y-1">
              <div className="space-y-1">
                <Label htmlFor="power-telemetry-overlay">{t.overlayToggle}</Label>
                <Select
                  value={overlayKey}
                  disabled={overlaySources.length === 0}
                  onValueChange={(value) => {
                    track('inference_agentic_power_overlay_changed', { id, source: value });
                    setOverlaySelection({ id, key: value });
                  }}
                >
                  <SelectTrigger
                    id="power-telemetry-overlay"
                    data-testid="power-telemetry-overlay-select"
                    size="sm"
                    className="w-full sm:w-64"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">{t.overlayNone}</SelectItem>
                    {overlaySources.map((source) => (
                      <SelectItem key={source.key} value={source.key}>
                        {source.label[locale]} ({source.unit})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {overlayNote && (
                <span
                  className="pb-2 text-xs text-muted-foreground"
                  data-testid="power-telemetry-overlay-note"
                >
                  {overlayNote}
                </span>
              )}
            </div>
          )
        }
      />
    </div>
  );
}
