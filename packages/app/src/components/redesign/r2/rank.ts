'use client';

import { useMemo } from 'react';

import { useInferenceData } from '@/components/inference/InferenceContext';
import { METRIC_REGISTRY } from '@/components/inference/metric-registry';
import type { ChartDefinition, InferenceData } from '@/components/inference/types';
import { getHardwareConfig } from '@/lib/catalog/constants';
import { getNestedYValue } from '@/lib/charts/chart-utils';
import { getDisplayLabel } from '@/lib/shared/utils';

/** The four metrics the Leaderboard First tabs switch between. */
export interface MetricTab {
  metric: string;
  short: string;
  shortZh: string;
  label: string;
  labelZh: string;
  /** How one y value reads in a sentence. */
  phrase: (value: number, locale: 'en' | 'zh') => string;
}

const compact = (value: number, locale: 'en' | 'zh', unit: string) => {
  if (!Number.isFinite(value) || value <= 0) return locale === 'zh' ? '无数据' : 'no data';
  const formatted = new Intl.NumberFormat(locale === 'zh' ? 'zh-CN' : 'en-US', {
    notation: value >= 10_000 ? 'compact' : 'standard',
    maximumFractionDigits: value >= 10_000 ? 2 : value >= 100 ? 0 : value >= 10 ? 1 : 2,
    minimumFractionDigits: 0,
  }).format(value);
  return `${formatted} ${unit}`;
};

export const METRIC_TABS: readonly MetricTab[] = [
  {
    metric: 'y_tokensPerDollarH',
    short: 'Tokens/$',
    shortZh: '每美元 token',
    label: 'Total tokens per $1 TCO',
    labelZh: '每 1 美元 TCO 的总 token',
    phrase: (value, locale) =>
      compact(value, locale, locale === 'zh' ? 'tokens / $1 TCO' : 'tokens per $1 TCO'),
  },
  {
    metric: 'y_tpPerGpu',
    short: 'Tok/s/chip',
    shortZh: '每芯片吞吐',
    label: 'Token throughput per chip',
    labelZh: '每芯片 token 吞吐',
    phrase: (value, locale) =>
      compact(value, locale, locale === 'zh' ? 'tok/s/chip' : 'tok/s per chip'),
  },
  {
    metric: 'y_tpPerMw',
    short: 'Tok/s/MW',
    shortZh: '每兆瓦吞吐',
    label: 'Token throughput per all-in MW',
    labelZh: '每全电源配置兆瓦吞吐',
    phrase: (value, locale) =>
      compact(value, locale, locale === 'zh' ? 'tok/s/MW' : 'tok/s per MW'),
  },
  {
    metric: 'y_costh',
    short: '$/M tok',
    shortZh: '每百万 token 成本',
    label: 'Cost per million total tokens',
    labelZh: '每百万总 token 成本',
    phrase: (value, locale) =>
      `$${compact(value, locale, locale === 'zh' ? '/ 百万 token' : 'per million tokens')}`,
  },
];

/** A bare number for dense rows, e.g. 2.98B. */
export function compactNumber(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '—';
  return new Intl.NumberFormat('en-US', {
    notation: value >= 10_000 ? 'compact' : 'standard',
    maximumFractionDigits: value >= 10_000 ? 2 : value >= 100 ? 0 : 1,
  }).format(value);
}

export function metricTabFor(metric: string): MetricTab {
  return METRIC_TABS.find((tab) => tab.metric === metric) ?? METRIC_TABS[0];
}

/** Lower is better only for the cost tab. */
export function metricHigherIsBetter(metric: string): boolean {
  const key = metric.replace(/^y_/, '');
  const entry = METRIC_REGISTRY[key as keyof typeof METRIC_REGISTRY];
  return entry?.polarity !== 'lower';
}

export interface RankRow {
  hwKey: string;
  label: string;
  gpu: string;
  /** Best y for this system in the drawn scope. */
  value: number;
  /** Interactivity (tok/s per user) at that point. */
  x: number;
  /** Share of the leader's value, 0..1. */
  share: number;
  /** Ratio to the system one place down. */
  ratio: number | null;
  runDate: string;
}

function bestPointFor(
  points: InferenceData[],
  field: string,
  higherIsBetter: boolean,
): { point: InferenceData; value: number; x: number } | null {
  let best: { point: InferenceData; value: number; x: number } | null = null;
  for (const point of points) {
    if (point.roof || point.hidden || point.powerVariant) continue;
    const value = getNestedYValue(point, field);
    if (!Number.isFinite(value) || value <= 0) continue;
    if (best === null || (higherIsBetter ? value > best.value : value < best.value)) {
      best = { point, value, x: point.x };
    }
  }
  return best;
}

/**
 * Ranked systems for the metric currently drawn. Reads the same graph data the chart draws, so a
 * rank card and the featured series cannot disagree.
 */
export function useRankRows(metric = 'y_tokensPerDollarH'): RankRow[] {
  const { graphs } = useInferenceData();
  const higherIsBetter = metricHigherIsBetter(metric);

  return useMemo(() => {
    const graph =
      graphs.find((candidate) => candidate.chartDefinition.chartType === 'interactivity') ??
      graphs[0];
    if (!graph) return [];
    const field = graph.chartDefinition[metric as keyof ChartDefinition] as string | undefined;
    if (!field) return [];

    const byHardware = new Map<string, InferenceData[]>();
    for (const point of graph.data) {
      if (!point.hwKey) continue;
      const bucket = byHardware.get(point.hwKey);
      if (bucket) bucket.push(point);
      else byHardware.set(point.hwKey, [point]);
    }

    const rows: RankRow[] = [];
    for (const [hwKey, points] of byHardware) {
      const best = bestPointFor(points, field, higherIsBetter);
      if (!best) continue;
      const config = getHardwareConfig(hwKey, graph.model);
      rows.push({
        hwKey,
        label: getDisplayLabel(config),
        gpu: config.gpu,
        value: best.value,
        x: best.x,
        share: 1,
        ratio: null,
        runDate: best.point.date,
      });
    }

    rows.sort((a, b) => (higherIsBetter ? b.value - a.value : a.value - b.value));
    const leader = rows[0]?.value ?? 1;
    return rows.map((row, index) => {
      const next = rows[index + 1];
      const ratio =
        next && row.value > 0
          ? higherIsBetter
            ? row.value / next.value
            : next.value / row.value
          : null;
      return { ...row, share: leader > 0 ? row.value / leader : 0, ratio };
    });
  }, [graphs, metric, higherIsBetter]);
}

export function formatInteractivity(x: number, locale: 'en' | 'zh'): string {
  if (!Number.isFinite(x) || x <= 0) return locale === 'zh' ? '未知' : 'unknown';
  const formatted = new Intl.NumberFormat(locale === 'zh' ? 'zh-CN' : 'en-US', {
    maximumFractionDigits: x >= 100 ? 0 : 1,
  }).format(x);
  return locale === 'zh' ? `${formatted} tok/s/用户` : `${formatted} tok/s per user`;
}
