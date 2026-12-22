'use client';

import { color, type ScaleBand, type ScaleContinuousNumeric } from 'd3';

import type { CustomLayerConfig } from '@/lib/d3-chart/D3Chart';
import { chartHoverCard } from '@/lib/d3-chart/tooltip-shell';
import { useLocale } from '@/lib/i18n/use-locale';
import type { RooflineSummary, RooflineSummaryBar } from '@/lib/operatorx/roofline-summary';
import { OpxChart } from '../charts/kit';
import { EmptyChart } from '../charts/empty';
import { hardwareLabel } from '../compare/hardware';
import type { ComparisonModel } from '../compare/model';

const STRINGS = {
  en: {
    title: 'Median (fill) and best (outline)',
    individual: 'Each accelerator uses its own compute-bound cases',
    noData: 'No compute-bound measurements for this precision',
    empty: 'No shared compute-bound cases. Try selecting fewer accelerators or another precision.',
    missing: 'A compute or bandwidth reference is unavailable for',
    median: 'Median',
    best: 'Best',
    absolute: 'Achieved throughput (TFLOPS)',
    normalized: 'Share of peak compute (%)',
  },
  zh: {
    title: '中位数（填充）与最佳值（轮廓）',
    individual: '各加速器使用各自的计算受限用例',
    noData: '此精度没有计算受限的实测用例',
    empty: '没有共同的计算受限用例。请减少所选加速器，或切换精度。',
    missing: '以下硬件缺少计算峰值或带宽参考值',
    median: '中位数',
    best: '最佳值',
    absolute: '实测吞吐量（TFLOPS）',
    normalized: '计算峰值占比（%）',
  },
};

const linear = (v: number) =>
  v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4;

function foreground(fill: string): string {
  const rgb = color(fill)?.rgb();
  let channels: number[];
  if (rgb) channels = [rgb.r, rgb.g, rgb.b];
  else {
    // The shared palette uses OKLCH, which d3-color cannot parse.
    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    const context = canvas.getContext('2d');
    if (!context) return '#ffffff';
    context.fillStyle = fill;
    context.fillRect(0, 0, 1, 1);
    channels = [...context.getImageData(0, 0, 1, 1).data];
  }
  const luminance =
    0.2126 * linear(channels[0]) + 0.7152 * linear(channels[1]) + 0.0722 * linear(channels[2]);
  return luminance > 0.179 ? '#111827' : '#ffffff';
}

