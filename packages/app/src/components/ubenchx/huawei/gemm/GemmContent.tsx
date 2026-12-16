'use client';

import { useCallback, useMemo } from 'react';

import { Heading, HeadingQualifier } from '@/components/ui/heading';
import { useChartChoice } from '@/hooks/useChartChoice';
import { track } from '@/lib/analytics/analytics';
import { generateVendorColors } from '@/lib/charts/dynamic-colors';
import { contrastColors } from '@/lib/d3-chart/contrast-colors';
import { useLocale } from '@/lib/i18n/use-locale';

import { UbenchxHub } from '../../UbenchxHub';
import { trainium3Number } from '../../trainium3/dataset';
import { Trn3Footer } from '../../trainium3/Trn3Footer';
import { useTrainium3Theme } from '../../trainium3/use-trainium3-theme';
import { useHighContrastColors } from '../../use-high-contrast-colors';
import { Trn3Select } from '../../trainium3/Trn3Select';
import {
  HuaweiBandChart,
  type HuaweiBandEntry,
  type HuaweiBandGroup,
  type HuaweiBandScale,
  type HuaweiValueScale,
} from '../HuaweiBandChart';
import { GEMM_PROVENANCE, GEMM_RESULT } from './result';
import {
  GEMM_METRICS,
  GEMM_VENDORS,
  gemmBars,
  gemmCsvTable,
  type GemmBar,
  type GemmMetric,
  type GemmVendor,
} from './view-model';

const TEST = 'gemm';
const ID = 'huawei-gemm';

/** The set's own accelerator is drawn at full strength; the others recede. */
const SUBJECT_VENDOR: GemmVendor = 'huawei';
const RECEDING_FILL_OPACITY = 0.6;
/** The stroke of the outline that runs from the median to the best value. */
const OUTLINE = 2;
/**
 * The value labels of a bar: their size, and the room a median keeps from both ends of its fill.
 * A plot narrower than `NARROW_PLOT` (a phone) takes the smaller set.
 */
const NARROW_PLOT = 300;
const LABELS = {
  wide: { size: 12, inset: 8, gap: 7 },
  narrow: { size: 11, inset: 5, gap: 5 },
} as const;

const EN = {
  aria: 'Ascend 950PR GEMM chart: median and best BF16 GEMM of eight accelerators',
  metric: 'Metric',
  metricTooltip:
    'FLOP utilization is the achieved GEMM throughput as a percentage of the accelerator’s dense BF16 peak. Throughput is the achieved TFLOPS. Both are given for the median and the best of the measured shapes.',
  metrics: {
    flop_utilization_pct: 'FLOP Utilization (%)',
    tflops: 'Throughput (TFLOPS)',
  },
  titles: {
    flop_utilization_pct: 'BF16 GEMM FLOP utilization across eight accelerators',
    tflops: 'BF16 GEMM throughput across eight accelerators',
  },
  subtitle: 'Stock torch.matmul · 1,055 BF16 GEMM shapes from open-source models',
  xLabels: {
    flop_utilization_pct: 'FLOP utilization (% of dense BF16 peak)',
    tflops: 'Achieved throughput (TFLOPS)',
  },
  vendors: { huawei: 'Huawei', nvidia: 'NVIDIA', amd: 'AMD' },
  keyMedian: 'Fill: median',
  keyBest: 'Outline: best',
  medianUtilization: 'Median FLOP utilization',
  bestUtilization: 'Best FLOP utilization',
  medianThroughput: 'Median throughput',
  bestThroughput: 'Best throughput',
  tflops: (value: string) => `${value} TFLOPS`,
  barName: (accelerator: string, median: string, best: string) =>
    `${accelerator}: median ${median}, best ${best}`,
  /** How the values were obtained, by the provenance the data file states. */
  provenance: {
    measured: undefined,
    transcribed: 'As printed on the bars of the published figures.',
    digitized: 'Read from the marks of the published figures, not raw measurements.',
  },
  csvNote: 'Ascend 950PR GEMM: median and best BF16 GEMM of eight accelerators',
} as const;

