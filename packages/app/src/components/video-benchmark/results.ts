import { group as groupBy } from 'd3';
import { at, generationDuration, number, text, type Json } from './bundle';
import { costPerGpuHour, type CostTier } from './hardware';
import { clipsPerSecond, COST_TIERS, positive, wholeGpus, type VideoPoint } from './metrics';
import { gpuSecondsPerClip } from './comparison';
import { chipConfigKey, compareDeployments } from './deployment';
import { engineSort } from './engines';
import { optimizationsOf } from './optimizations';
import { DASHBOARD_SAMPLE_FLOOR, latestVideoCells, qualifies, RESULTS_HARDWARE } from './points';
import { precisionOf, REFERENCE_PRECISION } from './precision';
import type { ResultsEvidence } from './results-evidence';
import { workloadSize } from './workload-size';
import {
  comparePrecisions,
  countCurvesByPrecision,
  resolveEffectivePrecisions,
} from '@/lib/benchmarks/default-precisions';
import { getPrecisionLabel, PRECISION_OPTIONS, type Precision } from '@/lib/catalog/data-mappings';
import { isUnofficialRunParam } from '@/lib/routing/unofficial-run-param';
import {
  clipLength,
  isResultsXMetric,
  isResultsYMetric,
  type CostBasis,
  type ResultsClip,
  type ResultsXMetric,
  type ResultsYMetric,
} from './results-chart';

/** Listed before its first matched run so readers see it is coming; other hardware appears with data. */
const PLANNED_HARDWARE: readonly string[] = ['mi355x'];

export function resultsHardwareRoster(points: readonly Pick<VideoPoint, 'hardwareKey'>[]) {
  return RESULTS_HARDWARE.filter(
    (key) => PLANNED_HARDWARE.includes(key) || points.some((point) => point.hardwareKey === key),
  );
}

export const MAX_CHIP_CONFIGS = 4;
export interface ResultsState {
  model: string | null;
  workload: string | null;
  resolution: string | null;
  duration: number | null;
  mode: string | null;
  steps: number | null;
  /** Limits cells to one engine; null keeps every engine. */
  engine: string | null;
  /** Also plot lossy-optimization series; they never compete for a hardware's default line. */
  lossy: boolean;
  /**
   * Weight precisions the reader picked, as AgentX's `i_prec`. Empty is the default: BF16 plus
   * the named run's precisions, resolved by AgentX's `resolveEffectivePrecisions`.
   */
  precisions: string[];
  /** As-of execution date: each deployment's latest run measured on or before it. */
  date: string | null;
  /** Run on the selected date to view as of; null is that date's last run. */
  run: string | null;
  /** Chip configs whose runs the chart compares over time; empty shows the selected run. */
  configs: string[];
  compareFrom: string | null;
  compareTo: string | null;
  hidden: string[];
  deadlineSeconds: number;
  costTier: CostTier;
  /** The reader's own $/GPU/hr by hardware key, replacing the ownership rate under tier `u`. */
  userRates: Record<string, number>;
  /** The reader's $/kWh for the electricity-only tier `e`. */
  kwhPrice: number;
  unofficialRun: string | null;
  xMetric: ResultsXMetric;
  yMetric: ResultsYMetric;
  costBasis: CostBasis;
  optimal: boolean;
  /** `resultsPointKey` of the deployment whose detail view is open. */
  point: string | null;
}
export const DEFAULT_RESULTS_STATE: ResultsState = {
  model: null,
  workload: null,
  resolution: null,
  duration: null,
  mode: null,
  steps: null,
  engine: null,
  lossy: false,
  precisions: [],
  date: null,
  run: null,
  configs: [],
  compareFrom: null,
  compareTo: null,
  hidden: [],
  deadlineSeconds: 120,
  costTier: 'h',
  userRates: {},
  kwhPrice: 0.1,
  unofficialRun: null,
  xMetric: 'p50',
  yMetric: 'usdPerClip',
  costBasis: 'participating',
  optimal: true,
  point: null,
};
export const RESULTS_QUERY_PARAMS = [
  'r_model',
  'r_workload',
  'r_resolution',
  'r_duration',
  'r_mode',
  'r_steps',
  // Retired GPU-count filter: accepted so old links and API calls still work, then ignored.
  'r_gpus',
  'r_engine',
  'r_prec',
  // Retired engine comparison: accepted so old links and API calls still work, then ignored.
  'r_compare',
  'r_lossy',
  'r_date',
  'r_run',
  'r_configs',
  'r_from',
  'r_to',
  'r_hidden',
  'r_deadline',
  'r_tier',
  'r_rates',
  'r_kwh',
  // Retired profit estimator: accepted so old links and API calls still work, then ignored.
  'r_api',
  'r_price_t2v',
  'r_price_i2v',
  'r_price_r2v',
  'r_utilization',
  'r_x',
  'r_y',
  'r_basis',
  'r_optimal',
  'r_point',
  'unofficialrun',
  'unofficialruns',
] as const;

