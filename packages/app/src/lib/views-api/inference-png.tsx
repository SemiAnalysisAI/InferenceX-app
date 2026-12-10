import { ImageResponse } from 'next/og';

import { configSegmentLabel } from '@/components/inference/utils/parallelism-label';
import { cdnHeaders } from '@/lib/cache/api-cache';
import { decimalsForStep, niceAxis, pointsPath } from '@/lib/compare/png-chart';
import type { InferenceSeriesEntry } from '@/lib/views-api/series';

const SIZE = { width: 2400, height: 1350 };
const PLOT = { left: 190, top: 150, width: 1560, height: 1000 };
const LABEL_WIDTH = 320;
const COLORS = {
  background: '#0d1117',
  panel: '#121a23',
  border: '#23303d',
  grid: '#263544',
  muted: '#9aa7b5',
  text: '#f3f7fb',
};
const LINE_COLORS = [
  '#38d9a9',
  '#f7b041',
  '#4dabf7',
  '#f783ac',
  '#b197fc',
  '#ffd43b',
  '#ff8787',
  '#63e6be',
];

export interface InferencePngScope {
  /** Where the series come from: `official`, a `date~rRunId` comparison entry, or a run URL. */
  readonly source: string;
  readonly series: readonly InferenceSeriesEntry[];
}

export interface InferencePngLine {
  readonly label: string;
  readonly points: readonly { x: number; y: number; label: string; frontier: boolean }[];
}

/** `TP8`, `EP4`, or `2xTP4+4xTP2` for a disaggregated point, from a `pointTopologyKey` value. */
export function topologyKeyParallelism(key: string): string {
  const fields = new Map(
    key
      .split('|')
      .slice(1)
      .map((part) => {
        const [name, value] = part.split('=');
        return [name, Number(value)] as const;
      }),
  );
  const size = (name: string) => {
    const value = fields.get(name);
    return value === undefined || Number.isNaN(value) ? undefined : value;
  };
  const segment = (prefix: string) =>
    configSegmentLabel(
      size(`${prefix}TP`) ?? 0,
      size(`${prefix}EP`),
      size(`${prefix}DPA`) === 1,
      size(`${prefix}PP`),
      size(`${prefix}DCP`),
      size(`${prefix}PCP`),
      prefix ? undefined : size('DP'),
    );
  if (!key.startsWith('PD|')) return segment('');
  return `${size('P-workers') ?? 1}x${segment('P-')}+${size('D-workers') ?? 1}x${segment('')}`;
}

function sourceLabel(source: string, entry: InferenceSeriesEntry): string {
  if (source === 'official') {
    const runs = new Set(entry.points.map((point) => point.runId));
    const [run] = runs;
    return runs.size === 1 && run !== undefined ? `official run ${run}` : 'official';
  }
  const run = /(?:~r|\/runs\/)(?<id>\d+)/u.exec(source)?.groups?.id;
  return run ? `run ${run}` : source;
}

/** One line per series per scope, points sorted by x and labeled `c<concurrency> <parallelism>`. */
export function buildInferencePngLines(scopes: readonly InferencePngScope[]): InferencePngLine[] {
  return scopes.flatMap(({ source, series }) =>
    series
      .filter((entry) => entry.points.length > 0)
      .map((entry) => ({
        label: `${entry.label}${entry.powerRole ? ` ${entry.powerRole}` : ''} · ${sourceLabel(source, entry)}`,
        points: entry.points
          .map((point) => ({
            x: point.x,
            y: point.y,
            label: `c${point.concurrency} ${topologyKeyParallelism(point.topologyKey)}`,
            frontier: point.frontier,
          }))
          .toSorted((a, b) => a.x - b.x),
      })),
  );
}

const text = (
  key: string,
  left: number,
  top: number,
  value: string,
  style: Record<string, unknown> = {},
) => (
  <div
    key={key}
    style={{ display: 'flex', position: 'absolute', left, top, fontSize: 26, ...style }}
  >
    {value}
  </div>
);

const tickLabel = (value: number, step: number) =>
  value.toLocaleString('en-US', { maximumFractionDigits: decimalsForStep(step) });

