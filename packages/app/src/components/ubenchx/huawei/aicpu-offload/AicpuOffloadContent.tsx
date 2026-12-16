'use client';

import { useCallback, useMemo } from 'react';

import { Heading, HeadingQualifier } from '@/components/ui/heading';
import { CHART_TYPE, px } from '@/lib/d3-chart/typography';
import { useLocale } from '@/lib/i18n/use-locale';

import { UbenchxHub } from '../../UbenchxHub';
import { trainium3Number } from '../../trainium3/dataset';
import { trainium3SeriesColor } from '../../trainium3/palette';
import { Trn3Footer } from '../../trainium3/Trn3Footer';
import { useTrainium3Theme } from '../../trainium3/use-trainium3-theme';
import {
  HuaweiBandChart,
  type HuaweiBandEntry,
  type HuaweiBandGroup,
  type HuaweiBandScale,
  type HuaweiValueScale,
} from '../HuaweiBandChart';
import { AICPU_OFFLOAD_PROVENANCE, AICPU_OFFLOAD_RESULT } from './result';
import {
  AICPU_METRIC,
  AICPU_ORIGINS,
  aicpuCsvTable,
  aicpuModel,
  type AicpuOrigin,
  type AicpuPoint,
} from './view-model';

const TEST = 'aicpu-offload';
const ID = 'huawei-aicpu-offload';

/** A palette slot per series, and where in its row the series is drawn: NPU above host. */
const SLOT: Record<AicpuOrigin, number> = { npu: 0, host: 1 };
const ROW_SHARE: Record<AicpuOrigin, number> = { npu: 0.3, host: 0.7 };
const MARKER = 5;
/** On a plot narrower than this the markers are smaller, so the whiskers still show. */
const NARROW_PLOT = 260;
const NARROW_MARKER = 3.5;
const CAP = 5;
/** Room above the plot for the two direction cues, one above the other on a narrow plot. */
const MARGIN = { top: 40, right: 20 };

const EN = {
  aria: 'Ascend 950PR AICPU vs host CPU chart: pipeline time difference of sparse index selection and gather by configuration',
  title: 'Sparse index selection and gather: AICPU vs host CPU',
  subtitle:
    'Ascend 950PR · DSA planning, index selection and gather steps on the AICPUs or on the host CPU',
  /** The end of the caption, by the provenance the data file states. */
  provenanceTag: {
    measured: undefined,
    transcribed: undefined,
    digitized: 'digitized from the article’s figure',
  },
  /** A row on a phone: batch and capacity, without the word the figure adds. */
  shortConfiguration: (batch: number, capacity: string) => `B${batch} | ${capacity}`,
  xLabel: 'Pipeline time: host metadata − AICPU metadata (µs)',
  xLabelShort: 'Host − AICPU pipeline time (µs)',
  hostFaster: '← Host CPU faster',
  aicpuFaster: 'AICPU faster →',
  section: 'Sequence lengths',
  origins: { npu: 'Originate on NPU', host: 'Originate on host' },
  originTitles: { npu: 'Lengths originate on NPU', host: 'Lengths originate on host' },
  keyWhisker: 'Whisker: as drawn, interval not stated',
  difference: 'Host − AICPU',
  whisker: 'Whisker (as drawn)',
  whiskerRange: (low: string, high: string) => `${low} to ${high} µs`,
  whiskerFrom: (low: string) => `from ${low} µs; upper end hidden under the marker`,
  whiskerTo: (high: string) => `to ${high} µs; lower end hidden under the marker`,
  faster: 'Faster pipeline',
  fasterValues: { aicpu: 'AICPU', host: 'Host CPU', equal: 'Neither (equal)' },
  microseconds: (value: string) => `${value} µs`,
  pointName: (configuration: string, origin: string, value: string) =>
    `${configuration}, ${origin}: ${value}`,
  /** How the values were obtained, by the provenance the data file states. */
  provenance: {
    measured: () => undefined,
    transcribed: () => 'As printed in the published figure.',
    digitized: (precision: string) =>
      `Read from the marks of the published figure, not raw measurements: good to about ${precision} µs.`,
  },
  csvNote:
    'Ascend 950PR AICPU vs host CPU: pipeline time difference, host metadata minus AICPU metadata',
} as const;