type ResultsParamField = Exclude<keyof ResultsState, 'unofficialRun' | 'costBasis'>;

/**
 * Each field's key in the /vgx address bar, named as the rest of the site names the same control:
 * `g_` for the model and run, the inference chart's `i_` keys, PowerX's video keys `i_vwork` and
 * `i_vx`, and `v_` for settings only VideoGenX has.
 */
const PAGE_PARAMS = {
  model: 'g_model',
  workload: 'i_vwork',
  resolution: 'v_resolution',
  duration: 'v_duration',
  mode: 'v_mode',
  steps: 'v_steps',
  engine: 'i_fw',
  lossy: 'v_lossy',
  precisions: 'i_prec',
  date: 'g_rundate',
  run: 'g_runid',
  configs: 'i_gpus',
  compareFrom: 'i_dstart',
  compareTo: 'i_dend',
  hidden: 'i_active',
  deadlineSeconds: 'v_deadline',
  costTier: 'v_tier',
  userRates: 'v_rates',
  kwhPrice: 'v_kwh',
  xMetric: 'i_vx',
  yMetric: 'i_metric',
  optimal: 'i_optimal',
  point: 'v_point',
} as const satisfies Record<ResultsParamField, string>;

/** The API's key for each field, which /vgx also used before it took the site's names. */
const API_PARAMS = {
  model: 'r_model',
  workload: 'r_workload',
  resolution: 'r_resolution',
  duration: 'r_duration',
  mode: 'r_mode',
  steps: 'r_steps',
  engine: 'r_engine',
  lossy: 'r_lossy',
  precisions: 'r_prec',
  date: 'r_date',
  run: 'r_run',
  configs: 'r_configs',
  compareFrom: 'r_from',
  compareTo: 'r_to',
  hidden: 'r_hidden',
  deadlineSeconds: 'r_deadline',
  costTier: 'r_tier',
  userRates: 'r_rates',
  kwhPrice: 'r_kwh',
  xMetric: 'r_x',
  yMetric: 'r_y',
  optimal: 'r_optimal',
  point: 'r_point',
} as const satisfies Record<ResultsParamField, string>;

const PAGE_PARAM_KEYS: ReadonlySet<string> = new Set(Object.values(PAGE_PARAMS));

/** A results key of the /vgx address bar, including an old link's `r_` key. */
export const isResultsParam = (key: string) => PAGE_PARAM_KEYS.has(key) || key.startsWith('r_');

/** The inference chart's `i_metric` values carry a `y_` prefix; so do /vgx's. */
const Y_METRIC_PREFIX = 'y_';

