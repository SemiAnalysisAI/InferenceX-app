'use client';

import { memo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

import { CHART_TYPE, px } from '@/lib/d3-chart/typography';

import { rampColor, textOn } from '../topology/colors';
import {
  coreMaskRow,
  GPSIMD_ROW,
  HEATMAP_SIZE,
  heatmapCell,
  TOPOLOGY_EXTRAS,
  type HeatmapCell,
  type HeatmapKind,
} from '../topology/measure';
import type { TopologyStrings } from '../topology/strings';
import { formatCycles, formatGbps } from '../topology/view-model';
import { shownHeatmapCell } from './view-model';

const HEATMAP = 'trainium3-heatmap-matrix';

/** A cell of a matrix by its row and column. */
export interface HeatmapPin {
  row: number;
  column: number;
}

/** Cell size and axis margins of each heatmap, in SVG units. */
const GEOMETRY: Record<HeatmapKind, { cell: number; left: number; top: number; group: number }> = {
  chip: { cell: 58, left: 50, top: 48, group: 2 },
  node: { cell: 34, left: 34, top: 30, group: 2 },
  ultraserver: { cell: 9, left: 58, top: 28, group: 16 },
};
const EDGE = 4;

const domainOf = (cell: HeatmapCell) => TOPOLOGY_EXTRAS.heatmap_scales[cell.scale];

/** The cell text: one or two short lines, or none where the cells are too small. */
function cellLines(t: TopologyStrings, kind: HeatmapKind, cell: HeatmapCell): string[] {
  if (kind === 'ultraserver') return [];
  if (kind === 'node')
    return [cell.triangle === 'upper' ? formatCycles(cell.cycles!) : formatGbps(cell.gbps!)];
  if (cell.triangle === 'lower')
    return [formatCycles(cell.cycles!), `${formatGbps(cell.gbps!)} ${t.cellLabels.gbps}`];
  const second = cell.gpsimd
    ? t.cellLabels.gpsimd
    : cell.class === 'diagonal'
      ? t.cellLabels.twoHops
      : t.cellLabels.oneHop;
  return [formatCycles(cell.cycles!), second];
}

/** The cell in words, for the tooltip and the screen-reader readout. */
function cellText(t: TopologyStrings, kind: HeatmapKind, cell: HeatmapCell): string[] {
  if (kind === 'chip') {
    const mask = cell.row ^ cell.column;
    const lines =
      cell.triangle === 'upper'
        ? [
            cell.gpsimd
              ? t.cellUpperGpsimd(
                  formatCycles(GPSIMD_ROW.latency_cycles),
                  formatCycles(coreMaskRow(mask).latency_cycles),
                )
              : t.cellUpperCore(formatCycles(cell.cycles!)),
          ]
        : [t.cellLowerCore(formatCycles(cell.cycles!), formatGbps(cell.gbps!))];
    if (cell.framed) lines.push(t.cellFramedCore);
    return lines;
  }
  const lines = [
    cell.triangle === 'upper'
      ? t.cellUpperChip(formatCycles(cell.cycles!))
      : t.cellLowerChip(formatGbps(cell.gbps!)),
  ];
  if (cell.efa) lines.push(t.cellEfa);
  if (cell.framed) lines.push(t.cellFramedChip);
  return lines;
}

function GridLayer({ t, kind }: { t: TopologyStrings; kind: HeatmapKind }) {
  const size = HEATMAP_SIZE[kind];
  const { cell: side, left, top, group } = GEOMETRY[kind];
  const gap = kind === 'ultraserver' ? 0.5 : 1;
  const cells: ReactNode[] = [];
  for (let row = 0; row < size; row++) {
    for (let column = 0; column < size; column++) {
      const x = left + column * side;
      const y = top + row * side;
      const entry = heatmapCell(kind, row, column);
      if (!entry) {
        cells.push(
          <rect
            key={`${row}-${column}`}
            x={x + gap / 2}
            y={y + gap / 2}
            width={side - gap}
            height={side - gap}
            fill="var(--muted)"
          />,
        );
        continue;
      }
      const fill = rampColor(entry.scale, entry.colorValue, domainOf(entry));
      const lines = cellLines(t, kind, entry);
      const ink = textOn(fill);
      cells.push(
        <g key={`${row}-${column}`}>
          <rect
            className="trn3-heat-cell"
            data-cell={`${row}-${column}`}
            data-class={entry.class}
            x={x + gap / 2}
            y={y + gap / 2}
            width={side - gap}
            height={side - gap}
            fill={fill}
          />
          {entry.efa && (
            <rect
              x={x + gap / 2}
              y={y + gap / 2}
              width={side - gap}
              height={side - gap}
              fill={`url(#${HEATMAP}-hatch)`}
            />
          )}
          {entry.framed && (
            <rect
              x={x + gap / 2 + 0.75}
              y={y + gap / 2 + 0.75}
              width={side - gap - 1.5}
              height={side - gap - 1.5}
              fill="none"
              stroke="var(--foreground)"
              strokeWidth={kind === 'ultraserver' ? 0.75 : 1.5}
            />
          )}
          {lines.map((line, index) => (
            <text
              // eslint-disable-next-line react/no-array-index-key -- one or two fixed lines
              key={index}
              x={x + side / 2}
              y={y + side / 2 + (lines.length === 1 ? 3.5 : index === 0 ? -3 : 11)}
              textAnchor="middle"
              fill={ink}
              fontSize={px(kind === 'node' || index > 0 ? CHART_TYPE.micro : CHART_TYPE.axisLabel)}
              fontWeight={index === 0 ? 600 : 400}
              opacity={index === 0 ? 1 : 0.85}
            >
              {line}
            </text>
          ))}
        </g>,
      );
    }
  }
  // Wider gaps mark the groups: SEngines and dies in a chip, trays in a node, nodes and racks.
  const separators: ReactNode[] = [];
  for (let index = group; index < size; index += group) {
    const major = kind === 'chip' ? index === 4 : kind === 'ultraserver' && index === 32;
    const width = kind === 'node' ? 1.5 : major ? 4 : 2;
    separators.push(
      <line
        key={`v${index}`}
        x1={left + index * side}
        x2={left + index * side}
        y1={top}
        y2={top + size * side}
        strokeWidth={width}
      />,
      <line
        key={`h${index}`}
        x1={left}
        x2={left + size * side}
        y1={top + index * side}
        y2={top + index * side}
        strokeWidth={width}
      />,
    );
  }
  const axisText = { fill: 'var(--muted-foreground)', fontSize: px(CHART_TYPE.annotation) };
  const labels: ReactNode[] = [];
  if (kind === 'ultraserver') {
    for (let node = 0; node < 4; node++) {
      const middle = (node + 0.5) * 16 * side;
      labels.push(
        <text key={`c${node}`} x={left + middle} y={top - 9} textAnchor="middle" {...axisText}>
          {t.axisNode(node)}
        </text>,
        <text key={`r${node}`} x={left - 8} y={top + middle + 4} textAnchor="end" {...axisText}>
          {t.axisNode(node)}
        </text>,
      );
    }
  } else {
    const name = (index: number) => (kind === 'chip' ? t.ncName(index) : String(index));
    for (let index = 0; index < size; index++) {
      const middle = (index + 0.5) * side;
      labels.push(
        <text key={`c${index}`} x={left + middle} y={top - 8} textAnchor="middle" {...axisText}>
          {name(index)}
        </text>,
        <text key={`r${index}`} x={left - 7} y={top + middle + 4} textAnchor="end" {...axisText}>
          {name(index)}
        </text>,
      );
    }
    if (kind === 'chip') {
      // Logical NC0-3 are the driver's die 1 and NC4-7 its die 0.
      for (const [die, start] of [
        [1, 0],
        [0, 4],
      ]) {
        labels.push(
          <text
            key={`d${die}`}
            x={left + (start + 2) * side}
            y={top - 28}
            textAnchor="middle"
            {...axisText}
            fontWeight={600}
          >
            {t.dieLabel(die)}
          </text>,
          <line
            key={`dl${die}`}
            x1={left + start * side + 6}
            x2={left + (start + 4) * side - 6}
            y1={top - 22}
            y2={top - 22}
            stroke="var(--muted-foreground)"
            strokeWidth={1}
          />,
        );
      }
    }
  }
  return (
    <>
      <defs>
        <pattern
          id={`${HEATMAP}-hatch`}
          width={3}
          height={3}
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(45)"
        >
          <line
            x1={0}
            x2={0}
            y1={0}
            y2={3}
            stroke="var(--foreground)"
            strokeWidth={1.1}
            opacity={0.6}
          />
        </pattern>
      </defs>
      <g>{cells}</g>
      <g stroke="var(--card)" pointerEvents="none">
        {separators}
      </g>
      <g pointerEvents="none">{labels}</g>
    </>
  );
}
const Grid = memo(GridLayer);

/**
 * One of the three matrices, drawn as upstream draws them: 512 B latency above the diagonal and
 * the large-message half below it. A hovered cell shows its values; a click pins the cell, so its
 * values stay while the pointer moves on, and a click on the pinned cell lets it go.
 */
export function HeatmapMatrix({
  t,
  kind,
  pinned,
  onPin,
}: {
  t: TopologyStrings;
  kind: HeatmapKind;
  pinned: HeatmapPin | null;
  onPin: (cell: HeatmapPin | null) => void;
}) {
  const size = HEATMAP_SIZE[kind];
  const { cell: side, left, top } = GEOMETRY[kind];
  const width = left + size * side + EDGE;
  const height = top + size * side + EDGE;
  const svgRef = useRef<SVGSVGElement>(null);
  const [active, setActive] = useState<HeatmapPin | null>(null);

  // Every chip has the same chip matrix and every node the same node matrix, so a row or a column
  // is named by its place in the chip or the node; the UltraServer's chips need their node too.
  const nameOf = (index: number) =>
    kind === 'chip'
      ? t.ncName(index)
      : kind === 'node'
        ? t.chipInNode(index)
        : t.chipShort(index >> 4, index & 15);

  const activate = (next: HeatmapPin | null) => {
    if (active?.row === next?.row && active?.column === next?.column) return;
    setActive(next);
  };

  /** Pins a cell, or lets the pinned cell go when it is the one given. */
  const toggle = (cell: HeatmapPin) => {
    if (cell.row === cell.column) return;
    onPin(
      pinned?.row === cell.row && pinned.column === cell.column
        ? null
        : { row: cell.row, column: cell.column },
    );
  };

  const cellAt = (event: { clientX: number; clientY: number }) => {
    const svg = svgRef.current;
    const matrix = svg?.getScreenCTM();
    if (!svg || !matrix) return null;
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    const column = Math.floor((point.x - left) / side);
    const row = Math.floor((point.y - top) / side);
    return row >= 0 && row < size && column >= 0 && column < size ? { row, column } : null;
  };

  const onKeyDown = (event: KeyboardEvent<SVGSVGElement>) => {
    const step: Record<string, [number, number]> = {
      ArrowLeft: [0, -1],
      ArrowRight: [0, 1],
      ArrowUp: [-1, 0],
      ArrowDown: [1, 0],
    };
    if (step[event.key]) {
      event.preventDefault();
      const from = active ?? { row: 0, column: 0 };
      const clamp = (value: number) => Math.max(0, Math.min(size - 1, value));
      activate({
        row: clamp(from.row + step[event.key][0]),
        column: clamp(from.column + step[event.key][1]),
      });
    } else if ((event.key === 'Enter' || event.key === ' ') && active) {
      event.preventDefault();
      toggle(active);
    } else if (event.key === 'Escape') {
      // The first Escape leaves the cell the keys are on; the next lets the pinned cell go.
      if (active) activate(null);
      else if (pinned) onPin(null);
    }
  };

  // The values shown are those of the pair under the pointer or the keys, else the pinned one's.
  const shown = shownHeatmapCell(active, pinned);
  const onPair = active !== null && shown === active;
  const entry = shown ? heatmapCell(kind, shown.row, shown.column) : null;
  const title = shown ? `${nameOf(shown.row)} ↔ ${nameOf(shown.column)}` : '';
  const text = entry ? cellText(t, kind, entry) : [];
  const shownIsPinned =
    shown !== null && pinned?.row === shown.row && pinned.column === shown.column;
  // The other half of the pair, across the diagonal: a pinned cell and the screen-reader readout
  // give both halves, the latency and the large-message one.
  const mirror = entry && shown ? heatmapCell(kind, shown.column, shown.row) : null;
  const both = mirror ? [...new Set([...text, ...cellText(t, kind, mirror)])] : text;
  const outline = (
    row: number,
    column: number,
    key: string,
    stroke: string,
    strokeWidth: number,
  ) => (
    <rect
      key={key}
      x={left + column * side + 1}
      y={top + row * side + 1}
      width={side - 2}
      height={side - 2}
      fill="none"
      stroke={stroke}
      strokeWidth={strokeWidth}
    />
  );
  const pinnedStroke = kind === 'ultraserver' ? 2.5 : 3.5;
  const tooltipLeft = shown ? ((left + (shown.column + 0.5) * side) / width) * 100 : 0;
  const tooltipTop = shown ? ((top + (shown.row + 1) * side) / height) * 100 : 0;

  return (
    <div
      className="relative"
      data-testid={HEATMAP}
      data-kind={kind}
      data-pinned={pinned ? `${pinned.row}-${pinned.column}` : 'none'}
      data-active={active ? `${active.row}-${active.column}` : 'none'}
    >
      <svg
        ref={svgRef}
        viewBox={`0 0 ${width} ${height}`}
        className="block h-auto w-full cursor-pointer select-none rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
        role="img"
        aria-label={t.heatmapAria[kind]}
        tabIndex={0}
        data-testid={`${HEATMAP}-svg`}
        onPointerMove={(event) => activate(cellAt(event))}
        onPointerLeave={() => activate(null)}
        onClick={(event) => {
          const cell = cellAt(event);
          if (cell) toggle(cell);
        }}
        onKeyDown={onKeyDown}
        onBlur={() => activate(null)}
      >
        <title>{t.heatmapAria[kind]}</title>
        <Grid t={t} kind={kind} />
      </svg>
      {/*
        The outlines of the hovered and the pinned cells are a second drawing on its own
        compositor layer. Inside the first one, every cell the pointer crossed made the browser
        paint the whole matrix again: up to 4,032 cells.
      */}
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="pointer-events-none absolute inset-0 h-full w-full will-change-transform"
        aria-hidden="true"
        data-testid={`${HEATMAP}-marks`}
      >
        {/* A pinned pair is marked in both triangles: its latency and its large-message half. */}
        {pinned && [
          outline(pinned.row, pinned.column, 'pinned', 'var(--primary)', pinnedStroke),
          outline(pinned.column, pinned.row, 'pinned-mirror', 'var(--primary)', pinnedStroke),
        ]}
        {active && outline(active.row, active.column, 'active', 'var(--foreground)', 2)}
      </svg>
      {shown && entry && (
        <div
          className="pointer-events-none absolute z-20 w-max max-w-64 -translate-x-1/2 rounded-md border border-border bg-popover p-2.5 text-xs leading-4 text-popover-foreground shadow-md"
          style={{
            left: `clamp(8rem, ${tooltipLeft}%, calc(100% - 8rem))`,
            top: `calc(${tooltipTop}% + 6px)`,
          }}
          data-testid={`${HEATMAP}-tooltip`}
        >
          <p className="font-semibold">{title}</p>
          <p className="text-muted-foreground">{t.classes[entry.class]}</p>
          {(shownIsPinned ? both : text).map((line) => (
            <p key={line} className="mt-1 tabular-nums">
              {line}
            </p>
          ))}
          <p className="no-export mt-1 text-muted-foreground">
            {shownIsPinned ? t.cellUnpin : t.cellPin}
          </p>
        </div>
      )}
      <output className="sr-only" aria-live="polite" data-testid={`${HEATMAP}-readout`}>
        {onPair && entry ? [title, t.classes[entry.class], ...both].join(t.sentenceSeparator) : ''}
      </output>
    </div>
  );
}
