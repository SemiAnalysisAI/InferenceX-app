'use client';

import { Fragment, useId, type CSSProperties, type ReactNode } from 'react';

import { CHART_TYPE } from '@/lib/d3-chart/typography';
import { cn } from '@/lib/shared/utils';

import type { SystolicRole, SystolicRoleColor } from './colors';
import { SYSTOLIC_PE, SYSTOLIC_QUEUE, systolicLayout, type Box } from './layout';
import type { SystolicFrame, SystolicModel } from './model';
import type { SystolicSelection } from './player';
import styles from './systolic-array.module.css';

export interface SystolicDiagramLabels {
  /** Accessible name of the whole diagram. */
  aria: string;
  /** What the drawing shows, for readers who cannot see it. */
  description: string;
  /** Matrix titles; `{xt}` is replaced by x with a superscript T. */
  stationaryTitle: string;
  movingTitle: string;
  psumTitle: string;
  /** Accessible name of the group of z cells. */
  psumGroup: string;
  legend: Record<SystolicRole, string>;
  /** Accessible name of one z cell; it is a toggle button that isolates the output. */
  output: (i: number, j: number, terms: number, total: number) => string;
  /** Pointer tooltip of every z cell that can be clicked. */
  isolateHint: string;
}

/** How a cell arrives in a step: sliding in from an offset, growing in, or already in place. */
type Motion = { dx: number; dy: number } | 'pop' | null;

const LINE = 'var(--border)';
const TEXT = 'var(--foreground)';
const MUTED = 'var(--muted-foreground)';
const SURFACE = 'var(--card)';
const DASH = '3 3';

/** The drawing fills its card between these scales of its natural size, then scrolls sideways. */
const MAX_SCALE = 1.2;
const MIN_SCALE = 0.85;

const range = (count: number) => Array.from({ length: count }, (_, value) => value);

const centre = (box: Box) => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 });

/** The slide that brings a cell from where `from` is to where `to` is. */
const slideFrom = (from: Box, to: Box): Motion => ({
  dx: centre(from).x - centre(to).x,
  dy: centre(from).y - centre(to).y,
});

function motionProps(motion: Motion): { className?: string; style?: CSSProperties } {
  if (motion === null) return {};
  if (motion === 'pop') return { className: styles.pop };
  return {
    className: styles.slide,
    style: { '--dx': `${motion.dx}px`, '--dy': `${motion.dy}px` } as CSSProperties,
  };
}

function Cell({
  box,
  color,
  label,
  strong = false,
  opacity = 1,
  textOpacity = 1,
  motion = null,
  onPick,
  pickTitle,
  testId,
  state,
}: {
  box: Box;
  color: SystolicRoleColor;
  label: string;
  /** A cell that acts in this step: heavier outline and label. */
  strong?: boolean;
  opacity?: number;
  /** Multiplies the label's opacity, so a faded cell keeps a readable label. */
  textOpacity?: number;
  motion?: Motion;
  onPick?: () => void;
  /** Pointer tooltip of a cell that can be clicked. */
  pickTitle?: string;
  testId?: string;
  state?: string;
}) {
  const { className, style } = motionProps(motion);
  return (
    <g
      className={cn(className, onPick && styles.pick)}
      style={style}
      onClick={onPick}
      data-testid={testId}
      data-state={state}
    >
      {pickTitle !== undefined && <title>{pickTitle}</title>}
      <rect
        x={box.x}
        y={box.y}
        width={box.width}
        height={box.height}
        rx={5}
        fill={color.fill}
        stroke={color.stroke}
        strokeWidth={strong ? 2 : 0.75}
        opacity={opacity}
      />
      <text
        x={box.x + box.width / 2}
        y={box.y + box.height / 2}
        textAnchor="middle"
        dominantBaseline="central"
        fontSize={CHART_TYPE.axisLabel}
        fontWeight={strong ? 600 : 500}
        fill={color.text}
        opacity={Math.min(1, opacity * textOpacity)}
      >
        {label}
      </text>
    </g>
  );
}

/** A matrix title, with `{xt}` drawn as x and a raised T. */
function titleSpans(template: string): ReactNode {
  const [before, after] = template.split('{xt}');
  if (after === undefined) return before;
  return (
    <>
      {before}x
      <tspan dy={-4} fontSize={CHART_TYPE.micro}>
        T
      </tspan>
      <tspan dy={4}>{after}</tspan>
    </>
  );
}