// zh pending: the Chinese copy is written in one pass once the English is settled.
const STRINGS = { en: EN, zh: EN } as const;
const INSTRUCTIONS = {
  en: 'Hover or tap a bar for its values. Select a legend name to isolate an accelerator, or × to hide it.',
  zh: '悬停或轻点条形查看数值。选择图例名称可单独显示该加速器，选择 × 可隐藏该加速器。',
} as const;
const HIGH_CONTRAST = { en: 'High Contrast', zh: '高对比度' } as const;
const ACCELERATORS = gemmBars(GEMM_RESULT, 'flop_utilization_pct').map((bar) => bar.accelerator);

const percent = (value: number) => `${value.toFixed(1)}%`;
const whole = (value: number) => value.toLocaleString('en-US', { maximumFractionDigits: 0 });

const FORMAT: Record<GemmMetric, (value: number) => string> = {
  flop_utilization_pct: percent,
  tflops: whole,
};

/** The fixed value axis of each metric, so hiding an accelerator does not move the others. */
const AXIS: Record<GemmMetric, { domain: [number, number]; ticks: number[] }> = {
  flop_utilization_pct: { domain: [0, 100], ticks: [0, 25, 50, 75, 100] },
  tflops: { domain: [0, 2000], ticks: [0, 500, 1000, 1500, 2000] },
};

interface BarStyle {
  color: (bar: GemmBar) => string;
  /** A bar in words, for a screen reader. */
  name: (bar: GemmBar) => string;
  format: (value: number) => string;
}

const isSubject = (bar: GemmBar) => bar.vendor === SUBJECT_VENDOR;
const fillOpacity = (bar: GemmBar) => (isSubject(bar) ? 1 : RECEDING_FILL_OPACITY);

/**
 * A row per accelerator: the outline runs to the best value and the fill to the median, with the
 * median printed inside the fill and the best after the outline, as the article draws them. A
 * median that does not fit inside its fill is not printed: the hover card and the CSV have it.
 */