// zh pending: the Chinese copy is written in one pass once the English is settled.
const STRINGS = { en: EN, zh: EN } as const;
const INSTRUCTIONS = {
  en: 'Hover or tap a marker for its values. Select a legend name to isolate a series, or × to hide it.',
  zh: '悬停或轻点标记查看数值。选择图例名称可单独显示该系列，选择 × 可隐藏该系列。',
} as const;

/** A signed difference with a true minus sign, to the hundredth the data file stores. */
const signed = (value: number) => `${value < 0 ? '−' : '+'}${Math.abs(value).toFixed(2)}`;
const tick = (value: number) => (value < 0 ? `−${Math.abs(value)}` : String(value));

/** The path of a whisker's cap at an x position, on a row whose centre is y = 0. */
const cap = (at: number) => `M${at},${-CAP}V${CAP}`;

/** The whisker of a point in words; an end the figure hides is said to be hidden. */
function whiskerText(
  t: (typeof STRINGS)[keyof typeof STRINGS],
  low: number | null,
  high: number | null,
): string | null {
  if (low === null && high === null) return null;
  if (high === null) return t.whiskerFrom(signed(low!));
  if (low === null) return t.whiskerTo(signed(high));
  return t.whiskerRange(signed(low), signed(high));
}

interface MarkStyle {
  color: (point: AicpuPoint) => string;
  /** A point in words, with the full configuration label, for a screen reader. */
  name: (point: AicpuPoint) => string;
  zero: number;
  cues: { start: string; end: string };
}

/**
 * The zero line, the two direction cues above the plot, and for every point its whisker (with a
 * cap at each end the figure shows) under its marker: a circle for lengths that originate on the
 * NPU, a square for lengths that originate on the host.
 */
function drawMarks(
  group: HuaweiBandGroup,
  x: HuaweiValueScale,
  y: HuaweiBandScale,
  width: number,
  height: number,
  points: AicpuPoint[],
  { color, name, zero, cues }: MarkStyle,
) {
  const centre = (point: AicpuPoint) =>
    (y(point.configuration) ?? 0) + y.bandwidth() * ROW_SHARE[point.origin];

  group
    .selectAll<SVGLineElement, number>('line.huawei-aicpu-zero')
    .data([zero])
    .join('line')
    .attr('class', 'huawei-aicpu-zero')
    .attr('data-reference', 'no_difference')
    .attr('stroke', 'var(--foreground)')
    .attr('stroke-width', 1.5)
    .attr('pointer-events', 'none')
    .attr('x1', (value) => x(value))
    .attr('x2', (value) => x(value))
    .attr('y1', 0)
    .attr('y2', height);

  const cue = group
    .selectAll<SVGTextElement, { key: string; text: string }>('text.huawei-aicpu-cue')
    .data([
      { key: 'host', text: cues.start },
      { key: 'aicpu', text: cues.end },
    ])
    .join('text')
    .attr('class', 'huawei-aicpu-cue')
    .attr('data-cue', (entry) => entry.key)
    .attr('fill', 'var(--muted-foreground)')
    .attr('font-size', px(CHART_TYPE.annotation))
    .attr('pointer-events', 'none')
    .attr('x', (entry) => (entry.key === 'host' ? 0 : width))
    .attr('text-anchor', (entry) => (entry.key === 'host' ? 'start' : 'end'))
    .text((entry) => entry.text);
  // Side by side above the two ends of the axis; one above the other where they would meet.
  const stacked =
    cue.nodes().reduce((sum, node) => sum + node.getComputedTextLength(), 0) + 16 > width;
  cue.attr('y', (entry) => (stacked && entry.key === 'host' ? -23 : -9));

  const marker = width < NARROW_PLOT ? NARROW_MARKER : MARKER;
  const rows = group
    .selectAll<SVGGElement, AicpuPoint>('g.huawei-aicpu-point')
    .data(points, (point) => `${point.origin}/${point.configuration}`)
    .join((enter) => {
      const row = enter.append('g').attr('class', 'huawei-aicpu-point');
      row.append('path').attr('class', 'huawei-aicpu-whisker').attr('fill', 'none');
      row.append('circle').attr('class', 'huawei-aicpu-marker');
      row.append('rect').attr('class', 'huawei-aicpu-marker');
      row.append('rect').attr('class', 'huawei-aicpu-hit').attr('fill', 'transparent');
      return row;
    })
    .attr('role', 'img')
    .attr('aria-label', name)
    .attr('data-origin', (point) => point.origin)
    .attr('data-configuration', (point) => point.configuration)
    .attr('data-value', (point) => point.value)
    .attr('transform', (point) => `translate(0,${centre(point)})`);

  // An end the figure hides is not drawn: the whisker stops at the marker, without a cap.
  rows
    .select('path.huawei-aicpu-whisker')
    .attr('stroke', color)
    .attr('stroke-width', 2)
    .attr('pointer-events', 'none')
    .attr('d', (point) => {
      const from = x(point.low ?? point.value);
      const to = x(point.high ?? point.value);
      return [
        `M${from},0H${to}`,
        ...(point.low === null ? [] : [cap(from)]),
        ...(point.high === null ? [] : [cap(to)]),
      ].join('');
    });
  rows
    .select('circle.huawei-aicpu-marker')
    .attr('display', (point) => (point.origin === 'npu' ? null : 'none'))
    .attr('cx', (point) => x(point.value))
    .attr('r', marker)
    .attr('fill', color)
    .attr('stroke', 'var(--card)')
    .attr('stroke-width', 1.5)
    .attr('pointer-events', 'none');
  rows
    .select('rect.huawei-aicpu-marker')
    .attr('display', (point) => (point.origin === 'host' ? null : 'none'))
    .attr('x', (point) => x(point.value) - marker)
    .attr('y', -marker)
    .attr('width', marker * 2)
    .attr('height', marker * 2)
    .attr('fill', color)
    .attr('stroke', 'var(--card)')
    .attr('stroke-width', 1.5)
    .attr('pointer-events', 'none');
  // The pointer target covers the whisker and the marker, a little past both.
  const reach = (point: AicpuPoint) => {
    const from = Math.min(x(point.low ?? point.value), x(point.value) - marker) - 6;
    const to = Math.max(x(point.high ?? point.value), x(point.value) + marker) + 6;
    return { from, to };
  };
  const half = Math.max(MARKER + 4, y.bandwidth() * 0.2);
  return rows
    .select<SVGRectElement>('rect.huawei-aicpu-hit')
    .attr('x', (point) => reach(point).from)
    .attr('y', -half)
    .attr('width', (point) => reach(point).to - reach(point).from)
    .attr('height', half * 2);
}

