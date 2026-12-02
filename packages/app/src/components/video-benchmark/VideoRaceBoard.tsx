'use client';

import { Play } from 'lucide-react';
import { Fragment, useId, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react';
import { track } from '@/lib/analytics/analytics';
import { analyticsPlacement } from '@/lib/analytics/placement';
import { getPrecisionLabel, type Precision } from '@/lib/catalog/data-mappings';
import { overlayRunColor } from '@/lib/charts/overlay-run-style';
import { useLocale } from '@/lib/i18n/use-locale';
import { cn } from '@/lib/shared/utils';
import { Button } from '@/components/ui/button';
import { LabelWithTooltip } from '@/components/ui/label-with-tooltip';
import { SegmentedToggle } from '@/components/ui/segmented-toggle';
import { layoutLabel } from './deployment';
import { engineLabel } from './engines';
import { boardFigures, usd } from './format';
import { costPerGpuHour, hardwareLabel, type CostTier } from './hardware';
import { REFERENCE_PRECISION } from './precision';
import {
  chipLimit,
  raceRows,
  type RaceBoard,
  type RaceRow,
  type UnrankedReason,
} from './race-board';
import type { ResultCell } from './results';
import {
  RESULTS_Y_METRIC_KEYS,
  RESULTS_Y_METRICS,
  type CostBasis,
  type ResultsYMetric,
} from './results-chart';

/** A race replays generation at this many times real time. */
const RACE_SPEED = 4;

/** The cost tier inside a sentence: "at 3-year rent prices", "$3.70/GPU-hr, 3-year rent". */
export const TIER_PHRASES: Record<CostTier, { en: string; zh: string }> = {
  h: { en: 'hyperscaler owning', zh: 'Hyperscaler 自有设备' },
  r: { en: '3-year rent', zh: '3 年承诺租赁' },
};

/** As AgentX's line labels: a precision is named once two are shown, or when the one shown is not BF16. */
export const namedPrecision = (precision: string, shown: readonly string[]): string | null =>
  shown.length > 1 || precision !== REFERENCE_PRECISION
    ? getPrecisionLabel(precision as Precision)
    : null;

/** How a tier's #1 beats its #2 in English; the Chinese margins are whole sentences in `STRINGS`. */
const MARGIN_BEAT: Record<ResultsYMetric, string> = {
  interactivity: 'faster',
  videoSecondsPerGpuHour: 'more video per GPU-hour',
  centsPerVideoSecond: 'cheaper',
  kjPerVideoSecond: 'less energy',
};

const STRINGS = {
  en: {
    rankBy: 'Rank by',
    gpus: 'GPUs per deployment',
    gpusHelp:
      'Best ranks each entry at its own best GPU count. A number ranks every entry at that many GPUs per deployment.',
    best: 'Best',
    race: 'Race one clip',
    restart: 'Restart race',
    again: 'Race again',
    clock: (seconds: string) => `Race clock ${seconds} · ${RACE_SPEED}× speed`,
    headBest: (phone: boolean) =>
      phone ? 'Ranked at best GPU count' : 'Ranked at each entry’s best GPU count',
    headAt: (gpus: number) => `Ranked at ${gpus} GPU`,
    higher: 'Higher is better',
    lower: 'Lower is better',
    raceHead: (clip: string, phone: boolean) =>
      phone ? `Race · ${clip} s clip` : `Race · one ${clip} s clip`,
    raceSub: (phone: boolean) =>
      phone ? 'Fills at median time' : 'Bars fill at each row’s median time',
    realTime: 'Real time',
    ofVideo: (clip: string) => `${clip} s of video`,
    gpuCount: (count: number) => `${count} GPU`,
    unofficial: 'unofficial',
    wouldPlace: (place: number) => `Would place #${place}`,
    level: 'Level with #2',
    margin: (percent: number, metric: ResultsYMetric) =>
      `${percent}% ${MARGIN_BEAT[metric]} than #2`,
    notRanked: (entries: ReactNode): ReactNode => <>Not ranked: {entries}</>,
    entryReason: (name: ReactNode, reason: ReactNode): ReactNode => (
      <>
        {name}, {reason}
      </>
    ),
    unofficialName: (name: string) => `${name} (unofficial)`,
    reason: (reason: UnrankedReason, tier: CostTier, gpus: number | null) =>
      ({
        'no-price': `no published ${tier === 'r' ? 'rent' : 'owning'} price`,
        'no-run-at-count': `no ${gpus}-GPU run`,
        'no-value': 'no valid measurement',
        'no-run': 'no matched run',
      })[reason],
    none: 'No ranked entries for this selection.',
    detailGpus: 'GPUs',
    detailMedian: 'Median time per clip',
    detailLimit: 'Compute limit',
    detailRun: 'Run',
    limitValue: (limit: string): ReactNode => `${limit}× real time (computed)`,
    limitTick: 'Compute limit (computed)',
    na: 'n/a',
    noPrice: 'n/a, no published price',
    metricValue: {
      interactivity: (value: string) => `${value}×`,
      videoSecondsPerGpuHour: (value: string) => `${value} video-s per GPU-hour`,
      centsPerVideoSecond: (value: string, rate: string) => `${value}¢ at ${rate}/GPU-hr`,
      kjPerVideoSecond: (value: string) => `${value} kJ per video-s`,
    },
  },
  zh: {
    rankBy: '排名依据',
    gpus: '每个部署的 GPU 数',
    gpusHelp:
      '「最优」按每个条目自身表现最好的 GPU 数排名；选择具体数字时，所有条目都按该 GPU 数排名。',
    best: '最优',
    race: '竞速生成一段视频',
    restart: '重新竞速',
    again: '再赛一次',
    clock: (seconds: string) => `竞速计时 ${seconds} · ${RACE_SPEED} 倍速`,
    headBest: (phone: boolean) => (phone ? '按最优 GPU 数排名' : '按每个条目的最优 GPU 数排名'),
    headAt: (gpus: number) => `按 ${gpus} 张 GPU 排名`,
    higher: '越高越好',
    lower: '越低越好',
    raceHead: (clip: string, phone: boolean) =>
      phone ? `竞速 · ${clip} 秒视频` : `竞速 · 一段 ${clip} 秒视频`,
    raceSub: (phone: boolean) => (phone ? '按中位用时填满' : '进度条按各行中位用时填满'),
    realTime: '实时',
    ofVideo: (clip: string) => `${clip} 秒视频`,
    gpuCount: (count: number) => `${count} 张 GPU`,
    unofficial: '非官方',
    wouldPlace: (place: number) => `可排第 ${place} 名`,
    level: '与第 2 名持平',
    margin: (percent: number, metric: ResultsYMetric) =>
      ({
        interactivity: `比第 2 名快 ${percent}%`,
        videoSecondsPerGpuHour: `每 GPU 小时视频产出比第 2 名多 ${percent}%`,
        centsPerVideoSecond: `比第 2 名便宜 ${percent}%`,
        kjPerVideoSecond: `能耗比第 2 名低 ${percent}%`,
      })[metric],
    notRanked: (entries: ReactNode): ReactNode => <>未排名：{entries}</>,
    entryReason: (name: ReactNode, reason: ReactNode): ReactNode => (
      <>
        {name}，{reason}
      </>
    ),
    unofficialName: (name: string) => `${name}（非官方）`,
    reason: (reason: UnrankedReason, tier: CostTier, gpus: number | null) =>
      ({
        'no-price': tier === 'r' ? '无公开租赁价格' : '无公开自有设备价格',
        'no-run-at-count': `无 ${gpus} 张 GPU 的运行`,
        'no-value': '无有效测量',
        'no-run': '无匹配运行',
      })[reason],
    none: '当前选择下没有可排名的条目。',
    detailGpus: 'GPU',
    detailMedian: '单条视频中位用时',
    detailLimit: '算力上限',
    detailRun: '运行',
    // The value and its qualifier break as one, never inside "（计算值）".
    limitValue: (limit: string): ReactNode => (
      <>
        实时速度的 <span className="whitespace-nowrap">{limit}×（计算值）</span>
      </>
    ),
    limitTick: '算力上限（计算值）',
    na: '暂无',
    noPrice: '暂无，未公开价格',
    metricValue: {
      interactivity: (value: string) => `${value}×`,
      videoSecondsPerGpuHour: (value: string) => `每 GPU 小时 ${value} 视频秒`,
      centsPerVideoSecond: (value: string, rate: string) => `${value}¢，按 ${rate}/GPU-hr`,
      kjPerVideoSecond: (value: string) => `每视频秒 ${value} kJ`,
    },
  },
};

/**
 * A replay of one clip in every lane, shared by the controls, the rail and the chart. It lives
 * outside React state so that only what shows the clock renders on each frame.
 */
export interface RaceClock {
  /** Seconds of generation replayed so far; null before a race starts. */
  read: () => number | null;
  subscribe: (listener: () => void) => () => void;
  start: (total: number) => void;
  reset: () => void;
}

export function createRaceClock(): RaceClock {
  let elapsed: number | null = null;
  let frame = 0;
  const listeners = new Set<() => void>();
  const emit = () => {
    for (const listener of listeners) listener();
  };
  const halt = () => {
    cancelAnimationFrame(frame);
    frame = 0;
  };
  return {
    read: () => elapsed,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    start: (total) => {
      halt();
      // Read on every start, so turning reduced motion on mid-visit takes effect at once.
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
        elapsed = total;
        emit();
        return;
      }
      // The first frame's own time starts the race: a frame can carry a time from before the click.
      let begin: number | null = null;
      const tick = (now: number) => {
        begin ??= now;
        elapsed = Math.min(total, ((now - begin) / 1000) * RACE_SPEED);
        emit();
        frame = elapsed < total ? requestAnimationFrame(tick) : 0;
      };
      elapsed = 0;
      emit();
      frame = requestAnimationFrame(tick);
    },
    reset: () => {
      halt();
      if (elapsed === null) return;
      elapsed = null;
      emit();
    },
  };
}