/** Reads the page's keys, an old /vgx link's `r_` keys, or the API's `r_` keys. */
export function parseResultsState(search: string | URLSearchParams): ResultsState {
  const s = typeof search === 'string' ? new URLSearchParams(search) : search;
  const get = (field: ResultsParamField) => s.get(PAGE_PARAMS[field]) ?? s.get(API_PARAMS[field]);
  const overlay =
    s.get('unofficialruns') ??
    s.get('unofficialrun') ??
    [...s].find(([key, value]) => isUnofficialRunParam(key) && value)?.[1] ??
    null;
  const x = get('xMetric');
  const pageY = s.get(PAGE_PARAMS.yMetric);
  const y = pageY?.startsWith(Y_METRIC_PREFIX)
    ? pageY.slice(Y_METRIC_PREFIX.length)
    : get('yMetric');
  const numeric = (field: ResultsParamField, fallback: number | null) => {
    const value = get(field);
    if (value === null || value.trim() === '') return fallback;
    const n = Number(value);
    return Number.isFinite(n) && n > 0 ? n : fallback;
  };
  const list = (field: ResultsParamField) => [
    ...new Set((get(field) ?? '').split(',').filter(Boolean)),
  ];
  // `i_active` lists the hardware shown, as on the inference chart; the API's `r_hidden` the hardware hidden.
  const active = s.get(PAGE_PARAMS.hidden);
  return {
    model: get('model') || null,
    workload: get('workload') || null,
    resolution: get('resolution') || null,
    duration: numeric('duration', null),
    mode: get('mode') || null,
    steps: numeric('steps', null),
    engine: get('engine') || null,
    lossy: get('lossy') === '1',
    precisions: [
      ...new Set(
        (get('precisions') ?? '')
          .split(',')
          .map((precision) => precision.trim().toLowerCase())
          .filter((precision) => (PRECISION_OPTIONS as readonly string[]).includes(precision)),
      ),
    ],
    date: get('date') || null,
    run: /^[1-9]\d*$/u.test(get('run') ?? '') ? get('run') : null,
    configs: list('configs').slice(0, MAX_CHIP_CONFIGS),
    compareFrom: get('compareFrom') || null,
    compareTo: get('compareTo') || null,
    hidden: active
      ? RESULTS_HARDWARE.filter((key) => !active.split(',').includes(key))
      : [...new Set((s.get(API_PARAMS.hidden) ?? '').split(',').filter(Boolean))],
    deadlineSeconds: numeric('deadlineSeconds', 120)!,
    costTier: COST_TIERS.find((tier) => tier === get('costTier')) ?? 'h',
    userRates: Object.fromEntries(
      (get('userRates') ?? '')
        .split(',')
        .map((pair) => pair.split(':'))
        .flatMap(([key, rate]) => (key && positive(Number(rate)) ? [[key, Number(rate)]] : [])),
    ),
    kwhPrice: numeric('kwhPrice', DEFAULT_RESULTS_STATE.kwhPrice)!,
    unofficialRun: /^[1-9]\d*$/u.test(overlay ?? '') ? overlay : null,
    xMetric: isResultsXMetric(x) ? x : DEFAULT_RESULTS_STATE.xMetric,
    yMetric: isResultsYMetric(y) ? y : DEFAULT_RESULTS_STATE.yMetric,
    costBasis: 'participating',
    optimal: get('optimal') !== '0',
    point: get('point') || null,
  };
}

/**
 * The query of a state, with the page's keys or the API's (`names`); a field at its default is
 * left out, as `parseResultsState` restores it.
 */
export function resultsSearch(state: ResultsState, names: 'page' | 'api' = 'page'): string {
  const page = names === 'page';
  const keys = page ? PAGE_PARAMS : API_PARAMS;
  const changed = <K extends keyof ResultsState>(key: K) =>
    state[key] === DEFAULT_RESULTS_STATE[key] ? null : state[key];
  const hidden = new Set(state.hidden);
  const shown = RESULTS_HARDWARE.filter((key) => !hidden.has(key));
  const yMetric = changed('yMetric');
  const fields: Record<ResultsParamField, string | number | null> = {
    model: state.model,
    workload: state.workload,
    resolution: state.resolution,
    duration: state.duration,
    mode: state.mode,
    steps: state.steps,
    engine: state.engine,
    lossy: state.lossy ? 1 : null,
    precisions: state.precisions.join(',') || null,
    date: state.date,
    run: state.run,
    configs: state.configs.join(',') || null,
    compareFrom: state.compareFrom,
    compareTo: state.compareTo,
    hidden:
      state.hidden.length === 0 ? null : page ? shown.join(',') || null : state.hidden.join(','),
    deadlineSeconds: changed('deadlineSeconds'),
    costTier: changed('costTier'),
    userRates:
      Object.entries(state.userRates)
        .map(([key, rate]) => `${key}:${rate}`)
        .join(',') || null,
    kwhPrice: changed('kwhPrice'),
    xMetric: changed('xMetric'),
    yMetric: yMetric && page ? `${Y_METRIC_PREFIX}${yMetric}` : yMetric,
    optimal: state.optimal ? null : 0,
    point: state.point,
  };
  const s = new URLSearchParams();
  for (const [field, value] of Object.entries(fields) as [
    ResultsParamField,
    string | number | null,
  ][])
    if (value !== null) s.set(keys[field], String(value));
  if (state.unofficialRun) s.set('unofficialruns', state.unofficialRun);
  return s.toString();
}

