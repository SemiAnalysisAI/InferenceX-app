'use client';

import { ChevronRight } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { track } from '@/lib/analytics/analytics';
import { getPrecisionLabel, type Precision } from '@/lib/catalog/data-mappings';
import { useLocale } from '@/lib/i18n/use-locale';
import { cn } from '@/lib/shared/utils';
import { engineLabel } from './engines';
import { fitMatrix, fitRow, fitRuns, type FitCell } from './fit-matrix';
import { figures } from './format';
import { hardwareLabel } from './hardware';
import type { VideoPoint } from './metrics';
import { modelLabel } from './models';
import { enginePeakMemoryMb } from './peak-memory';
import { readPointArtifact } from './point-artifact';
import { publishedCell } from './use-published-cell';

const STRINGS = {
  en: {
    title: 'Does It Fit? Peak Memory by Card',
    corner: 'Model · precision',
    memoryUnknown: 'memory not listed',
    gpus: (count: number) => `${count} GPU`,
    measured: 'Measured',
    ran: 'Ran',
    noPeak: 'peak not recorded',
    peak: (gb: string) => `peak ${gb}`,
    split: (shards: number) => `Ran only with weights split across ${shards} GPUs`,
    wouldFit: 'Not run · predicted to fit',
    wouldNotFit: 'Not run · predicted not to fit',
    needs: (gb: string, card: string, layout: string) =>
      `needs about ${gb}, as measured on ${card} (${layout})`,
    notRun: 'Not run',
    nothing: 'nothing to predict from',
    help: "A measured peak is the highest memory one engine process reported, as GB and as a share of one card's memory, from the card's run on the fewest GPUs; where two engines ran, the lower peak. It is in the engine's own MB (whether MB or MiB is unverified). A prediction is not a result: it compares a card's memory with the lowest peak another card measured for the same model and precision, and assumes no offload and no further quantization.",
    loading: 'Reading peak memory from the published runs…',
    error: 'Could not read peak memory',
    retry: 'Retry',
  },
  zh: {
    title: '显存够用吗？各型号 GPU 上的峰值显存',
    corner: '模型 · 精度',
    memoryUnknown: '显存容量未收录',
    gpus: (count: number) => `${count} 张 GPU`,
    measured: '实测',
    ran: '已运行',
    noPeak: '未记录峰值',
    peak: (gb: string) => `峰值 ${gb}`,
    split: (shards: number) => `仅在权重拆分到 ${shards} 张 GPU 时运行过`,
    wouldFit: '未运行 · 预计显存足够',
    wouldNotFit: '未运行 · 预计显存不足',
    needs: (gb: string, card: string, layout: string) =>
      `约需 ${gb}，依据 ${card}（${layout}）上的实测峰值`,
    notRun: '未运行',
    nothing: '缺少推算依据',
    help: '实测峰值是引擎单个进程上报的最高显存，以 GB 和占单张 GPU 显存容量的比例显示；每个型号取使用 GPU 数量最少的那次运行，两个引擎都运行过时取较低的峰值。单位沿用引擎上报的 MB（尚未核实是 MB 还是 MiB）。“预计”不是测试结果：它把该型号单张 GPU 的显存容量，与其他型号在同一模型、同一精度下实测到的最低峰值相比较，并假设不使用 offload，也不做进一步量化。',
    loading: '正在从已发布的运行中读取峰值显存…',
    error: '无法读取峰值显存',
    retry: '重试',
  },
};
type Strings = (typeof STRINGS)['en'];

/** Measured cells are solid; a prediction is dashed and never filled. */
const CELL: Record<FitCell['state'], string> = {
  measured: 'border-border bg-muted/30',
  split: 'border-warning/50 bg-warning/5',
  wouldFit: 'border-dashed border-border',
  wouldNotFit: 'border-dashed border-destructive/60',
  unknown: 'border-dashed border-border/40 text-muted-foreground',
};

/** A cell's headline and the line under it that says where the headline comes from. */
function describe(cell: FitCell, s: Strings): [string, string] {
  const layout = (point: VideoPoint) =>
    [
      point.participating === null ? null : s.gpus(point.participating),
      point.results?.engine ? engineLabel(point.results.engine) : null,
    ]
      .filter(Boolean)
      .join(' · ');
  if (cell.state === 'unknown') return [s.notRun, s.nothing];
  if (cell.state !== 'measured' && cell.state !== 'split')
    return [
      s[cell.state],
      s.needs(
        `${figures(cell.needsGb)} GB`,
        hardwareLabel(cell.from.hardwareKey ?? ''),
        layout(cell.from),
      ),
    ];
  const { point, peakGb } = cell;
  const gb = peakGb === null ? null : `${figures(peakGb)} GB`;
  if (cell.state === 'split')
    return [
      s.split(cell.shards),
      [
        s.measured,
        `TP${cell.shards}`,
        gb === null ? s.noPeak : s.peak(gb),
        gb !== null && point.results?.engine ? engineLabel(point.results.engine) : null,
      ]
        .filter(Boolean)
        .join(' · '),
    ];
  return gb === null
    ? [s.ran, `${s.measured} · ${s.noPeak}`]
    : [
        cell.share === null ? gb : `${gb} · ${Math.round(cell.share * 100)}%`,
        `${s.measured} · ${layout(point)}`,
      ];
}

