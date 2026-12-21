'use client';

import { useEffect, useRef, useState } from 'react';

import {
  useInferenceActions,
  useInferenceData,
  useInferenceDisplay,
  useInferenceFilters,
} from '@/components/inference/InferenceContext';
import { useUrlState } from '@/hooks/useUrlState';

import { setCuratedSeries, useCuratedSeries } from './curated-store';
import { useRankRows } from './rank';

/**
 * Draws at most `limit` series by default: the current leaders for the drawn metric, one featured,
 * the rest muted. It sets the real chart selection rather than hiding series, so the legend, the
 * table and the CSV export agree with the plot. "All series" restores the full set, and a URL that
 * names its own hardware (`i_active`) keeps that selection and only curates the emphasis.
 */
export function LeaderboardCurator({ limit = 5 }: { limit?: number }) {
  const { loading } = useInferenceData();
  const filters = useInferenceFilters();
  const { selectedYAxisMetric } = useInferenceDisplay();
  const { removeHwType, selectAllHwTypes } = useInferenceActions();
  const { getUrlParam } = useUrlState();
  const rows = useRankRows(selectedYAxisMetric);
  const { curated } = useCuratedSeries();
  const appliedRef = useRef('');
  const totalRef = useRef(0);
  // The provider ignores selection changes while a scope pick is in flight, so retry briefly.
  const [attempt, setAttempt] = useState(0);
  const retry = () => {
    window.setTimeout(() => setAttempt((value) => (value < 14 ? value + 1 : value)), 140);
  };
  const explicitSelection = (getUrlParam('i_active') ?? '').split(',').filter(Boolean);
  const respectsExplicit = explicitSelection.length > 0;

  useEffect(() => {
    if (!curated) {
      // "All series": every key with data comes back.
      if (filters.activeHwTypes.size >= rows.length) {
        setCuratedSeries({
          curated: false,
          featured: null,
          muted: [],
          drawn: rows.length,
          total: totalRef.current > 0 ? totalRef.current : rows.length,
        });
        return;
      }
      selectAllHwTypes();
      retry();
      setCuratedSeries({
        curated: false,
        featured: null,
        muted: [],
        drawn: totalRef.current,
        total: totalRef.current,
      });
      appliedRef.current = '';
      return;
    }
    if (loading || rows.length === 0) return;
    if (totalRef.current === 0) totalRef.current = rows.length;

    if (respectsExplicit) {
      const active = explicitSelection;
      const featured = rows.find((row) => active.includes(row.hwKey))?.hwKey ?? rows[0]?.hwKey;
      const signature = `explicit|${filters.selectedModel}|${selectedYAxisMetric}|${active.join(',')}`;
      if (appliedRef.current === signature) return;
      appliedRef.current = signature;
      setCuratedSeries({
        curated: true,
        featured: featured ?? null,
        muted: active.filter((key) => key !== featured),
        drawn: active.length,
        total: totalRef.current,
      });
      return;
    }

    const keep = rows.slice(0, limit).map((row) => row.hwKey);
    const signature = `${filters.selectedModel}|${filters.selectedScenario}|${selectedYAxisMetric}|${keep.join(',')}`;
    const active: string[] =
      filters.activeHwTypes.size > 0 ? [...filters.activeHwTypes] : rows.map((row) => row.hwKey);
    const needsRemoval = active.filter((key) => !keep.includes(key));
    if (needsRemoval.length === 0) appliedRef.current = signature;
    else if (attempt < 14) {
      appliedRef.current = `${signature}|pending`;
      for (const key of needsRemoval) removeHwType(key);
      retry();
    }
    // Emphasis follows the ranking even while the selection settles.
    setCuratedSeries({
      curated: true,
      featured: keep[0] ?? null,
      muted: keep.slice(1),
      drawn: Math.min(keep.length, active.length > 0 ? active.length : keep.length),
      total: totalRef.current > 0 ? totalRef.current : rows.length,
    });
  }, [
    curated,
    loading,
    rows,
    limit,
    respectsExplicit,
    explicitSelection.join(','),
    filters.activeHwTypes,
    filters.selectedModel,
    filters.selectedScenario,
    selectedYAxisMetric,
    removeHwType,
    selectAllHwTypes,
    attempt,
  ]);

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
