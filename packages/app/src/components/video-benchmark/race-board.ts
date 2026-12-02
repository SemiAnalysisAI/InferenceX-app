import { comparePrecisions } from '@/lib/benchmarks/default-precisions';
import { denseBf16Tflops } from '@/lib/catalog/dense-bf16';
import { engineSort } from './engines';
import { costPerGpuHour, hardwareSort } from './hardware';
import { perGpu, wholeGpus } from './metrics';
import { isLossy } from './optimizations';
import { precisionOf, REFERENCE_PRECISION } from './precision';
import type { ResultCell, ResultsState } from './results';
import {
  boardOrder,
  clipSeconds,
  RESULTS_Y_METRICS,
  resultsChartSeries,
  resultsPointKey,
  seriesKey,
  type CostBasis,
  type ResultsChartSeries,
  type ResultsYMetric,
} from './results-chart';

/**
 * Transformer PFLOP per clip by workload. MiniMax-H3 at 1344×768, 124 frames and 49 steps:
 * 50 layers × L tokens × (2 × 385.3M linear parameters per layer + 4 × L × 7,168 attention)
 * × 49 passes, where L = 37,296 video + 414 audio + about 200 text = 37,910 tokens.
 * It counts one transformer pass per denoising step: classifier-free guidance would double it,
 * and the text encoder and the VAE are left out. A chip limit is therefore the speed of the
 * transformer alone at peak, and a deployment that skips work this count assumes can pass it.
 */
const TRANSFORMER_PFLOP: readonly {
  model: string;
  resolution: string;
  frames: number;
  steps: number;
  pflop: number;
}[] = [
  { model: 'MiniMaxAI/MiniMax-H3', resolution: '1344×768', frames: 124, steps: 49, pflop: 172.5 },
];

function transformerPflop(cell: ResultCell | undefined): number | null {
  if (cell === undefined) return null;
  const { model, resolution, steps } = cell.metadata;
  return (
    TRANSFORMER_PFLOP.find(
      (workload) =>
        workload.model === model &&
        workload.resolution === resolution &&
        workload.frames === cell.point.frameCount &&
        workload.steps === steps,
    )?.pflop ?? null
  );
}

/**
 * × real time at dense BF16 peak on the cell's GPUs: computed from spec sheets, never measured.
 * Only a BF16 cell has one, since another precision runs at another peak.
 */
export function chipLimit(cell: ResultCell, pflop: number | null): number | null {
  const seconds = clipSeconds(cell),
    gpus = cell.point.participating;
  const tflops = cell.point.hardwareKey === null ? null : denseBf16Tflops(cell.point.hardwareKey);
  return seconds === null ||
    !wholeGpus(gpus) ||
    tflops === null ||
    pflop === null ||
    precisionOf(cell.point) !== REFERENCE_PRECISION
    ? null
    : (seconds * gpus * tflops) / (pflop * 1000);
}

/** The TCO rate behind a cost: the cell's hourly cost over the GPUs its basis bills. */
const gpuHourRate = (cell: ResultCell, basis: CostBasis): number | null =>
  perGpu(cell.cost[basis]?.perHour ?? null, cell.point[basis]);

/** One chip, its engine, its precision and its run channel: a line the chart draws. */
export interface RaceEntry {
  key: string;
  hardwareKey: string;
  /** Null when the entry stands for every engine of its hardware, as an unranked chip does. */
  engine: string | null;
  /** Weight precision, such as `bf16`; null when the entry stands for every precision, as a chip without a matched run does. */
  precision: string | null;
  overlay: boolean;
}

export interface RaceRow extends RaceEntry {
  /** Participating GPUs of the ranked deployment; in Best mode the entry's own best count. */
  gpus: number;
  /** 1-based among the official rows of its tier; null on the named run's rows. */
  rank: number | null;
  /**
   * A named run's row only: 1 + the official rows of its tier that rank ahead of it, in the order
   * official rows rank each other. An official row it ties in full stays ahead.
   */
  wouldPlace: number | null;
  value: number;
  /** Interactivity on official BF16 rows only: the chip limit at the row's GPU count, × real time. */
  limit: number | null;
  /** Cost only: the TCO rate behind `value`, in $ per GPU-hour. */
  dollarsPerGpuHour: number | null;
  /** `resultsPointKey` of the ranked deployment, which a chart point and an overview cell share. */
  pointKey: string;
  runId: string;
  p50: number | null;
}

/**
 * Why an entry has no row: no rate for the cost tier, no run at the selected GPU count, no value
 * for the metric (such as invalid power under energy), or no matched run at all.
 */
