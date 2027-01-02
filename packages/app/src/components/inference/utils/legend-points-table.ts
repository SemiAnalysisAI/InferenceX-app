import { updateRepoUrl } from '@/lib/shared/utils';
import { agenticDetailHref } from '@/lib/agentx/agentic-detail-link';
import { isPersistedBenchmarkId } from '@/lib/benchmarks/benchmark-id';
import type { Locale } from '@/lib/i18n/i18n';

import type { InferenceData } from '@/components/inference/types';
import { comparisonEntryDate } from '@/components/inference/utils/comparisonEntry';
import { fmt, getPointLabel } from '@/components/inference/utils/tooltipUtils';

export interface LegendPointsTableRow {
  key: string;
  conc: number;
  parallelism: string;
  precision: string;
  offload: string | null;
  plotX: number | null;
  plotY: number | null;
  testDate: string | null;
  tputPerGpu: number | null;
  p90Intvty: number | null;
  p90Ttft: number | null;
  href: string | null;
  isExternal: boolean;
}

export type LegendPointsSortKey =
  | 'conc'
  | 'precision'
  | 'parallelism'
  | 'offload'
  | 'plotX'
  | 'plotY'
  | 'testDate'
  | 'tputPerGpu'
  | 'p90Intvty'
  | 'p90Ttft';

const num = (v: number | undefined | null): number | null =>
  typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null;

export function pointDetailHref(
  d: InferenceData,
  isOverlay: boolean,
  locale: Locale = 'en',
): { href: string | null; isExternal: boolean } {
  if (isOverlay) return { href: null, isExternal: false };
  if (d.benchmark_type === 'agentic_traces' && isPersistedBenchmarkId(d.id)) {
    return { href: agenticDetailHref(d.id, d.model, locale), isExternal: false };
  }
  if (d.run_url) return { href: updateRepoUrl(d.run_url), isExternal: true };
  return { href: null, isExternal: false };
}

export function buildLegendPointsRows(
  points: InferenceData[],
  isOverlay: boolean,
  locale: Locale = 'en',
): LegendPointsTableRow[] {
  return points
    .map((d, i) => {
      const { href, isExternal } = pointDetailHref(d, isOverlay, locale);
      return {
        key: `${d.hwKey}|${d.precision}|${d.conc}|${getPointLabel(d)}|${d.offload_mode ?? ''}|${i}`,
        conc: d.conc,
        parallelism: getPointLabel(d),
        precision: d.precision,
        offload: d.offload_mode ? d.offload_mode.toUpperCase() : null,
        // Use the remapped coordinates supplied to the graph. The raw fields
        // alone cannot account for changes of axis, price or host-memory basis.
        plotX: Number.isFinite(d.x) ? d.x : null,
        plotY: Number.isFinite(d.y) ? d.y : null,
        testDate: isOverlay ? null : comparisonEntryDate(d.actualDate || d.date || '') || null,
        tputPerGpu: num(d.tput_per_gpu),
        p90Intvty: num(d.p90_intvty),
        p90Ttft: num(d.p90_ttft),
        href,
        isExternal,
      };
    })
    .toSorted(
      (a, b) =>
        a.conc - b.conc ||
        a.parallelism.localeCompare(b.parallelism) ||
        (a.offload ?? '').localeCompare(b.offload ?? ''),
    );
}

export function sortLegendPointsRows(
  rows: LegendPointsTableRow[],
  key: LegendPointsSortKey,
  dir: 'asc' | 'desc',
): LegendPointsTableRow[] {
  const mul = dir === 'asc' ? 1 : -1;
  return rows.toSorted((a, b) => {
    const av = a[key];
    const bv = b[key];
    if (av === null && bv === null) return a.conc - b.conc;
    if (av === null) return 1;
    if (bv === null) return -1;
    const cmp =
      typeof av === 'string' || typeof bv === 'string'
        ? String(av).localeCompare(String(bv))
        : (av as number) - (bv as number);
    return mul * cmp || a.conc - b.conc;
  });
}

export const formatRowValue = (v: number | null): string => (v === null ? '—' : fmt(v));