/** `Wan-AI/Wan2.2-T2V-A14B-Diffusers` becomes `wan2.2-t2v-a14b-diffusers`. */
const modelSlug = (model: string) =>
  model
    .slice(model.lastIndexOf('/') + 1)
    .toLowerCase()
    .replaceAll(/[^a-z0-9.]+/gu, '-')
    .replaceAll(/^-+|-+$/gu, '');

/** Workload keys already parsed: every point of a workload shares its key, and a render reads them all. */
const parsedWorkloads = new Map<string, Json>();

/** The canonical identity a workload key encodes, { plan, semantics }; null for a key without one. */
export function workloadIdentity(key: string | null | undefined): Json {
  if (!key) return null;
  const kept = parsedWorkloads.get(key);
  if (kept !== undefined) return kept;
  let identity: Json = null;
  try {
    identity = JSON.parse(key) as Json;
  } catch {
    /* Old sources have no canonical metadata. */
  }
  // History can page through many workloads; the handful on screen is parsed again after a reset.
  if (parsedWorkloads.size >= 256) parsedWorkloads.clear();
  parsedWorkloads.set(key, identity);
  return identity;
}

export function resultMetadata(point: VideoPoint) {
  const identity = workloadIdentity(point.workloadKey);
  const plan = at(identity, 'plan');
  const generation = at(plan, 'generation');
  const width = number(at(generation, 'width')),
    height = number(at(generation, 'height'));
  return {
    model: text(at(plan, 'model_id')) || point.model,
    resolution: positive(width) && positive(height) ? `${width}×${height}` : null,
    duration: generationDuration(generation) ?? point.durationSeconds,
    steps: number(at(generation, 'num_inference_steps')),
    fps: number(at(generation, 'fps')),
    size: workloadSize(plan),
    measurementBoundary: text(at(identity, 'semantics', 'boundary')) || null,
    mode: point.results?.mode ?? (text(at(generation, 'mode')) || text(at(plan, 'mode')) || null),
    engine: point.results?.engine ?? null,
    optimizations: optimizationsOf(point),
    precision: precisionOf(point),
    date: point.observedAt?.slice(0, 10) ?? null,
  };
}

/** "FP8" beside a cell served in another precision than the BF16 reference; null for BF16. */
export function precisionTag(point: Pick<VideoPoint, 'results'>): string | null {
  const precision = precisionOf(point);
  return precision === REFERENCE_PRECISION ? null : getPrecisionLabel(precision as Precision);
}

/** A workload's settings in one line: resolution, delivered clip length, steps and mode. */
export function workloadSettings(
  point: VideoPoint,
  s: { stepsUnit: string; clipLength: (clip: ResultsClip) => string },
): string {
  const metadata = resultMetadata(point);
  const clip = clipLength(point.frameCount, metadata.fps);
  return [
    metadata.resolution,
    clip && s.clipLength(clip),
    metadata.steps === null ? null : `${metadata.steps} ${s.stepsUnit}`,
    metadata.mode?.toUpperCase(),
  ]
    .filter(Boolean)
    .join(' · ');
}

/** How workload settings read in each language, on /vgx and in PowerX's workload menu. */
export const WORKLOAD_SETTINGS_COPY = {
  en: {
    stepsUnit: 'steps',
    clipLength: ({ seconds, frames, fps }: ResultsClip) =>
      `${seconds} s (${frames} frames at ${fps} fps)`,
  },
  zh: {
    stepsUnit: '步',
    clipLength: ({ seconds, frames, fps }: ResultsClip) =>
      `${seconds} s（${frames} 帧，${fps} fps）`,
  },
} as const;

/** One model's workloads as its menu names them: by resolution, unless two share one. */
export function workloadMenuLabels(points: readonly VideoPoint[], locale: 'en' | 'zh'): string[] {
  const resolutions = points.map((point) => resultMetadata(point).resolution);
  const unique = resolutions.every(Boolean) && new Set(resolutions).size === points.length;
  return points.map((point, index) =>
    unique ? resolutions[index]! : workloadSettings(point, WORKLOAD_SETTINGS_COPY[locale]),
  );
}