/** The legend swatch of a series: its marker, a circle or a square, in its colour. */
function MarkerSwatch({ origin, color }: { origin: AicpuOrigin; color: string }) {
  return (
    <svg width="24" height="12" viewBox="0 0 24 12" aria-hidden="true">
      {origin === 'npu' ? (
        <circle cx="12" cy="6" r="4.5" fill={color} />
      ) : (
        <rect x="7.5" y="1.5" width="9" height="9" fill={color} />
      )}
    </svg>
  );
}

/** What a whisker is, under the legend's entries. */
function WhiskerKey({ text }: { text: string }) {
  return (
    <div
      className="mt-2 space-y-1 text-3xs leading-tight text-muted-foreground"
      data-testid={`${ID}-key`}
    >
      <div className="flex items-center gap-2">
        <svg width="24" height="10" viewBox="0 0 24 10" className="shrink-0" aria-hidden="true">
          <path d="M2,5H22M2,1.5V8.5M22,1.5V8.5" stroke="currentColor" strokeWidth="1.5" />
        </svg>
        <span>{text}</span>
      </div>
    </div>
  );
}

export function AicpuOffloadContent() {
  const locale = useLocale();
  const t = STRINGS[locale];
  const theme = useTrainium3Theme();
  const model = useMemo(() => aicpuModel(AICPU_OFFLOAD_RESULT), []);

  const colors = useMemo<Record<AicpuOrigin, string>>(
    () => ({
      npu: trainium3SeriesColor(SLOT.npu, theme),
      host: trainium3SeriesColor(SLOT.host, theme),
    }),
    [theme],
  );

  const entries = useMemo<HuaweiBandEntry[]>(
    () =>
      AICPU_ORIGINS.map((origin) => ({
        key: origin,
        label: t.origins[origin],
        section: t.section,
        color: colors[origin],
        swatch: <MarkerSwatch origin={origin} color={colors[origin]} />,
      })),
    [colors, t],
  );

  // Every configuration keeps its row when a series is hidden.
  const view = useCallback(
    (shown: ReadonlySet<string>) => ({
      bands: model.configurations,
      data: model.points.filter((point) => shown.has(point.origin)),
    }),
    [model],
  );

  const draw = useCallback(
    (
      group: HuaweiBandGroup,
      scales: { x: HuaweiValueScale; y: HuaweiBandScale; width: number; height: number },
      data: AicpuPoint[],
    ) =>
      drawMarks(group, scales.x, scales.y, scales.width, scales.height, data, {
        color: (point) => colors[point.origin],
        name: (point) =>
          t.pointName(
            point.configuration,
            t.originTitles[point.origin],
            t.microseconds(signed(point.value)),
          ),
        zero: model.zero,
        cues: { start: t.hostFaster, end: t.aicpuFaster },
      }),
    [colors, model, t],
  );

  const shortLabels = useMemo(
    () =>
      new Map(
        model.points.map((point) => [
          point.configuration,
          t.shortConfiguration(trainium3Number(point.row, 'batch')!, String(point.row.capacity)),
        ]),
      ),
    [model, t],
  );
  const shortBandLabel = useCallback(
    (band: string) => shortLabels.get(band) ?? band,
    [shortLabels],
  );

  const ticks = useMemo(() => {
    const values: number[] = [];
    for (let value = model.domain[0]; value <= model.domain[1]; value += 5) values.push(value);
    return values;
  }, [model]);

  const precision = AICPU_OFFLOAD_PROVENANCE.precision[AICPU_METRIC];
  const provenanceNote = t.provenance[AICPU_OFFLOAD_PROVENANCE.kind](
    precision === undefined ? '' : precision.toFixed(2),
  );

  const provenanceTag: string | undefined = t.provenanceTag[AICPU_OFFLOAD_PROVENANCE.kind];
  const subtitle = provenanceTag ? `${t.subtitle} · ${provenanceTag}` : t.subtitle;

  const tooltip = (point: AicpuPoint) => {
    const whisker = whiskerText(t, point.low, point.high);
    return {
      title: point.configuration,
      subtitle: t.originTitles[point.origin],
      color: colors[point.origin],
      metrics: [
        { label: t.difference, value: t.microseconds(signed(point.value)) },
        ...(whisker === null ? [] : [{ label: t.whisker, value: whisker }]),
        {
          label: t.faster,
          value:
            point.value === model.zero
              ? t.fasterValues.equal
              : point.value > model.zero
                ? t.fasterValues.aicpu
                : t.fasterValues.host,
        },
      ],
      summary: provenanceNote,
    };
  };

  return (
    <div className="flex flex-col gap-4" role="group" aria-label={t.aria}>
      <UbenchxHub hardware="huawei" current={TEST} />

      <HuaweiBandChart<AicpuPoint>
        chartId={ID}
        test={TEST}
        entries={entries}
        view={view}
        x={{
          label: t.xLabel,
          shortLabel: t.xLabelShort,
          domain: model.domain,
          tickValues: ticks,
          minTickSpacing: 34,
          tickFormat: tick,
        }}
        shortBandLabel={shortBandLabel}
        draw={draw}
        tooltip={tooltip}
        legendKey={<WhiskerKey text={t.keyWhisker} />}
        instructions={INSTRUCTIONS[locale]}
        // The direction cues stand above the plot, so the hint stays under it.
        hint="below"
        bandHeight={56}
        bandPadding={0.1}
        margin={MARGIN}
        csv={() => ({
          ...aicpuCsvTable(AICPU_OFFLOAD_RESULT),
          notes: [
            t.csvNote,
            ...(provenanceNote ? [provenanceNote] : []),
            ...AICPU_OFFLOAD_RESULT.metadata.sources.map((source) => source.url),
          ],
        })}
        caption={
          <div className="md:pr-64">
            <Heading as="h2" level="card">
              {t.title}
              <HeadingQualifier>{subtitle}</HeadingQualifier>
            </Heading>
          </div>
        }
        footer={<Trn3Footer result={AICPU_OFFLOAD_RESULT} set="huawei" />}
      />
    </div>
  );
}
