'use client';

import { curveMonotoneX, line, nice, ticks } from 'd3';
import { Fragment, useId, useLayoutEffect, useRef, useState } from 'react';

import { useLocale } from '@/lib/i18n/use-locale';
import { overlayRunColor } from '@/lib/charts/overlay-run-style';
import { readCurveAt } from '../utils/system-readings';
import { coveredStep, formatValue, plotWindow } from './benchmark-scale';
import styles from './benchmark.module.css';

const STRINGS = {
  en: {
    label: 'P90 interactivity',
    hint: 'Drag across the plot or use the arrow keys to change the speed.',
    preview: 'Preview',
  },
  zh: {
    label: 'P90 交互性',
    hint: '在图上横向拖动或按方向键调整速度。',
    preview: '预览',
  },
};

const INK = ['var(--ix-series-a)', 'var(--ix-series-b)', 'var(--ix-series-c)'];
const DASH = [undefined, undefined, '4 3'];
export function ink(index: number, runIndex: number | null) {
  return runIndex === null ? INK[index % INK.length] : overlayRunColor(runIndex);
}

interface XY {
  x: number;
  y: number;
}
interface LineData {
  label: string;
  continuation?: string;
  preview: boolean;
  color: string;
  slot: number;
  dash?: string;
  points: readonly XY[];
  visible: readonly XY[];
  value: number | null;
}

interface PlotCurve {
  name: string;
  slot?: number;
  runIndex: number | null;
  preview: boolean;
  points: readonly XY[];
}

function systemSeries(
  curves: readonly PlotCurve[],
  speed: number,
  from: number,
  to: number,
  width: number,
): LineData[] {
  return curves.slice(0, 3).map((curve, i) => {
    // Clip the original full path rather than recomputing tangents at the window edges.
    const visible: XY[] = curve.points.filter((p) => p.x >= from && p.x <= to);
    const start = readCurveAt(curve.points, from),
      end = readCurveAt(curve.points, to);
    if (start !== null && visible[0]?.x !== from) visible.unshift({ x: from, y: start });
    if (end !== null && visible.at(-1)?.x !== to) visible.push({ x: to, y: end });
    const name = width <= 540 || curve.preview ? curve.name.replace(/ NVL72$/u, '') : curve.name;
    const split = name.length > (width > 540 ? 14 : 10) ? name.indexOf(' ') : -1;
    return {
      label: split < 0 ? name : name.slice(0, split),
      continuation: split < 0 ? undefined : name.slice(split + 1),
      preview: curve.preview,
      color: ink(curve.slot ?? i, curve.runIndex),
      slot: curve.slot ?? i,
      dash:
        curve.runIndex === null
          ? DASH[curve.slot ?? i]
          : ['6 3', '2 3', '7 3 2 3'][curve.slot ?? i],
      points: curve.points,
      visible,
      value: readCurveAt(curve.points, speed),
    };
  });
}

function labelPositions(lines: LineData[], y: (v: number) => number, top: number, bottom: number) {
  const order = lines
    .map((row, i) => ({
      i,
      y: y(row.visible.at(-1)!.y),
      // Long preview names add a line above the existing two-line label.
      extra: row.continuation && row.preview ? 16 : 0,
    }))
    .sort((a, b) => a.y - b.y);
  const positions: number[] = [];
  let floor = top + 6;
  for (const item of order) {
    positions[item.i] = Math.max(floor + item.extra, item.y);
    floor = positions[item.i] + 31;
  }
  let ceiling = bottom - 9;
  for (const item of order.toReversed()) {
    positions[item.i] = Math.min(ceiling, positions[item.i]);
    ceiling = positions[item.i] - 31 - item.extra;
  }
  return positions;
}

function sharedInterval(lines: LineData[]) {
  if (lines.length !== 2) return null;
  const [a, b] = lines.map((row) => row.visible);
  const start = Math.max(a[0].x, b[0].x);
  const end = Math.min(a.at(-1)!.x, b.at(-1)!.x);
  return end > start ? { start, end } : null;
}

interface Props {
  ranges?: readonly { min: number; max: number }[];
  curves: readonly PlotCurve[];
  pairMode: boolean;
  speed: number;
  anchor: number;
  maximum: number;
  committed: number;
  onSpeed: (value: number, commit: boolean) => void;
}