const useRaceElapsed = (clock: RaceClock): number | null =>
  useSyncExternalStore(clock.subscribe, clock.read, () => null);

/** The race runs until the slowest row of every tier and the real-time lane have all finished. */
const raceTotal = (board: RaceBoard): number =>
  Math.max(board.clipSeconds ?? 0, ...raceRows(board).map((row) => row.p50 ?? 0));

/** Keys of the rows done by `elapsed`, in every tier. */
function finishers(board: RaceBoard, elapsed: number | null): Set<string> {
  return new Set(
    raceRows(board).flatMap((row) =>
      elapsed !== null && row.p50 !== null && row.p50 <= elapsed ? [row.key] : [],
    ),
  );
}

/**
 * What a running race tells the chart: the rows done by `elapsed`, whose lines show while the rest
 * wait faded. Null before a race and once its last lane has finished, when the race is over for
 * the chart: it draws its usual marks again, while the rail keeps every finish time until the
 * clock is reset.
 */
export const runningFinishers = (board: RaceBoard, elapsed: number | null): Set<string> | null =>
  elapsed === null || elapsed >= raceTotal(board) ? null : finishers(board, elapsed);

const seconds = (value: number) => `${boardFigures(value)} s`;

/** Text whose hyphenated words ("GPU-hour", "video-s", "3-year") never break at the hyphen. */
export const keepHyphens = (text: string): ReactNode =>
  text.split(/(?<word>\S+-\S+)/u).map((part, index) =>
    index % 2 === 1 ? (
      <span key={`${index}:${part}`} className="whitespace-nowrap">
        {part}
      </span>
    ) : (
      part
    ),
  );