/** Engine-reported peaks by point id, read from each run's stored artifact once `enabled`. */
function useFitPeaks(runs: readonly VideoPoint[], enabled: boolean) {
  const [peaks, setPeaks] = useState<ReadonlyMap<string, number | null>>(new Map());
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const missing = runs.filter((run) => !peaks.has(run.id));
    if (!enabled || failed || missing.length === 0) return;
    const controller = new AbortController();
    Promise.all(
      missing.map(async (run) => {
        const saved = await readPointArtifact(run, null, controller.signal);
        const stored = saved && publishedCell(saved, run);
        return [run.id, stored ? enginePeakMemoryMb(stored.bundle, stored.cell) : null] as const;
      }),
    ).then(
      (read) => setPeaks((known) => new Map([...known, ...read])),
      () => controller.signal.aborted || setFailed(true),
    );
    return () => controller.abort();
  }, [runs, peaks, enabled, failed]);
  return {
    peaks: runs.every((run) => peaks.has(run.id)) ? peaks : null,
    failed,
    retry: () => setFailed(false),
  };
}

/**
 * Whether each published model and precision fits each card, closed until asked for: opening it
 * reads one stored artifact per `fitRuns` point, because History does not carry the peak.
 */
export default function VideoFitMatrix({ points }: { points: readonly VideoPoint[] }) {
  const locale = useLocale();
  const s = STRINGS[locale];
  const [open, setOpen] = useState(false);
  const runs = useMemo(() => fitRuns(points), [points]);
  const { peaks, failed, retry } = useFitPeaks(runs, open);
  // The cards and rows are known before any read lands; only the cells wait for the peaks.
  const matrix = useMemo(
    () => (open || peaks ? fitMatrix(points, peaks ?? new Map()) : null),
    [points, peaks, open],
  );
  if (runs.length === 0) return null;
  const memory = (gb: number | null) => (gb === null ? s.memoryUnknown : `${gb} GB`);
  return (
    <details
      className="group/fit text-xs"
      data-testid="video-results-fit-matrix"
      onToggle={(event) => {
        setOpen(event.currentTarget.open);
        track('video_results_fit_matrix_toggled', { enabled: event.currentTarget.open });
      }}
    >
      <summary className="flex w-full cursor-pointer list-none items-center gap-2 rounded-lg border border-border/30 bg-card px-3 py-2.5 text-sm font-semibold group-open/fit:rounded-b-none hover:bg-muted/10 [&::-webkit-details-marker]:hidden">
        <ChevronRight
          aria-hidden="true"
          className="size-3.5 shrink-0 transition-transform group-open/fit:rotate-90"
        />
        <h2>{s.title}</h2>
      </summary>
      <div className="flex flex-col gap-3 rounded-b-lg border border-t-0 border-border/30 bg-card p-3.5 leading-relaxed">
        {open && peaks === null && !failed && (
          <p role="status" className="sr-only">
            {s.loading}
          </p>
        )}
        {failed ? (
          <div role="alert" className="flex flex-wrap items-center gap-3">
            <span>{s.error}</span>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                track('video_results_fit_matrix_retry');
                retry();
              }}
            >
              {s.retry}
            </Button>
          </div>
        ) : matrix === null ? null : (
          <table
            className="w-full table-fixed border-separate border-spacing-1 text-left max-md:block"
            aria-busy={peaks === null}
          >
            <thead className="max-md:hidden">
              <tr>
                <th scope="col" className="w-44 px-2 py-1 align-bottom font-normal">
                  <span className="text-muted-foreground">{s.corner}</span>
                </th>
                {matrix.cards.map((card) => (
                  <th key={card.label} scope="col" className="px-2 py-1 align-bottom font-semibold">
                    {card.label}
                    <span className="block font-normal text-muted-foreground">
                      {memory(card.memoryGb)}
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="max-md:flex max-md:flex-col max-md:gap-4">
              {matrix.rows.map(({ point, cells }) => {
                const { model, precision, resolution, clip } = fitRow(point);
                return (
                  <tr key={point.id} className="max-md:flex max-md:flex-col max-md:gap-1">
                    <th scope="row" className="px-2 py-1.5 align-top font-semibold wrap-anywhere">
                      {modelLabel(model)} · {getPrecisionLabel(precision as Precision)}
                      <span className="block font-normal text-muted-foreground">
                        {[resolution, clip && `${clip.seconds} s`].filter(Boolean).join(' · ')}
                      </span>
                    </th>
                    {cells.map((cell, index) => {
                      const card = matrix.cards[index];
                      // A cell holds its place until every peak of the matrix is read.
                      if (peaks === null)
                        return (
                          <td key={card.label} className="p-0 max-md:block">
                            <Skeleton className="h-24 w-full max-md:h-14" />
                          </td>
                        );
                      const [headline, source] = describe(cell, s);
                      return (
                        <td
                          key={card.label}
                          data-state={cell.state}
                          className={cn(
                            'rounded-md border px-2 py-1.5 align-top max-md:block',
                            CELL[cell.state],
                          )}
                        >
                          <span className="block text-muted-foreground md:hidden">
                            {card.label} · {memory(card.memoryGb)}
                          </span>
                          <span
                            className={cn(
                              'block font-semibold',
                              (cell.state === 'wouldFit' || cell.state === 'wouldNotFit') &&
                                'italic',
                            )}
                          >
                            {headline}
                          </span>
                          <span className="block text-muted-foreground">{source}</span>
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        <p className="max-w-measure text-muted-foreground">{s.help}</p>
      </div>
    </details>
  );
}