export type UnrankedReason = 'no-price' | 'no-run-at-count' | 'no-value' | 'no-run';

/** The rows of one precision, ranked among themselves. */
export interface RaceTier {
  /** Weight precision of every row in the tier, such as `bf16`. */
  precision: string;
  /** Official rows in rank order, each named-run row before the official row it would displace. */
  rows: RaceRow[];
  /** How far the tier's #1 leads its #2, as a fraction of #2; null without two official rows. */
  margin: number | null;
}

export interface RaceBoard {
  metric: ResultsYMetric;
  /** The ranked GPU count; null is Best, where each entry ranks at its own best count. */
  gpus: number | null;
  /** Participating GPU counts of the official lossless cells in every shown precision, ascending. */
  gpuCounts: number[];
  /** Decoded seconds of one clip, the length a race replays. */
  clipSeconds: number | null;
  transformerPflopPerClip: number | null;
  /**
   * One tier per shown precision that has a row, BF16 first. Precisions never rank against each
   * other: no score yet compares an FP8 clip with its BF16 twin, so a faster FP8 row must not take
   * a BF16 rank. FP8 ranks beside BF16 instead, with its own #1 and margin.
   */
  tiers: RaceTier[];
  unranked: (RaceEntry & { reason: UnrankedReason })[];
}

/** Every row, tier by tier: the lanes a race fills and the lines the chart can bring forward. */
export const raceRows = (board: Pick<RaceBoard, 'tiers'>): RaceRow[] =>
  board.tiers.flatMap((tier) => tier.rows);

/** BF16, the lossless reference, comes first; other tiers follow the precision selector's order. */
export const tierOrder = (a: string, b: string) =>
  Number(b === REFERENCE_PRECISION) - Number(a === REFERENCE_PRECISION) || comparePrecisions(a, b);

const entryOf = (item: ResultsChartSeries): RaceEntry & { precision: string } => ({
  key: item.key,
  hardwareKey: item.hardwareKey,
  engine: item.engine,
  precision: item.precision,
  overlay: item.overlay,
});

const entryOrder = (a: RaceEntry, b: RaceEntry) =>
  Number(a.overlay) - Number(b.overlay) ||
  hardwareSort(a.hardwareKey) - hardwareSort(b.hardwareKey) ||
  engineSort(a.engine) - engineSort(b.engine) ||
  comparePrecisions(a.precision ?? '', b.precision ?? '') ||
  a.key.localeCompare(b.key);

/** Cells the board can rank: a hardware, a GPU count, and optimizations that leave the video unchanged. */
const lossless = (cells: readonly ResultCell[]) =>
  cells.filter(
    (cell) =>
      cell.point.hardwareKey !== null &&
      wholeGpus(cell.point.participating) &&
      !isLossy(cell.point),
  );

/**
 * A hardware in one precision and run channel, the scope one lossless line stands for. It reads as
 * a line key without its engine: BF16 is the bare hardware key, another precision adds
 * `@<precision>`, and the named run ends in `-overlay`.
 */
const channelKey = (hardwareKey: string, precision: string, overlay: boolean) =>
  `${hardwareKey}${precision === REFERENCE_PRECISION ? '' : `@${precision}`}${overlay ? '-overlay' : ''}`;

/** The one value a group of entries shares, or null when they differ. */
const shared = <T>(values: readonly T[]): T | null =>
  new Set(values).size === 1 ? values[0] : null;

/**
 * Ranks the chart's lossless lines on the selected metric: at one GPU count, each line's deployment
 * there; in Best mode, each line's best deployment. The lines are the chart's, so Best engine
 * shows one row per chip and precision, and an engine filter shows that engine's rows. Each shown
 * precision is a tier ranked on its own, with its own #1 and margin. The named run's rows say where
 * they would place among the official rows of their tier and never move an official rank, and a
 * precision the named run brings into view only adds its own tier.
 */
