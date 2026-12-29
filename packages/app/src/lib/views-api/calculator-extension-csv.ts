import {
  type CacheReuseResult,
  measuredCacheTiers,
  recipeLabelOf,
} from '@/components/calculator/cache-reuse';
import type { FirstTokenResult } from '@/components/calculator/first-token-limits';
import type { ProfitEstimatorOutput } from '@/components/calculator/profit-estimator';
import { hidesPointParallelism } from '@/components/calculator/point-layout';
import type { GroupMeta } from '@/components/calculator/throughput-data';
import { cachedText } from '@/lib/cache/api-cache';
import { getHardwareConfig } from '@/lib/catalog/constants';
import { getDisplayLabel } from '@/lib/shared/utils';

import { toCsv } from './csv';

type CsvRow = Readonly<Record<string, unknown>>;

export const FIRST_TOKEN_CSV_COLUMNS = [
  'capSeconds',
  'series',
  'seriesLabel',
  'hwKey',
  'label',
  'vendor',
  'precision',
  'concurrency',
  'tp',
  'ttft',
  'interactivity',
  'cost',
  'date',
  'runUrl',
] as const;

export const CACHE_REUSE_CSV_COLUMNS = [
  'series',
  'hwKey',
  'label',
  'precision',
  'concurrency',
  'hbm',
  'host',
  'hostSource',
  'combined',
  'unreused',
  'theoretical',
  'reportedTotal',
  'recipe',
  'date',
  'runUrl',
] as const;

export const PROFIT_CSV_COLUMNS = [
  'source',
  'comparison',
  'hwKey',
  'resultKey',
  'label',
  'precision',
  'powerLabel',
  'revenue',
  'tco',
  'grossMargin',
  'labCut',
  'profit',
  'profitMargin',
  'revenuePerGpuHour',
  'gpuHours',
  'throughputPerChip',
  'measuredInteractivity',
  'powerTopology',
  'powerCpu',
  'powerPue',
  'powerModelRevision',
] as const;

const labelOf = (hwKey: string) => {
  const config = getHardwareConfig(hwKey);
  return config ? getDisplayLabel(config) : hwKey;
};

/** Fixed columns keep the header when a selection has no rows. */
export const extensionCsvResponse = (rows: readonly CsvRow[], columns: readonly string[]) =>
  cachedText(toCsv(rows, columns), 'text/csv; charset=utf-8');

/** One row per cap and series; a series that no configuration qualifies for keeps empty cells. */
export function firstTokenCsvRows(result: FirstTokenResult): CsvRow[] {
  return result.cells.map(({ cap, series, winner }) => ({
    capSeconds: cap,
    series: series.key,
    seriesLabel: series.label,
    ...(winner && {
      hwKey: winner.hwKey,
      label: labelOf(winner.hwKey),
      vendor: winner.vendor,
      precision: winner.precision,
      concurrency: winner.point.concurrency,
      tp: hidesPointParallelism(winner.point, winner.hwKey) ? null : winner.point.tp,
      ttft: winner.ttft,
      interactivity: winner.interactivity,
      cost: winner.cost,
      date: winner.point.sourceRow?.date,
      runUrl: winner.point.sourceRow?.run_url,
    }),
  }));
}

/** One row per measured bar. A tier the engine did not report on its own is empty, never 0. */
export function cacheReuseCsvRows(result: CacheReuseResult | null, config?: GroupMeta): CsvRow[] {
  return (result?.bars ?? []).map(({ seriesKey, concurrency, share, point }) => ({
    series: seriesKey,
    hwKey: config?.hwKey,
    label: config && labelOf(config.hwKey),
    precision: point.precision ?? config?.precision,
    concurrency,
    ...measuredCacheTiers({ share, point }),
    hostSource: share.hostSource,
    combined: share.combined,
    unreused: share.unreused,
    theoretical: share.theoretical,
    reportedTotal: share.reportedTotal,
    recipe: recipeLabelOf(point),
    date: point.sourceRow?.date,
    runUrl: point.sourceRow?.run_url,
  }));
}

/** One row per priced configuration; skipped configurations stay in the JSON response. */
export function profitCsvRows(
  source: 'official' | 'overlay' | 'comparison',
  output: ProfitEstimatorOutput,
  withheld: boolean,
  comparison?: string,
): CsvRow[] {
  return output.rows.map((row) => ({
    source,
    comparison,
    hwKey: row.hwKey,
    resultKey: row.resultKey,
    label: labelOf(row.hwKey),
    precision: row.precision,
    powerLabel: row.powerLabel,
    revenue: row.revenue,
    tco: row.tco,
    grossMargin: row.grossMargin,
    labCut: row.labCut,
    profit: row.profit,
    profitMargin: row.revenue > 0 ? row.profit / row.revenue : null,
    revenuePerGpuHour: row.revenuePerGpuHour,
    gpuHours: row.gpuHours,
    throughputPerChip: row.throughputPerChip,
    measuredInteractivity: row.measuredInteractivity,
    powerTopology: withheld ? null : row.powerSource?.topology,
    powerCpu: row.powerSource?.cpu,
    powerPue: row.powerSource?.pue,
    powerModelRevision: row.powerSource?.modelRevision,
  }));
}
