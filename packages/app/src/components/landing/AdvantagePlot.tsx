'use client';

import { ticks } from 'd3';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { memo, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';

import {
  compareAt,
  coveredStep,
  readingsAt,
  speedRanges,
  type Pair,
} from '@/components/inference/benchmark/benchmark-scale';
import type { Locale } from '@/lib/i18n/i18n';
import type { AcceleratorCurve } from './accelerator-data';
import {
  advantageGeometry,
  advantageWindow,
  crossoverOffset,
  HEIGHT,
  speedLabels,
  WIDTH,
} from './advantage-plot';
import styles from './advantage-plot.module.css';

const STRINGS = {
  en: {
    label: 'P90 interactivity',
    hint: 'Drag across the plot or use the arrow keys to change the speed.',
    leads: 'leads',
    crossing: 'Crossover',
    gap: 'Outside the shared range',
  },
  zh: {
    label: 'P90 交互性',
    hint: '在图上横向拖动或按方向键调整速度。',
    leads: '领先',
    crossing: '交叉点',
    gap: '超出共同实测范围',
  },
};

interface Props {
  curves: readonly AcceleratorCurve[];
  pair: Pair;
  speed: number;
  committed: number;
  initialSpeed: number;
  traceStart: number | null;
  locale: Locale;
  onSpeed: (value: number, commit: boolean) => void;
}

type Plot = ReturnType<typeof advantageGeometry>;
const horizontal = (value: number) => `${(value / WIDTH) * 100}%`;
const vertical = (value: number) => `${(value / HEIGHT) * 100}%`;

function PlotSurface({ plot }: { plot: Plot }) {
  const id = useId();
  const { from, to, x, y, zero, mesh, ticks: grid, edge, area } = plot;
  const major = ticks(from, to, 6).filter(Number.isInteger);
  const minor = ticks(from, to, 60).filter(Number.isInteger);
  return (
    <>
      <svg className={styles.surface} viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none">
        <defs>
          <linearGradient
            id={`${id}-copper`}
            x1="0.12"
            y1="0"
            x2="0.5"
            y2="1"
            gradientUnits="objectBoundingBox"
          >
            <stop stopColor="var(--ix-series-a)" />
            <stop offset="0.32" stopColor="#ef5726" />
            <stop offset="0.71" stopColor="#ffa15f" />
          </linearGradient>
          <linearGradient id={`${id}-silver`} x1="0.38" y1="0.52" x2="0.9" y2="1">
            <stop stopColor="#a9afb8" />
            <stop offset="0.62" stopColor="#656c75" />
            <stop offset="1" stopColor="var(--ix-series-b)" />
          </linearGradient>
          <clipPath id={`${id}-area`}>
            <path d={area} />
          </clipPath>
          <clipPath id={`${id}-above`}>
            <rect width={WIDTH} height={zero} />
          </clipPath>
          <clipPath id={`${id}-below`}>
            <rect width={WIDTH} y={zero} height={HEIGHT - zero} />
          </clipPath>
        </defs>
        {grid.map((n) => (
          <path
            key={n}
            className={n === 0 ? styles.axis : styles.grid}
            d={`M0 ${y(n / 100)}H${WIDTH}`}
          />
        ))}
        <g clipPath={`url(#${id}-above)`}>
          <path d={area} fill={`url(#${id}-copper)`} />
          <path d={edge} className={styles.edge} stroke="var(--ix-series-a)" />
        </g>
        <g clipPath={`url(#${id}-below)`}>
          <path d={area} fill={`url(#${id}-silver)`} />
          <path d={edge} className={styles.edge} stroke="var(--ix-series-b)" />
        </g>
        {mesh && <path d={mesh} clipPath={`url(#${id}-area)`} className={styles.mesh} />}
        {plot.singles.map((p) => (
          <circle
            key={p.x}
            cx={p.x}
            cy={p.y}
            r="2.5"
            fill={
              p.y === zero
                ? 'var(--foreground)'
                : p.y < zero
                  ? 'var(--ix-series-a)'
                  : 'var(--ix-series-b)'
            }
          />
        ))}
        <path
          className={styles.ticks}
          d={minor.map((n) => `M${x(n)} ${HEIGHT}v-${major.includes(n) ? 10 : 5}`).join('')}
        />
      </svg>
      {grid.map((n) => (
        <span
          key={n}
          className={styles.label}
          style={{ top: vertical(y(n / 100)) }}
          data-zero={!n || undefined}
        >
          {n > 0 ? '+' : n < 0 ? '−' : ''}
          {Number(Math.abs(n).toPrecision(3))}%
        </span>
      ))}
    </>
  );
}

const Surface = memo(PlotSurface);

export function AdvantagePlot({
  curves,
  pair,
  speed,
  committed,
  initialSpeed,
  traceStart,
  locale,
  onSpeed,
}: Props) {
  const t = STRINGS[locale];
  const hintId = useId();
  const activePointer = useRef<number | null>(null);
  const frame = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(300);
  useLayoutEffect(() => {
    const node = frame.current!;
    const measure = () => setWidth(node.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const ranges = useMemo(() => speedRanges(curves, pair), [curves, pair]);
  // A refresh can shift the window past a still-valid saved speed. Keep it
  // visible without letting the temporary cursor resize the scale during a drag.
  const bounds = useMemo(
    () => advantageWindow(curves, pair, initialSpeed),
    [curves, pair, initialSpeed],
  );
  const from = Math.min(bounds.from, committed);
  const to = Math.max(bounds.to, committed);
  const plot = useMemo(
    () => advantageGeometry(curves, pair, initialSpeed, { from, to }),
    [curves, pair, initialSpeed, from, to],
  );
  const reading = compareAt(readingsAt(curves, speed), pair);
  const cursor = plot.x(speed);
  const left = horizontal(cursor);
  const { crossing } = plot;
  const trace = traceStart === null ? '' : plot.trace(traceStart, committed);
  const right = crossing?.descending ?? true;
  const offset = crossing ? crossoverOffset(crossing, width, cursor) : null;

  function endDrag(pointer: number | null, value: number) {
    if (pointer === null || activePointer.current !== pointer) return;
    activePointer.current = null;
    onSpeed(value, true);
  }

  function leader(gpu: string, above: boolean) {
    const region = above ? plot.positive : plot.negative;
    const name = curves.find((c) => c.gpu === gpu)?.name;
    if (!name || !region.width) return null;
    const onLeft = region.start + region.width / 2 < WIDTH / 2;
    // Give the cursor first claim on the available space. On narrow phones
    // the tag shrinks to the SKU before disappearing under the marker.
    const distance = onLeft ? cursor - region.start : region.start + region.width - cursor;
    const room = Math.min(region.width, distance < 0 ? region.width : distance) - 14;
    if (room <= 0) return null;
    const position = onLeft
      ? { left: horizontal(region.start + 14) }
      : { right: horizontal(WIDTH - region.start - region.width + 14) };
    return (
      <span
        className={styles.region}
        style={{
          ...position,
          width: horizontal(room),
          textAlign: onLeft ? 'left' : 'right',
          ...(above ? { bottom: vertical(HEIGHT - plot.zero) } : { top: vertical(plot.zero) }),
          color: above ? 'var(--ix-series-a)' : 'var(--ix-series-b)',
        }}
      >
        <span className={styles.leader} data-wide={name.length > 4 || undefined}>
          <strong>{name}</strong>
          {name.length <= 7 && <span> {t.leads}</span>}
        </span>
      </span>
    );
  }

  return (
    <div className={styles.plot}>
      <div ref={frame} className={styles.frame} aria-hidden="true">
        <Surface plot={plot} />
        {speedLabels(plot, width, speed).map((n) => (
          <span key={n} className={styles.tick} style={{ left: horizontal(plot.x(n)) }}>
            {n}
          </span>
        ))}
        {trace && (
          <svg
            className={styles.surface}
            viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
            preserveAspectRatio="none"
          >
            <path
              key={committed}
              d={trace}
              pathLength={1}
              className={styles.trace}
              stroke="var(--foreground)"
            />
          </svg>
        )}
        <span className={styles.cursor} style={{ left }} />
        {leader(pair.subject, true)}
        {leader(pair.baseline, false)}
        {crossing && Math.abs(crossing.x - cursor) > 22 && (
          <span
            className={styles.crossing}
            style={{ left: horizontal(crossing.x), top: vertical(plot.zero) }}
            data-direction={right ? 'right' : 'left'}
          >
            {plot.zero > 84 && offset !== null && (
              <span
                style={{
                  [right ? 'paddingLeft' : 'paddingRight']: `calc(0.625rem + ${offset}px)`,
                }}
              >
                {t.crossing} <b>≈{crossing.speed}</b>
              </span>
            )}
          </span>
        )}
        {reading && (
          <span
            className={styles.pin}
            style={{
              left,
              top: vertical(plot.y(reading.change)),
              background:
                reading.change === 0
                  ? 'var(--foreground)'
                  : reading.change > 0
                    ? 'var(--ix-series-a)'
                    : 'var(--ix-series-b)',
            }}
          />
        )}
        <span className={styles.grip} style={{ left }}>
          <ChevronLeft size={13} aria-hidden="true" />
          {speed}
          <ChevronRight size={13} aria-hidden="true" />
        </span>
      </div>
      <span className="sr-only" id={hintId}>
        {t.hint}
        {crossing && ` ${t.crossing} ≈${crossing.speed} tok/s/user.`}
      </span>
      <input
        className={styles.range}
        type="range"
        aria-label={t.label}
        aria-describedby={hintId}
        aria-valuetext={`${speed} tok/s/user${reading ? '' : ` · ${t.gap}`}`}
        min={plot.from}
        max={plot.to}
        step={1}
        value={speed}
        onPointerDown={(e) => {
          if (e.button === 0 && activePointer.current === null) activePointer.current = e.pointerId;
        }}
        onChange={(e) => {
          const value = e.currentTarget.valueAsNumber;
          const discrete = activePointer.current === null;
          onSpeed(
            discrete ? coveredStep(value, committed, plot.from, plot.to, ranges) : value,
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
