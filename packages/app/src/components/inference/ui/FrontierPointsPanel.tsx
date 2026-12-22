'use client';

import { ChartButtons } from '@/components/ui/chart-buttons';
import * as d3 from 'd3';
import { useMemo } from 'react';

import { useInferenceAnalyticsContext } from '@/components/inference/InferenceContext';
import { Heading } from '@/components/ui/heading';
import { useUnofficialRun } from '@/providers/unofficial-run-provider';
import { exportToCsv } from '@/lib/export/csv-export';
import { overlayRunColor, overlayRunIndex } from '@/lib/charts/overlay-run-style';
import { useLocale } from '@/lib/i18n/use-locale';
import { cn } from '@/lib/shared/utils';
import type { InferenceData } from '../types';
import {
  FRONTIER_ACTIVE_TOKEN_HEADERS,
  FRONTIER_EXPORT_HEADERS,
  FRONTIER_QUERY_SPLIT_HEADERS,
  frontierActiveTokenRow,
  frontierExportRow,
  frontierQuerySplitRow,
} from '../utils/frontier-points';
import { cachedShareLabel, querySplitLabel } from '../utils/inference-table-data';
import { runAttemptFromUrl, runIdFromUrl } from '../utils/powerTimeline';
import { pointTopologyKey, topologyLabel } from '../utils/topology-filter';

const STRINGS = {
  en: {
    title: 'Frontier Points',
    hardware: 'Hardware',
    config: 'Configuration',
    concurrency: 'Conc.',
    run: 'Run',
    date: 'Date',
    attempt: (attempt: number) => `attempt ${attempt}`,
    unofficial: 'unofficial',
    noRun: 'No run recorded',
    totalToken: 'J/total token',
    cachedShare: 'Cached prompt share',
    querySplit: 'Split by',
    queryRequests: 'Queries',
  },
  zh: {
    title: '前沿点',
    hardware: '硬件',
    config: '配置',
    concurrency: '并发',
    run: '运行',
    date: '日期',
    attempt: (attempt: number) => `第 ${attempt} 次尝试`,
    unofficial: '非官方',
    noRun: '未记录运行',
    totalToken: 'J/总 token',
    cachedShare: '提示词缓存占比',
    querySplit: '分摊依据',
    queryRequests: '请求数',
  },
};

const number = d3.format(',.4~g');

