'use client';

import * as d3 from 'd3';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { track } from '@/lib/analytics/analytics';
import { exportToCsv } from '@/lib/export/csv-export';
import { useLocale } from '@/lib/i18n/use-locale';
import type { Locale } from '@/lib/i18n/i18n';
import {
  CHART_TOOLTIP_Z_INDEX,
  placeFloatingTooltip,
  stickyHeaderBottom,
} from '@/lib/d3-chart/tooltip-placement';
import { chartHoverCard } from '@/lib/d3-chart/tooltip-shell';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { ChartButtons } from '@/components/ui/chart-buttons';
import { TABLE_HEAD_CELL_STYLE, TABLE_HEAD_ROW_STYLE } from '@/components/ui/control-styles';
import { Heading, HeadingQualifier } from '@/components/ui/heading';
import { ResultContext, sourceLinkClassName } from '@/components/ui/result-context';
import { Stat } from '@/components/ui/stat';

import { heatmapDataUrl } from './heatmap-image';
import { SM_L2_RUNS } from './sm-l2-data';
import { smL2CsvTable, transformSmL2Run, type SmL2ViewResult } from './sm-l2-transform';
import { MethodologyFold } from './MethodologyFold';
import { moveMatrixCell, type MatrixCell } from './matrix-navigation';
import styles from './ubenchx.module.css';

const STRINGS = {
  en: {
    heatmapTitle: 'SM-SM L2 Latency Difference',
    colorBarLabel: 'mean |diff| per address (clock64 cycles)',
    tooltipSm: 'SM',
    tooltipGpc: 'GPC',
    tooltipDie: 'Die',
    tooltipValue: 'Value',
    tooltipRow: 'row',
    tooltipCol: 'column',
    cycles: 'cycles',
    methodology: 'Methodology',
    methodologyText:
      'Each SM walks a linked list through L2 cache lines, recording per-hop latency with clock64(). Each cell is the mean absolute difference between two SMs’ matched-address latency profiles, not direct SM-to-SM communication latency or a physical distance.',
    statsIntraGpc: 'Intra-GPC mean',
    statsInterGpc: 'Inter-GPC (same die) mean',
    statsCrossDie: 'Cross-die mean',
    source: 'Source: ',
    device: 'Device',
    hardware: 'Hardware',
    driver: 'Driver',
    container: 'Container',
    aria: 'uBenchX SM-SM L2 latency difference heatmap',
    navigate:
      'Use arrow keys to inspect cells, Home or End to jump across a row, and Escape to clear.',
    sameDie: 'same die',
    differentDie: 'different die',
    mean: 'mean',
    noData: 'No SM-L2 distance data available',
    csvNote: (gpu: string) =>
      `${gpu} SM-SM L2 latency difference, one row per ordered pair of SMs in the heatmap’s order`,
  },
  zh: {
    heatmapTitle: 'SM 间 L2 延迟差异',
    colorBarLabel: '每地址平均 |差值|（clock64 周期）',
    tooltipSm: 'SM',
    tooltipGpc: 'GPC',
    tooltipDie: 'Die',
    tooltipValue: '值',
    tooltipRow: '行',
    tooltipCol: '列',
    cycles: '周期',
    methodology: '测试方法',
    methodologyText:
      '每个 SM 沿链表遍历 L2 缓存行，并用 clock64() 记录每跳延迟。每个单元格表示两个 SM 在相同地址上测得的延迟特征之间的平均绝对差，既不是 SM 间直接通信延迟，也不是物理距离。',
    statsIntraGpc: 'GPC 内平均',
    statsInterGpc: '跨 GPC（同 die）平均',
    statsCrossDie: '跨 die 平均',
    source: '数据来源：',
    device: '设备',
    hardware: '硬件',
    driver: '驱动',
    container: '容器',
    aria: 'uBenchX SM 间 L2 延迟差异热力图',
    navigate: '用方向键查看相邻单元格，按 Home 或 End 跳到行首或行尾，按 Esc 清除选择。',
    sameDie: '同 die',
    differentDie: '跨 die',
    mean: '平均',
    noData: '暂无 SM-L2 距离数据',
    csvNote: (gpu: string) => `${gpu} SM 间 L2 延迟差异，每个有序 SM 对一行，按热力图顺序排列`,
  },
} as const;

const MIN_CELL = 3;
const MAX_CELL = 6;

