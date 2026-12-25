'use client';

import { memo } from 'react';

import type { Locale } from '@/lib/i18n/i18n';

import {
  CHART_WIDTH,
  HEADER_HEIGHT,
  PADDING_RIGHT,
  ROW_GAP,
  ROW_HEIGHT,
  ROW_SPAN,
} from './timeline-layout';
import { formatTickLabel } from './timeline-format';
import type { RequestTimeline, TimelinePhase, TimelineRequest } from './timeline-lanes';
import { busyPaths, requestAt, requestsInView } from './timeline-row-shapes';
import { conversationHref, type RequestTimelineRow, type RowKind } from './timeline-rows';

const PHASE_COLORS: Record<string, string> = {
  profiling: '#22c55e',
  warmup: '#94a3b8',
  unknown: '#64748b',
};

const BAR_OPACITY: Record<RowKind, number> = {
  worker: 0.85,
  parent: 0.85,
  subagent: 0.6,
  stream: 0.5,
  aux: 0.5,
};

const NICE_TICK_MS = [
  100, 250, 500, 1000, 2000, 5000, 10_000, 30_000, 60_000, 120_000, 300_000, 600_000, 1_800_000,
];

export interface TimelineBarsProps {
  data: RequestTimeline;
  phase: TimelinePhase;
  rows: RequestTimelineRow[];
  firstRowIndex: number;
  scrollTop: number;
  viewportHeight: number;
  expandedSubagents: ReadonlySet<string>;
  dataStart: number;
  vStart: number;
  vEnd: number;
  datasetSlug?: string | null;
  locale: Locale;
  onBarHover: (e: React.MouseEvent, row: RequestTimelineRow, req: TimelineRequest) => void;
  onBarLeave: () => void;
  onBarClick: (e: React.MouseEvent, req: TimelineRequest) => void;
}