export function SystolicArrayDiagram({
  model,
  frame,
  previous,
  direction,
  tick,
  selection,
  onPick,
  colors,
  labels,
}: {
  model: SystolicModel;
  frame: SystolicFrame;
  /** The frame shown before this one when the step moved by one; null after a jump. */
  previous: SystolicFrame | null;
  /** 1 after a step forward, -1 after a step back, 0 after a jump (no transition). */
  direction: -1 | 0 | 1;
  /** Changes on every step, so the drawing remounts and its transitions play once. */
  tick: number;
  selection: SystolicSelection | null;
  onPick: (cell: SystolicSelection) => void;
  colors: Record<SystolicRole, SystolicRoleColor>;
  labels: SystolicDiagramLabels;
}) {
  // React ids hold colons, which an SVG `url(#...)` reference does not resolve in every browser.
  const uid = useId().replaceAll(/[^a-zA-Z0-9_-]/g, '');
  const { k: rows, m: columns, n: moving } = model;
  const layout = systolicLayout(model);
  const { step, cycle, loaded } = frame;
  const loading = frame.phase === 'LoadStationary';
  const forward = direction > 0;
  const backward = direction < 0;

  const selectedRow = selection?.i ?? -1;
  const selectedColumn = selection?.j ?? -1;
  /** With an output isolated, everything that does not feed it is faded. */
  const fade = (relevant: boolean) => (selection === null || relevant ? 1 : 0.1);
  const feeds = (i: number, j: number) => i === selectedRow && j === selectedColumn;

  const productAt = new Map(
    frame.products.map((product) => [`${product.k},${product.i}`, product]),
  );
  const waiting = new Set(frame.waiting.map((value) => `${value.k},${value.j}`));
  const entering = new Set(frame.entering.map((value) => `${value.k},${value.j}`));
  const writtenInColumn = new Map(frame.written.map((output) => [output.i, output.j]));

  const marker = (name: string) => `${uid}-${name}`;
  const arrow = (on: boolean, role: SystolicRole) =>
    on
      ? { stroke: colors[role].stroke, strokeWidth: 2.5, markerEnd: `url(#${marker(role)})` }
      : {
          stroke: LINE,
          strokeWidth: 1,
          strokeDasharray: DASH,
          markerEnd: `url(#${marker('line')})`,
        };

  const pick = (i: number, j: number) => () => onPick({ i, j });

  return (
    <svg
      viewBox={`0 0 ${layout.width} ${layout.height}`}
      role="group"
      aria-label={labels.aria}
      className="mx-auto block h-auto w-full"
      style={{ maxWidth: layout.width * MAX_SCALE, minWidth: layout.width * MIN_SCALE }}
      data-testid="systolic-array"
      data-step={step}
      data-phase={frame.phase}
      data-cycle={cycle ?? ''}
      data-columns={moving}
    >
      <defs>
        {(
          [
            ['line', LINE],
            ['x', colors.x.stroke],
            ['y', colors.y.stroke],
            ['z', colors.z.stroke],
          ] as const
        ).map(([name, stroke]) => (
          <marker
            key={name}
            id={marker(name)}
            viewBox="0 0 10 10"
            refX={8}
            refY={5}
            markerWidth={6}
            markerHeight={6}
            orient="auto-start-reverse"
          >
            <path
              d="M2 1L8 5L2 9"
              fill="none"
              stroke={stroke}
              strokeWidth={1.5}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </marker>
        ))}
      </defs>

      <g role="img" aria-label={labels.description}>
        <g key={tick}>
          {/* Stationary matrix and its LoadStationary arrow */}
          <text
            {...layout.stationaryTitle}
            fontSize={CHART_TYPE.lineLabel}
            fontWeight={600}
            fill={TEXT}
          >
            {titleSpans(labels.stationaryTitle)}
          </text>
          {range(rows).map((k) =>
            range(columns).map((i) => (
              <Cell
                key={`x-${k}-${i}`}
                box={layout.stationary(k, i)}
                color={colors.x}
                label={`${i},${k}`}
                strong={loading}
                opacity={(step > 1 ? 0.3 : 1) * fade(i === selectedRow)}
                textOpacity={step > 1 ? 2 : 1}
                motion={
                  backward && step === 0
                    ? slideFrom(layout.peStationary(k, i), layout.stationary(k, i))
                    : null
                }
                testId={`systolic-x-${k}-${i}`}
                state={step === 0 ? 'stored' : loading ? 'loading' : 'loaded'}
              />
            )),
          )}
          <path
            d={layout.loadArrow.path}
            fill="none"
            opacity={fade(loading)}
            {...arrow(loading, 'x')}
            data-testid="systolic-load-arrow"
            data-active={loading}
          />
          {loading && (
            <text
              {...layout.loadArrow.label}
              fontSize={CHART_TYPE.axisLabel}
              fontWeight={500}
              fill={colors.x.ink}
              data-testid="systolic-instruction"
            >
              {frame.phase}
            </text>
          )}

          {/* Moving matrix and its MultiplyMoving arrow */}
          <text
            {...layout.movingTitle}
            textAnchor="end"
            fontSize={CHART_TYPE.lineLabel}
            fontWeight={600}
            fill={TEXT}
          >
            {titleSpans(labels.movingTitle)}
          </text>
          {range(rows).map((k) =>
            range(moving).map((j) => {
              const key = `${k},${j}`;
              const used = cycle !== null && !waiting.has(key) && !entering.has(key);
              return (
                <Cell
                  key={`y-${key}`}
                  box={layout.moving(k, j)}
                  color={colors.y}
                  label={key}
                  strong={entering.has(key)}
                  opacity={(used ? 0.3 : 1) * fade(j === selectedColumn)}
                  textOpacity={used ? 2 : 1}
                  testId={`systolic-y-${k}-${j}`}
                  state={used ? 'used' : entering.has(key) ? 'entering' : 'waiting'}
                />
              );
            }),
          )}
          <path
            d={layout.multiplyArrow.path}
            fill="none"
            {...arrow(frame.entering.length > 0, 'y')}
            data-testid="systolic-multiply-arrow"
            data-active={frame.entering.length > 0}
          />
          {frame.entering.length > 0 && (
            <text
              {...layout.multiplyArrow.label}
              fontSize={CHART_TYPE.axisLabel}
              fontWeight={500}
              fill={colors.y.ink}
              data-testid="systolic-instruction"
            >
              {frame.phase}
            </text>
          )}

          {/* Row and column indices of the array */}
          {range(columns).map((i) => (
            <text
              key={`column-${i}`}
              {...layout.columnLabel(i)}
              textAnchor="middle"
              fontSize={CHART_TYPE.axisLabel}
              fill={MUTED}
              opacity={fade(i === selectedRow)}
            >
              {`i=${i}`}
            </text>
          ))}
          {range(rows).map((k) => (
            <text
              key={`row-${k}`}
              {...layout.rowLabel(k)}
              dominantBaseline="central"
              fontSize={CHART_TYPE.axisLabel}
              fill={MUTED}
            >
              {`k=${k}`}
            </text>
          ))}

          {/* The skewed queue of moving values */}
          {frame.waiting.map(({ k, j, slot }) => {
            const box = layout.queue(k, slot);
            let motion: Motion = null;
            if (forward && cycle !== null) motion = { dx: -SYSTOLIC_QUEUE.dx, dy: 0 };
            else if (backward && step >= 1)
              motion =
                slot >= 2
                  ? { dx: SYSTOLIC_QUEUE.dx, dy: 0 }
                  : slideFrom(layout.peMoving(k, 0), box);
            return (
              <Cell
                key={`queue-${k}-${j}`}
                box={box}
                color={colors.y}
                label={`${k},${j}`}
                opacity={(loaded ? 1 : 0.45) * fade(j === selectedColumn)}
                textOpacity={loaded ? 1 : 1.6}
                motion={motion}
                testId={`systolic-queue-${k}-${j}`}
                state={String(slot)}
              />
            );
          })}

          {/* The array of processing elements */}
          {range(rows).map((k) =>
            range(columns).map((i) => {
              const box = layout.pe(k, i);
              const testId = `systolic-pe-${k}-${i}`;
              if (!loaded)
                return (
                  <g key={testId} data-testid={testId} data-state="empty">
                    <rect {...box} rx={8} fill="none" stroke={LINE} strokeDasharray="4 3" />
                  </g>
                );
              const product = productAt.get(`${k},${i}`);
              const j = product?.j ?? -1;
              const relevant = fade(feeds(i, j));
              const right = i < columns - 1 ? layout.rightArrow(k, i) : null;
              const down = k < rows - 1 ? layout.downArrow(k, i) : null;
              let sumMotion: Motion = null;
              let movingMotion: Motion = null;
              if (forward) {
                sumMotion = k > 0 ? { dx: 0, dy: -SYSTOLIC_PE.dy } : 'pop';
                movingMotion =
                  i > 0
                    ? { dx: -SYSTOLIC_PE.dx, dy: 0 }
                    : slideFrom(layout.queue(k, 1), layout.peMoving(k, i));
              } else if (backward) {
                sumMotion = k < rows - 1 ? { dx: 0, dy: SYSTOLIC_PE.dy } : 'pop';
                movingMotion = i < columns - 1 ? { dx: SYSTOLIC_PE.dx, dy: 0 } : 'pop';
              }
              return (
                <g
                  key={testId}
                  data-testid={testId}
                  data-state={product ? 'active' : 'idle'}
                  data-x={`${i},${k}`}
                  data-y={product ? `${k},${j}` : undefined}
                  data-z={product ? `${i},${j}` : undefined}
                  data-terms={product?.terms}
                >
                  <rect
                    {...box}
                    rx={8}
                    fill={SURFACE}
                    stroke={LINE}
                    strokeWidth={product && relevant === 1 ? 2 : 1}
                    opacity={fade(i === selectedRow)}
                  />
                  <Cell
                    box={layout.peStationary(k, i)}
                    color={colors.x}
                    label={`${i},${k}`}
                    strong={loading}
                    opacity={fade(i === selectedRow)}
                    motion={
                      forward && loading
                        ? slideFrom(layout.stationary(k, i), layout.peStationary(k, i))
                        : null
                    }
                  />
                  {product && (
                    <>
                      <Cell
                        box={layout.peSum(k, i)}
                        color={colors.z}
                        label={`${i},${j}`}
                        opacity={relevant}
                        motion={sumMotion}
                        onPick={pick(i, j)}
                        pickTitle={labels.isolateHint}
                      />
                      {(
                        [
                          ['+=', layout.pePlus(k, i)],
                          ['·', layout.peDot(k, i)],
                        ] as const
                      ).map(([operator, at]) => (
                        <text
                          key={operator}
                          {...at}
                          textAnchor="middle"
                          dominantBaseline="central"
                          fontSize={CHART_TYPE.lineLabel}
                          fontWeight={600}
                          fill={TEXT}
                          opacity={relevant}
                        >
                          {operator}
                        </text>
                      ))}
                      <Cell
                        box={layout.peMoving(k, i)}
                        color={colors.y}
                        label={`${k},${j}`}
                        opacity={fade(j === selectedColumn && i <= selectedRow)}
                        motion={movingMotion}
                      />
                    </>
                  )}
                  {right && (
                    <line
                      x1={right.x1}
                      x2={right.x2}
                      y1={right.y}
                      y2={right.y}
                      opacity={fade(i < selectedRow && (!product || j === selectedColumn))}
                      {...arrow(product !== undefined, 'y')}
                    />
                  )}
                  {down && (
                    <line
                      x1={down.x}
                      x2={down.x}
                      y1={down.y1}
                      y2={down.y2}
                      opacity={fade(i === selectedRow && (!product || j === selectedColumn))}
                      {...arrow(product !== undefined, 'z')}
                    />
                  )}
                  {product && down && (
                    <>
                      <Cell
                        box={layout.transit(k, i)}
                        color={colors.z}
                        label={`${i},${j}`}
                        opacity={relevant}
                        onPick={pick(i, j)}
                        pickTitle={labels.isolateHint}
                      />
                      <text
                        {...layout.transitCount(k, i)}
                        dominantBaseline="central"
                        fontSize={CHART_TYPE.axisLabel}
                        fontWeight={500}
                        fill={colors.z.ink}
                        opacity={relevant}
                      >
                        {`${product.terms}/${rows}`}
                      </text>
                    </>
                  )}
                </g>
              );
            }),
          )}

          {/* One wire per array column, down to its PSUM row */}
          {range(columns).map((i) => {
            const writing = writtenInColumn.get(i);
            const on = writing !== undefined && (selection === null || feeds(i, writing));
            return (
              <path
                key={`wire-${i}`}
                d={layout.wire(i)}
                fill="none"
                stroke={colors.z.stroke}
                strokeWidth={on ? 2.75 : 1.5}
                opacity={fade(i === selectedRow) * (on ? 1 : 0.45)}
                markerEnd={`url(#${marker('z')})`}
                data-testid={`systolic-wire-${i}`}
                data-active={on}
              />
            );
          })}

          <text
            {...layout.psumTitle}
            dominantBaseline="central"
            fontSize={CHART_TYPE.lineLabel}
            fontWeight={600}
            fill={TEXT}
          >
            {titleSpans(labels.psumTitle)}
          </text>

          {/* Legend: one swatch per role */}
          {(['x', 'y', 'z'] as const).map((role, row) => {
            const { x, y, size } = layout.legend(row);
            return (
              <Fragment key={role}>
                <rect
                  x={x}
                  y={y}
                  width={size}
                  height={size}
                  rx={3}
                  fill={colors[role].fill}
                  stroke={colors[role].stroke}
                  strokeWidth={0.75}
                />
                <text
                  x={x + size + 8}
                  y={y + size / 2}
                  dominantBaseline="central"
                  fontSize={CHART_TYPE.axisLabel}
                  fill={MUTED}
                >
                  {titleSpans(labels.legend[role])}
                </text>
              </Fragment>
            );
          })}
        </g>
      </g>

      {/* PSUM: every output is a button that isolates it. These stay mounted, so focus survives a step. */}
      <g role="group" aria-label={labels.psumGroup}>
        {range(columns).map((i) =>
          range(moving).map((j) => {
            const box = layout.psum(i, j);
            const terms = frame.accumulated[i][j];
            const done = terms === rows;
            const fresh = frame.written.some((output) => output.i === i && output.j === j);
            const selected = feeds(i, j);
            const opacity = fade(selected);
            return (
              <g
                key={`z-${i}-${j}`}
                role="button"
                tabIndex={0}
                aria-pressed={selected}
                aria-label={labels.output(i, j, terms, rows)}
                className={cn(styles.cell, styles.pick)}
                onClick={pick(i, j)}
                onKeyDown={(event) => {
                  if (event.key !== 'Enter' && event.key !== ' ') return;
                  event.preventDefault();
                  onPick({ i, j });
                }}
                data-testid={`systolic-z-${i}-${j}`}
                data-state={done ? 'written' : terms > 0 ? 'partial' : 'empty'}
                data-terms={terms}
                data-fresh={fresh}
              >
                <title>{labels.isolateHint}</title>
                {/* The attribute keeps the ring hidden in a PNG export, which drops the stylesheet. */}
                <rect
                  className={styles.focusRing}
                  visibility="hidden"
                  x={box.x - 4}
                  y={box.y - 4}
                  width={box.width + 8}
                  height={box.height + 8}
                  rx={8}
                  fill="none"
                  stroke="var(--ring)"
                  strokeWidth={2}
                />
                {selected && (
                  <rect
                    x={box.x - 2.5}
                    y={box.y - 2.5}
                    width={box.width + 5}
                    height={box.height + 5}
                    rx={7}
                    fill="none"
                    stroke={colors.z.stroke}
                    strokeWidth={2}
                    data-testid="systolic-selected-outline"
                  />
                )}
                <g key={tick}>
                  <Cell
                    box={box}
                    color={colors.z}
                    label={`${i},${j}`}
                    strong={fresh}
                    opacity={done ? opacity : opacity * (0.3 + 0.1 * terms)}
                    textOpacity={done ? 1 : 1.75}
                    motion={forward && fresh ? 'pop' : null}
                  />
                  {!done && terms > 0 && (
                    <rect
                      x={box.x + 3}
                      y={box.y + box.height - 4.5}
                      width={((box.width - 6) * terms) / rows}
                      height={2.5}
                      rx={1.25}
                      fill={colors.z.stroke}
                      opacity={opacity}
                    />
                  )}
                </g>
              </g>
            );
          }),
        )}
      </g>

      {/* Cells that left in this step fade out where they were. */}
      {previous !== null && direction !== 0 && (
        <g key={tick} aria-hidden="true" className="no-export">
          {previous.products.map(({ i, k, j }) => {
            const o = { '--o': fade(feeds(i, j)) } as CSSProperties;
            const leavesArray = (backward && k === 0) || (forward && k === rows - 1);
            return (
              <Fragment key={`ghost-${k}-${i}`}>
                {!productAt.has(`${k},${i}`) && (
                  <g className={styles.out} style={o}>
                    {[layout.pePlus(k, i), layout.peDot(k, i)].map((at, operator) => (
                      <text
                        key={at.x}
                        {...at}
                        textAnchor="middle"
                        dominantBaseline="central"
                        fontSize={CHART_TYPE.lineLabel}
                        fontWeight={600}
                        fill={TEXT}
                      >
                        {operator === 0 ? '+=' : '·'}
                      </text>
                    ))}
                  </g>
                )}
                {leavesArray && (
                  <g className={styles.out} style={o}>
                    <Cell box={layout.peSum(k, i)} color={colors.z} label={`${i},${j}`} />
                  </g>
                )}
              </Fragment>
            );
          })}
          {backward &&
            previous.written.map(({ i, j }) => (
              <g
                key={`ghost-z-${i}-${j}`}
                className={styles.out}
                style={{ '--o': fade(feeds(i, j)) } as CSSProperties}
              >
                <Cell box={layout.psum(i, j)} color={colors.z} label={`${i},${j}`} strong />
              </g>
            ))}
        </g>
      )}
    </svg>
  );
}
