'use client';

import { useMemo } from 'react';
import type { DataTableColumn } from '@/components/ui/data-table';
import { getPrecisionLabel, type Precision } from '@/lib/catalog/data-mappings';
import { overlayRunColor } from '@/lib/charts/overlay-run-style';
import { useLocale } from '@/lib/i18n/use-locale';
import type { EngineTableRow } from './engine-rows';
import { engineLabel } from './engines';
import { compareLower, cost, figures, kilojoules } from './format';
import { hardwareLabel } from './hardware';
import type { ResultCell } from './results';
import type { CostBasis } from './results-chart';
import { STRINGS as CHART_STRINGS, namedPrecision } from './VideoResultsChart';
import VideoRowList, { chipColumn } from './VideoRowList';

const STRINGS = {
  en: {
    ...CHART_STRINGS.en,
    difference: 'Difference',
    drawn: 'Chart draws (Best)',
    faster: (by: string) => `${by} faster`,
    sameMedian: 'Same median',
    only: (engine: string) => `${engine} only`,
    comma: ', ',
    costs: {
      better: (percent: string) => `${percent}% cheaper`,
      worse: (percent: string) => `${percent}% pricier`,
      same: () => 'same cost',
    },
    noneAt: (gpus: string) => `no result at ${gpus}`,
    nonePrecision: (precision: string) => `no ${precision} result`,
    behind: { slower: 'slower here', missing: 'no result here' },
    bestNote:
      'Best draws one engine per chip, the one whose whole line has the largest Pareto frontier area, so it is not the faster engine at every GPU count.',
  },
  zh: {
    ...CHART_STRINGS.zh,
    difference: '差异',
    drawn: '图表所绘（最优）',
    faster: (by: string) => `快 ${by}`,
    sameMedian: '中位耗时相同',
    only: (engine: string) => `仅 ${engine}`,
    comma: '，',
    costs: {
      better: (percent: string) => `成本低 ${percent}%`,
      worse: (percent: string) => `成本高 ${percent}%`,
      same: () => '成本相同',
    },
    noneAt: (gpus: string) => `${gpus} 无结果`,
    nonePrecision: (precision: string) => `无 ${precision} 结果`,
    behind: { slower: '此处较慢', missing: '此处无结果' },
    bestNote:
      '「最优」为每款芯片只画一个引擎，即整条线 Pareto 前沿面积最大的那个，因此它并非在每个 GPU 数上都更快。',
  },
};

type Row = EngineTableRow;

/** "9%" sooner by the ratio of the two medians, never "0%"; from twice as fast, the ratio itself ("2.31×"). */
const sooner = (speedup: number): string =>
  speedup >= 2 ? `${speedup.toFixed(2)}×` : `${Math.round((speedup - 1) * 100) || '<1'}%`;

/**
 * Both serving engines of each chip and GPU count side by side, which the chart never
 * draws: it keeps one engine per chip, named here beside the rows where that engine is
 * not the faster one.
 */
export default function VideoEnginesTable({
  engines,
  rows,
  basis,
  colorFor,
}: {
  engines: readonly string[];
  rows: Row[];
  basis: CostBasis;
  colorFor: (hardwareKey: string) => string;
}) {
  const locale = useLocale();
  const s = STRINGS[locale];
  const columns = useMemo<DataTableColumn<Row>[]>(() => {
    const precisions = [...new Set(rows.map((row) => row.precision))];
    const chip = (row: Row) =>
      [
        [hardwareLabel(row.hardwareKey), namedPrecision(row.precision, precisions)]
          .filter(Boolean)
          .join(' '),
        row.overlay ? s.unofficialPill : null,
      ]
        .filter(Boolean)
        .join(' · ');
    const perVideo = (cell: ResultCell | undefined) => cell?.cost[basis]?.perVideo;
    const difference = (row: Row) => {
      const [lead] = row.cells.keys();
      if (row.speedup === null)
        return <span className="text-muted-foreground">{s.only(engineLabel(lead))}</span>;
      const costs = compareLower(row.relativeCost, 1);
      const price =
        costs &&
        (costs.direction === 'same' ? s.costs.same() : s.costs[costs.direction](costs.percent));
      return (
        <>
          {row.faster === null ? (
            s.sameMedian
          ) : (
            <>
              <span className="font-medium">{engineLabel(row.faster)}</span>{' '}
              {s.faster(sooner(row.speedup))}
            </>
          )}
          {/* A tie names no engine, so the cost says whose it is. */}
          {price &&
            `${s.comma}${row.faster === null && costs.direction !== 'same' ? `${engineLabel(lead)} ` : ''}${price}`}
        </>
      );
    };
    return [
      chipColumn(
        s.chip,
        chip,
        (row) => (row.overlay ? overlayRunColor(0) : colorFor(row.hardwareKey)),
        (row) => (
          <>
            {s.gpus(row.gpus)}
            <span className="block">{difference(row)}</span>
          </>
        ),
      ),
      {
        header: s.gpusShort,
        cell: (row) => s.gpus(row.gpus),
        sortValue: (row) => row.gpus,
        className: 'whitespace-nowrap max-md:hidden',
      },
      ...engines.map((engine): DataTableColumn<Row> => ({
        header: engineLabel(engine),
        cell: (row) => {
          const cell = row.cells.get(engine);
          if (!cell)
            return (
              <span className="whitespace-nowrap text-muted-foreground">
                {row.measured.has(engine)
                  ? s.noneAt(s.gpus(row.gpus))
                  : s.nonePrecision(getPrecisionLabel(row.precision as Precision))}
              </span>
            );
          const { point } = cell;
          return (
            <div className="whitespace-nowrap tabular-nums">
              <span className={row.faster === engine ? 'font-semibold' : undefined}>
                {figures(point.p50!)} s
              </span>
              {' · '}
              {cost(perVideo(cell)) ?? '—'}
              <span className="block text-xs text-muted-foreground">
                {kilojoules(cell.joulesPerClip) ?? '—'}
                {' · '}
                <span className="font-mono">{point.runtime.slice(0, 7)}</span>
              </span>
            </div>
          );
        },
        sortValue: (row) => row.cells.get(engine)?.point.p50 ?? '',
      })),
      {
        header: s.difference,
        cell: difference,
        sortValue: (row) => row.speedup ?? '',
        className: 'whitespace-nowrap max-md:hidden',
      },
      {
        header: s.drawn,
        cell: (row) =>
          row.drawn === null ? (
            '—'
          ) : (
            // Quiet unless this row disagrees with the engine the chart draws for its chip.
            <span
              className={`whitespace-nowrap ${row.behind ? 'font-medium' : 'text-muted-foreground'}`}
            >
              {engineLabel(row.drawn)}
              {row.behind && ` · ${s.behind[row.behind]}`}
            </span>
          ),
        sortValue: (row) => (row.behind ? 0 : 1),
      },
    ];
  }, [engines, rows, basis, colorFor, s]);

  return (
    <>
      <VideoRowList
        data={rows}
        columns={columns}
        testId="video-results-engines"
        analyticsPrefix="video_results_engines"
      />
      {rows.some((row) => row.behind) && (
        <p className="mt-3 text-xs text-muted-foreground" data-testid="video-results-engines-note">
          {s.bestNote}
        </p>
      )}
    </>
  );
}
