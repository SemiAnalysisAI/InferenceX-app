'use client';

import { useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react';

import { useUnofficialRun } from '@/providers/unofficial-run-provider';
import { useIsCoarsePointer } from '@/hooks/useMediaQuery';
import { useThemeColors } from '@/hooks/useThemeColors';
import { useUrlState } from '@/hooks/useUrlState';
import { track } from '@/lib/analytics/analytics';
import { shadeOklch } from '@/lib/charts/dynamic-colors';
import { overlayRunColor, overlayRunIndex } from '@/lib/charts/overlay-run-style';
import { useLocale } from '@/lib/i18n/use-locale';
import type { AggDataEntry, InferenceData } from '../types';
import {
  equalServiceSourceKey,
  getEqualServiceSources,
  observedPoints,
} from '../utils/equal-service-comparison';
import PowerBreakdownPanel from './PowerBreakdownPanel';
import PowerChipCompare from './PowerChipCompare';
import {
  breakdownSeriesAtBoundary,
  buildPowerBreakdownsWithOverlays,
  compareBreakdownsAt,
  defaultComparisonInteractivity,
  parseComparedPoints,
  powerBreakdownInteractivity,
  serializeComparedPoints,
  type PowerBreakdownDisplaySeries,
  type PowerBreakdownPoint,
  type PowerBreakdownSeries,
  type PowerComparedPoints,
  type PowerLayerHighlight,
} from '../utils/power-breakdown';
import PowerRoleGroup from './PowerRoleGroup';
import {
  usePowerXCompareTarget,
  usePowerXIncludeFacility,
  usePowerXSurface,
} from './powerx-surface';

const STRINGS = {
  en: {
    drillTitle: (chip: string) => `${chip} across load`,
    drillSubtitle: 'Click a point to compare it; the dashed outline marks the compared point.',
    drillSubtitleTouch:
      'Drag across the chart to read any point; tap to hold it as the compared point (dashed outline).',
  },
  zh: {
    drillTitle: (name: string) => `${name} 随负载的变化`,
    drillSubtitle: '点击任一数据点即可对比；虚线框标出上方对比所用的点。',
    drillSubtitleTouch: '在图上拖动可读取任一数据点；点按可将其固定为对比点（虚线框标出）。',
  },
};

/** Hardware key of an equal-service source key (a JSON tuple that starts with hwKey). */
function sourceHwKey(key: string): string {
  try {
    const parsed: unknown = JSON.parse(key);
    return Array.isArray(parsed) && typeof parsed[0] === 'string' ? parsed[0] : key;
  } catch {
    return key;
  }
}

/**
 * The series whose compared point is closest to `target` on a log scale: the chip the
 * drill-down opens under. Pins are ignored, so pinning a point never moves it to another chip.
 */
function nearestComparedSeriesKey(
  series: readonly PowerBreakdownSeries[],
  target: number | null,
): string | null {
  if (target === null) return null;
  let best: string | null = null;
  let bestDistance = Infinity;
  for (const row of compareBreakdownsAt(series, target).rows) {
    const distance = Math.abs(Math.log(row.entry.interactivity / target));
    if (distance < bestDistance) {
      best = row.series.key;
      bestDistance = distance;
    }
  }
  return best;
}

export default function PowerAnalysisPanels({
  data,
  overlayData = [],
  xField,
  xLabel,
  chartId,
  contextLabel,
  showRoles = false,
  placement = 'after',
}: {
  data: InferenceData[];
  overlayData?: readonly InferenceData[];
  xField: keyof AggDataEntry;
  xLabel: string;
  chartId: string;
  contextLabel?: string;
  /** PowerX tab: show the prefill/decode panel (driven by the Split by toggle). */
  showRoles?: boolean;
  /**
   * `before`: the PowerX Where tab leads with the chip comparison (the answer),
   * and the boundary line chart follows as supporting detail.
   */
  placement?: 'before' | 'after';
}) {
  const locale = useLocale();
  const t = STRINGS[locale];
  // PowerX on a touch-primary device reads "Tap a point", everywhere else "Click".
  const powerX = usePowerXSurface();
  const coarsePointer = useIsCoarsePointer();
  const touchCopy = powerX && coarsePointer;
  const drillSubtitle = touchCopy ? t.drillSubtitleTouch : t.drillSubtitle;
  const { runIndexByUrl, unofficialRunInfos } = useUnofficialRun();
  const sources = useMemo(() => getEqualServiceSources(data, locale), [data, locale]);
  // Panels reuse the main chart's hardware colors; several configs on one GPU get shades of it.
  const sourceShade = useMemo(() => {
    const seen = new Map<string, number>();
    return new Map(
      sources.map((source) => {
        const hw = sourceHwKey(source.key);
        const index = seen.get(hw) ?? 0;
        seen.set(hw, index + 1);
        return [source.key, { hw, index }];
      }),
    );
  }, [sources]);
  const hwKeys = useMemo(
    () => [...new Set([...sourceShade.values()].map(({ hw }) => hw))],
    [sourceShade],
  );
  const { resolveColor } = useThemeColors({
    highContrast: false,
    identifiers: hwKeys,
    activeKeys: hwKeys,
  });
  const overlaySourceKeys = useMemo(
    () => new Map(observedPoints(overlayData).map((p) => [equalServiceSourceKey(p), p.run_url])),
    [overlayData],
  );
  const colorOf = useCallback(
    (key: string) =>
      overlaySourceKeys.has(key)
        ? overlayRunColor(overlayRunIndex(overlaySourceKeys.get(key), runIndexByUrl))
        : shadeOklch(
            resolveColor(sourceShade.get(key)?.hw ?? sourceHwKey(key)),
            sourceShade.get(key)?.index ?? 0,
          ),
    [overlaySourceKeys, runIndexByUrl, resolveColor, sourceShade],
  );
  // PowerX counts IT only until Include facility is on; elsewhere the facility meter.
  const includeFacility = usePowerXIncludeFacility();
  // Built once here: the chip comparison and its drill-down read the same series.
  const breakdownSeries = useMemo(
    () =>
      buildPowerBreakdownsWithOverlays(
        data,
        overlayData.length > 0
          ? { points: overlayData, runIndexByUrl, runInfos: unofficialRunInfos ?? [] }
          : undefined,
        locale,
        powerBreakdownInteractivity(xField),
      ).map((entry): PowerBreakdownDisplaySeries => ({
        ...breakdownSeriesAtBoundary(entry, includeFacility),
        overlayRunIndex: entry.overlayRunIndex,
      })),
    [data, overlayData, runIndexByUrl, unofficialRunInfos, locale, xField, includeFacility],
  );
  const sharedTarget = usePowerXCompareTarget();
  const [compareKey, setCompareKey] = useState<string | null>(null);
  // The drill-down is open under the compared chip (the one nearest the slider) from the
  // first render and follows the slider to another chip. A clicked bar or the Hardware
  // select pins it to a chip until the slider moves on; Collapse hides it for the rest of
  // the session (clicking a bar opens it again).
  const nearestKey = useMemo(
    () =>
      nearestComparedSeriesKey(
        breakdownSeries,
        sharedTarget ?? defaultComparisonInteractivity(breakdownSeries),
      ),
    [breakdownSeries, sharedTarget],
  );
  const [pinned, setPinned] = useState<{ key: string; nearest: string | null } | null>(null);
  const [collapsed, setCollapsed] = useState(false);
  // Deferred: mounting the drill-down under another chip is the costly part of a slider step,
  // so the slider and the bars update first and the drill-down follows when the thread is free.
  const expandedKey = useDeferredValue(
    collapsed ? null : pinned !== null && pinned.nearest === nearestKey ? pinned.key : nearestKey,
  );
  const openDrilldown = useCallback(
    (key: string) => {
      setCompareKey(key);
      setPinned({ key, nearest: nearestKey });
      setCollapsed(false);
    },
    [nearestKey],
  );
  // Per-chip compared points: a click on a column of a chip's drill-down compares that
  // chip at that point while the others keep following the slider. The slider is the
  // global control, so moving it drops every pin; the Hardware select and Collapse keep
  // them. Shared as `i_pbpoint`, read once on load.
  const { getUrlParam, setUrlParams } = useUrlState();
  const [comparedPoints, setComparedPoints] = useState<PowerComparedPoints>(() =>
    parseComparedPoints(getUrlParam('i_pbpoint')),
  );
  useEffect(() => {
    setUrlParams({ i_pbpoint: serializeComparedPoints(comparedPoints) });
  }, [comparedPoints, setUrlParams]);
  const clearComparedPoints = useCallback(() => {
    setComparedPoints((current) => (Object.keys(current).length === 0 ? current : {}));
  }, []);
  // Adjusted while rendering: from an effect, the clear is one more scheduled update per slider
  // step, and with the drill-down deferred it stays pending under a burst of steps.
  const [pinsTarget, setPinsTarget] = useState(sharedTarget);
  if (pinsTarget !== sharedTarget) {
    setPinsTarget(sharedTarget);
    clearComparedPoints();
  }
  const pinComparedPoint = useCallback(
    (series: PowerBreakdownSeries, entry: PowerBreakdownPoint) => {
      setComparedPoints((current) => ({ ...current, [series.key]: entry.concurrency }));
      // The clicked chip stays the open one: its point moved, not the slider.
      openDrilldown(series.key);
      track('powerx_breakdown_point_pinned', {
        gpu: series.hwKey,
        concurrency: entry.concurrency,
      });
    },
    [openDrilldown],
  );
  const unpinComparedPoint = useCallback(
    (series: PowerBreakdownSeries) => {
      const concurrency = comparedPoints[series.key];
      if (concurrency === undefined) return;
      setComparedPoints(
        Object.fromEntries(Object.entries(comparedPoints).filter(([key]) => key !== series.key)),
      );
      track('powerx_breakdown_point_unpinned', { gpu: series.hwKey, concurrency });
    },
    [comparedPoints],
  );
  // The part being told apart, shared by the comparison legend and the drill-down plot.
  const [layerHighlight, setLayerHighlight] = useState<PowerLayerHighlight | null>(null);
  // The drill-down follows the chip picked in the comparison, else its first chip.
  const drillSeries =
    breakdownSeries.find((entry) => entry.key === compareKey) ?? breakdownSeries[0] ?? null;

  return (
    <div
      className={`min-w-0 space-y-8 ${
        placement === 'before' ? 'order-first mb-6 border-b pb-6' : 'mt-6 border-t pt-4'
      }`}
      data-testid="power-analysis-panels"
      data-placement={placement}
    >
      {showRoles ? (
        <PowerRoleGroup
          chartId={chartId}
          data={data}
          xField={xField}
          xLabel={xLabel}
          contextLabel={contextLabel}
          sources={sources}
          colorOf={colorOf}
        />
      ) : (
        <PowerChipCompare
          data={data}
          series={breakdownSeries}
          layerHighlight={layerHighlight}
          onLayerHighlight={setLayerHighlight}
          selectedKey={drillSeries?.key ?? null}
          expandedKey={expandedKey}
          comparedPoints={comparedPoints}
          onUnpinComparedPoint={unpinComparedPoint}
          onTargetChange={clearComparedPoints}
          onSelectKey={(key) => {
            // Clicking the open bar closes it, like Collapse; any other bar opens there.
            if (key === expandedKey) {
              setCompareKey(key);
              setCollapsed(true);
            } else {
              openDrilldown(key);
            }
          }}
          renderExpanded={(key) => {
            const series = breakdownSeries.find((entry) => entry.key === key);
            return (
              <PowerBreakdownPanel
                chartId={chartId}
                data={data}
                breakdowns={breakdownSeries}
                contextLabel={contextLabel}
                xField={xField}
                xLabel={xLabel}
                selectedKey={key}
                onSelectKey={openDrilldown}
                comparedPoints={comparedPoints}
                onPinComparedPoint={pinComparedPoint}
                onUnpinComparedPoint={unpinComparedPoint}
                layerHighlight={layerHighlight}
                onLayerHighlight={setLayerHighlight}
                onCollapse={() => setCollapsed(true)}
                heading={
                  series
                    ? { title: t.drillTitle(series.label), subtitle: drillSubtitle }
                    : undefined
                }
              />
            );
          }}
        />
      )}
    </div>
  );
}