export function RooflineBars({
  model,
  summary,
}: {
  model: ComparisonModel;
  summary: RooflineSummary;
}) {
  const locale = useLocale();
  const strings = STRINGS[locale];
  const format = (value: number) =>
    summary.normalized
      ? `${(value * 100).toFixed(1)}%`
      : value.toLocaleString('en-US', { maximumFractionDigits: value < 10 ? 1 : 0 });
  const labelWidth = (value: number) => format(value).length * 7;

  const layer: CustomLayerConfig = {
    type: 'custom',
    key: 'median-best',
    render: (group, ctx) => {
      const x = ctx.xScale as ScaleContinuousNumeric<number, number>;
      const y = ctx.yScale as ScaleBand<string>;
      const rows = group
        .selectAll<SVGGElement, RooflineSummaryBar>('.summary-row')
        .data(summary.bars, (d) => d.hardware)
        .join((enter) => {
          const row = enter.append('g').attr('class', 'summary-row');
          row
            .append('rect')
            .attr('class', 'summary-best')
            .attr('fill', 'none')
            .attr('stroke-width', 2);
          row.append('rect').attr('class', 'summary-median');
          row
            .append('text')
            .attr('class', 'summary-median-label text-xs')
            .attr('dy', '0.35em')
            .style('pointer-events', 'none');
          row
            .append('text')
            .attr('class', 'summary-best-label text-xs')
            .attr('dy', '0.35em')
            .style('fill', 'var(--muted-foreground)')
            .style('pointer-events', 'none');
          row
            .append('rect')
            .attr('class', 'summary-hit')
            .attr('fill', 'transparent')
            .attr('cursor', 'pointer');
          return row;
        })
        .attr('transform', (d) => `translate(0,${y(d.hardware) ?? 0})`);
      rows
        .select('.summary-best')
        .attr('x', x(0))
        .attr('y', 0)
        .attr('width', (d) => Math.max(0, x(d.best) - x(0)))
        .attr('height', y.bandwidth())
        .attr('stroke', (d) => model.colors[d.hardware]);
      rows
        .select('.summary-median')
        .attr('x', x(0))
        .attr('y', 0)
        .attr('width', (d) => Math.max(0, x(d.median) - x(0)))
        .attr('height', y.bandwidth())
        .attr('fill', (d) => model.colors[d.hardware]);
      const fits = (d: RooflineSummaryBar) => x(d.median) - x(0) > labelWidth(d.median) + 12;
      // A median label that does not fit inside its bar sits just after it on the same row,
      // so tight rows never stack it onto the next bar; the best label moves past it.
      const medianEnd = (d: RooflineSummaryBar) =>
        fits(d) ? x(d.median) : x(d.median) + 4 + labelWidth(d.median);
      rows
        .select<SVGTextElement>('.summary-median-label')
        .attr('x', (d) => (fits(d) ? x(d.median) - 6 : x(d.median) + 4))
        .attr('y', y.bandwidth() / 2)
        .attr('text-anchor', (d) => (fits(d) ? 'end' : 'start'))
        .style('fill', function (d) {
          const bar = this.parentElement?.querySelector('.summary-median');
          return fits(d)
            ? foreground(bar ? getComputedStyle(bar).fill : model.colors[d.hardware])
            : 'var(--foreground)';
        })
        .text((d) => format(d.median));
      rows
        .select('.summary-best-label')
        .attr('x', (d) => Math.max(x(d.best), medianEnd(d)) + 7)
        .attr('y', y.bandwidth() / 2)
        .text((d) => format(d.best));
      return rows
        .select<SVGRectElement>('.summary-hit')
        .attr('x', x(0))
        .attr('y', 0)
        .attr('width', (d) => Math.max(1, x(d.best) - x(0)))
        .attr('height', y.bandwidth());
    },
  };
  return (
    <section
      // Hardware names share a row with the 12px median and best labels.
      className="min-w-0 space-y-2 [&_.y-axis_.tick_text]:text-xs!"
      data-testid="operatorx-roofline-summary"
    >
      <p className="text-xs text-muted-foreground">
        <span className="font-medium text-foreground">{strings.title}</span>
        {!summary.sharedOnly && ` · ${strings.individual}`}
      </p>
      {summary.bars.length === 0 ? (
        <EmptyChart>
          {summary.missingReferences.length > 0
            ? `${strings.missing}: ${summary.missingReferences.map(hardwareLabel).join(', ')}`
            : summary.sharedOnly
              ? strings.empty
              : strings.noData}
        </EmptyChart>
      ) : (
        <OpxChart<RooflineSummaryBar>
          chartId="operatorx-roofline-summary"
          data={summary.bars}
          csv={{
            headers: [
              'workload',
              'hardware',
              'precision',
              'shared_only',
              'cases',
              'median_tflops',
              'best_tflops',
              'best_shape',
              ...(summary.normalized ? ['median_peak_fraction', 'best_peak_fraction'] : []),
            ],
            row: (b) => [
              model.view.workload,
              b.hardware,
              summary.precision,
              summary.sharedOnly,
              b.n,
              b.medianTflops,
              b.bestTflops,
              model.view.cases[b.bestCaseIndex].shape,
              ...(summary.normalized ? [b.median, b.best] : []),
            ],
          }}
          inspect={{ model, caseOf: (d) => d.bestCaseIndex }}
          height={Math.max(120, summary.bars.length * 30 + 52)}
          clipContent={false}
          margin={{ top: 4, right: 64, bottom: 48, left: 140 }}
          xScale={{
            type: 'linear',
            domain: [0, Math.max(...summary.bars.map((b) => b.best)) * 1.04],
            nice: true,
          }}
          yScale={{
            type: 'band',
            domain: summary.bars.map((b) => b.hardware).toReversed(),
            padding: 0.35,
          }}
          xAxis={{
            label: summary.normalized ? strings.normalized : strings.absolute,
            tickCount: 4,
            tickFormat: (v) =>
              summary.normalized
                ? `${Math.round(Number(v) * 100)}%`
                : Number(v).toLocaleString('en-US', { maximumFractionDigits: 1 }),
          }}
          yAxis={{
            tickFormat: (v) =>
              `${hardwareLabel(String(v))} (n=${summary.bars.find((b) => b.hardware === v)?.n ?? 0})`,
            grid: false,
          }}
          layers={[layer]}
          tooltip={{
            attachToLayer: 0,
            rulerType: 'none',
            content: (d) =>
              chartHoverCard({
                title: hardwareLabel(d.hardware),
                color: model.colors[d.hardware],
                metrics: [
                  { value: format(d.median), label: strings.median },
                  { value: format(d.best), label: strings.best },
                ],
              }),
          }}
        />
      )}
    </section>
  );
}