/** One hue, light to dark, on a fixed domain: the scale of the Rubin source figure. */
const BLUE_SCALE = d3.interpolateRgbBasis([
  '#f6faff',
  '#cce3fd',
  '#9dc8f7',
  '#6aabf1',
  '#338ced',
  '#2370cd',
  '#1757ac',
  '#0e3d7e',
]);

function SmL2HeatmapChart({
  result,
  locale,
  roundColorTicks = false,
  blockMeansMax,
}: {
  result: SmL2ViewResult;
  locale: Locale;
  roundColorTicks?: boolean;
  blockMeansMax?: number;
}) {
  const t = STRINGS[locale];
  const svgRef = useRef<SVGSVGElement | null>(null);
  const tooltipRef = useRef<HTMLDivElement | null>(null);
  const pinned = useRef<MatrixCell | null>(null);
  const readout = useRef<HTMLOutputElement | null>(null);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const n = result.numSms;
  const colorMax = blockMeansMax ?? result.stats.max;
  const colorScale = useMemo(
    () =>
      d3
        .scaleSequential(blockMeansMax === undefined ? d3.interpolateViridis : BLUE_SCALE)
        .domain([0, colorMax]),
    [blockMeansMax, colorMax],
  );
  // Only read by the draw effect, so the server render never needs a canvas.
  const cellsHref = useMemo(
    () => (typeof document === 'undefined' ? null : heatmapDataUrl(result.matrix, colorScale)),
    [result.matrix, colorScale],
  );

  const drawChart = useCallback(() => {
    const svg = d3.select(svgRef.current);
    svg.selectAll('*').remove();

    const container = svgRef.current?.parentElement;
    if (!container) return;
    const containerWidth = container.clientWidth;

    const marginLeft = 60;
    const marginTop = 20;
    const marginRight = 80;
    const marginBottom = 8;
    const availWidth = containerWidth - marginLeft - marginRight;
    const cellSize = Math.max(MIN_CELL, Math.min(MAX_CELL, Math.floor(availWidth / n)));
    const chartSize = cellSize * n;
    const totalWidth = chartSize + marginLeft + marginRight;
    const totalHeight = chartSize + marginTop + marginBottom;

    svg.attr('width', totalWidth).attr('height', totalHeight);

    const g = svg.append('g').attr('transform', `translate(${marginLeft},${marginTop})`);

    g.append('image')
      .attr('href', cellsHref)
      .attr('width', chartSize)
      .attr('height', chartSize)
      .attr('preserveAspectRatio', 'none')
      .style('image-rendering', 'pixelated');
    for (let i = 0; i < n; i++) {
      g.append('rect')
        .attr('x', i * cellSize)
        .attr('y', i * cellSize)
        .attr('width', cellSize)
        .attr('height', cellSize)
        .attr('fill', 'var(--background)');
    }

    const dieASms = result.dieACount;
    if (dieASms > 0 && dieASms < n) {
      const sep = dieASms * cellSize;
      g.append('line')
        .attr('x1', 0)
        .attr('y1', sep)
        .attr('x2', chartSize)
        .attr('y2', sep)
        .attr('stroke', 'white')
        .attr('stroke-width', 2.5);
      g.append('line')
        .attr('x1', sep)
        .attr('y1', 0)
        .attr('x2', sep)
        .attr('y2', chartSize)
        .attr('stroke', 'white')
        .attr('stroke-width', 2.5);

      g.append('text')
        .attr('x', (dieASms * cellSize) / 2)
        .attr('y', -6)
        .attr('text-anchor', 'middle')
        .attr('fill', 'var(--muted-foreground)')
        .attr('font-size', '11px')
        .attr('font-weight', 500)
        .text('Die A');
      g.append('text')
        .attr('x', sep + ((n - dieASms) * cellSize) / 2)
        .attr('y', -6)
        .attr('text-anchor', 'middle')
        .attr('fill', 'var(--muted-foreground)')
        .attr('font-size', '11px')
        .attr('font-weight', 500)
        .text('Die B');
    }

    let lastLabelY = Number.NEGATIVE_INFINITY;
    for (const bound of result.gpcBounds) {
      const x = bound.start * cellSize;
      const y = bound.start * cellSize;
      const sz = (bound.end - bound.start) * cellSize;
      const isPartial = bound.size <= 4;
      g.append('rect')
        .attr('x', x - 0.5)
        .attr('y', y - 0.5)
        .attr('width', sz + 1)
        .attr('height', sz + 1)
        .attr('fill', 'none')
        .attr('stroke', '#aaaaaa')
        .attr('stroke-width', 1);
      const mid = ((bound.start + bound.end) / 2) * cellSize;
      if (mid - lastLabelY < 12) continue;
      lastLabelY = mid;
      g.append('text')
        .attr('x', -4)
        .attr('y', mid)
        .attr('text-anchor', 'end')
        .attr('dominant-baseline', 'middle')
        .attr('fill', 'var(--muted-foreground)')
        .attr('font-size', '10px')
        .text(`GPC${bound.gpc}${isPartial ? '*' : ''}`);
    }

    if (blockMeansMax !== undefined && dieASms > 0 && dieASms < n) {
      const { sameDieMeans, crossDieMean } = result.stats;
      const centreA = (dieASms * cellSize) / 2;
      const centreB = ((dieASms + n) * cellSize) / 2;
      for (const [x, y, name, mean] of [
        [centreA, centreA, t.sameDie, sameDieMeans.A],
        [centreB, centreB, t.sameDie, sameDieMeans.B],
        [centreB, centreA, t.differentDie, crossDieMean],
        [centreA, centreB, t.differentDie, crossDieMean],
      ] as const) {
        const label = g
          .append('text')
          .attr('data-testid', 'sm-l2-block-mean')
          .attr('x', x)
          .attr('y', y)
          .attr('text-anchor', 'middle')
          // The cells keep their colors in every theme, so the ink follows the cell, not the theme.
          .attr('fill', mean > colorMax / 2 ? '#ffffff' : '#191919')
          .attr('font-size', '14px')
          .attr('font-weight', 500);
        label.append('tspan').attr('x', x).attr('dy', '-0.2em').text(name);
        label
          .append('tspan')
          .attr('x', x)
          .attr('dy', '1.3em')
          .text(`${t.mean} ${mean.toFixed(1)}`);
      }
    }

    const barWidth = 14;
    const barHeight = chartSize;
    const barX = chartSize + 16;
    const barG = g.append('g').attr('transform', `translate(${barX}, 0)`);
    const barSteps = 100;
    for (let i = 0; i < barSteps; i++) {
      const val = colorMax * (1 - i / barSteps);
      barG
        .append('rect')
        .attr('x', 0)
        .attr('y', (i / barSteps) * barHeight)
        .attr('width', barWidth)
        .attr('height', barHeight / barSteps + 1)
        .attr('fill', colorScale(val));
    }
    // Round values along the bar, or its two ends and its middle.
    const tickVals = roundColorTicks ? d3.ticks(0, colorMax, 6) : [0, colorMax / 2, colorMax];
    for (const tv of tickVals) {
      const ty = ((colorMax - tv) / colorMax) * barHeight;
      barG
        .append('text')
        .attr('x', barWidth + 4)
        .attr('y', ty)
        .attr('dominant-baseline', 'middle')
        .attr('fill', 'var(--muted-foreground)')
        .attr('font-size', '10px')
        .text(tv.toFixed(0));
    }
    barG
      .append('text')
      .attr('transform', `translate(${barWidth + 36}, ${barHeight / 2}) rotate(90)`)
      .attr('text-anchor', 'middle')
      .attr('fill', 'var(--muted-foreground)')
      .attr('font-size', '10px')
      .text(t.colorBarLabel);

    const crosshairG = g.append('g').attr('class', 'crosshair').style('pointer-events', 'none');

    const overlay = g
      .append('rect')
      .attr('width', chartSize)
      .attr('height', chartSize)
      .attr('fill', 'transparent')
      .style('cursor', 'crosshair');

    const showTooltip = (i: number, j: number, isPinned: boolean) => {
      const tooltip = tooltipRef.current;
      if (!tooltip) return;

      const infoI = result.smInfo[i];
      const infoJ = result.smInfo[j];
      const val = result.matrix[i][j];
      const color = i === j ? 'var(--muted-foreground)' : colorScale(val);

      tooltip.innerHTML = chartHoverCard(
        {
          title: `${t.tooltipSm} ${infoI.sm} × ${infoJ.sm}`,
          color,
          metrics: [{ value: val.toFixed(1), label: t.cycles }],
          summary: `${t.tooltipSm} (${t.tooltipRow}) ${t.tooltipGpc} ${infoI.gpc} · ${t.tooltipDie} ${infoI.die} · ${t.tooltipSm} (${t.tooltipCol}) ${t.tooltipGpc} ${infoJ.gpc} · ${t.tooltipDie} ${infoJ.die}`,
        },
        { pinned: isPinned, maxWidth: 260 },
      );
      tooltip.style.display = 'block';
    };

    const positionTooltip = (event: Pick<MouseEvent, 'clientX' | 'clientY'>) => {
      const tooltip = tooltipRef.current;
      if (!tooltip) return;
      const root = document.documentElement;
      const { left, top } = placeFloatingTooltip({
        x: event.clientX,
        y: event.clientY,
        width: tooltip.offsetWidth,
        height: tooltip.offsetHeight,
        offset: 16,
        placement: 'below',
        viewportWidth: root.clientWidth || window.innerWidth,
        viewportHeight: root.clientHeight || window.innerHeight,
        headerBottom: stickyHeaderBottom(),
      });
      tooltip.style.left = `${left}px`;
      tooltip.style.top = `${top}px`;
    };

    const drawCrosshair = (i: number, j: number) => {
      crosshairG.selectAll('*').remove();
      crosshairG
        .append('rect')
        .attr('x', 0)
        .attr('y', i * cellSize)
        .attr('width', chartSize)
        .attr('height', cellSize)
        .attr('fill', 'none')
        .attr('stroke', 'var(--foreground)')
        .attr('stroke-width', 0.5)
        .attr('opacity', 0.6);
      crosshairG
        .append('rect')
        .attr('x', j * cellSize)
        .attr('y', 0)
        .attr('width', cellSize)
        .attr('height', chartSize)
        .attr('fill', 'none')
        .attr('stroke', 'var(--foreground)')
        .attr('stroke-width', 0.5)
        .attr('opacity', 0.6);
    };

    if (pinned.current) drawCrosshair(pinned.current.i, pinned.current.j);

    const inspect = (cell: MatrixCell, event?: MouseEvent) => {
      pinned.current = cell;
      const { i, j } = cell;
      drawCrosshair(i, j);
      showTooltip(i, j, true);
      if (event) {
        positionTooltip(event);
      } else {
        // Keep the keyboard cursor visible even when a dense matrix is wider than the screen.
        const x = marginLeft + (j + 0.5) * cellSize;
        const y = marginTop + (i + 0.5) * cellSize;
        if (x < container.scrollLeft || x > container.scrollLeft + container.clientWidth) {
          container.scrollLeft = x - container.clientWidth / 2;
        }
        const plot = svgRef.current!;
        const cellY = plot.getBoundingClientRect().top + y;
        const header = stickyHeaderBottom();
        if (cellY < header + cellSize || cellY > window.innerHeight - cellSize) {
          window.scrollBy({ top: cellY - (window.innerHeight + header) / 2, behavior: 'instant' });
        }
        const frame = plot.getBoundingClientRect();
        positionTooltip({ clientX: frame.left + x, clientY: frame.top + y });
      }
      if (readout.current) {
        readout.current.textContent = `${t.tooltipSm} ${result.smInfo[i].sm} × ${result.smInfo[j].sm}, ${result.matrix[i][j].toFixed(1)} ${t.cycles}`;
      }
    };

    const clear = () => {
      pinned.current = null;
      crosshairG.selectAll('*').remove();
      if (tooltipRef.current) tooltipRef.current.style.display = 'none';
      if (readout.current) readout.current.textContent = '';
    };

    d3.select(container).on('keydown.matrix', (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.key === 'Escape') {
        clear();
        return;
      }
      const cell = moveMatrixCell(event.key, pinned.current, n);
      if (!cell) return;
      event.preventDefault();
      inspect(cell);
    });

    overlay.on('mousemove', (event: MouseEvent) => {
      if (pinned.current) return;
      const [mx, my] = d3.pointer(event);
      const i = Math.floor(my / cellSize);
      const j = Math.floor(mx / cellSize);
      if (i < 0 || i >= n || j < 0 || j >= n) return;
      drawCrosshair(i, j);
      showTooltip(i, j, false);
      positionTooltip(event);
    });

    overlay.on('mouseleave', () => {
      if (pinned.current) return;
      crosshairG.selectAll('*').remove();
      const tooltip = tooltipRef.current;
      if (tooltip) tooltip.style.display = 'none';
    });

    overlay.on('click', (event: MouseEvent) => {
      const [mx, my] = d3.pointer(event);
      const i = Math.floor(my / cellSize);
      const j = Math.floor(mx / cellSize);
      if (i < 0 || i >= n || j < 0 || j >= n) return;
      inspect({ i, j }, event);
      track('ubenchx_sm_l2_cell_clicked', {
        sm_row: result.smInfo[i].sm,
        sm_col: result.smInfo[j].sm,
      });
    });
    const outside = (event: MouseEvent) => {
      if (pinned.current && !container.contains(event.target as Node)) clear();
    };
    document.addEventListener('click', outside);
    d3.select(container).on('blur.matrix', clear);
    return () => {
      document.removeEventListener('click', outside);
      d3.select(container).on('.matrix', null);
    };
  }, [n, colorScale, cellsHref, result, t, roundColorTicks, blockMeansMax, colorMax]);

  useEffect(() => {
    let dispose = drawChart();
    const handleResize = () => {
      dispose?.();
      dispose = drawChart();
    };
    window.addEventListener('resize', handleResize);
    return () => {
      dispose?.();
      window.removeEventListener('resize', handleResize);
    };
  }, [drawChart]);

  return (
    <div
      className="relative w-full overflow-x-auto focus-visible:outline-2 focus-visible:outline-ring"
      data-testid="sm-l2-heatmap"
      data-chart-scroll
      tabIndex={0}
      role="region"
      aria-label={`${t.aria}. ${t.navigate}`}
    >
      <svg ref={svgRef} className="mx-auto block" />
      <output className="sr-only no-export" aria-live="polite" ref={readout} />
      {mounted &&
        createPortal(
          <div
            ref={tooltipRef}
            data-testid="sm-l2-tooltip"
            className="pointer-events-none fixed"
            style={{ display: 'none', zIndex: CHART_TOOLTIP_Z_INDEX }}
          />,
          document.body,
        )}
    </div>
  );
}