/** The selected workload in one line: model, then its settings. */
export function workloadSummary(
  point: VideoPoint,
  s: { stepsUnit: string; clipLength: (clip: ResultsClip) => string },
): string {
  return [resultMetadata(point).model, workloadSettings(point, s)].filter(Boolean).join(' · ');
}
export interface ResultCost {
  perVideo: number;
  perVideoSecond: number | null;
  perHour: number;
}
export interface ResultCell {
  overlay: boolean;
  point: VideoPoint;
  metadata: ReturnType<typeof resultMetadata>;
  clipsPerSecond: number | null;
  videoSecondsPerSecond: number | null;
  joulesPerClip: number | null;
  joulesPerFrame: number | null;
  /** GPU-seconds one valid clip took, wall-based like the cost. */
  gpuSecondsPerClip: number | null;
  deliveryP50: number | null;
  /** Fastest and slowest valid clip; 20 clips support a range, not a tail percentile. */
  deliveryMin: number | null;
  deliveryMax: number | null;
  deadlineAttainment: number | null;
  deadlineGoodput: number | null;
  cost: Record<'participating' | 'allocated', ResultCost | null>;
  evidence: ResultsEvidence | null;
}
function resultCell(point: VideoPoint, state: ResultsState): ResultCell {
  const metadata = resultMetadata(point);
  const perSecond = clipsPerSecond(point);
  const videoSecondsPerSecond = positive(point.videoSecondsPerHour)
    ? point.videoSecondsPerHour / 3600
    : null;
  const joulesPerClip = positive(point.energyKj) ? point.energyKj * 1000 : null;
  const cost = (gpuCount: number | null): ResultCost | null => {
    if (
      !wholeGpus(gpuCount) ||
      (positive(point.participating) && gpuCount < point.participating) ||
      perSecond === null
    )
      return null;
    if (state.costTier === 'e') {
      // Metered on the boards that served the request: no GPU-count term, and reserved idle
      // boards were not metered, so a larger allocation has no electricity cost to show.
      if (gpuCount !== point.participating || joulesPerClip === null || !positive(point.avgPowerW))
        return null;
      const perVideo = (joulesPerClip / 3.6e6) * state.kwhPrice;
      return {
        perVideo,
        perVideoSecond: positive(point.videoSecondsPerHour)
          ? (perVideo * perSecond * 3600) / point.videoSecondsPerHour
          : null,
        perHour: (point.avgPowerW / 1000) * state.kwhPrice,
      };
    }
    const hourly = point.hardwareKey
      ? costPerGpuHour(point.hardwareKey, state.costTier, state.userRates)
      : null;
    if (hourly === null) return null;
    const perHour = gpuCount * hourly,
      perVideo = perHour / (perSecond * 3600);
    return {
      perVideo,
      perVideoSecond: positive(point.videoSecondsPerHour)
        ? perHour / point.videoSecondsPerHour
        : null,
      perHour,
    };
  };
  const participating = cost(point.participating),
    allocated = cost(point.allocated);
  const times = point.results?.latencies?.length === point.valid ? point.results.latencies : null;
  const delivered = times ? times.filter((t) => t <= state.deadlineSeconds).length : null;
  return {
    // A preview's run ID is a label, so it never names the selected run, whatever it reads.
    overlay: !point.preview && point.runId === state.unofficialRun,
    point,
    metadata,
    clipsPerSecond: perSecond,
    videoSecondsPerSecond,
    joulesPerClip,
    gpuSecondsPerClip: gpuSecondsPerClip(point),
    joulesPerFrame:
      joulesPerClip !== null && positive(point.frameCount)
        ? joulesPerClip / point.frameCount
        : null,
    deliveryP50: point.results
      ? (point.results.clientP50 ?? null)
      : metadata.measurementBoundary === 'submit_to_downloaded_media'
        ? point.p50
        : null,
    deliveryMin: times?.[0] ?? null,
    deliveryMax: times?.at(-1) ?? null,
    deadlineAttainment:
      delivered !== null && positive(point.valid) ? delivered / point.valid : null,
    deadlineGoodput:
      delivered !== null && positive(point.wallSeconds) ? delivered / point.wallSeconds : null,
    cost: { participating, allocated },
    evidence: point.results ?? null,
  };
}

const values = <T extends string | number>(items: (T | null)[]) => [
  ...new Set(items.filter((x): x is T => x !== null)),
];
/**
 * Chip configs in selection order, keeping only the first selected engine on each GPU, so
 * Chip config history never puts two serving engines on one GPU.
 */
