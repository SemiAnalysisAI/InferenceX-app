'use client';

import { useFeatureGate } from '@/lib/runtime/use-feature-gate';
import { getMeasuredMetricConfig } from '@/components/inference/measured-metric-config';
import { track } from '@/lib/analytics/analytics';
import { usePerfRulerStore } from '@/components/inference/perf-ruler-store';
import { useDialogCloseTracking } from '@/lib/analytics/use-dialog-close-tracking';
import { isPersistedBenchmarkId } from '@/lib/benchmarks/benchmark-id';
import { useEphemeralUrlState } from '@/hooks/useUrlState';
import { rememberChartStateInUrl } from '@/lib/routing/url-state';
import * as d3 from 'd3';
import dynamic from 'next/dynamic';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import {
  useInferenceActions,
  useInferenceData,
  useInferenceDisplay,
  useInferenceFilters,
} from '@/components/inference/InferenceContext';
import ChartLegend from '@/components/ui/chart-legend';
import { InlineNudgeSlot } from '@/components/nudges/inline-nudge-slot';
import { EngineComparisonConflictNotice } from '@/components/inference/ui/engine-comparison-conflict-notice';
import { NUDGE_SLOTS } from '@/lib/nudges/inline-slot';
import { Button } from '@/components/ui/button';
import { OFFICIAL_PREVIEW_SERIES, selectPreviewSeries } from '@/lib/benchmarks/official-preview';
import { useUnofficialRun } from '@/providers/unofficial-run-provider';
import { getHardwareConfig } from '@/lib/catalog/constants';
import { getInferenceHardwareConfig, getOverlayLineLabel } from '@/lib/benchmarks/inference-labels';
import { getChartWatermark, Scenario } from '@/lib/catalog/data-mappings';
import { useLocale } from '@/lib/i18n/use-locale';
import { formatNumber, getDisplayLabel, updateRepoUrl } from '@/lib/shared/utils';
import { perfRulerAxisMetricKey, usePerfRulerAxisReset } from '@/hooks/usePerfRulerAxisReset';
import { useBenchmarkPresence } from '@/hooks/api/use-benchmark-presence';
import { D3Chart } from '@/lib/d3-chart/D3Chart';
import { CHART_TYPE, px } from '@/lib/d3-chart/typography';
import type {
  CustomLayerConfig,
  D3ChartHandle,
  RenderContext,
  ZoomContext,
} from '@/lib/d3-chart/D3Chart/types';
import type { ContinuousScale } from '@/lib/d3-chart/types';
import {
  applyHoverState,
  applyNormalState,
  compactAxisTickFormat,
  getShapeKeyForPrecision,
  HIT_AREA_RADIUS,
  logTickFormat,
} from '@/lib/charts/chart-rendering';
import { computeTooltipPosition, syncPointLabel } from '@/lib/d3-chart/layers/scatter-points';
import { zoomRedrawLayer } from '@/lib/d3-chart/layers/zoom-redraw-layer';
import { betterCornerLayer, betterCornerTopInset } from '@/lib/d3-chart/layers/better-corner';
import { betterDirectionFor } from '@/components/inference/utils/global-pareto';
import {
  attachOverlayXMarkerHandlers,
  overlayMarkerPosition,
  xMarkerPath,
} from '@/lib/d3-chart/overlay-x-marker';
import { frameworkDasharray } from '@/lib/charts/framework-dash';
import {
  overlayRooflineDasharray,
  overlayRunColor,
  overlayRunIndex,
} from '@/lib/charts/overlay-run-style';
import type { ParetoDirection } from '@/lib/charts/chart-utils';
import {
  chartFrontier,
  upperPowerEnvelope,
  isPowerCurveMetric,
  isPowerGaugeSeries,
} from '@/components/inference/utils/powerCurves';
import type {
  ChartDefinition,
  InferenceData,
  ScatterGraphProps,
} from '@/components/inference/types';
import { comparisonEntryLabel } from '@/components/inference/utils/comparisonEntry';
import { matchesQuickFilters } from '@/components/inference/utils/quickFilters';
import {
  buildPointDetails,
  generateHoverTooltipContent,
} from '@/components/inference/utils/tooltipUtils';
import { PointDetailsPanel } from '@/components/inference/ui/PointDetailsPanel';
import { usePowerXSurface } from '@/components/inference/ui/powerx-surface';
import { useComparisonSeries } from '@/components/inference/hooks/useComparisonSeries';
import { usePowerTraceAction } from '@/components/inference/hooks/usePowerTraceAction';
import { pointLabelText } from '@/components/inference/ui/point-label';
import { scatterPointConfigId } from '@/components/inference/utils/point-identity';
import { PhoneChartNotices } from '@/components/inference/powerx/PowerXChartNotices';
import {
  type KnownIssueAnnotation,
  createKnownIssueLayer,
} from '@/components/inference/utils/knownIssueAnnotations';
import {
  chartNoticeKey,
  useDismissedChartNotices,
} from '@/components/inference/hooks/use-dismissed-chart-notices';
import { matchKnownConfigIssues, pointMatchesIssue } from '@/lib/benchmarks/known-issues';
import { renderOffloadHalo } from '@/components/inference/utils/offload-halo';
import {
  ACTIVE_TOKEN_ENERGY_CONFIG_KEY,
  isMeasuredEnergyConfigKey,
  isRoleLocalMeasuredEnergyConfigKey,
} from '@/components/inference/metric-registry';
import {
  clampIsoX,
  clearPerfRulers,
  computeIsoXRulerGeometry,
  computePerfRulerLabelLayouts,
  perfRulerLabelFontSize,
  deletePerfRuler,
  EMPTY_PERF_RULER_STATE,
  intersectPathAtX,
  isPerfRulerCurveVisible,
  movePerfRulerIsoX,
  nextPerfRulerState,
  pathXExtent,
  perfRulerCurveSet,
  prunePerfRulers,
  renderPerfRulers,
  renderMaxXRulers,
  computeMaxXRulerGeometry,
  type MaxXRulerGeometry,
  type PerfRulerEndInput,
  type PerfRulerGeometry,
  type PerfRulerRenderEntry,
  type PerfRulerState,
} from '@/lib/d3-chart/layers/perf-ruler';
import {
  keepPointLabelsInPlot,
  NARROW_PILL_LIMIT,
  parallelismLabelBoxes,
  pillObstacles,
  placeLineLabels,
  renderLineLabels,
  updateRenderedLineLabels,
  wrapDateLabel,
  type LineLabelSeries,
  type PillOccluder,
} from '@/components/inference/ui/line-label-layer';
import { QuickFiltersDialog } from '@/components/inference/ui/QuickFiltersDialog';

const PowerTelemetryDialog = dynamic(
  () =>
    import('@/components/inference/power-telemetry-dialog').then(
      (module) => module.PowerTelemetryDialog,
    ),
  { ssr: false },
);

const FixedSequenceLogDialog = dynamic(() =>
  import('@/components/inference/log-viewer/fixed-sequence-log-dialog').then(
    (module) => module.FixedSequenceLogDialog,
  ),
);

const ReproduceDrawer = dynamic(
  () =>
    import('@/components/inference/reproduce/ReproduceDrawer').then(
      (module) => module.ReproduceDrawer,
    ),
  { ssr: false },
);

const CHART_MARGIN = { top: 24, right: 10, bottom: 60, left: 72 };

const OVERLAY_SERIES_PREFIX = 'overlay-run';

const ROOFLINE_CLASS_PREFIX = 'roofline-';

const currentZoomRenderContext = (svg: SVGSVGElement, ctx: RenderContext): RenderContext => {
  const transform = d3.zoomTransform(svg);
  if (transform.k === 1 && transform.x === 0 && transform.y === 0) return ctx;
  return {
    ...ctx,
    xScale: transform.rescaleX(ctx.xScale as ContinuousScale),
    yScale: transform.rescaleY(ctx.yScale as ContinuousScale),
  };
};

function hardwareLabelFor(pts: InferenceData[], showFrameworkLabel = true): string {
  const hwKey = String(pts[0].hwKey);
  const cfg = getInferenceHardwareConfig(hwKey, pts[0].model, pts);
  return cfg ? (showFrameworkLabel ? getDisplayLabel(cfg) : cfg.label) : hwKey;
}

function labelTextFor(
  pts: InferenceData[],
  numbering: Map<string, number>,
  showFrameworkLabel: boolean,
): string {
  return `${hardwareLabelFor(pts, showFrameworkLabel)} · ${comparisonEntryLabel(String(pts[0].date), numbering)}`;
}

