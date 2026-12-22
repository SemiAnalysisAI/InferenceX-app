'use client';

import { useEffect, useRef } from 'react';

import {
  useInferenceActions,
  useInferenceData,
  useInferenceDisplay,
  useInferenceFilters,
} from '@/components/inference/InferenceContext';
import { useUrlState } from '@/hooks/useUrlState';

import { setCuratedSeries, useCuratedSeries } from './curated-store';
import { useRankRows } from './rank';

/** The accelerator a run belongs to, e.g. `gb300` for `gb300_dynamo-sglang`. */
function acceleratorOf(hwKey: string): string {
  return hwKey.split('_')[0] ?? hwKey;
}

/**
 * Draws at most `limit` series by default: the current leaders for the drawn metric, one featured,
 * the rest muted. It sets the real chart selection rather than hiding series, so the legend, the
 * table and the CSV export agree with the plot. "All series" restores the full set, and a URL that
 * names its own hardware (`i_active`) keeps that selection and only curates the emphasis.
 *
 * The provider ignores hardware changes while a scope pick is in flight and drops an add that
 * would put two engines on one SKU, so the target set is held in a ref and re-applied on a short
 * timer until the live selection matches it.
 */
export function LeaderboardCurator({ limit = 5 }: { limit?: number }) {
  const { loading } = useInferenceData();
  const filters = useInferenceFilters();
  const { selectedYAxisMetric } = useInferenceDisplay();
  const { removeHwType, selectAllHwTypes, toggleHwType } = useInferenceActions();
  const { getUrlParam } = useUrlState();
  const rows = useRankRows(selectedYAxisMetric);
  const { curated } = useCuratedSeries();
  const desiredRef = useRef<string[]>([]);
  const totalRef = useRef(0);
  const activeRef = useRef<ReadonlySet<string>>(new Set<string>());
  const allRef = useRef(false);

  activeRef.current = filters.activeHwTypes;

  const explicitSelection = (getUrlParam('i_active') ?? '').split(',').filter(Boolean);
  const respectsExplicit = explicitSelection.length > 0;

  useEffect(() => {
    if (loading || rows.length === 0) return;
    if (totalRef.current === 0) totalRef.current = rows.length;
    const total = totalRef.current;

    if (respectsExplicit) {
      const featured =
        rows.find((row) => explicitSelection.includes(row.hwKey))?.hwKey ?? rows[0]?.hwKey;
      desiredRef.current = explicitSelection;
      allRef.current = false;
      setCuratedSeries({
        curated: true,
        featured: featured ?? null,
        muted: explicitSelection.filter((key) => key !== featured),
        drawn: explicitSelection.length,
        total,
      });
      return;
    }

    if (!curated) {
      // "All series": every key with data comes back.
      desiredRef.current = [];
      allRef.current = true;
      setCuratedSeries({
        curated: false,
        featured: null,
        muted: [],
        drawn: total,
        total,
      });
      return;
    }

    // One run per accelerator, so five real systems rather than five runs of two SKUs.
    const keep: string[] = [];
    const seen = new Set<string>();
    for (const row of rows) {
      const accelerator = acceleratorOf(row.hwKey);
      if (seen.has(accelerator)) continue;
      seen.add(accelerator);
      keep.push(row.hwKey);
      if (keep.length >= limit) break;
    }

    desiredRef.current = keep;
    allRef.current = false;
    setCuratedSeries({
      curated: true,
      featured: keep[0] ?? null,
      muted: keep.slice(1),
      drawn: Math.min(keep.length, Math.max(activeRef.current.size, 1)),
      total,
    });
  }, [
    curated,
    loading,
    rows,
    limit,
    respectsExplicit,
    explicitSelection.join(','),
    selectedYAxisMetric,
  ]);

  // Applies the target selection until the chart agrees with it.
  useEffect(() => {
    const apply = () => {
      const desired = desiredRef.current;
      const active = activeRef.current;
      const live = active.size > 0 ? [...active] : [];
      if (allRef.current) {
        if (live.length >= totalRef.current) return;
        selectAllHwTypes();
        return;
      }
      if (desired.length === 0) return;
      const removals = live.filter((key) => !desired.includes(key));
      const adds = desired.filter((key) => !live.includes(key));
      if (live.length > 0) setCuratedSeries({ curated: true, drawn: live.length });
      if (removals.length === 0 && adds.length === 0) return;
      // One at a time: a bulk change passes through mixed-engine states and raises the shipped
      // warning, which then covers the chart on a phone.
      if (removals.length > 0) removeHwType(removals[0]);
      else if (adds.length > 0) toggleHwType(adds[0]);
    };
    const interval = window.setInterval(apply, 170);
    const stop = window.setTimeout(() => window.clearInterval(interval), 12_000);
    return () => {
      window.clearInterval(interval);
      window.clearTimeout(stop);
    };
  }, [removeHwType, selectAllHwTypes, toggleHwType]);

  return null;
}

/** Curated (five) or every series. Real selection either way. */
export function CuratedSwitch({ total }: { total?: number }) {
  const { curated, total: storedTotal } = useCuratedSeries();
  const count = total ?? storedTotal;
  return (
    <button
      type="button"
      data-r2="series-switch"
      aria-pressed={!curated}
      onClick={() => setCuratedSeries({ curated: !curated })}
    >
      {curated ? `All series${count ? ` (${count})` : ''}` : 'Curated 5'}
    </button>
  );
}