function drawBars(
  group: HuaweiBandGroup,
  x: HuaweiValueScale,
  y: HuaweiBandScale,
  width: number,
  bars: GemmBar[],
  { color, name, format }: BarStyle,
) {
  const height = y.bandwidth();
  const start = x(0);
  const labels = width < NARROW_PLOT ? LABELS.narrow : LABELS.wide;

  const rows = group
    .selectAll<SVGGElement, GemmBar>('g.huawei-gemm-row')
    .data(bars, (bar) => bar.accelerator)
    .join((enter) => {
      const row = enter.append('g').attr('class', 'huawei-gemm-row');
      row.append('rect').attr('class', 'huawei-gemm-median');
      row
        .append('path')
        .attr('class', 'huawei-gemm-best')
        .attr('fill', 'none')
        .attr('stroke-width', OUTLINE);
      for (const label of ['huawei-gemm-median-label', 'huawei-gemm-best-label'])
        row
          .append('text')
          .attr('class', label)
          .attr('dy', '0.35em')
          .style('font-variant-numeric', 'tabular-nums')
          .style('pointer-events', 'none');
      row.append('rect').attr('class', 'huawei-gemm-hit').attr('fill', 'transparent');
      return row;
    })
    .attr('role', 'img')
    .attr('aria-label', name)
    .attr('data-accelerator', (bar) => bar.accelerator)
    .attr('data-median', (bar) => bar.median)
    .attr('data-best', (bar) => bar.best)
    .attr('transform', (bar) => `translate(0,${y(bar.accelerator) ?? 0})`);
  rows
    .select('rect.huawei-gemm-median')
    .attr('x', start)
    .attr('y', 0)
    .attr('width', (bar) => Math.max(0, x(bar.median) - start))
    .attr('height', height)
    .attr('fill', color)
    .attr('fill-opacity', fillOpacity);
  // The outline continues the fill from the median to the best value: three sides, drawn inside
  // the bar's box in the fill's own strength, so the best value is its outer edge.
  rows
    .select('path.huawei-gemm-best')
    .attr('stroke', color)
    .attr('stroke-opacity', fillOpacity)
    .attr('d', (bar) => {
      const from = x(bar.median);
      const to = Math.max(from, x(bar.best) - OUTLINE / 2);
      return `M${from},${OUTLINE / 2}H${to}V${height - OUTLINE / 2}H${from}`;
    });
  rows
    .select<SVGTextElement>('text.huawei-gemm-median-label')
    .attr('font-size', labels.size)
    .attr('x', (bar) => x(bar.median) - labels.inset)
    .attr('y', height / 2)
    .attr('text-anchor', 'end')
    .attr('font-weight', (bar) => (isSubject(bar) ? 700 : 500))
    .style('fill', (bar) => contrastColors(color(bar), fillOpacity(bar)))
    .text((bar) => format(bar.median))
    // Measured as drawn, so the label keeps its inset from both ends of the fill or is left out.
    // A hidden text has no length, so it is shown while it is measured.
    .attr('display', null)
    .attr('display', function (bar) {
      const room = x(bar.median) - start - 2 * labels.inset;
      return this.getComputedTextLength() <= room ? null : 'none';
    });
  rows
    .select<SVGTextElement>('text.huawei-gemm-best-label')
    .attr('font-size', labels.size)
    .attr('x', (bar) => x(bar.best) + labels.gap)
    .attr('y', height / 2)
    .attr('font-weight', (bar) => (isSubject(bar) ? 700 : 400))
    .style('fill', (bar) => (isSubject(bar) ? 'var(--foreground)' : 'var(--muted-foreground)'))
    .text((bar) => format(bar.best));
  return rows
    .select<SVGRectElement>('rect.huawei-gemm-hit')
    .attr('x', start)
    .attr('y', 0)
    .attr('width', (bar) => Math.max(1, x(bar.best) - start))
    .attr('height', height);
}

/** What the fill and the outline of a bar mean, under the legend's entries. */
function BarKey({ median, best }: { median: string; best: string }) {
  return (
    <div
      className="mt-2 space-y-1 text-3xs leading-tight text-muted-foreground"
      data-testid={`${ID}-key`}
    >
      <div className="flex items-center gap-2">
        <svg width="24" height="10" viewBox="0 0 24 10" className="shrink-0" aria-hidden="true">
          <rect x="1" y="1" width="22" height="8" fill="currentColor" />
        </svg>
        <span>{median}</span>
      </div>
      <div className="flex items-center gap-2">
        <svg width="24" height="10" viewBox="0 0 24 10" className="shrink-0" aria-hidden="true">
          <rect
            x="1.75"
            y="1.75"
            width="20.5"
            height="6.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
          />
        </svg>
        <span>{best}</span>
      </div>
    </div>
  );
}