/** "0.265×", "2.69¢", "25.7 kJ". */
export const boardValue = (metric: ResultsYMetric, value: number): string =>
  `${boardFigures(value)}${RESULTS_Y_METRICS[metric].suffix}`;

/** "1", "2", "5", "10", "20" … the smallest such step at or above `raw`. */
function niceStep(raw: number): number {
  const power = 10 ** Math.floor(Math.log10(raw));
  const fraction = raw / power;
  return (fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 5 ? 5 : 10) * power;
}

/** Where a lane ends: real time on Interactivity, else a round number past the largest value. */
function laneEnd(metric: ResultsYMetric, rows: readonly RaceRow[]): number {
  if (metric === 'interactivity') return 1;
  const largest = Math.max(0, ...rows.map((row) => row.value));
  if (largest <= 0) return 1;
  const step = niceStep(largest / 3);
  return Math.ceil(largest / step) * step;
}

const rowColor = (
  row: { hardwareKey: string; overlay: boolean },
  colorFor: (key: string) => string,
) => (row.overlay ? overlayRunColor(0) : colorFor(row.hardwareKey));

/** A lane: the rail's own background inside a border ring, which a dark theme shows too. */
const LANE =
  'relative col-span-2 h-1.5 rounded-full bg-background ring-1 ring-border ring-inset md:col-span-1';