export const TimelineBars = memo(
  ({
    data,
    phase,
    rows,
    firstRowIndex,
    scrollTop,
    viewportHeight,
    expandedSubagents,
    dataStart,
    vStart,
    vEnd,
    datasetSlug,
    locale,
    onBarHover,
    onBarLeave,
    onBarClick,
  }: TimelineBarsProps) => {
    const visibleDur = Math.max(vEnd - vStart, 1);
    const scale = (CHART_WIDTH - PADDING_RIGHT) / visibleDur;
    const xOf = (ns: number) => (ns - dataStart - vStart) * scale;

    const targetMs = visibleDur / 1e6 / 8;
    const tickMs = NICE_TICK_MS.find((n) => n >= targetMs) ?? targetMs;
    const tickNs = tickMs * 1e6;
    const ticks: number[] = [];
    const tickStart = Math.floor(vStart / tickNs) * tickNs;
    for (let t = tickStart; t <= vEnd + tickNs; t += tickNs) {
      if (t >= vStart && t <= vEnd) ticks.push(t);
    }

    return (
      <>
        <defs>
          <clipPath id="timeline-body-clip">
            <rect
              x={0}
              y={HEADER_HEIGHT}
              width={CHART_WIDTH}
              height={Math.max(0, viewportHeight - HEADER_HEIGHT)}
            />
          </clipPath>
        </defs>
        <line
          x1={0}
          y1={HEADER_HEIGHT}
          x2={CHART_WIDTH}
          y2={HEADER_HEIGHT}
          stroke="currentColor"
          opacity={0.15}
        />

        {ticks.map((t) => {
          const x = (t - vStart) * scale;
          const nearRightEdge = x > CHART_WIDTH - PADDING_RIGHT - 56;
          return (
            <g key={t}>
              <line
                x1={x}
                y1={HEADER_HEIGHT}
                x2={x}
                y2={viewportHeight}
                stroke="currentColor"
                opacity={0.12}
                strokeDasharray="2 4"
              />
              <text
                x={nearRightEdge ? x - 2 : x + 2}
                textAnchor={nearRightEdge ? 'end' : 'start'}
                y={HEADER_HEIGHT - 6}
                fill="currentColor"
                opacity={0.7}
                fontSize={9}
                fontFamily="ui-monospace, SFMono-Regular, monospace"
              >
                {formatTickLabel(t)}
              </text>
            </g>
          );
        })}

        <g clipPath="url(#timeline-body-clip)">
          {rows.map((row, idx) => (
            <line
              key={`sep-${row.key}`}
              x1={0}
              y1={HEADER_HEIGHT + (firstRowIndex + idx) * ROW_SPAN - scrollTop}
              x2={CHART_WIDTH}
              y2={HEADER_HEIGHT + (firstRowIndex + idx) * ROW_SPAN - scrollTop}
              stroke="currentColor"
              opacity={0.04}
            />
          ))}

          {rows.map((row, rowIdx) => {
            const yTop =
              HEADER_HEIGHT + (firstRowIndex + rowIdx) * (ROW_HEIGHT + ROW_GAP) - scrollTop + 2;
            const barH = ROW_HEIGHT - 4;
            if (
              row.kind === 'subagent' &&
              (row.streamCount ?? 1) > 1 &&
              expandedSubagents.has(row.key)
            ) {
              return null;
            }
            const requests = requestsInView(data, phase, row.lanes, xOf);
            if (!requests) {
              const { running, waiting } = busyPaths(data, phase, row.lanes, xOf);
              const phaseName = data.phaseNames[data.columns.phase[row.lanes[0]!.from]!]!;
              const pointedAt = (e: React.MouseEvent<SVGElement>) =>
                requestAt(
                  data,
                  phase,
                  row.lanes,
                  xOf,
                  e.clientX - e.currentTarget.ownerSVGElement!.getBoundingClientRect().left,
                );
              return (
                <g
                  key={row.key}
                  data-testid="timeline-busy-row"
                  transform={`translate(0 ${yTop + barH / 2})`}
                  onMouseMove={(e) => {
                    const req = pointedAt(e);
                    if (req) onBarHover(e, row, req);
                  }}
                  onMouseLeave={onBarLeave}
                  onClick={(e) => {
                    const req = datasetSlug && pointedAt(e);
                    if (req) onBarClick(e, req);
                  }}
                  style={{ cursor: datasetSlug ? 'pointer' : undefined }}
                >
                  <path
                    d={waiting}
                    stroke={row.color}
                    strokeWidth={2}
                    opacity={0.35}
                    pointerEvents="none"
                  />
                  <path
                    d={running}
                    stroke={row.color}
                    strokeWidth={barH}
                    opacity={BAR_OPACITY[row.kind]}
                  />
                  <path
                    d={running}
                    transform={`translate(0 ${barH / 2 - 1})`}
                    stroke={PHASE_COLORS[phaseName] ?? PHASE_COLORS.unknown!}
                    strokeWidth={2}
                    opacity={0.85}
                  />
                </g>
              );
            }
            return requests.map((req) => {
              const xCredit = xOf(req.credit);
              const xStart = xOf(req.start);
              const xEnd = xOf(req.end);
              const runW = Math.max(xEnd - xStart, 1);
              const queueW = Math.max(xStart - xCredit, 0);
              const phaseColor = PHASE_COLORS[req.phase] ?? PHASE_COLORS.unknown!;
              const barKey = `${req.cid}-${req.ri}-${req.ti}-${req.start}`;
              const barChildren = (
                <>
                  {queueW >= 1 && (
                    <rect
                      x={xCredit}
                      y={yTop + barH / 2 - 1}
                      width={queueW}
                      height={2}
                      fill={row.color}
                      opacity={0.35}
                    />
                  )}
                  <rect
                    x={xStart}
                    y={yTop}
                    width={runW}
                    height={barH}
                    rx={2}
                    fill={row.color}
                    opacity={req.cancelled ? 0.35 : BAR_OPACITY[row.kind]}
                  />
                  <rect
                    x={xStart}
                    y={yTop + barH - 2}
                    width={runW}
                    height={2}
                    rx={1}
                    fill={phaseColor}
                    opacity={0.85}
                  />
                  {req.cancelled && runW > 6 && (
                    <line
                      x1={xStart + 1}
                      y1={yTop + 1}
                      x2={xStart + runW - 1}
                      y2={yTop + barH - 1}
                      stroke="currentColor"
                      strokeWidth={0.7}
                      opacity={0.6}
                    />
                  )}
                </>
              );
              if (!datasetSlug) {
                return (
                  <g
                    key={barKey}
                    onMouseMove={(e) => onBarHover(e, row, req)}
                    onMouseLeave={onBarLeave}
                  >
                    {barChildren}
                  </g>
                );
              }
              return (
                <a
                  key={barKey}
                  href={conversationHref(datasetSlug, req, locale)}
                  onMouseMove={(e) => onBarHover(e, row, req)}
                  onMouseLeave={onBarLeave}
                  onClick={(e) => onBarClick(e, req)}
                  onDragStart={(e) => e.preventDefault()}
                  style={{ cursor: 'pointer' }}
                >
                  {barChildren}
                </a>
              );
            });
          })}
        </g>
      </>
    );
  },
);