export function GemmContent() {
  const locale = useLocale();
  const t = STRINGS[locale];
  const theme = useTrainium3Theme();
  const [metric, setMetric] = useChartChoice('u_metric', GEMM_METRICS);
  const [highContrast, setHighContrast] = useChartChoice('u_hc', ['0', '1']);

  const bars = useMemo(() => gemmBars(GEMM_RESULT, metric), [metric]);
  const vendorColors = useMemo(() => generateVendorColors(ACCELERATORS, theme), [theme]);
  const colors = useHighContrastColors(highContrast === '1', ACCELERATORS, theme) ?? vendorColors;

  // The legend keeps one order whatever the metric: by vendor, then as the data file lists them.
  const entries = useMemo<HuaweiBandEntry[]>(() => {
    const listed = gemmBars(GEMM_RESULT, 'flop_utilization_pct');
    return GEMM_VENDORS.flatMap((vendor) =>
      listed
        .filter((bar) => bar.vendor === vendor)
        .map((bar) => ({
          key: bar.accelerator,
          label: bar.label,
          section: t.vendors[vendor],
          color: colors[bar.accelerator],
        })),
    );
  }, [colors, t]);

  const view = useCallback(
    (shown: ReadonlySet<string>) => {
      const data = bars.filter((bar) => shown.has(bar.accelerator));
      return { bands: data.map((bar) => bar.accelerator), data };
    },
    [bars],
  );
  const labels = useMemo(() => new Map(bars.map((bar) => [bar.accelerator, bar.label])), [bars]);
  const bandLabel = useCallback((band: string) => labels.get(band) ?? band, [labels]);

  const draw = useCallback(
    (
      group: HuaweiBandGroup,
      scales: { x: HuaweiValueScale; y: HuaweiBandScale; width: number },
      data: GemmBar[],
    ) =>
      drawBars(group, scales.x, scales.y, scales.width, data, {
        color: (bar) => colors[bar.accelerator],
        name: (bar) => t.barName(bar.label, FORMAT[metric](bar.median), FORMAT[metric](bar.best)),
        format: FORMAT[metric],
      }),
    [colors, metric, t],
  );

  const provenanceNote: string | undefined = t.provenance[GEMM_PROVENANCE.kind];
  const tooltip = (bar: GemmBar) => {
    const number = (column: string) => trainium3Number(bar.row, column)!;
    return {
      title: bar.label,
      color: colors[bar.accelerator],
      metrics: [
        { label: t.medianUtilization, value: percent(number('median_flop_utilization_pct')) },
        { label: t.bestUtilization, value: percent(number('best_flop_utilization_pct')) },
        { label: t.medianThroughput, value: t.tflops(whole(number('median_tflops'))) },
        { label: t.bestThroughput, value: t.tflops(whole(number('best_tflops'))) },
      ],
      summary: provenanceNote,
    };
  };

  return (
    <div className="flex flex-col gap-4" role="group" aria-label={t.aria}>
      <UbenchxHub
        hardware="huawei"
        current={TEST}
        chartControls={
          <Trn3Select
            id={`${ID}-metric`}
            label={t.metric}
            tooltip={t.metricTooltip}
            value={metric}
            options={GEMM_METRICS.map((value) => ({ value, label: t.metrics[value] }))}
            onChange={setMetric}
            test={TEST}
            control="metric"
          />
        }
      />

      <HuaweiBandChart<GemmBar>
        chartId={ID}
        test={TEST}
        entries={entries}
        view={view}
        bandLabel={bandLabel}
        x={{
          label: t.xLabels[metric],
          domain: AXIS[metric].domain,
          tickValues: AXIS[metric].ticks,
          minTickSpacing: 44,
          tickFormat: (value) => (metric === 'flop_utilization_pct' ? `${value}%` : whole(value)),
        }}
        draw={draw}
        tooltip={tooltip}
        legendKey={<BarKey median={t.keyMedian} best={t.keyBest} />}
        legendSwitches={[
          {
            id: `${ID}-high-contrast`,
            label: HIGH_CONTRAST[locale],
            checked: highContrast === '1',
            onCheckedChange: (checked) => {
              setHighContrast(checked ? '1' : '0');
              track('ubenchx_high_contrast_toggled', { test: TEST, enabled: checked });
            },
          },
        ]}
        instructions={INSTRUCTIONS[locale]}
        // Tall enough for the legend's eight names, its switch and its key beside the plot.
        bandHeight={48}
        csv={() => ({
          ...gemmCsvTable(GEMM_RESULT),
          notes: [
            t.csvNote,
            ...(provenanceNote ? [provenanceNote] : []),
            ...GEMM_RESULT.metadata.sources.map((source) => source.url),
          ],
        })}
        caption={
          <div className="md:pr-64">
            <Heading as="h2" level="card">
              {t.titles[metric]}
              <HeadingQualifier>{t.subtitle}</HeadingQualifier>
            </Heading>
          </div>
        }
        footer={<Trn3Footer result={GEMM_RESULT} set="huawei" />}
      />
    </div>
  );
}
