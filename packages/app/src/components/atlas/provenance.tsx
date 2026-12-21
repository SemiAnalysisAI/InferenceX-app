'use client';

import { useState } from 'react';
import { ArrowUpRight, Link2, Quote, CalendarDays } from 'lucide-react';
import {
  useInferenceFilters,
  useInferenceDisplay,
  useInferenceData,
} from '@/components/inference/InferenceContext';
import type { InferenceData, RenderableGraph } from '@/components/inference/types';
import { useChartExport } from '@/hooks/useChartExport';
import { useLocale } from '@/lib/i18n/use-locale';
import { getModelLabel, getScenarioLabel } from '@/lib/catalog/data-mappings';
import { getHardwareConfig } from '@/lib/catalog/constants';
import { track } from '@/lib/analytics/analytics';
import { buildShareUrl } from '@/lib/routing/url-state';
import { getDisplayLabel, updateRepoUrl } from '@/lib/shared/utils';
import { metricLabel, xAxisLabel } from '@/lib/charts/chart-utils';
import { useChartHref } from './controls';
import { useUrlState } from '@/hooks/useUrlState';
import { focusedPoint } from './selection';

export function Provenance({
  graph,
  rows,
  chartId,
  home = false,
  compact = false,
  embedded = false,
}: {
  graph: RenderableGraph;
  rows: InferenceData[];
  chartId: string;
  home?: boolean;
  compact?: boolean;
  embedded?: boolean;
}) {
  const locale = useLocale(),
    zh = locale === 'zh';
  const { selectedRunId, selectedRunDate, selectedModel, selectedScenario } = useInferenceFilters();
  const { availableRuns } = useInferenceData();
  const { selectedYAxisMetric } = useInferenceDisplay();
  const [message, setMessage] = useState('');
  const { exportToImage, isExporting } = useChartExport({ chartId, hideLegend: compact });
  const href = useChartHref();
  const { getUrlParam } = useUrlState();
  const focus = getUrlParam('i_focus');
  const point = compact
    ? rows[0]
    : focusedPoint(rows, focus, getUrlParam('i_focus_date') || selectedRunDate);
  const date =
    (point?.run_url && (point.actualDate || point.curve_date || point.date)) || selectedRunDate;
  const run = point?.run_url || availableRuns?.[selectedRunId]?.runUrl;
  const source = run && /^https?:\/\//u.test(run) ? updateRepoUrl(run) : null;
  const description = [
    getModelLabel(selectedModel),
    (compact || focus) && point && getDisplayLabel(getHardwareConfig(point.hwKey, point.model)),
    getScenarioLabel(selectedScenario, locale),
    metricLabel(graph.chartDefinition, selectedYAxisMetric, locale),
    date,
  ]
    .filter(Boolean)
    .join(' · ');
  async function copy(cite: boolean) {
    const url = new URL(home ? href : embedded ? location.href : buildShareUrl(), location.origin);
    if (compact && point) url.searchParams.set('i_focus', point.hwKey);
    if (!embedded && !home) {
      if (selectedRunDate) url.searchParams.set('g_rundate', selectedRunDate);
      if (selectedRunId) url.searchParams.set('g_runid', selectedRunId);
    }
    const citation = ['SemiAnalysis, InferenceX', description, source, url.href]
      .filter(Boolean)
      .join(', ');
    track('atlas_reference_copied', { cite });
    try {
      await navigator.clipboard.writeText(cite ? citation : url.href);
      setMessage(zh ? '已复制' : 'Copied');
    } catch {
      setMessage(zh ? '无法复制' : 'Copy failed');
    }
    setTimeout(() => setMessage(''), 2200);
  }
  async function csv() {
    const { inferenceChartToCsv } = await import('@/lib/export/csv-export-helpers');
    const { exportToCsv } = await import('@/lib/export/csv-export');
    const result = inferenceChartToCsv(rows, graph.model, graph.sequence, [], {
      yHeader: metricLabel(graph.chartDefinition, selectedYAxisMetric, 'en'),
      yPath: graph.chartDefinition[selectedYAxisMetric] as string,
      xHeader: xAxisLabel(graph.chartDefinition, 'en'),
    });
    exportToCsv(`InferenceX_${selectedModel}_${date}`, result.headers, result.rows);
    track('atlas_csv_downloaded', { metric: selectedYAxisMetric });
  }
  return (
    <div className="atlas-source">
      <span>
        <CalendarDays size={14} />
        <time>{date}</time>
      </span>
      {source && (
        <a href={source} target="_blank" rel="noopener noreferrer">
          {zh ? '测试记录' : 'Run'}
          <ArrowUpRight size={13} />
        </a>
      )}
      <div>
        <button onClick={csv}>CSV</button>
        <button disabled={isExporting} onClick={() => exportToImage()}>
          PNG
        </button>
        <button onClick={() => copy(true)}>
          <Quote size={14} />
          {zh ? '引用' : 'Cite'}
        </button>
        <button onClick={() => copy(false)}>
          <Link2 size={14} />
          {zh ? '复制链接' : 'Copy link'}
        </button>
      </div>
      <output aria-live="polite">{message}</output>
    </div>
  );
}