/**
 * A row's bar, its `--bar` color edged at 3:1 or more against the lane. The palette's lightest
 * greens show at only 2.4:1 on a light lane, so a light theme darkens the edge toward the ink; on
 * a dark lane every hardware color clears 3:1 by itself.
 */
const BAR =
  'absolute inset-y-0 left-0 rounded-full shadow-[inset_0_0_0_1px_var(--edge)] [--edge:color-mix(in_oklab,var(--bar)_70%,var(--foreground))] dark:[--edge:var(--bar)]';

/**
 * On a phone a row's value column is as wide as its content, and the site font has no tabular
 * figures ("0.314×" is 5 px narrower than "0.349×"), so each row would leave its name a different
 * room: one name would wrap in one row and fit in the next. Every value therefore also holds the
 * rail's other values unseen, `data-leaders` at the leaders' size and `data-rest` at the rest's,
 * and all rows share the widest value's column. From `md` the column is fixed and they change
 * nothing.
 */
const SHARED_VALUE_COLUMN =
  'before:invisible before:block before:h-0 before:overflow-hidden before:text-base before:whitespace-pre before:content-[attr(data-leaders)] after:invisible after:block after:h-0 after:overflow-hidden after:text-sm after:whitespace-pre after:content-[attr(data-rest)]';

/** Solid, or dashed for a named run; a bar still racing is a tint inside its edge. */
function barPaint(dashed: boolean, running: boolean): string {
  const paint = running ? 'color-mix(in oklab, var(--bar) 35%, transparent)' : 'var(--bar)';
  return dashed ? `repeating-linear-gradient(90deg, ${paint} 0 6px, transparent 6px 9px)` : paint;
}

/**
 * One control row above the chart: the metric the chart and the rail rank by, the GPU count they
 * rank at, and on Interactivity a race of one clip. A PNG export leaves the row out: the chart
 * title and unit line name the metric, and the rail's heading the GPU count.
 */