const GPU_STRINGS = {
  en: {
    logScale: 'Log Scale',
    highContrast: 'High Contrast',
    optimalOnly: 'Optimal Only',
    powerBoundaryInfo:
      'Show only points on the upper measured power boundary. Turn off to show all measurements; the boundary stays the same. This is a power-load boundary, not an energy-efficiency frontier.',
    labels: '# of GPUs Label',
    parallelismLabels: 'Parallelism Labels',
    concurrencyLabels: '# Concurrent Sessions',
    lineLabels: 'Line Labels',
    frameworkLabel: 'Framework Line Label',
    offloadingLabel: 'Offloading Label',
    perfRuler: 'Perf Ruler',
    perfRulerInfo:
      'Click two curves to place a vertical ruler, then drag it to measure the ratio of their Y-axis values at any x value — across dates of the same chip config or across chip configs. Repeat to add more rulers (up to 8); hover a ruler and click × to delete it. Turning the toggle off clears all rulers.',
    clearPerfRulers: (count: number) => `Clear rulers (${count})`,
    quickFilters: (count: number) => (count > 0 ? `Quick Filters (${count})` : 'Quick Filters'),
    noData: 'No data available',
    noDataHint: 'Please change the model, sequence, precision, date range or chip selection.',
    noRoleEnergyDataHint:
      'This dataset does not report role-level prefill/decode energy. Choose a different model, scenario, precision, date, or measured-energy metric.',
    noMeasuredDataHint:
      'No measured GPU power is reported for this selection. Choose other GPU configs, or a different model, scenario, precision or date.',
    noActiveTokenDataHint:
      'J per active token is reported for AgentX points only. Choose the AgentX scenario or another energy denominator.',
    unofficialTitle: (branch: string) => `Unofficial: ${branch}`,
  },
  zh: {
    logScale: '对数缩放',
    highContrast: '高对比度',
    optimalOnly: '仅最优',
    powerBoundaryInfo:
      '仅显示实测功率上边界上的点。关闭后显示全部测量点，边界曲线保持不变。这是功率负载边界，不是能效前沿。',
    labels: 'GPU 数量标签',
    parallelismLabels: '并行配置标签',
    concurrencyLabels: '并发会话数',
    lineLabels: '曲线标签',
    frameworkLabel: '曲线框架标签',
    offloadingLabel: 'offload 标签',
    perfRuler: '性能标尺',
    perfRulerInfo:
      '先点击两条曲线放置垂直标尺，再拖动标尺，比较任意横坐标下两条曲线的纵轴数值之比，既可比较同一芯片配置的不同日期，也可比较不同芯片配置。重复操作可添加多把标尺（最多 8 把）；悬停标尺并点击 × 可删除该标尺。关闭开关将清除所有标尺。',
    clearPerfRulers: (count: number) => `清除标尺（${count}）`,
    quickFilters: (count: number) => (count > 0 ? `快捷筛选（${count}）` : '快捷筛选'),
    noData: '暂无数据',
    noDataHint: '请调整模型、序列长度、精度、日期范围或芯片选项。',
    noRoleEnergyDataHint:
      '当前数据集未提供 Prefill/Decode 各角色的能耗数据。请选择其他模型、场景、精度、日期或实测能耗指标。',
    noMeasuredDataHint:
      '当前选择没有实测 GPU 功耗数据。请选择其他 GPU 配置，或更换模型、场景、精度或日期。',
    noActiveTokenDataHint:
      '每未缓存 token 能耗仅适用于 AgentX 数据点。请选择 AgentX 场景或其他能耗分母。',
    unofficialTitle: (branch: string) => `非官方：${branch}`,
  },
} as const;