export function oneEnginePerGpu<T extends { point: VideoPoint }>(configs: readonly T[]): T[] {
  const engines = new Map<string | null, string | null>();
  return configs.filter(({ point }) => {
    const engine = point.results?.engine ?? null;
    if (!engines.has(point.hardwareKey)) engines.set(point.hardwareKey, engine);
    return engines.get(point.hardwareKey) === engine;
  });
}

/** Newest cell per workload, hardware, deployment and concurrency; engines never replace each other. */
export const latestResultCells = (input: VideoPoint[]) =>
  [...groupBy(input, (point) => point.workloadKey).values()].flatMap(latestVideoCells);

/** One published official run of the selected workload, in measurement order. */
export interface ResultsRun {
  id: string;
  /** Execution date of the run's first observation, YYYY-MM-DD. */
  date: string;
}

/** Runs ordered by first observation, ties broken by GitHub run ID. */
function workloadRuns(points: readonly VideoPoint[]): ResultsRun[] {
  const first = new Map<string, string>();
  for (const point of points) {
    const observed = point.observedAt ?? '';
    const seen = first.get(point.runId);
    if (seen === undefined || observed < seen) first.set(point.runId, observed);
  }
  return [...first]
    .toSorted(([a, aAt], [b, bAt]) => aAt.localeCompare(bAt) || Number(a) - Number(b))
    .map(([id, observed]) => ({ id, date: observed.slice(0, 10) }));
}

/** Workloads by `shapeOf`, the one most hardware types cover first. */
function byCoverage(cohort: VideoPoint[], shapeOf: (point: VideoPoint) => string): string[] {
  const coverage = new Map<string, Set<string>>();
  for (const p of cohort)
    coverage.set(shapeOf(p), (coverage.get(shapeOf(p)) ?? new Set()).add(p.hardwareKey!));
  return [...coverage].toSorted((a, b) => b[1].size - a[1].size).map(([shape]) => shape);
}