export function resultsRaceBoard(
  projection: {
    cells: readonly ResultCell[];
    overlayCells: readonly ResultCell[];
    roster: readonly string[];
  },
  state: Pick<ResultsState, 'costBasis' | 'costTier' | 'yMetric' | 'raceGpus'>,
): RaceBoard {
  const metric = state.yMetric;
  const official = lossless(projection.cells);
  const cells = [...official, ...lossless(projection.overlayCells)];
  const gpuCounts = [...new Set(official.map((cell) => cell.point.participating!))].toSorted(
    (a, b) => a - b,
  );
  const gpus =
    state.raceGpus !== null && gpuCounts.includes(state.raceGpus) ? state.raceGpus : null;
  // One cell stands for the workload: an official one with decoded durations where there is one,
  // so a single cell without them never hides the race or the clip length.
  const sample = cells.find((cell) => clipSeconds(cell) !== null) ?? cells[0];
  const pflop = transformerPflop(sample);
  const lines = resultsChartSeries(cells, {
    x: 'gpus',
    y: metric,
    basis: state.costBasis,
    tier: state.costTier,
    lossy: false,
  });

  const { better } = RESULTS_Y_METRICS[metric];
  const order = boardOrder(better);
  const unranked: RaceBoard['unranked'] = [];
  const candidates = lines.flatMap((item) => {
    const entry = entryOf(item);
    const points = gpus === null ? item.points : item.points.filter((point) => point.x === gpus);
    if (points.length === 0) {
      const measured = cells.some(
        (cell) => cell.point.participating === gpus && seriesKey(cell) === item.key,
      );
      unranked.push({ ...entry, reason: measured ? 'no-value' : 'no-run-at-count' });
      return [];
    }
    const [best] = points
      .map((point) => ({ entry, cell: point.cell, value: point.y }))
      .toSorted(
        (a, b) => order(a, b) || resultsPointKey(a.cell).localeCompare(resultsPointKey(b.cell)),
      );
    return [best];
  });
  type Candidate = (typeof candidates)[number];
  const byRank = (a: Candidate, b: Candidate) => order(a, b) || entryOrder(a.entry, b.entry);
  const row = ({ entry, cell, value }: Candidate): RaceRow => ({
    ...entry,
    gpus: cell.point.participating!,
    rank: null,
    wouldPlace: null,
    value,
    limit: metric === 'interactivity' && !entry.overlay ? chipLimit(cell, pflop) : null,
    dollarsPerGpuHour: metric === 'centsPerVideoSecond' ? gpuHourRate(cell, state.costBasis) : null,
    pointKey: resultsPointKey(cell),
    runId: cell.point.runId,
    p50: cell.point.p50,
  });
  const tiers = [...Map.groupBy(candidates, ({ entry }) => entry.precision)]
    .toSorted(([a], [b]) => tierOrder(a, b))
    .map(([precision, group]): RaceTier => {
      const ranked = group.filter(({ entry }) => !entry.overlay).toSorted(byRank);
      const rows: RaceRow[] = ranked.map((candidate, index) => ({
        ...row(candidate),
        rank: index + 1,
      }));
      const named = group
        .filter(({ entry }) => entry.overlay)
        .toSorted(byRank)
        .map((candidate) => ({
          ...row(candidate),
          // The rank the run would take as an official one: `byRank` also orders a tied value,
          // and puts the official row first when nothing else does.
          wouldPlace: 1 + ranked.filter((placed) => byRank(placed, candidate) < 0).length,
        }));
      // Best first, so each goes after the named rows already placed ahead of it.
      for (const [index, item] of named.entries())
        rows.splice(item.wouldPlace - 1 + index, 0, item);
      // The chart draws one lossless line per hardware and precision, so #2 is always another chip.
      const [first, second] = ranked;
      return {
        precision,
        rows,
        margin:
          first && second
            ? better === 'higher'
              ? first.value / second.value - 1
              : 1 - first.value / second.value
            : null,
      };
    });

  // A chip's precision with cells but no line has no value for this metric on any of them, even
  // when the chip ranks in another precision.
  const drawn = new Set(
    lines.map((item) => channelKey(item.hardwareKey, item.precision, item.overlay)),
  );
  for (const [channel, group] of Map.groupBy(cells, (cell) =>
    channelKey(cell.point.hardwareKey!, precisionOf(cell.point), cell.overlay),
  )) {
    if (drawn.has(channel)) continue;
    const hardwareKey = group[0].point.hardwareKey!,
      { overlay } = group[0];
    unranked.push({
      key: channel,
      hardwareKey,
      engine: shared(group.map((cell) => cell.metadata.engine)),
      precision: precisionOf(group[0].point),
      overlay,
      reason:
        metric === 'centsPerVideoSecond' && costPerGpuHour(hardwareKey, state.costTier) === null
          ? 'no-price'
          : 'no-value',
    });
  }
  for (const hardwareKey of projection.roster)
    if (!official.some((cell) => cell.point.hardwareKey === hardwareKey))
      unranked.push({
        key: hardwareKey,
        hardwareKey,
        engine: null,
        precision: null,
        overlay: false,
        reason: 'no-run',
      });

  return {
    metric,
    gpus,
    gpuCounts,
    clipSeconds: sample === undefined ? null : clipSeconds(sample),
    transformerPflopPerClip: pflop,
    tiers,
    unranked: unranked.toSorted(entryOrder),
  };
}