const GPUGraph = React.memo(
  ({
    chartId,
    modelLabel,
    data,
    xLabel,
    yLabel,
    chartDefinition,
    caption,
    footer,
    overlayData,
    runNumbering: providedRunNumbering,
    hideLegend = false,
    workspaceLegend = false,
  }: ScatterGraphProps) => {
    const { hardwareConfig } = useInferenceData();
    const {
      selectedPrecisions,
      selectedGPUs,
      selectedDateRange,
      selectedDates,
      selectedScenario,
      quickFilters,
      activeDates,
      lockedFrameworks,
      minimalChrome,
    } = useInferenceFilters();
    const {
      selectedYAxisMetric,
      tokenBasis,
      hideNonOptimal: savedHideNonOptimal,
      showPointLabels,
      logScale,
      isLegendExpanded,
      useAdvancedLabels,
      showConcurrencyLabels,
      highContrast,
      showLineLabels: preferLineLabels,
      showOffloadingLabel,
      showFrameworkLabel,
    } = useInferenceDisplay();
    const showLineLabels = preferLineLabels || hideLegend;
    const pointLabelsVisible = showPointLabels || useAdvancedLabels || showConcurrencyLabels;
    const {
      setSelectedDates,
      toggleActiveDate,
      removeActiveDate,
      setHideNonOptimal,
      setShowPointLabels,
      setLogScale,
      setIsLegendExpanded,
      setUseAdvancedLabels,
      setShowConcurrencyLabels,
      setHighContrast,
      selectAllActiveDates,
      setShowLineLabels,
      setShowOffloadingLabel,
      setShowFrameworkLabel,
      setQuickFilterVendors,
      setQuickFilterFrameworks,
      setQuickFilterDeployment,
      setQuickFilterSpec,
      setQuickFilterPower,
      setQuickFilterTopologies,
    } = useInferenceActions();
    const locale = useLocale();
    const featureGateUnlocked = useFeatureGate();
    // View PowerX opens the PowerX telemetry dialog; on PowerX itself the page is already that.
    const powerXSurface = usePowerXSurface();
    const showPowerTelemetry =
      !powerXSurface &&
      (featureGateUnlocked || getMeasuredMetricConfig(selectedYAxisMetric) !== undefined);
    const showPowerTelemetryRef = useRef(showPowerTelemetry);
    showPowerTelemetryRef.current = showPowerTelemetry;
    const legendT = GPU_STRINGS[locale];
    const frontierDirection = chartDefinition[
      `${selectedYAxisMetric}_roofline` as keyof ChartDefinition
    ] as ParetoDirection | undefined;
    const hideNonOptimal = Boolean(frontierDirection) && savedHideNonOptimal;
    const powerEnvelopeMode = isPowerCurveMetric(selectedYAxisMetric);
    const betterDirection = useMemo(
      () => betterDirectionFor(frontierDirection, selectedYAxisMetric),
      [frontierDirection, selectedYAxisMetric],
    );
    const betterCorner = useMemo(
      () => betterCornerLayer(betterDirection, locale),
      [betterDirection, locale],
    );
    const noDataHint = isRoleLocalMeasuredEnergyConfigKey(selectedYAxisMetric)
      ? legendT.noRoleEnergyDataHint
      : selectedYAxisMetric === ACTIVE_TOKEN_ENERGY_CONFIG_KEY &&
          selectedScenario !== Scenario.AgenticTraces
        ? legendT.noActiveTokenDataHint
        : isMeasuredEnergyConfigKey(selectedYAxisMetric)
          ? legendT.noMeasuredDataHint
          : legendT.noDataHint;
    const ephemeralUrlState = useEphemeralUrlState();
    const chartRef = useRef<D3ChartHandle>(null);
    const [quickFiltersOpen, setQuickFiltersOpen] = useState(false);
    const quickFilterCount =
      quickFilters.vendors.length +
      (lockedFrameworks ? 0 : quickFilters.frameworks.length) +
      quickFilters.deployment.length +
      quickFilters.power.length +
      (quickFilters.topologies?.length ?? 0) +
      (selectedScenario === Scenario.AgenticTraces ? 0 : quickFilters.spec.length);
    const clearQuickFilters = useCallback(() => {
      setQuickFilterVendors([]);
      setQuickFilterFrameworks([]);
      setQuickFilterDeployment([]);
      setQuickFilterSpec([]);
      setQuickFilterPower([]);
      setQuickFilterTopologies([]);
    }, [
      setQuickFilterVendors,
      setQuickFilterFrameworks,
      setQuickFilterDeployment,
      setQuickFilterSpec,
      setQuickFilterPower,
      setQuickFilterTopologies,
    ]);

    const { runNumbering, allGraphs, paletteIdentity, resolveColor, getCssColor } =
      useComparisonSeries(providedRunNumbering);

    const { runIndexByUrl, unofficialRunInfos, activeOverlayHwTypes } = useUnofficialRun();
    const overlayPoints = useMemo(
      () =>
        (overlayData?.data ?? []).filter(
          (point) =>
            !point.powerVariant &&
            selectedPrecisions.includes(point.precision) &&
            matchesQuickFilters(point, quickFilters) &&
            activeOverlayHwTypes.has(String(point.hwKey)),
        ),
      [overlayData, selectedPrecisions, quickFilters, activeOverlayHwTypes],
    );
    const overlayPointSet = useMemo(() => new Set(overlayPoints), [overlayPoints]);
    const overlayRunOf = useCallback(
      (point: InferenceData) => overlayRunIndex(point.run_url ?? null, runIndexByUrl),
      [runIndexByUrl],
    );
    const overlaySeriesId = useCallback(
      (point: InferenceData) => `${OVERLAY_SERIES_PREFIX}${overlayRunOf(point)}_${point.hwKey}`,
      [overlayRunOf],
    );
    const seriesIdOf = useCallback(
      (point: InferenceData) =>
        overlayPointSet.has(point) ? overlaySeriesId(point) : `${point.date}_${point.hwKey}`,
      [overlayPointSet, overlaySeriesId],
    );

    const handleLegendRemove = useCallback(
      (id: string) => {
        const gpu = selectedGPUs.find((g) => id.endsWith(`_${g}`));
        const entry = gpu ? id.slice(0, id.length - gpu.length - 1) : id;
        if (selectedDates.includes(entry)) {
          setSelectedDates((prev) => prev.filter((e) => e !== entry));
        } else {
          removeActiveDate(id);
        }
      },
      [selectedGPUs, selectedDates, setSelectedDates, removeActiveDate],
    );

    const groupedData = useMemo(() => {
      const groups: Record<string, InferenceData[]> = {};
      const add = (point: InferenceData) => {
        const key = `${seriesIdOf(point)}_${point.precision}`;
        (groups[key] ??= []).push(point);
      };
      data.forEach((point) => {
        if (selectedPrecisions.includes(point.precision)) add(point);
      });
      overlayPoints.forEach(add);
      return groups;
    }, [data, selectedPrecisions, overlayPoints, seriesIdOf]);

    const idsWithData = useMemo(() => {
      const ids = new Set<string>();
      for (const key of Object.keys(groupedData)) {
        const lastUnderscore = key.lastIndexOf('_');
        ids.add(key.slice(0, lastUnderscore));
      }
      return ids;
    }, [groupedData]);

    const paretoRooflines = useMemo(() => {
      const result: Record<string, InferenceData[]> = {};
      for (const key of Object.keys(groupedData)) {
        result[key] = chartFrontier(groupedData[key], frontierDirection).toSorted(
          (a, b) => a.x - b.x,
        );
      }
      return result;
    }, [groupedData, frontierDirection]);

    const rooflines = useMemo(() => {
      if (!powerEnvelopeMode || !frontierDirection) return paretoRooflines;
      const result: Record<string, InferenceData[]> = {};
      for (const [key, points] of Object.entries(groupedData)) {
        result[key] = upperPowerEnvelope(
          points,
          frontierDirection,
          isPowerGaugeSeries(selectedYAxisMetric, points[0]),
        );
      }
      return result;
    }, [powerEnvelopeMode, groupedData, paretoRooflines, frontierDirection, selectedYAxisMetric]);

    const boundaryKeyOf = useCallback(
      (p: InferenceData) => `${seriesIdOf(p)}_${p.precision}-${p.x}-${p.y}`,
      [seriesIdOf],
    );
    const boundaryPointKeys = useMemo(() => {
      const keys = new Set<string>();
      Object.values(rooflines).forEach((pts) => pts.forEach((p) => keys.add(boundaryKeyOf(p))));
      return keys;
    }, [rooflines, boundaryKeyOf]);

    const activeData = useMemo(
      () =>
        Object.values(groupedData)
          .flat()
          .filter((p) => overlayPointSet.has(p) || activeDates.has(`${p.date}_${p.hwKey}`)),
      [groupedData, activeDates, overlayPointSet],
    );

    const filteredData = useMemo(() => {
      if (hideNonOptimal) return activeData.filter((p) => boundaryPointKeys.has(boundaryKeyOf(p)));
      return activeData;
    }, [activeData, hideNonOptimal, boundaryPointKeys, boundaryKeyOf]);
    const officialPoints = useMemo(
      () => filteredData.filter((point) => !overlayPointSet.has(point)),
      [filteredData, overlayPointSet],
    );
    const visibleOverlayPoints = useMemo(
      () => filteredData.filter((point) => overlayPointSet.has(point)),
      [filteredData, overlayPointSet],
    );

    const scaleData = powerEnvelopeMode ? activeData : filteredData;

    const hasPersistedPoint = useMemo(
      () => officialPoints.some((point) => isPersistedBenchmarkId(point.id)),
      [officialPoints],
    );
    const { data: presence } = useBenchmarkPresence(hasPersistedPoint);
    const presenceRef = useRef(presence);
    presenceRef.current = presence;
    const [fixedLogPointId, setFixedLogPointId] = useState<number | null>(null);
    const [powerTelemetryPoint, setPowerTelemetryPoint] = useState<InferenceData | null>(null);
    const [reproducePoint, setReproducePoint] = useState<InferenceData | null>(null);
    useDialogCloseTracking(quickFiltersOpen, 'inference_quick_filters_dialog_closed');
    useDialogCloseTracking(fixedLogPointId !== null, 'gpu_timeseries_logs_closed');
    useDialogCloseTracking(powerTelemetryPoint !== null, 'inference_power_telemetry_closed');

    const { dismissed: dismissedNotices, dismiss: dismissNotice } = useDismissedChartNotices();
    const knownIssueAnnotations = useMemo((): KnownIssueAnnotation[] => {
      const annotations: KnownIssueAnnotation[] = matchKnownConfigIssues(
        modelLabel,
        filteredData,
      ).map((issue) => {
        const cfg = getHardwareConfig(issue.hwKey, modelLabel);
        const colorEntry = allGraphs.find(
          (entry) => entry.hwKey === issue.hwKey && activeDates.has(entry.id),
        );
        return {
          issue,
          label: cfg ? getDisplayLabel(cfg) : issue.hwKey,
          color: getCssColor(colorEntry?.color ?? resolveColor(issue.hwKey)),
          points: filteredData
            .filter((p) => pointMatchesIssue(issue, p))
            .map((p) => ({ x: p.x, y: p.y })),
        };
      });
      for (const previewConfig of OFFICIAL_PREVIEW_SERIES) {
        const previewSeries = selectPreviewSeries(officialPoints, previewConfig);
        if (previewSeries === null) continue;

        const { hwKey, points: previewPoints } = previewSeries;
        const colorEntry = allGraphs.find(
          (entry) => entry.hwKey === hwKey && activeDates.has(entry.id),
        );
        const previewCopy = previewConfig.strings[locale];
        annotations.push({
          preview: {
            id: previewConfig.id,
            summary: previewCopy.title,
            detail: previewCopy.chartDetail,
          },
          label: getDisplayLabel(getHardwareConfig(hwKey, modelLabel)),
          color: getCssColor(colorEntry?.color ?? resolveColor(hwKey)),
          points: previewPoints.map((point) => ({ x: point.x, y: point.y })),
        });
      }
      return annotations.filter((annotation) => !dismissedNotices.has(chartNoticeKey(annotation)));
    }, [
      dismissedNotices,
      modelLabel,
      filteredData,
      officialPoints,
      allGraphs,
      activeDates,
      resolveColor,
      getCssColor,
      locale,
    ]);

    const noticeActions = useMemo(
      () => ({
        onLinkClick: (annotation: KnownIssueAnnotation) =>
          annotation.issue &&
          track('inference_known_issue_clicked', {
            gpu: annotation.issue.hwKey,
            issue: annotation.issue.issueRef,
          }),
        onDismiss: (annotation: KnownIssueAnnotation) => {
          track('inference_chart_notice_dismissed', { notice: chartNoticeKey(annotation) });
          dismissNotice(annotation);
        },
        dismissLabel: locale === 'zh' ? '关闭提示' : 'Dismiss notice',
      }),
      [dismissNotice, locale],
    );
    const knownIssueLayer = useMemo(
      () =>
        createKnownIssueLayer(
          () => ({
            chartId,
            annotations: workspaceLegend ? [] : knownIssueAnnotations,
            background: getCssColor('--background'),
            foreground: getCssColor('--foreground'),
            mutedForeground: getCssColor('--muted-foreground'),
            topInset: betterCornerTopInset(betterDirection),
            ...noticeActions,
          }),
          `${paletteIdentity}:${[...dismissedNotices].join(',')}:${betterCornerTopInset(betterDirection)}`,
        ),
      [
        betterDirection,
        chartId,
        knownIssueAnnotations,
        workspaceLegend,
        getCssColor,
        paletteIdentity,
        noticeActions,
        dismissedNotices,
      ],
    );

    const xExtent = useMemo(() => {
      if (scaleData.length === 0) return [0, 100] as [number, number];
      const ext = d3.extent(scaleData, (d) => d.x) as [number, number];
      return [0, ext[1] * 1.05] as [number, number];
    }, [scaleData]);

    const yDomain = useMemo(() => {
      if (scaleData.length === 0) return [0, 100] as [number, number];
      const yExtent = d3.extent(scaleData, (d) => d.y) as [number, number];
      const yRange = yExtent[1] - yExtent[0];
      let yMin: number;
      if (logScale) {
        const dataMin = yExtent[0];
        yMin =
          dataMin <= 0 ? 0.1 : dataMin < 1 ? 10 ** Math.floor(Math.log10(dataMin)) : dataMin * 0.95;
      } else {
        yMin = Math.max(0, yExtent[0] - yRange * 0.05);
      }
      return [yMin, yExtent[1] * 1.05] as [number, number];
    }, [scaleData, logScale]);
    const yTickFormat = useMemo(() => compactAxisTickFormat(yDomain), [yDomain]);

    const pointIdentity = useCallback(
      (point: InferenceData) =>
        overlayPointSet.has(point)
          ? `overlay:${overlaySeriesId(point)}:${scatterPointConfigId(point)}`
          : `${point.date}:${scatterPointConfigId(point)}`,
      [overlayPointSet, overlaySeriesId],
    );
    const dataIdentity = useMemo(
      () => filteredData.map(pointIdentity).toSorted().join('|'),
      [filteredData, pointIdentity],
    );
    const metricIdentity = useMemo(
      () =>
        [
          useAdvancedLabels ? 'advanced-labels' : 'basic-labels',
          showConcurrencyLabels ? 'conc-labels' : 'no-conc-labels',
          selectedYAxisMetric,
          powerEnvelopeMode ? 'power-envelope' : 'pareto-curves',
          `linear:${xExtent.join(',')}`,
          `${logScale ? 'log' : 'linear'}:${yDomain.join(',')}`,
          ...filteredData.map((point) => `${pointIdentity(point)}:${point.x}:${point.y}`),
        ]
          .toSorted()
          .join('|'),
      [
        selectedYAxisMetric,
        powerEnvelopeMode,
        useAdvancedLabels,
        showConcurrencyLabels,
        xExtent,
        logScale,
        yDomain,
        filteredData,
        pointIdentity,
      ],
    );

    const getColor = useMemo(
      () => (d: InferenceData) => {
        if (overlayPointSet.has(d)) return overlayRunColor(overlayRunOf(d));
        const graphIndex = allGraphs.findIndex(
          ({ date, hwKey }) => d.date === date && d.hwKey === hwKey,
        );
        return graphIndex === -1 ? '#6b7280' : allGraphs[graphIndex].color;
      },
      [allGraphs, overlayPointSet, overlayRunOf],
    );

    const getRooflineColor = useMemo(
      () => (key: string) => {
        const point = rooflines[key]?.[0];
        return point ? getColor(point) : '#6b7280';
      },
      [rooflines, getColor],
    );

    const isRooflineVisible = useMemo(
      () => (key: string) => {
        const point = rooflines[key]?.[0];
        if (point === undefined) return false;
        return overlayPointSet.has(point) || activeDates.has(`${point.date}_${point.hwKey}`);
      },
      [activeDates, rooflines, overlayPointSet],
    );

    const getRooflineDasharray = useCallback(
      (key: string) => {
        const point = rooflines[key]?.[0];
        if (!point) return null;
        return overlayPointSet.has(point)
          ? overlayRooflineDasharray(overlayRunOf(point))
          : (frameworkDasharray(point.hwKey) ?? null);
      },
      [rooflines, overlayPointSet, overlayRunOf],
    );

    const lineLabelLayer: CustomLayerConfig = useMemo(() => {
      const buildSeries = (): LineLabelSeries<InferenceData>[] => {
        const bestByGraph = new Map<
          string,
          { key: string; graphId: string; points: InferenceData[] }
        >();
        for (const [key, points] of Object.entries(rooflines)) {
          // Without a legend, a one-point series still needs its name on the plot.
          if (points.length < (hideLegend ? 1 : 2) || !isRooflineVisible(key)) continue;
          const graphId = seriesIdOf(points[0]);
          const previous = bestByGraph.get(graphId);
          if (!previous || points.length > previous.points.length) {
            bestByGraph.set(graphId, { key, graphId, points });
          }
        }
        const overlayRunsByHw = new Map<string, Set<number>>();
        for (const { points } of bestByGraph.values()) {
          if (!overlayPointSet.has(points[0])) continue;
          const hwKey = String(points[0].hwKey);
          const runs = overlayRunsByHw.get(hwKey) ?? new Set<number>();
          overlayRunsByHw.set(hwKey, runs.add(overlayRunOf(points[0])));
        }
        const overlayLabelFor = (points: InferenceData[]) => {
          const info = unofficialRunInfos[overlayRunOf(points[0])];
          const hardwareLabel = hardwareLabelFor(points, showFrameworkLabel);
          const sharesHardware = (overlayRunsByHw.get(String(points[0].hwKey))?.size ?? 0) > 1;
          return info ? getOverlayLineLabel(hardwareLabel, info, sharesHardware) : hardwareLabel;
        };
        return [...bestByGraph.values()].map(({ key, graphId, points }) => ({
          key,
          seriesId: graphId,
          label: overlayPointSet.has(points[0])
            ? overlayLabelFor(points)
            : labelTextFor(points, runNumbering, showFrameworkLabel),
          color: getRooflineColor(key),
          points,
        }));
      };
      const placeLabels = (
        xScale: ContinuousScale,
        yScale: ContinuousScale,
        zoomGroup: d3.Selection<SVGGElement, unknown, null, undefined>,
      ) => {
        if (!showLineLabels) return { labels: [], occluders: [] };
        const series = buildSeries();
        const labelKeyByGraph = new Map(series.map((entry) => [entry.seriesId, entry.key]));
        const occluders: PillOccluder[] = [];
        for (const [key, points] of Object.entries(rooflines)) {
          if (points.length === 0 || !isRooflineVisible(key)) continue;
          occluders.push({
            key: labelKeyByGraph.get(seriesIdOf(points[0])) ?? key,
            points: points.map((point) => ({ x: xScale(point.x), y: yScale(point.y) })),
          });
        }
        return {
          labels: placeLineLabels(series, xScale, yScale, {
            collisionWidth: 160,
            obstacles: parallelismLabelBoxes(zoomGroup.node()),
          }),
          occluders,
        };
      };

      const configureTextFor = (
        plotWidth: number,
      ): Parameters<typeof renderLineLabels>[2]['configureText'] =>
        hideLegend || workspaceLegend
          ? (text, label, withLogos) => wrapDateLabel(text, label.label, plotWidth, withLogos)
          : undefined;

      return {
        type: 'custom',
        key: 'line-labels',
        displayIdentity: `${showLineLabels ? 'visible' : 'hidden'}:${showFrameworkLabel}:${paletteIdentity}:${workspaceLegend}`,
        render: (zoomGroup, ctx) => {
          const configureText = configureTextFor(ctx.width);
          const { labels, occluders } = placeLabels(
            ctx.xScale as ContinuousScale,
            ctx.yScale as ContinuousScale,
            zoomGroup,
          );
          renderLineLabels(zoomGroup, labels, {
            seriesAttribute: 'data-graph-id',
            direct: workspaceLegend,
            opacity: showLineLabels ? 0.95 : 0,
            occluders,
            labelEverySeries: true,
            configureText,
          });
        },
        onDisplayUpdate: (zoomGroup, ctx) => {
          const transform = d3.zoomTransform(ctx.layout.svg.node()!);
          const configureText = configureTextFor(ctx.width);
          const { labels, occluders } = placeLabels(
            transform.rescaleX(ctx.xScale as ContinuousScale),
            transform.rescaleY(ctx.yScale as ContinuousScale),
            zoomGroup,
          );
          renderLineLabels(zoomGroup, labels, {
            seriesAttribute: 'data-graph-id',
            direct: workspaceLegend,
            opacity: showLineLabels ? 0.95 : 0,
            occluders,
            labelEverySeries: true,
            configureText,
          });
          zoomGroup.selectAll('.line-label').raise();
        },
        onZoom: (zoomGroup, ctx) => {
          const { labels, occluders } = placeLabels(
            ctx.newXScale as ContinuousScale,
            ctx.newYScale as ContinuousScale,
            zoomGroup,
          );
          updateRenderedLineLabels(zoomGroup, labels, {
            opacity: showLineLabels ? 0.95 : 0,
            occluders,
            labelEverySeries: true,
            zoom: ctx.transform.k,
          });
        },
      };
    }, [
      hideLegend,
      workspaceLegend,
      showLineLabels,
      showFrameworkLabel,
      rooflines,
      isRooflineVisible,
      getRooflineColor,
      chartDefinition.chartType,
      runNumbering,
      paletteIdentity,
      seriesIdOf,
      overlayPointSet,
      overlayRunOf,
      unofficialRunInfos,
    ]);

    // Rulers from a saved link (i_rulers, i_hrulers), e.g. a news before/after chart.
    const perfRulerStore = usePerfRulerStore();
    const linkedRulers = perfRulerStore?.chartId === chartId ? perfRulerStore : undefined;
    const [perfRulerMode, setPerfRulerMode] = useState(
      () => (linkedRulers?.pending?.length ?? 0) > 0 || (linkedRulers?.maxX.length ?? 0) > 0,
    );
    const [perfRulerState, setPerfRulerState] = useState<PerfRulerState>(EMPTY_PERF_RULER_STATE);
    const linkedRulersSeededRef = useRef(false);
    const linkedPendingRef = useRef(linkedRulers?.pending ?? null);
    linkedPendingRef.current = linkedRulers?.pending ?? null;
    const maxXRulersRef = useRef(linkedRulers?.maxX ?? []);
    maxXRulersRef.current = linkedRulers?.maxX ?? [];
    const maxXRulerPickMax = chartDefinition.chartType === 'interactivity';
    usePerfRulerAxisReset(
      perfRulerAxisMetricKey(chartDefinition.x_scale_field, selectedYAxisMetric),
      setPerfRulerState,
    );
    const perfRulerModeRef = useRef(perfRulerMode);
    perfRulerModeRef.current = perfRulerMode;
    const perfRulerStateRef = useRef(perfRulerState);
    perfRulerStateRef.current = perfRulerState;
    const perfRulerLiveIsoXRef = useRef(new Map<number, number>());
    useLayoutEffect(() => {
      perfRulerLiveIsoXRef.current.clear();
    }, [perfRulerState]);

    const perfRulerDrawCtxRef = useRef<{
      zoomGroup: d3.Selection<SVGGElement, unknown, null, undefined>;
      xScale: ContinuousScale;
      yScale: ContinuousScale;
      width: number;
      height: number;
    } | null>(null);
    const drawPerfRulerRef = useRef<
      | ((
          zoomGroup: d3.Selection<SVGGElement, unknown, null, undefined>,
          xScale: ContinuousScale,
          yScale: ContinuousScale,
          width: number,
          height: number,
        ) => void)
      | null
    >(null);

    const clampPerfRulerIsoXToOverlap = useCallback(
      (curveA: string, curveB: string, isoX: number): number | null => {
        const ctx = perfRulerDrawCtxRef.current;
        if (!ctx) return null;
        const [nodeA, nodeB] = [curveA, curveB].map((cls) =>
          ctx.zoomGroup.select<SVGPathElement>(`.${CSS.escape(cls)}`).node(),
        );
        if (!nodeA || !nodeB || typeof nodeA.getPointAtLength !== 'function') return null;
        const extentA = pathXExtent(nodeA);
        const extentB = pathXExtent(nodeB);
        if (!extentA || !extentB) return null;
        const clamped = clampIsoX(Number(ctx.xScale(isoX)), extentA, extentB);
        return clamped === null ? null : Number(ctx.xScale.invert(clamped));
      },
      [],
    );

    const handlePerfRulerCurveClick = useCallback(
      (curve: string, pixelX: number) => {
        const ctx = perfRulerDrawCtxRef.current;
        if (!ctx) return;
        track('gpu_timeseries_perf_ruler_curve_clicked', { curve });
        const isoX = Number(ctx.xScale.invert(pixelX));
        setPerfRulerState((prev) =>
          nextPerfRulerState(prev, { curve, isoX }, clampPerfRulerIsoXToOverlap),
        );
        chartRef.current?.dismissTooltip();
        chartRef.current?.hideTooltip();
      },
      [clampPerfRulerIsoXToOverlap],
    );
    const perfRulerCurveClickRef = useRef(handlePerfRulerCurveClick);
    perfRulerCurveClickRef.current = handlePerfRulerCurveClick;

    const handlePerfRulerPointClick = useCallback(
      (point: InferenceData) => {
        const ctx = perfRulerDrawCtxRef.current;
        if (!ctx) return;
        const curve = `${ROOFLINE_CLASS_PREFIX}${seriesIdOf(point)}_${point.precision}`;
        if (ctx.zoomGroup.select(`.${CSS.escape(curve)}`).empty()) return;
        setPerfRulerState((prev) =>
          nextPerfRulerState(prev, { curve, isoX: point.x }, clampPerfRulerIsoXToOverlap),
        );
        chartRef.current?.dismissTooltip();
        chartRef.current?.hideTooltip();
      },
      [clampPerfRulerIsoXToOverlap, seriesIdOf],
    );

    const perfRulerRef = useRef({ mode: perfRulerMode, onPointClick: handlePerfRulerPointClick });
    perfRulerRef.current = { mode: perfRulerMode, onPointClick: handlePerfRulerPointClick };

    useEffect(() => {
      if (!perfRulerMode) setPerfRulerState(clearPerfRulers);
    }, [perfRulerMode]);

    const syncPerfRulerHitPaths = useCallback(
      (zoomGroup: d3.Selection<SVGGElement, unknown, null, undefined>) => {
        let hitLayer = zoomGroup.select<SVGGElement>('.perf-ruler-hits');
        const rooflineNodes = zoomGroup
          .selectAll<SVGPathElement, unknown>('.roofline-path')
          .nodes();
        const lastRoofline = rooflineNodes.at(-1);
        if (!perfRulerModeRef.current || !lastRoofline) {
          hitLayer.remove();
          return;
        }
        if (hitLayer.empty()) {
          const node = document.createElementNS('http://www.w3.org/2000/svg', 'g');
          node.setAttribute('class', 'perf-ruler-hits');
          lastRoofline.after(node);
          hitLayer = d3.select(node) as typeof hitLayer;
        } else if (hitLayer.node()!.previousElementSibling !== lastRoofline) {
          lastRoofline.after(hitLayer.node()!);
        }
        interface HitEntry {
          curve: string;
          d: string;
        }
        const entries: HitEntry[] = [];
        for (const node of rooflineNodes) {
          const curve = [...node.classList].find((cls) => cls !== 'roofline-path');
          const d = node.getAttribute('d');
          if (!curve || !d || !isPerfRulerCurveVisible(node.style.opacity)) continue;
          entries.push({ curve, d });
        }
        const selected = perfRulerCurveSet(perfRulerStateRef.current);
        hitLayer
          .selectAll<SVGPathElement, HitEntry>('.perf-ruler-hit')
          .data(entries, (e) => e.curve)
          .join('path')
          .attr('class', 'perf-ruler-hit')
          .attr('fill', 'none')
          .attr('d', (e) => e.d)
          .attr('stroke', 'var(--primary)')
          .attr('stroke-opacity', (e) => (selected.has(e.curve) ? 0.18 : 0))
          .attr('stroke-width', 13)
          .style('pointer-events', 'stroke')
          .style('cursor', 'crosshair')
          .on('click', (event: MouseEvent, e: HitEntry) => {
            event.stopPropagation();
            const [pixelX] = d3.pointer(event, zoomGroup.node());
            perfRulerCurveClickRef.current(e.curve, pixelX);
          });
      },
      [],
    );

    const perfRulerDragTargetRef = useRef<{ id: number; pixelX: number } | null>(null);
    const perfRulerDragFrameRef = useRef<number | null>(null);
    const applyPerfRulerDragFrame = useCallback(() => {
      const ctx = perfRulerDrawCtxRef.current;
      const target = perfRulerDragTargetRef.current;
      if (!ctx || !target) return;
      const ruler = perfRulerStateRef.current.rulers.find((r) => r.id === target.id);
      if (!ruler) return;
      const [nodeA, nodeB] = [ruler.curveA, ruler.curveB].map((cls) =>
        ctx.zoomGroup.select<SVGPathElement>(`.${CSS.escape(cls)}`).node(),
      );
      if (!nodeA || !nodeB || typeof nodeA.getPointAtLength !== 'function') return;
      const extentA = pathXExtent(nodeA);
      const extentB = pathXExtent(nodeB);
      if (!extentA || !extentB) return;
      const clamped = clampIsoX(target.pixelX, extentA, extentB);
      if (clamped === null) return;
      perfRulerLiveIsoXRef.current.set(target.id, Number(ctx.xScale.invert(clamped)));
      drawPerfRulerRef.current?.(ctx.zoomGroup, ctx.xScale, ctx.yScale, ctx.width, ctx.height);
    }, []);
    const applyPerfRulerDragFrameRef = useRef(applyPerfRulerDragFrame);
    applyPerfRulerDragFrameRef.current = applyPerfRulerDragFrame;

    const perfRulerDrag = useMemo(
      () =>
        d3
          .drag<SVGLineElement, PerfRulerRenderEntry>()
          .on(
            'drag',
            (
              event: d3.D3DragEvent<SVGLineElement, PerfRulerRenderEntry, unknown>,
              entry: PerfRulerRenderEntry,
            ) => {
              perfRulerDragTargetRef.current = { id: entry.id, pixelX: event.x };
              if (perfRulerDragFrameRef.current === null) {
                perfRulerDragFrameRef.current = requestAnimationFrame(() => {
                  perfRulerDragFrameRef.current = null;
                  applyPerfRulerDragFrameRef.current();
                });
              }
            },
          )
          .on('end', () => {
            if (perfRulerDragFrameRef.current !== null) {
              cancelAnimationFrame(perfRulerDragFrameRef.current);
              perfRulerDragFrameRef.current = null;
              applyPerfRulerDragFrameRef.current();
            }
            const target = perfRulerDragTargetRef.current;
            perfRulerDragTargetRef.current = null;
            if (!target) return;
            const isoX = perfRulerLiveIsoXRef.current.get(target.id);
            if (isoX === undefined) return;
            setPerfRulerState((prev) => movePerfRulerIsoX(prev, target.id, isoX));
          }),
      [],
    );

    const drawPerfRuler = useCallback(
      (
        zoomGroup: d3.Selection<SVGGElement, unknown, null, undefined>,
        xScale: ContinuousScale,
        yScale: ContinuousScale,
        width: number,
        height: number,
      ) => {
        perfRulerDrawCtxRef.current = { zoomGroup, xScale, yScale, width, height };
        syncPerfRulerHitPaths(zoomGroup);
        const pending = linkedPendingRef.current;
        if (!linkedRulersSeededRef.current && pending && pending.length > 0) {
          const ready = pending.every((ruler) =>
            [ruler.curveA, ruler.curveB].every(
              (cls) => !zoomGroup.select(`.${CSS.escape(cls)}`).empty(),
            ),
          );
          if (ready) {
            linkedRulersSeededRef.current = true;
            setPerfRulerState({
              rulers: pending.map((ruler, index) => ({ ...ruler, id: index + 1 })),
              draft: null,
              nextId: pending.length + 1,
            });
          }
        }
        const state = perfRulerStateRef.current;
        const entries: PerfRulerRenderEntry[] = [];
        if (perfRulerModeRef.current && state.rulers.length > 0) {
          const geometries: (PerfRulerGeometry | null)[] = state.rulers.map((ruler) => {
            const isoX = perfRulerLiveIsoXRef.current.get(ruler.id) ?? ruler.isoX;
            const pixelX = xScale(isoX);
            const ends: PerfRulerEndInput[] = [];
            for (const cls of [ruler.curveA, ruler.curveB]) {
              const node = zoomGroup.select<SVGPathElement>(`.${CSS.escape(cls)}`).node();
              if (!node || typeof node.getPointAtLength !== 'function') break;
              if (!isPerfRulerCurveVisible(node.style.opacity)) break;
              const hit = intersectPathAtX(node, pixelX);
              if (!hit) break;
              ends.push({ py: hit.y, rawY: yScale.invert(hit.y) });
            }
            return ends.length === 2 ? computeIsoXRulerGeometry(pixelX, ends[0], ends[1]) : null;
          });
          const layouts = computePerfRulerLabelLayouts(geometries, {
            chartWidth: width,
            chartHeight: height,
            obstacles: pillObstacles(zoomGroup),
            fontSize: perfRulerLabelFontSize(width),
          });
          for (const [index, ruler] of state.rulers.entries()) {
            const geometry = geometries[index];
            const layout = layouts[index];
            if (geometry && layout) entries.push({ id: ruler.id, geometry, layout });
          }
        }
        const maxXEntries: MaxXRulerGeometry[] = [];
        for (const ruler of maxXRulersRef.current) {
          const ends: { px: number; py: number; rawX: number }[] = [];
          for (const cls of [ruler.curveA, ruler.curveB]) {
            const node = zoomGroup.select<SVGPathElement>(`.${CSS.escape(cls)}`).node();
            if (!node || typeof node.getPointAtLength !== 'function') break;
            if (!isPerfRulerCurveVisible(node.style.opacity)) break;
            const p0 = node.getPointAtLength(0);
            const p1 = node.getPointAtLength(node.getTotalLength());
            const end = p1.x >= p0.x === maxXRulerPickMax ? p1 : p0;
            ends.push({ px: end.x, py: end.y, rawX: Number(xScale.invert(end.x)) });
          }
          if (ends.length !== 2) continue;
          const geometry = computeMaxXRulerGeometry(ends[0], ends[1]);
          if (geometry) maxXEntries.push(geometry);
        }
        renderMaxXRulers(zoomGroup, maxXEntries, {
          color: 'var(--primary)',
          halo: 'var(--background)',
          caption: maxXRulerPickMax ? 'max interactivity' : 'min latency',
          chartWidth: width,
          chartHeight: height,
        });
        renderPerfRulers(zoomGroup, entries, {
          color: 'var(--primary)',
          halo: 'var(--background)',
          labelFontSize: perfRulerLabelFontSize(width),
          onDelete: (id) => {
            track('gpu_timeseries_perf_ruler_deleted');
            setPerfRulerState((prev) => deletePerfRuler(prev, id));
          },
        });
        const dragHandles = zoomGroup.selectAll<SVGLineElement, PerfRulerRenderEntry>(
          '.perf-ruler .pr-drag',
        );
        if (!dragHandles.empty()) dragHandles.call(perfRulerDrag);
      },
      [syncPerfRulerHitPaths, perfRulerDrag, maxXRulerPickMax],
    );
    drawPerfRulerRef.current = drawPerfRuler;

    const perfRulerLayer = useMemo(
      () => zoomRedrawLayer('perf-ruler', drawPerfRuler),
      [drawPerfRuler],
    );

    const lastRenderCtxRef = useRef<RenderContext | null>(null);
    const getDisplaySelection = useCallback(() => {
      const svg = chartRef.current?.getSvgElement?.();
      const ctx = lastRenderCtxRef.current;
      if (!svg || !ctx) return null;
      const zoomGroup = d3.select(svg).select<SVGGElement>('.zoom-group');
      return zoomGroup.empty() ? null : { svg, ctx, zoomGroup };
    }, []);

    useLayoutEffect(() => {
      const display = getDisplaySelection();
      if (!display) return;
      const zoomCtx = currentZoomRenderContext(display.svg, display.ctx);
      drawPerfRuler(
        display.zoomGroup,
        zoomCtx.xScale as ContinuousScale,
        zoomCtx.yScale as ContinuousScale,
        display.ctx.width,
        display.ctx.height,
      );
      if (Object.keys(rooflines).length === 0) return;
      setPerfRulerState((prev) =>
        prunePerfRulers(prev, (cls) => {
          if (!cls.startsWith(ROOFLINE_CLASS_PREFIX)) return false;
          const points = rooflines[cls.slice(ROOFLINE_CLASS_PREFIX.length)];
          return points !== undefined && points.length >= 2;
        }),
      );
    }, [
      getDisplaySelection,
      perfRulerMode,
      perfRulerState,
      showLineLabels,
      showFrameworkLabel,
      drawPerfRuler,
      dataIdentity,
      rooflines,
    ]);

    useEffect(() => {
      const handle = chartRef.current;
      const pp = handle?.getPinnedPoint() as InferenceData | null;
      if (!pp) return;
      const visible = handle?.getPinnedPointIsOverlay()
        ? activeOverlayHwTypes.has(String(pp.hwKey))
        : activeDates.has(`${pp.date}_${pp.hwKey}`);
      if (!visible) handle?.dismissTooltip();
    }, [activeDates, activeOverlayHwTypes]);

    useEffect(() => {
      chartRef.current?.dismissTooltip();
    }, [
      selectedPrecisions,
      selectedYAxisMetric,
      selectedGPUs,
      selectedDates,
      selectedDateRange,
      overlayData,
    ]);

    const overlayLegendItems = useMemo(() => {
      const bySeries = new Map<string, InferenceData[]>();
      for (const point of overlayPoints) {
        const id = overlaySeriesId(point);
        bySeries.set(id, [...(bySeries.get(id) ?? []), point]);
      }
      return [...bySeries].map(([id, points]) => {
        const runIndex = overlayRunOf(points[0]);
        const info = unofficialRunInfos[runIndex];
        const branch = info?.branch || (info ? `run ${info.id}` : id);
        return {
          name: `unofficial-run-${info?.id ?? runIndex} ${points[0].hwKey}`,
          hw: id,
          label: `✕ ${hardwareLabelFor(points)}`,
          color: overlayRunColor(runIndex),
          lineDasharray: overlayRooflineDasharray(runIndex),
          title: legendT.unofficialTitle(branch),
          isActive: true,
          isRemovable: false,
          onClick: () => {},
        };
      });
    }, [overlayPoints, overlaySeriesId, overlayRunOf, unofficialRunInfos, legendT]);

    const openPowerTrace = usePowerTraceAction(chartRef);

    const pointDetails = useCallback(
      (d: InferenceData, isOverlay: boolean) =>
        buildPointDetails({
          data: d,
          xLabel,
          yLabel,
          selectedYAxisMetric,
          hardwareConfig,
          overlayData: isOverlay ? (overlayData ?? undefined) : undefined,
          comparisonDate: true,
          comparisonLabel: comparisonEntryLabel(d.date, runNumbering),
          showPowerTelemetry: showPowerTelemetryRef.current,
          runUrl: d.run_url ? updateRepoUrl(d.run_url) : undefined,
          hasTrace:
            d.benchmark_type === 'agentic_traces' && isPersistedBenchmarkId(d.id)
              ? presenceRef.current?.trace.has(d.id) === true
              : false,
          hasLog: isPersistedBenchmarkId(d.id)
            ? presenceRef.current?.log.has(d.id) === true
            : false,
          locale,
          powerLabelStyle: powerXSurface ? 'count' : 'basis',
          tokenBasis,
          color: getColor(d),
        }),
      [
        xLabel,
        yLabel,
        selectedYAxisMetric,
        hardwareConfig,
        overlayData,
        getColor,
        runNumbering,
        locale,
        powerXSurface,
        tokenBasis,
      ],
    );
    const hoverCard = useCallback(
      (d: InferenceData, isOverlay: boolean) =>
        generateHoverTooltipContent({
          data: d,
          xLabel,
          yLabel,
          selectedYAxisMetric,
          hardwareConfig,
          overlayData: isOverlay ? (overlayData ?? undefined) : undefined,
          color: getColor(d),
          comparisonLabel: comparisonEntryLabel(d.date, runNumbering),
          locale,
        }),
      [
        xLabel,
        yLabel,
        selectedYAxisMetric,
        hardwareConfig,
        overlayData,
        getColor,
        runNumbering,
        locale,
      ],
    );
    const overlayPointsLayer: CustomLayerConfig = useMemo(() => {
      const updateLabels = (zoomGroup: d3.Selection<SVGGElement, unknown, null, undefined>) => {
        zoomGroup
          .selectAll<SVGGElement, InferenceData>('.unofficial-overlay-pt')
          .each(function (d) {
            const lines = pointLabelText(
              d,
              showPointLabels,
              useAdvancedLabels,
              showConcurrencyLabels,
            ).split('\n');
            d3.select(this)
              .selectAll<SVGTextElement, boolean>('.overlay-label')
              .data([true])
              .join('text')
              .attr('class', 'overlay-label')
              .attr('text-anchor', 'middle')
              .attr('font-size', px(CHART_TYPE.dataLabel))
              .attr('font-weight', '700')
              .attr('pointer-events', 'none')
              .style('fill', 'var(--foreground)')
              .style('display', pointLabelsVisible ? '' : 'none')
              .selectAll<SVGTSpanElement, string>('tspan')
              .data(lines)
              .join('tspan')
              .attr('x', 0)
              .attr('dy', (_line, i) =>
                i === 0 ? `${-(1 + (lines.length - 1) * 1.1)}em` : '1.1em',
              )
              .text((line) => line);
          });
      };
      return {
        type: 'custom',
        key: 'overlay-points',
        displayIdentity: `labels:${showPointLabels}:${useAdvancedLabels}:${showConcurrencyLabels}`,
        render: (zoomGroup, ctx) => {
          const xScale = ctx.xScale as ContinuousScale;
          const yScale = ctx.yScale as ContinuousScale;
          const marks = zoomGroup
            .selectAll<SVGGElement, InferenceData>('.unofficial-overlay-pt')
            .data(visibleOverlayPoints, (_d, i) => String(i))
            .join((enter) => {
              const g = enter.append('g').attr('class', 'unofficial-overlay-pt');
              g.append('circle')
                .attr('r', HIT_AREA_RADIUS)
                .attr('fill', 'transparent')
                .attr('cursor', 'pointer');
              g.append('path')
                .attr('class', 'visible-shape overlay-x')
                .attr('d', xMarkerPath(5, 0.7))
                .attr('fill', 'none')
                .attr('stroke-width', 2.5)
                .attr('stroke-linecap', 'round')
                .attr('cursor', 'pointer');
              return g;
            });
          marks.attr('transform', (d) => `translate(${xScale(d.x)},${yScale(d.y)})`);
          marks.select('.overlay-x').attr('stroke', (d) => overlayRunColor(overlayRunOf(d)));
          marks.each(function (d) {
            renderOffloadHalo(
              d3.select(this),
              d,
              overlayRunColor(overlayRunOf(d)),
              showOffloadingLabel,
            );
          });
          updateLabels(zoomGroup);

          const container = ctx.layout.svg.node()!.parentElement as HTMLDivElement;
          const tooltip = d3.select(ctx.tooltipElement);
          attachOverlayXMarkerHandlers(marks, {
            markerSelector: '.overlay-x',
            normalPath: xMarkerPath(5, 0.7),
            hoverPath: xMarkerPath(7, 0.7),
            tooltip,
            handle: chartRef.current,
            panel: true,
            content: (point) => hoverCard(point, true),
            position: (event) => {
              const [mouseX, mouseY] = d3.pointer(event, container);
              return computeTooltipPosition(mouseX, mouseY, tooltip, container);
            },
            rulers: {
              show: (point, marker) => {
                const position = overlayMarkerPosition(marker) ?? {
                  x: xScale(point.x),
                  y: yScale(point.y),
                };
                zoomGroup.select('.ruler-group').style('display', 'block');
                zoomGroup.select('.vertical-ruler').attr('x1', position.x).attr('x2', position.x);
                zoomGroup.select('.horizontal-ruler').attr('y1', position.y).attr('y2', position.y);
              },
              hide: () => zoomGroup.select('.ruler-group').style('display', 'none'),
            },
            shouldPinPoint: () => !perfRulerRef.current.mode,
            onClick: (point) => {
              const ruler = perfRulerRef.current;
              if (ruler.mode) {
                track('gpu_timeseries_data_point_clicked', {
                  gpu: String(point.hwKey),
                  x: point.x,
                  y: point.y,
                  overlay: true,
                  perf_ruler: true,
                });
                ruler.onPointClick(point);
                return;
              }
              track('gpu_timeseries_data_point_clicked', {
                gpu: String(point.hwKey),
                x: point.x,
                y: point.y,
                overlay: true,
              });
            },
          });
        },
        onDisplayUpdate: updateLabels,
        onZoom: (zoomGroup, ctx) => {
          const xScale = ctx.newXScale as ContinuousScale;
          const yScale = ctx.newYScale as ContinuousScale;
          zoomGroup
            .selectAll<SVGGElement, InferenceData>('.unofficial-overlay-pt')
            .attr('transform', (d) => `translate(${xScale(d.x)},${yScale(d.y)})`);
        },
      };
    }, [
      visibleOverlayPoints,
      showOffloadingLabel,
      overlayRunOf,
      showPointLabels,
      pointLabelsVisible,
      useAdvancedLabels,
      showConcurrencyLabels,
      hoverCard,
      getColor,
    ]);

    const handleLegendHover = useCallback(
      (seriesId: string) => {
        const svg = chartRef.current?.getSvgElement?.();
        if (!svg) return;
        const root = d3.select(svg);
        root
          .selectAll<SVGGElement, InferenceData>('.dot-group')
          .style('opacity', (d) => (`${d.date}_${d.hwKey}` === seriesId ? 1 : 0.15));
        root
          .selectAll<SVGGElement, InferenceData>('.unofficial-overlay-pt')
          .style('opacity', (d) => (overlaySeriesId(d) === seriesId ? 1 : 0.15));
        root.selectAll<SVGPathElement, unknown>('.roofline-path').style('opacity', function () {
          const point = (d3.select(this).datum() as { points: InferenceData[] } | null)?.points[0];
          const series = point ? seriesIdOf(point) : '';
          return series === seriesId ? null : '0.15';
        });
      },
      [overlaySeriesId, seriesIdOf],
    );

    const handleLegendHoverEnd = useCallback(() => {
      const svg = chartRef.current?.getSvgElement?.();
      if (!svg) return;
      const root = d3.select(svg);
      root.selectAll('.dot-group, .unofficial-overlay-pt').style('opacity', null);
      root.selectAll('.roofline-path').style('opacity', null);
    }, []);

    const syncOffloadHalos = (group: RenderContext['layout']['zoomGroup']) => {
      group.selectAll<SVGGElement, InferenceData>('.dot-group').each(function (point) {
        renderOffloadHalo(d3.select(this), point, 'var(--foreground)', showOffloadingLabel);
      });
      group.selectAll<SVGGElement, InferenceData>('.unofficial-overlay-pt').each(function (point) {
        renderOffloadHalo(
          d3.select(this),
          point,
          overlayRunColor(overlayRunOf(point)),
          showOffloadingLabel,
        );
      });
    };

    const decorateRender = (ctx: RenderContext) => {
      if (logScale) {
        const yScale = (ctx.renderedYScale ?? ctx.yScale) as d3.ScaleLogarithmic<number, number>;
        ctx.layout.yAxisGroup.call(
          d3.axisLeft(yScale).ticks(10).tickFormat(logTickFormat(yScale)) as any,
        );
      }
      const group = ctx.layout.zoomGroup;
      group.selectAll('.point-label').style('fill', 'var(--foreground)');
      if (pointLabelsVisible) keepPointLabelsInPlot(group);
      group
        .selectAll('.dot-group, .unofficial-overlay-pt, .roofline-path')
        .style('transition', 'opacity 150ms ease');
      syncOffloadHalos(group);
    };

    if (data.length === 0 && overlayPoints.length === 0) {
      return (
        <div className="relative w-full p-3">
          <div className="flex flex-col items-center justify-center min-h-100 text-center">
            <div className="text-muted-foreground">
              <svg
                className="mx-auto size-12 mb-4"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={1.5}
                  d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z"
                />
              </svg>
              <h3 className="text-sm font-medium mb-1">{legendT.noData}</h3>
              <p className="text-xs">{noDataHint}</p>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="mt-4"
                data-testid="gpu-empty-quick-filters"
                onClick={() => {
                  setQuickFiltersOpen(true);
                  track('inference_quick_filters_dialog_opened', { source: 'timeline_empty' });
                }}
              >
                {legendT.quickFilters(quickFilterCount)}
              </Button>
            </div>
          </div>
          {footer}
          <QuickFiltersDialog open={quickFiltersOpen} onOpenChange={setQuickFiltersOpen} />
        </div>
      );
    }

    const chart = (
      <D3Chart<InferenceData>
        ref={chartRef}
        instructions={minimalChrome ? '' : undefined}
        chartId={chartId}
        dataIdentity={dataIdentity}
        metricIdentity={metricIdentity}
        displayIdentity={`${showPointLabels}:${useAdvancedLabels}:${showConcurrencyLabels}:${showOffloadingLabel}:${paletteIdentity}:${selectedPrecisions.join(',')}`}
        data={officialPoints}
        margin={CHART_MARGIN}
        watermark={getChartWatermark()}
        testId="gpu-graph"
        grabCursor={true}
        caption={
          <>
            {caption}
            <PhoneChartNotices
              inlineOnDesktop={workspaceLegend}
              annotations={knownIssueAnnotations}
              {...noticeActions}
            />
          </>
        }
        footer={footer}
        xScale={{ type: 'linear', domain: xExtent, nice: true }}
        yScale={{ type: logScale ? 'log' : 'linear', domain: yDomain, nice: true }}
        xAxis={{
          label: xLabel,
          tickFormat: (d) => formatNumber(d as number),
          tickCount: 10,
        }}
        yAxis={{
          label: yLabel,
          tickFormat: logScale ? undefined : (d) => yTickFormat(d as number),
          tickCount: 10,
        }}
        layers={[
          {
            type: 'roofline',
            key: 'rooflines',
            rooflines: rooflines as Record<string, { x: number; y: number }[]>,
            config: {
              getColor: getRooflineColor,
              isVisible: isRooflineVisible,
              getDasharray: getRooflineDasharray,
              curve: d3.curveMonotoneX,
            },
          },
          {
            type: 'scatter',
            key: 'points',
            data: officialPoints,
            config: {
              getColor,
              hideLabels: !pointLabelsVisible,
              // Match ScatterGraph: concurrency (C=) is appended only when the
              // advanced "# Concurrent Sessions" toggle is on, so compare-mode
              // points are annotated the same way as the single-run scatter
              // chart.
              getLabelText: (d) =>
                pointLabelText(d, showPointLabels, useAdvancedLabels, showConcurrencyLabels),
              foreground: 'var(--foreground)',
              dataAttrs: {
                series: (d) => `${d.date}_${d.hwKey}`,
              },
              selectedPrecisions,
            },
            keyFn: (point) => `${point.date}:${scatterPointConfigId(point)}`,
          },
          overlayPointsLayer,
          lineLabelLayer,
          perfRulerLayer,
          knownIssueLayer,
          betterCorner,
        ]}
        zoom={{
          enabled: true,
          axes: 'both',
          scaleExtent: [1, 20],
          resetEventName: `gpu_timeseries_zoom_reset_${chartId}`,
          onReset: () => {
            track('interactivity_zoom_reset');
          },
          onZoom: (_event, ctx: ZoomContext) => {
            if (logScale) {
              const newYScale = ctx.newYScale as d3.ScaleLogarithmic<number, number>;
              ctx.layout.yAxisGroup.call(
                d3.axisLeft(newYScale).ticks(10).tickFormat(logTickFormat(newYScale)) as any,
              );
            }
            // Zoom moves points toward the plot edges; keep their labels inside.
            if (pointLabelsVisible) keepPointLabelsInPlot(ctx.layout.zoomGroup);
          },
        }}
        tooltip={{
          rulerType: 'crosshair',
          content: (d: InferenceData) => hoverCard(d, false),
          details: (d: InferenceData, isOverlay: boolean, close: () => void) => (
            <PointDetailsPanel
              details={pointDetails(d, isOverlay)}
              color={getColor(d)}
              onClose={close}
              onAction={(action, event) => {
                event.stopPropagation();
                if (action === 'view-power-trace') {
                  openPowerTrace(event, d, isOverlay);
                } else if (action === 'view-charts') {
                  if (!ephemeralUrlState) rememberChartStateInUrl();
                  track('gpu_timeseries_view_charts_opened', {
                    id: d.id,
                    gpu: String(d.hwKey),
                    conc: d.conc,
                  });
                } else if (action === 'view-power-telemetry') {
                  setPowerTelemetryPoint(d);
                  chartRef.current?.dismissTooltip();
                  track('inference_power_telemetry_opened', {
                    id: d.id,
                    gpu: d.hwKey,
                    conc: d.conc,
                  });
                } else if (action === 'reproduce') {
                  setReproducePoint(d);
                  chartRef.current?.dismissTooltip();
                } else if (action === 'view-logs' && typeof d.id === 'number') {
                  if (d.benchmark_type !== 'agentic_traces') {
                    event.preventDefault();
                    setFixedLogPointId(d.id);
                    chartRef.current?.dismissTooltip();
                  }
                  track('gpu_timeseries_view_logs_opened', {
                    id: d.id,
                    gpu: String(d.hwKey),
                    conc: d.conc,
                    benchmark_type: d.benchmark_type ?? 'single_turn',
                  });
                }
              }}
            />
          ),
          getRulerX: (d, xScale) => (xScale as d3.ScaleLinear<number, number>)(d.x),
          getRulerY: (d, yScale) => (yScale as d3.ScaleLinear<number, number>)(d.y),
          onHoverStart: (sel, d) =>
            applyHoverState(
              sel.select('.visible-shape') as any,
              getShapeKeyForPrecision(d.precision, selectedPrecisions),
            ),
          onHoverEnd: (sel, d) =>
            applyNormalState(
              sel.select('.visible-shape') as any,
              getShapeKeyForPrecision(d.precision, selectedPrecisions),
            ),
          shouldPinPoint: () => !perfRulerRef.current.mode,
          onPointClick: (d: InferenceData) => {
            const ruler = perfRulerRef.current;
            if (ruler.mode) {
              track('gpu_timeseries_data_point_clicked', {
                id: d.id,
                gpu: String(d.hwKey),
                x: d.x,
                y: d.y,
                perf_ruler: true,
              });
              ruler.onPointClick(d);
              return;
            }
            track('gpu_timeseries_data_point_clicked', {
              id: d.id,
              gpu: String(d.hwKey),
              x: d.x,
              y: d.y,
            });
          },
          attachToLayer: 1,
        }}
        onDisplayUpdate={(ctx: RenderContext) => {
          syncOffloadHalos(ctx.layout.zoomGroup);
          ctx.layout.zoomGroup
            .selectAll<SVGGElement, InferenceData>('.dot-group')
            .each(function (point) {
              syncPointLabel(
                this,
                pointLabelText(point, showPointLabels, useAdvancedLabels, showConcurrencyLabels),
                'var(--foreground)',
                !pointLabelsVisible,
              );
            });
          // Point labels are laid out only while visible (a hidden label has
          // no measurable box), so re-run the plot-bounds constraint once the
          // display phase has turned them back on.
          if (pointLabelsVisible) keepPointLabelsInPlot(ctx.layout.zoomGroup);
        }}
        onRender={(ctx: RenderContext) => {
          lastRenderCtxRef.current = ctx;
          decorateRender(ctx);
        }}
        onExportRender={decorateRender}
        hideLegend={
          hideLegend &&
          (allGraphs.filter(({ id }) => idsWithData.has(id)).length > NARROW_PILL_LIMIT
            ? 'wide'
            : true)
        }
        legendElement={
          <>
            {!workspaceLegend && (
              <InlineNudgeSlot slot={NUDGE_SLOTS.inferenceLegend} className="mb-2" />
            )}
            <EngineComparisonConflictNotice />
            <ChartLegend
              variant={workspaceLegend ? 'workspace' : 'sidebar'}
              grouped={true}
              disableActiveSort={true}
              onItemHover={handleLegendHover}
              onItemHoverEnd={handleLegendHoverEnd}
              onItemRemove={handleLegendRemove}
              legendItems={[
                ...overlayLegendItems,
                ...allGraphs
                  .filter(({ id }) => idsWithData.has(id))
                  .map(({ date, color, hwKey, id }) => ({
                    name: `${hwKey} ${comparisonEntryLabel(date, runNumbering)}`,
                    hw: id,
                    label: comparisonEntryLabel(date, runNumbering),
                    color,
                    lineDasharray: frameworkDasharray(hwKey),
                    title: getDisplayLabel(getHardwareConfig(hwKey, modelLabel)),
                    isActive: activeDates.has(id),
                    onClick: () => {
                      toggleActiveDate(id);
                      track('interactivity_date_toggled', { date, gpu: hwKey });
                    },
                  })),
              ]}
              isLegendExpanded={isLegendExpanded}
              onExpandedChange={(expanded) => {
                setIsLegendExpanded(expanded);
                track('interactivity_legend_expanded', { enabled: expanded });
              }}
              switches={[
                {
                  id: 'gpu-log-scale',
                  label: legendT.logScale,
                  advanced: true,
                  checked: logScale,
                  onCheckedChange: (c) => {
                    setLogScale(c);
                    track('interactivity_log_scale_toggled', { enabled: c });
                  },
                },
                {
                  id: 'gpu-high-contrast',
                  label: legendT.highContrast,
                  advanced: true,
                  checked: highContrast,
                  onCheckedChange: (c) => {
                    setHighContrast(c);
                    track('interactivity_high_contrast_toggled', { enabled: c });
                  },
                },
                ...(frontierDirection
                  ? [
                      {
                        id: 'gpu-hide-non-optimal',
                        label: legendT.optimalOnly,
                        checked: hideNonOptimal,
                        ...(powerEnvelopeMode ? { infoTooltip: legendT.powerBoundaryInfo } : {}),
                        onCheckedChange: (c: boolean) => {
                          setHideNonOptimal(c);
                          track('interactivity_hide_non_optimal_toggled', { enabled: c });
                        },
                      },
                    ]
                  : []),
                {
                  id: 'gpu-point-labels',
                  label: legendT.labels,
                  advanced: true,
                  checked: showPointLabels,
                  onCheckedChange: (c) => {
                    setShowPointLabels(c);
                    track('interactivity_point_labels_toggled', { enabled: c });
                  },
                },
                {
                  id: 'gpu-parallelism-labels',
                  label: legendT.parallelismLabels,
                  checked: useAdvancedLabels,
                  onCheckedChange: (c) => {
                    setUseAdvancedLabels(c);
                    track('interactivity_advanced_labels_toggled', { enabled: c });
                  },
                },
                {
                  id: 'gpu-line-labels',
                  label: legendT.lineLabels,
                  advanced: true,
                  checked: showLineLabels,
                  onCheckedChange: (c) => {
                    setShowLineLabels(c);
                    track('interactivity_line_labels_toggled', { enabled: c });
                  },
                },
                {
                  id: 'gpu-framework-label',
                  label: legendT.frameworkLabel,
                  advanced: true,
                  checked: showFrameworkLabel,
                  onCheckedChange: (enabled) => {
                    setShowFrameworkLabel(enabled);
                    track('interactivity_framework_label_toggled', { enabled });
                  },
                },
                {
                  id: 'gpu-concurrency-labels',
                  label: legendT.concurrencyLabels,
                  advanced: true,
                  checked: showConcurrencyLabels,
                  onCheckedChange: (c) => {
                    setShowConcurrencyLabels(c);
                    track('interactivity_concurrency_labels_toggled', { enabled: c });
                  },
                },
                {
                  id: 'gpu-offloading-label',
                  label: legendT.offloadingLabel,
                  advanced: true,
                  checked: showOffloadingLabel,
                  onCheckedChange: (checked: boolean) => {
                    setShowOffloadingLabel(checked);
                    track('interactivity_offloading_label_toggled', { enabled: checked });
                  },
                },
                {
                  id: 'gpu-perf-ruler',
                  label: legendT.perfRuler,
                  advanced: true,
                  checked: perfRulerMode,
                  infoTooltip: legendT.perfRulerInfo,
                  onCheckedChange: (c: boolean) => {
                    setPerfRulerMode(c);
                    if (!c) setPerfRulerState(clearPerfRulers);
                    track('gpu_timeseries_perf_ruler_toggled', { enabled: c });
                  },
                },
              ]}
              reset={{
                id: 'gpu-reset-filter',
                disabled:
                  quickFilterCount === 0 &&
                  allGraphs.every(({ id }) => !idsWithData.has(id) || activeDates.has(id)),
                onClick: () => {
                  selectAllActiveDates();
                  clearQuickFilters();
                  track('gpu_timeseries_reset_filter');
                },
              }}
              actions={[
                ...(perfRulerMode && perfRulerState.rulers.length > 0
                  ? [
                      {
                        id: 'gpu-clear-perf-rulers',
                        label: legendT.clearPerfRulers(perfRulerState.rulers.length),
                        onClick: () => {
                          track('gpu_timeseries_perf_ruler_cleared', {
                            count: perfRulerState.rulers.length,
                          });
                          setPerfRulerState(clearPerfRulers);
                        },
                      },
                    ]
                  : []),
                {
                  id: 'gpu-quick-filters',
                  label: legendT.quickFilters(quickFilterCount),
                  onClick: () => {
                    setQuickFiltersOpen(true);
                    track('inference_quick_filters_dialog_opened', { source: 'timeline_legend' });
                  },
                },
              ]}
              hideAtomFootnote
              readOnly={minimalChrome}
              collapsible={!minimalChrome}
              keyIndicators={
                <>
                  {fixedLogPointId === null ? null : (
                    <FixedSequenceLogDialog
                      pointId={fixedLogPointId}
                      onOpenChange={(open) => {
                        if (!open) setFixedLogPointId(null);
                      }}
                    />
                  )}
                  <QuickFiltersDialog open={quickFiltersOpen} onOpenChange={setQuickFiltersOpen} />
                </>
              }
            />
          </>
        }
      />
    );

    return (
      <>
        {powerTelemetryPoint === null ? null : (
          <PowerTelemetryDialog
            key={powerTelemetryPoint.id}
            point={powerTelemetryPoint}
            onOpenChange={(open) => {
              if (!open) setPowerTelemetryPoint(null);
            }}
          />
        )}
        {reproducePoint === null ? null : (
          <ReproduceDrawer
            point={reproducePoint}
            source="gpu_graph"
            onClose={() => setReproducePoint(null)}
          />
        )}
        {chart}
      </>
    );
  },
);

GPUGraph.displayName = 'GPUGraph';
export default GPUGraph;