export function resultProjection(
  points: VideoPoint[],
  state: ResultsState,
  namedPoints: VideoPoint[] = [],
) {
  // A preview result is a vendor's own run. It decides nothing below: CI runs alone pick the
  // workload, its version, the precisions, the runs and every option. It only joins `cells`.
  const previews = points.filter((p) => p.preview && qualifies(p));
  const qualified = points.filter((p) => !p.preview && qualifies(p));
  const named =
    state.unofficialRun === null
      ? []
      : [
          ...new Map(
            [...qualified, ...namedPoints]
              .filter((point) => point.runId === state.unofficialRun && qualifies(point))
              .map((point) => [point.id, point]),
          ).values(),
        ];
  const approvedIds = new Set(qualified.map((point) => point.id));
  const available = [...qualified, ...named.filter((point) => !approvedIds.has(point.id))];
  const metadata = available.map(resultMetadata);
  // Share a model slug or a source point ID, not the canonical JSON containing every prompt and seed.
  // Comparison still uses the complete canonical identity after resolving the selector.
  const workloads = new Map<
    string,
    { key: string; label: string; model: string; slug: string; shape: string }
  >();
  for (const point of available)
    if (!workloads.has(point.workloadKey!)) {
      // The plan's model, as the workload selector names it.
      const { model } = resultMetadata(point);
      workloads.set(point.workloadKey!, {
        key: point.id,
        label: point.workload,
        model,
        slug: modelSlug(model),
        // The fields the menu label prints, apart from either language's wording.
        shape: workloadSummary(point, { stepsUnit: '', clipLength: JSON.stringify }),
      });
    }
  // A workload is what its summary names. Identities the summary cannot tell apart, such as a
  // later prompt set, are versions of one workload, and the run in view decides which one shows.
  const shapeOf = (p: VideoPoint) => workloads.get(p.workloadKey!)!.shape;
  // Each workload's newest version: its latest approved observation, else a named run's.
  const newest = new Map<string, VideoPoint>();
  for (const point of available) {
    const kept = newest.get(shapeOf(point));
    if (!kept || (approvedIds.has(point.id) && (point.observedAt ?? '') > (kept.observedAt ?? '')))
      newest.set(shapeOf(point), point);
  }
  const matchesWorkload = (p: VideoPoint) => {
    const m = resultMetadata(p);
    return (
      (!state.model || m.model === state.model) &&
      (!state.resolution || m.resolution === state.resolution) &&
      (state.duration === null || m.duration === state.duration) &&
      (!state.mode || m.mode === state.mode) &&
      (state.steps === null || m.steps === state.steps)
    );
  };
  const matchesEngine = (p: VideoPoint) =>
    !state.engine || resultMetadata(p).engine === state.engine;
  // The engine has no say in which workload is selected; it only narrows that workload's
  // cells. Otherwise picking an engine could move the page to a workload that lacks the others.
  const candidates = qualified.filter(matchesWorkload);
  const namedCandidates = named.filter(matchesWorkload);
  const preferred =
    byCoverage(candidates.length > 0 ? candidates : namedCandidates, shapeOf)[0] ?? null;
  const matches = candidates.filter(matchesEngine);
  const namedMatches = namedCandidates.filter(matchesEngine);
  // A model slug is the readable selector of that model's best-covered official workload. It
  // ignores the filters, so a link keeps its workload when they change. Every other workload,
  // including one only a named run publishes, shares a point ID.
  const ranked = byCoverage(qualified, shapeOf);
  const slugged = (slug: string) =>
    ranked.find((shape) => workloads.get(newest.get(shape)!.workloadKey!)!.slug === slug) ?? null;
  const picked = available.find((point) => point.id === state.workload);
  const shape =
    state.workload === null ? preferred : picked ? shapeOf(picked) : slugged(state.workload);
  const inShape = (p: VideoPoint) => shapeOf(p) === shape;
  // Precision narrows the workload's cells as AgentX's selector does, never which workload is
  // selected: BF16 unless the reader picks, plus a named run's own precisions so it still shows.
  const workloadCells = available.filter(inShape);
  const availablePrecisions = values(workloadCells.map(precisionOf)).toSorted(comparePrecisions);
  const precisions = resolveEffectivePrecisions({
    selectedPrecisions: state.precisions,
    availablePrecisions,
    curveCounts: countCurvesByPrecision(
      workloadCells.map((p) => ({
        precision: precisionOf(p),
        hardware: p.hardwareKey ?? '',
        framework: resultMetadata(p).engine ?? '',
        spec_method: '',
        disagg: false,
      })),
    ),
    unofficialPrecisions: named.filter(inShape).map(precisionOf),
    explicit: state.precisions.length > 0,
    modelDefaultPrecisions: [REFERENCE_PRECISION],
  });
  const matchesPrecision = (p: VideoPoint) => precisions.includes(precisionOf(p));
  // A named run is compared with its own version only, so it also fixes the runs on offer.
  const namedKey = named.find(inShape)?.workloadKey;
  const official = matches.filter(
    (p) =>
      inShape(p) &&
      (namedKey === undefined || p.workloadKey === namedKey) &&
      p.runId !== state.unofficialRun &&
      matchesPrecision(p),
  );
  // Every version's runs, so an older version stays one Run date away.
  const runs = workloadRuns(official);
  const asOf = state.date === null ? runs : runs.filter((r) => r.date <= state.date!);
  const day = asOf.at(-1)?.date ?? runs[0]?.date ?? null;
  const dayRuns = runs.filter((r) => r.date === day);
  const run = dayRuns.find((r) => r.id === state.run) ?? dayRuns.at(-1) ?? null;
  const shownRuns = new Set(
    runs.slice(0, run === null ? 0 : runs.indexOf(run) + 1).map((r) => r.id),
  );
  // Cells of two versions never share a chart: the selected run's version is the one in view.
  const workloadKey =
    namedKey ??
    official.find((p) => p.runId === run?.id)?.workloadKey ??
    (shape === null ? null : newest.get(shape)!.workloadKey!);
  const inView = official.filter((p) => p.workloadKey === workloadKey);
  const chipConfigs = [...new Map(inView.map((p) => [chipConfigKey(p), p]))]
    .map(([key, point]) => ({ key, point }))
    .toSorted((a, b) => compareDeployments(a.point, b.point) || a.key.localeCompare(b.key));
  // A key this workload does not offer (an old share link) compares nothing, so the run shows.
  const configs = oneEnginePerGpu(
    state.configs.flatMap((key) => chipConfigs.filter((config) => config.key === key)),
  ).map(({ key }) => key);
  const comparedRuns = groupBy(
    inView.filter((p) => {
      const date = p.observedAt?.slice(0, 10) ?? '';
      return (
        configs.includes(chipConfigKey(p)) &&
        (state.compareFrom === null || date >= state.compareFrom) &&
        (state.compareTo === null || date <= state.compareTo)
      );
    }),
    (p) => p.runId,
  );
  const history = [
    ...[...comparedRuns.values()].flatMap(latestResultCells),
    ...latestResultCells(
      namedMatches.filter(
        (p) =>
          p.workloadKey === workloadKey &&
          configs.includes(chipConfigKey(p)) &&
          matchesPrecision(p),
      ),
    ),
  ].map((p) => resultCell(p, state));
  // Preview results show beside the latest run only, and only for hardware no CI run of this
  // workload measured in any engine or precision, so they never replace a CI cell or show
  // without one.
  const measured = new Set(
    qualified.filter((p) => p.workloadKey === workloadKey).map((p) => p.hardwareKey),
  );
  const shownPreviews =
    run === runs.at(-1)
      ? previews.filter(
          (p) =>
            p.workloadKey === workloadKey &&
            matchesEngine(p) &&
            matchesPrecision(p) &&
            !measured.has(p.hardwareKey),
        )
      : [];
  const cells = latestResultCells(
    [...inView.filter((p) => shownRuns.has(p.runId)), ...shownPreviews].filter(
      (p) => !state.hidden.includes(p.hardwareKey ?? ''),
    ),
  ).map((p) => resultCell(p, state));
  const overlayCells = latestResultCells(
    namedMatches.filter(
      (p) =>
        p.workloadKey === workloadKey &&
        matchesPrecision(p) &&
        !state.hidden.includes(p.hardwareKey ?? ''),
    ),
  ).map((p) => resultCell(p, state));
  // The other workloads' cells, each at its newest version; the selected workload's are `cells`.
  const workloadMix = latestResultCells(
    qualified.filter((point) => {
      const m = resultMetadata(point);
      return (
        !inShape(point) &&
        point.workloadKey === newest.get(shapeOf(point))!.workloadKey &&
        (!state.model || m.model === state.model) &&
        (!state.engine || m.engine === state.engine) &&
        matchesPrecision(point) &&
        (state.date === null || day === null || (m.date !== null && m.date <= day)) &&
        !state.hidden.includes(point.hardwareKey ?? '') &&
        point.runId !== state.unofficialRun
      );
    }),
  ).map((point) => resultCell(point, state));
  return {
    state: {
      ...state,
      workload: workloadKey === null ? state.workload : workloads.get(workloadKey)!.key,
      configs,
    },
    cells,
    overlayCells,
    workloadMix,
    workloadKey,
    /** Each available workload's compact key (its options.workloads key), by canonical key. */
    compactWorkloadKeys: new Map([...workloads].map(([canonical, { key }]) => [canonical, key])),
    /** The precisions shown: the reader's valid picks, else the resolved default. */
    precisions,
    runs,
    run,
    chipConfigs,
    history,
    options: {
      models: values(metadata.map((m) => m.model)),
      resolutions: values(metadata.map((m) => m.resolution)),
      durations: values(metadata.map((m) => m.duration)),
      modes: values(metadata.map((m) => m.mode)),
      steps: values(metadata.map((m) => m.steps)),
      gpuCounts: values(available.map((p) => p.participating)),
      // The selected workload's engines, before the engine filter: another workload's
      // engine would offer a choice this cohort cannot show.
      engines: values(
        available.filter((p) => p.workloadKey === workloadKey).map((p) => resultMetadata(p).engine),
      ).toSorted((a, b) => engineSort(a) - engineSort(b)),
      precisions: availablePrecisions,
      dates: values(runs.map((r) => r.date)),
      // One entry per workload, at the version in view: the selected one's, else its newest.
      workloads: [...newest]
        .map(([of, point]) => ({
          of,
          ...workloads.get(of === shape ? workloadKey! : point.workloadKey!)!,
        }))
        .filter(({ model }) => !state.model || model === state.model)
        .map(({ of, key, label, slug }) => ({
          key,
          label,
          ...(slug && slugged(slug) === of ? { slug } : {}),
        })),
    },
    excludedCount: points.length - qualified.length - previews.length,
    sampleFloor: DASHBOARD_SAMPLE_FLOOR,
    scheduledClips: 20,
    roster: resultsHardwareRoster([...available, ...previews]),
  };
}