export default function FrontierPointsPanel({
  chartId,
  eligible,
  frontier,
  xLabel,
  yLabel,
  overlayPoints,
  hardwareLabel,
  hardwareColor,
  cachedShare = false,
  querySplit = false,
}: {
  chartId: string;
  eligible: readonly InferenceData[];
  frontier: readonly InferenceData[];
  xLabel: string;
  yLabel: string;
  overlayPoints: readonly InferenceData[];
  hardwareLabel: (point: InferenceData) => string;
  hardwareColor: (point: InferenceData) => string;
  /** Y is J per active token: each value names its J per total token and its cached prompt share's source. */
  cachedShare?: boolean;
  /** Y is a median or P90 per query: each value names its request split's source and request count. */
  querySplit?: boolean;
}) {
  const locale = useLocale();
  const analyticsContext = useInferenceAnalyticsContext();
  const t = STRINGS[locale];
  const { runIndexByUrl } = useUnofficialRun();
  const overlaySet = useMemo(() => new Set(overlayPoints), [overlayPoints]);
  const topologies = useMemo(() => [...new Set(eligible.map(pointTopologyKey))], [eligible]);
  const sectionId = `${chartId}-frontier-points`;
  const colorOf = (point: InferenceData) =>
    overlaySet.has(point)
      ? overlayRunColor(overlayRunIndex(point.run_url, runIndexByUrl))
      : hardwareColor(point);

  const exportCsv = () => {
    exportToCsv(
      'InferenceX_frontier_points',
      [
        ...FRONTIER_EXPORT_HEADERS,
        'unofficial',
        ...(cachedShare ? FRONTIER_ACTIVE_TOKEN_HEADERS : []),
        ...(querySplit ? FRONTIER_QUERY_SPLIT_HEADERS : []),
      ],
      frontier.map((point) => [
        ...frontierExportRow(point),
        overlaySet.has(point),
        ...(cachedShare ? frontierActiveTokenRow(point) : []),
        ...(querySplit ? frontierQuerySplitRow(point) : []),
      ]),
      [`x: ${xLabel}`, `y: ${yLabel}`],
    );
  };

  return (
    <section
      id={sectionId}
      className="mt-4 min-w-0 space-y-3 border-t pt-4"
      data-testid="frontier-points-panel"
    >
      <Heading as="h3" level="card">
        {t.title}
      </Heading>
      <div className="max-h-96 min-w-0 overflow-auto">
        <table
          className={cn(
            'w-full table-fixed break-words text-left text-sm',
            cachedShare || querySplit ? 'min-w-[60rem]' : 'min-w-[48rem]',
          )}
          data-testid="frontier-points-table"
        >
          <thead className="sticky top-0 bg-background align-bottom">
            <tr>
              <th className="w-1/5 p-2">{t.hardware}</th>
              <th className="w-1/4 p-2">{t.config}</th>
              <th className="w-16 p-2">{t.concurrency}</th>
              <th className="p-2">{xLabel}</th>
              <th className="p-2">{yLabel}</th>
              {cachedShare && (
                <>
                  <th className="p-2">{t.totalToken}</th>
                  <th className="p-2">{t.cachedShare}</th>
                </>
              )}
              {querySplit && (
                <>
                  <th className="p-2">{t.querySplit}</th>
                  <th className="p-2">{t.queryRequests}</th>
                </>
              )}
              <th className="p-2">{t.run}</th>
              <th className="w-24 p-2">{t.date}</th>
            </tr>
          </thead>
          <tbody>
            {frontier.map((point, index) => {
              const runId = runIdFromUrl(point.run_url);
              const attempt = runAttemptFromUrl(point.run_url);
              return (
                <tr
                  key={`${point.id ?? index}:${point.run_url ?? ''}`}
                  className="border-t"
                  data-testid="frontier-points-row"
                >
                  <th className="p-2 align-top font-normal">
                    <span style={{ color: colorOf(point) }}>● </span>
                    {hardwareLabel(point)}
                    {overlaySet.has(point) && (
                      <span className="block text-xs text-muted-foreground">{t.unofficial}</span>
                    )}
                  </th>
                  <td className="p-2 align-top">
                    {[
                      point.framework,
                      point.precision.toUpperCase(),
                      topologyLabel(pointTopologyKey(point), locale, topologies),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </td>
                  <td className="p-2 align-top">{point.conc}</td>
                  <td className="p-2 align-top">{number(point.x)}</td>
                  <td className="p-2 align-top">{number(point.y)}</td>
                  {cachedShare && (
                    <>
                      <td className="p-2 align-top">
                        {point.active_token_energy
                          ? number(point.active_token_energy.joulesPerTotalToken)
                          : '—'}
                      </td>
                      <td className="p-2 align-top">{cachedShareLabel(point, locale) || '—'}</td>
                    </>
                  )}
                  {querySplit && (
                    <>
                      <td className="p-2 align-top">{querySplitLabel(point, locale) || '—'}</td>
                      <td className="p-2 align-top">{point.query_energy?.requestCount ?? '—'}</td>
                    </>
                  )}
                  <td className="p-2 align-top">
                    {point.run_url && runId ? (
                      <a
                        href={point.run_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="underline decoration-dotted"
                      >
                        {`run ${runId}`}
                      </a>
                    ) : (
                      <span className="text-muted-foreground">{t.noRun}</span>
                    )}
                    {attempt !== null && (
                      <span className="block text-xs text-muted-foreground">
                        {t.attempt(attempt)}
                      </span>
                    )}
                  </td>
                  <td className="p-2 align-top">{point.actualDate ?? point.date}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <ChartButtons
        chartId={sectionId}
        analyticsPrefix="frontier_points"
        analyticsContext={analyticsContext}
        hideZoomReset
        hideImageExport
        onExportCsv={exportCsv}
      />
    </section>
  );
}