export function BenchmarkPlot({
  ranges,
  curves,
  pairMode,
  speed,
  anchor,
  maximum,
  committed,
  onSpeed,
}: Props) {
  const t = STRINGS[useLocale()];
  const container = useRef<HTMLDivElement>(null);
  const activePointer = useRef<number | null>(null);
  const hintId = useId();
  const [width, setWidth] = useState(354);
  useLayoutEffect(() => {
    const element = container.current!;
    const resize = () => setWidth(Math.max(236, Math.round(element.getBoundingClientRect().width)));
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // Never rescale the speed axis mid-gesture when another accelerator moves into view.
  const [from, to] = plotWindow(anchor, maximum, pairMode, committed);
  const lines = systemSeries(curves, speed, from, to, width).filter(
    (row) => row.visible.length > 0,
  );
  const height = Math.round(
    Math.max(218, Math.min(width > 540 ? 408 : 300, width * (width > 540 ? 0.55 : 0.735))),
  );
  const points = lines.flatMap((row) => row.visible);
  const minY = Math.min(0, ...points.map((p) => p.y)),
    maxY = Math.max(0, ...points.map((p) => p.y));
  const left = width < 340 ? 39 : width > 540 ? 56 : 46,
    right = width - (width > 540 ? 112 : 77),
    top = 15,
    bottom = height - 37;
  const [low, high] = nice(minY, maxY > minY ? maxY : minY + 1, 4);
  const x = (value: number) => left + ((value - from) / (to - from)) * (right - left);
  const y = (value: number) => bottom + ((value - low) / (high - low)) * (top - bottom);
  const d = line<XY>()
    .x((p) => x(p.x))
    .y((p) => y(p.y))
    .curve(curveMonotoneX);
  const labels = labelPositions(lines, y, top, bottom);
  const markers = lines.flatMap((row) =>
    row.value === null ? [] : [{ y: y(row.value), color: row.color, slot: row.slot }],
  );
  // Draw all markers above the curves. Reduce the rings as the readings
  // converge and nest them at a tie without moving either measurement.
  const separation = Math.min(
    ...markers.flatMap((a, i) => markers.slice(i + 1).map((b) => Math.abs(a.y - b.y))),
  );
  const diamond = separation < 5 ? 3 : Math.min(5.5, Math.max(2.75, (separation - 2) / 2));
  const marker = Math.max(left, Math.min(right, x(speed)));
  // Keep the readout within the plot even at the extremes of a wide domain.
  const grip = Math.max(29, 16 + String(speed).length * 4.5);
  const gripX = Math.max(grip, Math.min(width - grip, marker));
  // On the narrowest screens leave a reference on either side of the grip.
  const majorTicks =
    right - left < 145 ? [from, to] : ticks(from, to, pairMode || width < 340 ? 3 : 5);
  const minorTicks = ticks(from, to, Math.floor((right - left) / 6)).filter(Number.isInteger);
  const clipId = useId();
  // Close the unmodified curves on opposite sides of the plot. Their
  // intersection shades only the gap where both systems have readings.
  const paths = lines.map((row) => d(row.points) ?? '');
  function closePath(index: number, edge: number) {
    const samples = lines[index].points;
    return `${paths[index]}L${x(samples.at(-1)!.x)},${edge}H${x(samples[0].x)}Z`;
  }
  const gap = pairMode ? sharedInterval(lines) : null;
  const rangeMin = Math.max(1, Math.floor(from));
  const rangeMax = Math.min(maximum, Math.max(rangeMin + 1, Math.ceil(to)));
  function endDrag(pointer: number | null, value: number) {
    if (pointer === null || activePointer.current !== pointer) return;
    activePointer.current = null;
    onSpeed(value, true);
  }
  return (
    <div ref={container} className={styles.plot}>
      <svg viewBox={`0 0 ${width} ${height}`} width="100%" aria-hidden="true">
        <defs>
          <clipPath id={clipId}>
            <rect x={left - 2.5} y={top - 3} width={right - left + 5} height={bottom - top + 6} />
          </clipPath>
          {gap &&
            lines.map((row, i) => (
              <Fragment key={row.label + i}>
                <clipPath id={`${clipId}-upper-${i}`}>
                  <path d={closePath(i, top)} />
                </clipPath>
                <clipPath id={`${clipId}-lower-${i}`}>
                  <path d={closePath(i, bottom)} />
                </clipPath>
              </Fragment>
            ))}
        </defs>
        {ticks(low, high, 4).map((v) => (
          <g key={v}>
            <line x1={left} x2={right} y1={y(v)} y2={y(v)} stroke="var(--ix-rule)" />
            <text x={left - 6} y={y(v)} dy="0.34em" textAnchor="end">
              {formatValue(v, 3)}
            </text>
          </g>
        ))}
        {gap && (
          <g className="forced-colors:hidden">
            {lines.map((row, i) => (
              <g key={row.label + i} clipPath={`url(#${clipId}-upper-${1 - i})`}>
                <g clipPath={`url(#${clipId}-lower-${i})`}>
                  <rect
                    x={x(gap.start)}
                    y={top}
                    width={x(gap.end) - x(gap.start)}
                    height={bottom - top}
                    fill={row.color}
                    fillOpacity="0.13"
                  />
                </g>
              </g>
            ))}
          </g>
        )}
        <path
          stroke="var(--ix-cursor)"
          opacity=".48"
          d={minorTicks.map((v) => `M${x(v)},${bottom}v4`).join('')}
        />
        {majorTicks.map((v) => {
          const label = formatValue(v);
          const clear =
            Math.abs(x(v) - gripX) > grip + 3 + label.length * (width > 540 ? 4.5 : 3.8);
          return (
            <g key={v}>
              <line x1={x(v)} x2={x(v)} y1={bottom} y2={bottom + 7} stroke="var(--ix-cursor)" />
              {clear && (
                <text x={x(v)} y={bottom + 25} textAnchor="middle">
                  {label}
                </text>
              )}
            </g>
          );
        })}
        <line
          x1={marker}
          x2={marker}
          y1={top - 6}
          y2={bottom + 6}
          stroke="var(--ix-fg)"
          strokeOpacity="0.65"
          strokeWidth="1.25"
        />
        {lines.map((row, i) => {
          const last = row.visible.at(-1)!;
          const endX = x(last.x),
            endY = y(last.y);
          const wrappedPreview = row.continuation && row.preview;
          return (
            <g key={i} className="dot-group" color={row.color}>
              <path
                d={paths[i]}
                clipPath={`url(#${clipId})`}
                fill="none"
                stroke="currentColor"
                strokeWidth={2.5}
                strokeDasharray={row.dash}
                strokeLinecap="round"
              />
              {row.points
                .filter((p) => p.x >= from && p.x <= to)
                .map((p, j) =>
                  row.slot === 1 ? (
                    <path
                      key={j}
                      d={`M${x(p.x)} ${y(p.y) - 3.75}l3.75 3.75-3.75 3.75-3.75-3.75Z`}
                      fill="currentColor"
                    />
                  ) : (
                    <circle key={j} cx={x(p.x)} cy={y(p.y)} r={3} fill="currentColor" />
                  ),
                )}
              <path
                d={`M${endX} ${endY} L${right + 5} ${labels[i]}`}
                stroke="currentColor"
                opacity=".54"
                strokeDasharray="2 3"
                fill="none"
              />
              <text
                x={right + 9}
                y={labels[i]}
                className={styles.direct}
                dy={
                  wrappedPreview ? '-1.2em' : row.continuation || row.preview ? '-0.08em' : '0.34em'
                }
              >
                {row.label}
                {row.continuation && (
                  <tspan x={right + 9} dy="1.12em">
                    {row.continuation}
                  </tspan>
                )}
                {row.preview && (
                  <tspan x={right + 9} dy="1.12em" fill="var(--ix-muted)">
                    {t.preview}
                  </tspan>
                )}
              </text>
            </g>
          );
        })}
        {markers.map((point, i) =>
          point.slot === 1 ? (
            <path
              key={i}
              transform={`translate(${marker},${point.y})`}
              d={`M0 -${diamond}L${diamond} 0 0 ${diamond} -${diamond} 0Z`}
              stroke={point.color}
              strokeWidth={separation < 11 ? 1.8 : 2.2}
              strokeLinejoin="round"
              fill="var(--ix-bg)"
            />
          ) : (
            <circle
              key={i}
              cx={marker}
              cy={point.y}
              r={separation < 5 ? 6 - i * 2 : Math.min(5, Math.max(2.25, (separation - 2) / 2))}
              fill="var(--ix-bg)"
              stroke={point.color}
              strokeWidth={separation < 11 ? 1.8 : 2.2}
            />
          ),
        )}
        <g transform={`translate(${gripX},${bottom + 20})`}>
          <rect width={grip * 2} height="26" x={-grip} y="-13" rx="8" fill="var(--ix-fg)" />
          <path d={`M${marker - gripX - 4},-12h8l-4,-5Z`} fill="var(--ix-fg)" />
          <path
            d={`M${-grip + 11} -3l-3 3 3 3M${grip - 11} -3l3 3-3 3`}
            stroke="var(--ix-bg)"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
          <text className={styles.speed} y="5" textAnchor="middle">
            {speed}
          </text>
        </g>
      </svg>
      <span className="sr-only" id={hintId}>
        {t.hint}
      </span>
      <input
        className={styles.range}
        type="range"
        aria-label={t.label}
        aria-describedby={hintId}
        aria-valuetext={`${speed} tok/s/user`}
        min={rangeMin}
        max={rangeMax}
        step={1}
        value={speed}
        style={{ left: left - 12, width: right - left + 24 }}
        onPointerDown={(e) => {
          if (e.button === 0 && activePointer.current === null) activePointer.current = e.pointerId;
        }}
        // Assistive input can change a range with no keyup, pointerup or blur.
        // Only a pointer drag has a temporary reading that can be cancelled.
        onChange={(e) => {
          const value = e.currentTarget.valueAsNumber;
          const discrete = activePointer.current === null;
          onSpeed(
            discrete && ranges ? coveredStep(value, committed, rangeMin, rangeMax, ranges) : value,
            discrete,
          );
        }}
        onPointerUp={(e) => endDrag(e.pointerId, e.currentTarget.valueAsNumber)}
        onPointerCancel={(e) => endDrag(e.pointerId, committed)}
        onLostPointerCapture={(e) => endDrag(e.pointerId, committed)}
        onBlur={(e) => endDrag(activePointer.current, e.currentTarget.valueAsNumber)}
      />
    </div>
  );
}