export function SmL2Content({
  gpu = 'all',
  views,
  roundColorTicks = false,
  title,
  subtitle,
  methodology = true,
  methodologyText,
  blockMeansMax,
}: {
  gpu?: string;
  /** Replaces the card title, which is otherwise the device followed by the heatmap's name. */
  title?: string;
  /** A line under the card title. */
  subtitle?: string;
  /** Shows the Methodology fold and the device table under the heatmap; off on a page that keeps them out. */
  methodology?: boolean;
  /**
   * The results to draw, for a page that holds them already (the ones its read-only API serves).
   * Without it, the runs that `gpu` selects are transformed here.
   */
  views?: readonly SmL2ViewResult[];
  /** Labels the colour bar at round values (0, 50, 100, …) instead of its ends and its middle. */
  roundColorTicks?: boolean;
  /** Replaces the methodology copy, for a run measured with another method. */
  methodologyText?: string;
  /** Draws a blue scale from 0 to this value and writes the mean of each die block on the cells. */
  blockMeansMax?: number;
}) {
  const locale = useLocale();
  const t = STRINGS[locale];

  const results = useMemo(
    () =>
      views
        ? views.map((view) => ({ key: view.gpu, view }))
        : Object.entries(SM_L2_RUNS)
            .filter(([key]) => gpu === 'all' || gpu === key)
            .map(([key, run]) => ({
              key,
              view: transformSmL2Run(key, run),
            })),
    [gpu, views],
  );

  if (results.length === 0) {
    return <EmptyState bare>{t.noData}</EmptyState>;
  }

  return (
    <div className="flex flex-col gap-4" role="group" aria-label={t.aria}>
      {results.map(({ key, view }) => {
        const chartId = `sm-l2-${key.toLowerCase().replaceAll(/[^a-z0-9]+/gu, '-')}`;
        return (
          <section key={key} className={styles.result}>
            <figure className="relative min-w-0">
              <Card className="relative">
                <ChartButtons
                  chartId={chartId}
                  analyticsPrefix="ubenchx"
                  hideZoomReset
                  hidePngAspectRatio
                  onExportCsv={() => {
                    const table = smL2CsvTable(view);
                    exportToCsv(`InferenceX_${chartId}`, table.headers, table.rows, [
                      t.csvNote(key),
                      ...(view.metadata.sourceUrl ? [view.metadata.sourceUrl] : []),
                    ]);
                    track('ubenchx_csv_exported', { test: 'sm-l2-distance' });
                  }}
                  exportFileName={`InferenceX_${chartId}`}
                  className="md:absolute md:z-10 md:mb-0"
                />
                <div id={chartId} data-export-width="live" className="min-w-0">
                  <figcaption className="md:pr-24">
                    <Heading as="h2" level="card">
                      {title ?? `${key}: ${t.heatmapTitle}`}
                      <HeadingQualifier>{subtitle}</HeadingQualifier>
                    </Heading>
                  </figcaption>
                  <dl className="mt-3 grid grid-cols-3 gap-2 border-y border-border py-3 sm:gap-4">
                    {(
                      [
                        [t.statsIntraGpc, view.stats.intraGpcMean],
                        [t.statsInterGpc, view.stats.interGpcSameDieMean],
                        [t.statsCrossDie, view.stats.crossDieMean],
                      ] as const
                    ).map(([label, value]) => (
                      <Stat
                        key={label}
                        label={label}
                        className="flex flex-col justify-between"
                        valueClassName="text-base font-semibold text-brand sm:text-xl"
                        value={
                          <>
                            {value.toFixed(1)}{' '}
                            <span className="text-xs font-normal text-muted-foreground sm:text-sm">
                              {t.cycles}
                            </span>
                          </>
                        }
                      />
                    ))}
                  </dl>
                  <div className="mt-3">
                    <SmL2HeatmapChart
                      result={view}
                      locale={locale}
                      roundColorTicks={roundColorTicks}
                      blockMeansMax={blockMeansMax}
                    />
                  </div>
                  <div className="mt-3">
                    <ResultContext
                      locale={locale}
                      layout="footer"
                      source="SemiAnalysis InferenceX™"
                    />
                    {methodology && (
                      <>
                        <div className="no-export mt-3 max-w-[80ch] space-y-1.5 text-xs leading-5 text-muted-foreground">
                          <MethodologyFold title={t.methodology} testId="sm-l2">
                            <p>{methodologyText ?? t.methodologyText}</p>
                          </MethodologyFold>
                        </div>
                        {view.metadata.driver && (
                          <div
                            className="no-export mt-3 overflow-x-auto"
                            data-testid="sm-l2-device-specs"
                            role="region"
                            aria-label={t.hardware}
                            tabIndex={0}
                          >
                            <table className={styles.specs}>
                              <thead>
                                <tr className={TABLE_HEAD_ROW_STYLE}>
                                  {[t.device, t.hardware, t.driver, 'CUDA', t.container].map(
                                    (header) => (
                                      <th
                                        key={header}
                                        scope="col"
                                        className={`${TABLE_HEAD_CELL_STYLE} py-1.5 pr-4`}
                                      >
                                        {header}
                                      </th>
                                    ),
                                  )}
                                </tr>
                              </thead>
                              <tbody>
                                <tr>
                                  <th
                                    scope="row"
                                    className="py-1.5 pr-4 font-medium whitespace-nowrap text-foreground"
                                  >
                                    {key}
                                  </th>
                                  <td className="py-1.5 pr-4 whitespace-nowrap">
                                    {view.metadata.gpu}
                                  </td>
                                  <td className="py-1.5 pr-4 whitespace-nowrap">
                                    {view.metadata.driver}
                                  </td>
                                  <td className="py-1.5 pr-4 whitespace-nowrap">
                                    {view.metadata.cuda}
                                  </td>
                                  <td className="min-w-64 py-1.5 pr-4 break-all">
                                    {view.metadata.container}
                                  </td>
                                </tr>
                              </tbody>
                            </table>
                          </div>
                        )}
                      </>
                    )}
                    {view.metadata.sourceUrl && (
                      <p className="mt-3 text-xs text-muted-foreground">
                        {t.source}
                        <a
                          href={view.metadata.sourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={sourceLinkClassName}
                        >
                          PR #
                          {view.metadata.sourceUrl.slice(
                            view.metadata.sourceUrl.lastIndexOf('/') + 1,
                          )}
                        </a>
                      </p>
                    )}
                  </div>
                  <div className="max-h-0 overflow-hidden" aria-hidden="true">
                    <div id={`${chartId}-export`} className="p-4" />
                  </div>
                </div>
              </Card>
            </figure>
          </section>
        );
      })}
    </div>
  );
}