export function VideoRaceControls({
  board,
  metric,
  clock,
  onMetric,
  onGpus,
  rail,
}: {
  board: RaceBoard;
  metric: ResultsYMetric;
  clock: RaceClock;
  onMetric: (metric: ResultsYMetric) => void;
  onGpus: (gpus: number | null) => void;
  /**
   * Whether the rail is on screen, which the GPU count ranks and the race fills. Chip config
   * history plots runs over time and the Table view lists every deployment, so neither has one.
   */
  rail: boolean;
}) {
  const locale = useLocale(),
    s = STRINGS[locale];
  const elapsed = useRaceElapsed(clock);
  const total = raceTotal(board);
  const raceable =
    rail && metric === 'interactivity' && raceRows(board).length > 0 && board.clipSeconds !== null;
  const label = elapsed === null ? s.race : elapsed < total ? s.restart : s.again;
  return (
    <div
      className="no-export mt-4 flex min-w-0 flex-col gap-3 md:flex-row md:flex-wrap md:items-center md:gap-x-7"
      data-testid="results-race-controls"
      {...analyticsPlacement('video_race_board')}
    >
      <div className="flex min-w-0 flex-col gap-1.5 md:flex-row md:items-center md:gap-2.5">
        <span className="text-sm font-medium">{s.rankBy}</span>
        <SegmentedToggle
          role="tablist"
          value={metric}
          options={RESULTS_Y_METRIC_KEYS.map((key) => ({
            value: key,
            label: RESULTS_Y_METRICS[key].tab[locale],
            testId: `results-race-tab-${key}`,
          }))}
          onValueChange={(value) => {
            if (value === metric) return;
            track('video_results_race_metric_changed', { metric: value });
            onMetric(value);
          }}
          ariaLabel={s.rankBy}
          testId="results-race-metric"
          // One row of tabs, each growing from its label's width, so the longest never spills over.
          className="w-full flex-nowrap md:w-auto"
          buttonClassName="flex-auto px-2 whitespace-nowrap max-[400px]:px-1 max-[374px]:text-xs md:flex-none md:px-3"
        />
      </div>
      {rail && (
        <div className="flex min-w-0 flex-col gap-1.5 md:flex-row md:items-center md:gap-2.5">
          <LabelWithTooltip label={s.gpus} tooltip={s.gpusHelp} />
          <SegmentedToggle
            role="group"
            value={board.gpus === null ? 'best' : String(board.gpus)}
            options={[
              { value: 'best', label: s.best },
              ...board.gpuCounts.map((count) => ({ value: String(count), label: String(count) })),
            ]}
            onValueChange={(value) => {
              const gpus = value === 'best' ? null : Number(value);
              if (gpus === board.gpus) return;
              // Best has no count to report.
              track('video_results_race_gpus_changed', { gpu_count: gpus });
              onGpus(gpus);
            }}
            ariaLabel={s.gpus}
            testId="results-race-gpus"
            className="w-full md:w-auto"
            buttonClassName="flex-1 md:min-w-10 md:flex-none"
          />
        </div>
      )}
      {raceable && (
        <div className="flex min-w-0 flex-col gap-1.5 md:ml-auto md:flex-row-reverse md:items-center md:gap-3">
          <Button
            variant="outline"
            size="sm"
            className="h-11 w-full md:h-8 md:w-auto"
            data-testid="results-race-replay"
            onClick={() => {
              track('video_results_race_started', { gpu_count: board.gpus });
              clock.start(total);
            }}
          >
            <Play aria-hidden="true" />
            {label}
          </Button>
          {elapsed !== null && (
            <span
              className="text-center text-xs text-muted-foreground tabular-nums md:text-left"
              data-testid="results-race-clock"
            >
              {s.clock(seconds(elapsed))}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

/** The ranked deployment's own numbers, which a phone shows under a tapped row. */
function RowDetails({
  row,
  cell,
  pflop,
  basis,
  tier,
}: {
  row: RaceRow;
  cell: ResultCell;
  pflop: number | null;
  basis: CostBasis;
  tier: CostTier;
}) {
  const locale = useLocale(),
    s = STRINGS[locale];
  const context = { basis, tier };
  const value = (metric: ResultsYMetric) => {
    const measured = RESULTS_Y_METRICS[metric].value(cell, context);
    if (measured === null) return metric === 'centsPerVideoSecond' ? s.noPrice : s.na;
    const rate = costPerGpuHour(row.hardwareKey, tier);
    return metric === 'centsPerVideoSecond'
      ? s.metricValue.centsPerVideoSecond(boardFigures(measured), rate === null ? s.na : usd(rate))
      : s.metricValue[metric](boardFigures(measured));
  };
  const limit = row.overlay ? null : chipLimit(cell, pflop);
  const facts: [string, ReactNode][] = [
    [s.detailGpus, layoutLabel(cell.point, locale)],
    [s.detailMedian, cell.point.p50 === null ? s.na : seconds(cell.point.p50)],
    ...RESULTS_Y_METRIC_KEYS.map((metric): [string, ReactNode] => [
      RESULTS_Y_METRICS[metric].tab[locale],
      keepHyphens(value(metric)),
    ]),
    [s.detailLimit, limit === null ? s.na : s.limitValue(boardFigures(limit))],
    [
      s.detailRun,
      // A narrow line breaks between the run and its date, never inside the date.
      <>
        <span className="whitespace-nowrap">#{cell.point.runId}</span>
        {cell.metadata.date && (
          <>
            {' · '}
            <span className="whitespace-nowrap">{cell.metadata.date}</span>
          </>
        )}
      </>,
    ],
  ];
  return (
    <dl
      className="mt-1.5 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 rounded-lg bg-background px-3 py-2.5 text-xs"
      data-testid="results-race-details"
    >
      {facts.map(([label, text]) => (
        <div key={label} className="contents">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="text-right tabular-nums">{text}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * The ranking beside the chart: one group per precision tier, ranked from 1 apart from the others,
 * each row with its value and a lane, each tier's #1 tinted with its lead over the tier's #2, and a
 * named run's rows saying where they would place. A row tells the chart which line to bring
 * forward; on a phone a tap also opens the row's numbers.
 */
export function VideoRaceRail({
  board,
  clock,
  colorFor,
  cellOf,
  focus,
  onFocus,
  onHover,
  costTier,
  costBasis,
  precisions,
  phone,
}: {
  board: RaceBoard;
  clock: RaceClock;
  colorFor: (hardwareKey: string) => string;
  /** The cell behind a row's `pointKey`. */
  cellOf: (pointKey: string) => ResultCell | undefined;
  /** The selected row's key. */
  focus: string | null;
  onFocus: (key: string | null) => void;
  onHover: (key: string | null) => void;
  costTier: CostTier;
  costBasis: CostBasis;
  /** The precisions the chart shows, so a tier is named when its lines' pills name it. */
  precisions: readonly string[];
  phone: boolean;
}) {
  const locale = useLocale(),
    s = STRINGS[locale];
  const { metric, tiers } = board;
  const rows = raceRows(board);
  const ticking = useRaceElapsed(clock);
  // Seconds into the race, which only Interactivity runs.
  const elapsed = metric === 'interactivity' ? ticking : null;
  const racing = elapsed !== null;
  const done = finishers(board, elapsed);
  // Every tier shares one scale, as every precision shares the chart's axis.
  const end = laneEnd(metric, rows);
  const higher = RESULTS_Y_METRICS[metric].better === 'higher';
  const clip = board.clipSeconds === null ? '' : boardFigures(board.clipSeconds);
  const headingId = useId();
  const unranked = board.unranked.map((entry, index) => {
    const name = [
      hardwareLabel(entry.hardwareKey),
      entry.precision === null ? null : namedPrecision(entry.precision, precisions),
      entry.engine && engineLabel(entry.engine),
    ]
      .filter(Boolean)
      .join(' ');
    return (
      <Fragment key={entry.key}>
        {index > 0 && ' · '}
        {s.entryReason(
          keepHyphens(entry.overlay ? s.unofficialName(name) : name),
          // A narrow line breaks before a reason, never inside it or its "1 张 GPU".
          <span className="whitespace-nowrap">{s.reason(entry.reason, costTier, board.gpus)}</span>,
        )}
      </Fragment>
    );
  });
  /** What a row's value prints: its time in a race, else its value, larger for a tier's #1. */
  const printed = (row: RaceRow) => ({
    large: row.rank === 1 && !racing,
    text: racing ? seconds(done.has(row.key) ? row.p50! : elapsed) : boardValue(metric, row.value),
  });
  const values = rows.map(printed);
  const printedAt = (large: boolean) =>
    values
      .filter((value) => value.large === large)
      .map((value) => value.text)
      .join('\n');
  const valueColumn = { 'data-leaders': printedAt(true), 'data-rest': printedAt(false) };
  /** A row with its value and lane; `margin` is its tier's, which its note states when it leads. */
  const item = (row: RaceRow, margin: number | null) => {
    const color = rowColor(row, colorFor);
    const leads = row.rank === 1;
    const focused = focus === row.key;
    const finished = done.has(row.key);
    const value = printed(row);
    // A race shows times, so the row's numbers fold away until it ends.
    const cell = phone && focused && !racing ? cellOf(row.pointKey) : undefined;
    // Its facts already say a named run's row is unofficial.
    const note = racing
      ? null
      : row.overlay
        ? s.wouldPlace(row.wouldPlace!)
        : !leads || margin === null
          ? null
          : margin < 0.01
            ? s.level
            : s.margin(Math.round(margin * 100), metric);
    // A named run's row keeps its GPU count: in Best mode it may rank on more GPUs than #1.
    const unofficial = row.overlay ? s.unofficial : null;
    const facts = [row.engine && engineLabel(row.engine), s.gpuCount(row.gpus), unofficial].filter(
      (fact): fact is string => Boolean(fact),
    );
    const fill = racing
      ? row.p50 === null
        ? 0
        : Math.min(1, elapsed / row.p50)
      : Math.min(1, row.value / end);
    return (
      <li key={row.key} className="min-w-0">
        <button
          type="button"
          aria-pressed={focused}
          className={cn(
            'grid w-full grid-cols-[20px_minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1.5 rounded-lg border border-transparent p-2 text-left transition-opacity md:grid-cols-[20px_minmax(0,1fr)_120px]',
            focused ? 'border-border bg-card shadow-xs' : leads && !racing && 'bg-success/10',
            // Dimmed, yet the muted label still reads at about 6:1 in the light theme.
            focus !== null && !focused && 'opacity-75',
          )}
          data-testid="results-race-row"
          data-hardware={row.hardwareKey}
          data-overlay={row.overlay || undefined}
          data-precision={row.precision ?? undefined}
          data-rank={row.rank ?? undefined}
          onClick={() => {
            // Outside a race a second click clears the selection. During or after one, a click
            // always selects the row, which ends the race.
            const selects = racing || !focused;
            track('video_results_race_row_selected', {
              gpu: row.hardwareKey,
              overlay: row.overlay,
              enabled: selects,
            });
            onFocus(selects ? row.key : null);
          }}
          onMouseEnter={phone ? undefined : () => onHover(row.key)}
          onMouseLeave={phone ? undefined : () => onHover(null)}
          // Keyboard focus asks like a hover; a tap or click focuses the row without asking.
          onFocus={(event) => {
            if (event.currentTarget.matches(':focus-visible')) onHover(row.key);
          }}
          onBlur={() => onHover(null)}
        >
          <span className="text-center text-xs font-semibold text-muted-foreground tabular-nums">
            {row.rank ?? '–'}
          </span>
          {/* The engine and GPU count sit beside the chip where they fit and move whole to a line of
              their own under it where they do not. A line too narrow for them breaks between two
              of them, and cuts only one that is wider than the line. */}
          <span className="flex min-w-0 flex-wrap items-center gap-x-2">
            <span className="flex items-center gap-2 whitespace-nowrap">
              <span
                aria-hidden="true"
                className="size-2.5 shrink-0 rounded-full"
                style={{ background: color }}
              />
              {/* The tier's heading names the precision. */}
              <span className="text-sm font-medium">{hardwareLabel(row.hardwareKey)}</span>
            </span>
            <span className="min-w-0 overflow-hidden text-xs text-ellipsis text-muted-foreground">
              {facts.map((fact, index) => (
                <Fragment key={fact}>
                  {index > 0 && ' '}
                  <span
                    className="whitespace-nowrap"
                    style={fact === unofficial ? { color } : undefined}
                  >
                    {fact}
                    {index < facts.length - 1 && ' ·'}
                  </span>
                </Fragment>
              ))}
            </span>
          </span>
          <span
            className={cn(
              'text-right font-semibold tabular-nums',
              SHARED_VALUE_COLUMN,
              value.large ? 'text-base' : 'text-sm',
              // Each tier's official #1 wins its race, even when an unofficial row finishes first.
              racing && !finished ? 'text-muted-foreground' : leads && 'text-success',
            )}
            data-testid="results-race-value"
            {...valueColumn}
          >
            {value.text}
          </span>
          <span />
          <span className={LANE}>
            <span
              className={BAR}
              style={
                {
                  '--bar': color,
                  width: `${fill * 100}%`,
                  background: barPaint(row.overlay, racing && !finished),
                } as CSSProperties
              }
            />
            {focused && !racing && row.limit !== null && (
              <span
                title={s.limitTick}
                className="absolute -inset-y-1 -ml-px w-0.5 rounded-full bg-foreground"
                style={{ left: `${Math.min(100, (row.limit / end) * 100)}%` }}
              />
            )}
          </span>
          {/* A line of its own under the bar and value, so Throughput's and the Chinese
              margins stay whole. */}
          {note !== null && (
            <span
              className={cn(
                'col-span-2 col-start-2 text-right text-2xs font-medium whitespace-nowrap tabular-nums',
                !row.overlay && 'text-success',
              )}
              style={row.overlay ? { color } : undefined}
              data-testid="results-race-note"
            >
              {note}
            </span>
          )}
        </button>
        {cell && (
          <RowDetails
            row={row}
            cell={cell}
            pflop={board.transformerPflopPerClip}
            basis={costBasis}
            tier={costTier}
          />
        )}
      </li>
    );
  };

  return (
    <section
      className="rounded-xl border border-border/60 bg-background px-2 py-3"
      aria-labelledby="results-race-head"
      data-testid="results-race-board"
      {...analyticsPlacement('video_race_board')}
    >
      <div className="flex items-baseline justify-between gap-2 px-2 pb-2">
        <h3 id="results-race-head" className="text-xs font-medium text-muted-foreground">
          {racing
            ? s.raceHead(clip, phone)
            : board.gpus === null
              ? s.headBest(phone)
              : s.headAt(board.gpus)}
        </h3>
        <span className="text-2xs whitespace-nowrap text-muted-foreground">
          {racing ? s.raceSub(phone) : higher ? s.higher : s.lower}
        </span>
      </div>
      {rows.length === 0 ? (
        <p className="px-2 text-sm text-muted-foreground">{s.none}</p>
      ) : (
        <div className="flex flex-col gap-0.5">
          {racing && board.clipSeconds !== null && (
            <div
              className="grid grid-cols-[20px_minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1.5 rounded-lg border border-dashed border-destructive p-2 md:grid-cols-[20px_minmax(0,1fr)_120px]"
              data-testid="results-race-real-time"
            >
              <span />
              <span className="flex min-w-0 items-center gap-2 whitespace-nowrap">
                <span
                  aria-hidden="true"
                  className="size-2.5 shrink-0 rounded-full border-2 border-destructive"
                />
                <span className="text-sm font-medium text-destructive">{s.realTime}</span>
                <span className="truncate text-xs text-muted-foreground">{s.ofVideo(clip)}</span>
              </span>
              <span className="text-right text-sm font-semibold text-destructive tabular-nums">
                {seconds(Math.min(elapsed, board.clipSeconds))}
              </span>
              <span />
              <span className={LANE}>
                <span
                  className="absolute inset-y-0 left-0 rounded-full"
                  style={{
                    width: `${Math.min(100, (elapsed / board.clipSeconds) * 100)}%`,
                    background:
                      'repeating-linear-gradient(90deg, var(--destructive) 0 6px, transparent 6px 9px)',
                  }}
                />
              </span>
            </div>
          )}
          {tiers.map((tier, index) => {
            // Named as the chart's pills name precisions, so a lone BF16 tier has no heading.
            const name = namedPrecision(tier.precision, precisions);
            const id = `${headingId}-${tier.precision}`;
            return (
              <div
                key={tier.precision}
                className={cn('flex flex-col gap-0.5', index > 0 && 'mt-2')}
                data-testid="results-race-tier"
                data-precision={tier.precision}
              >
                {name !== null && (
                  <h4 id={id} className="px-2 pt-1 text-xs font-semibold">
                    {name}
                  </h4>
                )}
                <ol
                  className="flex flex-col gap-0.5"
                  aria-labelledby={name === null ? undefined : id}
                >
                  {tier.rows.map((row) => item(row, tier.margin))}
                </ol>
              </div>
            );
          })}
        </div>
      )}
      {metric === 'interactivity' && !racing && rows.length > 0 && (
        <div
          aria-hidden="true"
          className="mt-1 flex justify-between pr-2 pl-9 text-2xs tabular-nums md:pr-34"
        >
          <span className="text-muted-foreground">0</span>
          <span className="font-semibold text-destructive">{s.realTime}</span>
        </div>
      )}
      {unranked.length > 0 && !racing && (
        <p
          className="mx-2 mt-2.5 border-t border-border/50 pt-2 text-2xs text-muted-foreground"
          data-testid="results-race-unranked"
        >
          {s.notRanked(unranked)}
        </p>
      )}
    </section>
  );
}