export function renderInferencePng(options: {
  title: string;
  xLabel: string;
  yLabel: string;
  lines: readonly InferencePngLine[];
}): ImageResponse {
  const { title, xLabel, yLabel, lines } = options;
  const points = lines.flatMap((line) => line.points);
  const xAxis = niceAxis(
    Math.min(...points.map((point) => point.x)),
    Math.max(...points.map((point) => point.x)),
    8,
  );
  const yAxis = niceAxis(0, Math.max(...points.map((point) => point.y)), 8);
  const scaleX = (value: number) =>
    PLOT.left + ((value - xAxis.min) / (xAxis.max - xAxis.min)) * PLOT.width;
  const scaleY = (value: number) =>
    PLOT.top + PLOT.height - ((value - yAxis.min) / (yAxis.max - yAxis.min)) * PLOT.height;

  return new ImageResponse(
    <div
      style={{
        display: 'flex',
        position: 'relative',
        width: SIZE.width,
        height: SIZE.height,
        background: COLORS.background,
        color: COLORS.text,
        fontFamily: 'Arial, sans-serif',
      }}
    >
      {text('title', 60, 36, title, { fontSize: 46, fontWeight: 700 })}
      <svg
        width={SIZE.width}
        height={SIZE.height}
        viewBox={`0 0 ${SIZE.width} ${SIZE.height}`}
        style={{ position: 'absolute', left: 0, top: 0 }}
      >
        <rect
          x={PLOT.left}
          y={PLOT.top}
          width={PLOT.width}
          height={PLOT.height}
          fill={COLORS.panel}
          stroke={COLORS.border}
          strokeWidth={2}
        />
        {yAxis.ticks.map((tick) => (
          <line
            key={`y-${tick}`}
            x1={PLOT.left}
            x2={PLOT.left + PLOT.width}
            y1={scaleY(tick)}
            y2={scaleY(tick)}
            stroke={COLORS.grid}
            strokeWidth={2}
          />
        ))}
        {xAxis.ticks.map((tick) => (
          <line
            key={`x-${tick}`}
            x1={scaleX(tick)}
            x2={scaleX(tick)}
            y1={PLOT.top}
            y2={PLOT.top + PLOT.height}
            stroke={COLORS.grid}
            strokeWidth={2}
          />
        ))}
        {lines.map((line, index) => {
          const color = LINE_COLORS[index % LINE_COLORS.length];
          const frontier = line.points.filter((point) => point.frontier);
          const path = (frontier.length > 1 ? frontier : line.points).map((point) => ({
            x: scaleX(point.x),
            y: scaleY(point.y),
          }));
          return [
            path.length > 1 ? (
              <path
                key={`path-${index}`}
                d={pointsPath(path)}
                fill="none"
                stroke={color}
                strokeWidth={5}
                strokeLinejoin="round"
              />
            ) : null,
            ...line.points.map((point, pointIndex) => (
              <circle
                key={`point-${index}-${pointIndex}`}
                cx={scaleX(point.x)}
                cy={scaleY(point.y)}
                r={11}
                fill={point.frontier ? color : COLORS.panel}
                stroke={color}
                strokeWidth={4}
              />
            )),
          ];
        })}
      </svg>
      {yAxis.ticks.map((tick) =>
        text(`y-${tick}`, 0, scaleY(tick) - 16, tickLabel(tick, yAxis.step), {
          width: PLOT.left - 16,
          justifyContent: 'flex-end',
          color: COLORS.muted,
        }),
      )}
      {xAxis.ticks.map((tick) =>
        text(
          `x-${tick}`,
          scaleX(tick) - 100,
          PLOT.top + PLOT.height + 14,
          tickLabel(tick, xAxis.step),
          {
            width: 200,
            justifyContent: 'center',
            color: COLORS.muted,
          },
        ),
      )}
      {text('x-label', PLOT.left, PLOT.top + PLOT.height + 64, xLabel, {
        width: PLOT.width,
        justifyContent: 'center',
        fontSize: 30,
      })}
      {text('y-label', PLOT.left, PLOT.top - 44, yLabel, { fontSize: 30 })}
      {lines.flatMap((line, index) =>
        line.points.map((point, pointIndex) => {
          // A label near the right edge sits left of its point so it stays inside the plot.
          const flip = scaleX(point.x) > PLOT.left + PLOT.width - LABEL_WIDTH;
          // Neighbors alternate above and below so close points stay readable.
          return text(
            `label-${index}-${pointIndex}`,
            scaleX(point.x) + (flip ? -16 - LABEL_WIDTH : 16),
            scaleY(point.y) + (pointIndex % 2 === 0 ? -40 : 14),
            point.label,
            {
              width: LABEL_WIDTH,
              justifyContent: flip ? 'flex-end' : 'flex-start',
              fontSize: 22,
              color: LINE_COLORS[index % LINE_COLORS.length],
            },
          );
        }),
      )}
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          position: 'absolute',
          left: PLOT.left + PLOT.width + 40,
          top: PLOT.top,
          width: SIZE.width - PLOT.left - PLOT.width - 80,
          gap: 22,
        }}
      >
        {lines.map((line, index) => (
          <div key={line.label} style={{ display: 'flex', alignItems: 'flex-start', gap: 16 }}>
            <div
              style={{
                display: 'flex',
                flexShrink: 0,
                width: 28,
                height: 28,
                marginTop: 4,
                borderRadius: 14,
                background: LINE_COLORS[index % LINE_COLORS.length],
              }}
            />
            <div style={{ display: 'flex', fontSize: 26 }}>{line.label}</div>
          </div>
        ))}
        <div style={{ display: 'flex', fontSize: 22, color: COLORS.muted, marginTop: 12 }}>
          Filled points are on the Pareto frontier. Labels are concurrency and parallelism.
        </div>
      </div>
    </div>,
    { ...SIZE, headers: cdnHeaders() },
  );
}
