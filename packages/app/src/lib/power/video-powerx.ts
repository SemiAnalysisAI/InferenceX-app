import type { HardwareConfig, InferenceData } from '@/components/inference/types';
import { detailLinks } from '@/components/video-benchmark/detail-links';
import { hardwareLabel } from '@/components/video-benchmark/hardware';
import { runtimeLabel } from '@/components/video-benchmark/optimizations';
import { positive, wholeGpus, type VideoPoint } from '@/components/video-benchmark/metrics';
import {
  DEFAULT_RESULTS_STATE,
  resultProjection,
  workloadMenuLabels,
  type ResultCell,
} from '@/components/video-benchmark/results';
import {
  chartedCells,
  resultsPointKey,
  RESULTS_X_METRICS,
  RESULTS_Y_METRICS,
} from '@/components/video-benchmark/results-chart';
import { mostCoveredConcurrency } from '@/components/inference/utils/powerTimeline';
import { getGpuSpecs, getHardwareConfig, getModelSortIndex } from '@/lib/catalog/constants';
import { Scenario } from '@/lib/catalog/data-mappings';
import { chartMetric } from '@/lib/charts/chart-utils';
import { localePath, type Locale } from '@/lib/i18n/i18n';
import { modelVideoSystemPower } from '@/lib/power/modeled-system-power';
import { modeledFacilityWattsPerGpu, modeledItWattsPerGpu } from '@/lib/power/power-basis';

/**
 * VideoGenX measured GPU power as PowerX rows: the `video` scenario kind.
 *
 * The cells are /vgx's own: `resultProjection` of one model and workload, cut by `chartedCells`
 * under /vgx's default chart selection, so each GPU shows the one engine /vgx draws for it (the
 * BF16 winner) and no view compares engines. Values come only from what History recorded for a
 * cell whose power passed `cellPower`; a cell without valid power keeps its row and carries no
 * measured field, so it is listed as unplotted instead of drawn at zero.
 */

/** The video scenario's x axes, as agentic swaps in its own: /vgx's two plus its throughput. */
export const VIDEO_POWERX_X_METRICS = ['p50', 'videosPerGpuHour', 'gpus'] as const;
export type VideoPowerXXMetric = (typeof VIDEO_POWERX_X_METRICS)[number];
export const VIDEO_POWERX_DEFAULT_X: VideoPowerXXMetric = 'p50';

export const isVideoPowerXXMetric = (
  value: string | null | undefined,
): value is VideoPowerXXMetric =>
  (VIDEO_POWERX_X_METRICS as readonly string[]).includes(value ?? '');

const X_METRICS = {
  p50: RESULTS_X_METRICS.p50,
  videosPerGpuHour: RESULTS_Y_METRICS.videosPerGpuHour,
  gpus: RESULTS_X_METRICS.gpus,
} as const;

/** The x field a video point stores each axis under; also the chart's `x_scale_field`. */
export const VIDEO_X_FIELDS = {
  p50: 'video_clip_p50_s',
  videosPerGpuHour: 'video_videos_per_gpu_hour',
  gpus: 'video_gpus',
} as const satisfies Record<VideoPowerXXMetric, string>;

export function videoXAxisLabel(x: VideoPowerXXMetric, locale: 'en' | 'zh'): string {
  const metric = X_METRICS[x];
  return metric.unit ? `${metric.label[locale]} (${metric.unit})` : metric.label[locale];
}

export function videoXAxisName(x: VideoPowerXXMetric, locale: 'en' | 'zh'): string {
  return X_METRICS[x].label[locale];
}

/** The X-Axis Metric menu's names: short enough for the Chart Config cell at every width. */
const X_OPTION_NAMES = {
  p50: { en: 'Clip time (P50)', zh: '单条视频耗时（P50）' },
  videosPerGpuHour: { en: 'Videos per GPU-hour', zh: '每 GPU 小时视频数' },
  gpus: { en: 'GPUs per deployment', zh: '每部署 GPU 数' },
} as const satisfies Record<VideoPowerXXMetric, Record<'en' | 'zh', string>>;

export const videoXAxisOption = (x: VideoPowerXXMetric, locale: 'en' | 'zh'): string =>
  X_OPTION_NAMES[x][locale];

/** Lower is better for clip time and GPU count, higher for videos per GPU-hour. */
export const videoXBetter = (x: VideoPowerXXMetric) => X_METRICS[x].better;

export type VideoWorkloadOption = ReturnType<
  typeof resultProjection
>['options']['workloads'][number];

export interface VideoPowerXSelection {
  model: string;
  /** A /vgx workload key or model slug; null is /vgx's best-covered workload of the model. */
  workload: string | null;
  precisions: readonly string[];
}

/**
 * One model's workload as /vgx projects it, cut to the engine /vgx draws on each GPU; its
 * workloads carry the label /vgx's menu shows.
 */
export function videoPowerXCells(
  points: VideoPoint[],
  selection: VideoPowerXSelection,
  locale: Locale = 'en',
) {
  const projection = resultProjection(points, {
    ...DEFAULT_RESULTS_STATE,
    model: selection.model,
    workload: selection.workload,
    precisions: [...selection.precisions],
  });
  const { workloads } = projection.options;
  const byId = new Map(points.map((point) => [point.id, point]));
  const labels = workloadMenuLabels(
    workloads.map(({ key }) => byId.get(key)!),
    locale,
  );
  return {
    projection,
    cells: chartedCells(projection, projection.state),
    workloads: workloads.map((workload, index) => ({ ...workload, label: labels[index]! })),
    workload: projection.state.workload,
  };
}

/**
 * The video models PowerX offers and each one's precisions across its workloads, as the
 * `video-clip` scenario of the filter's availability.
 */
export function videoPowerXAvailability(
  points: VideoPoint[],
): { model: string; sequence: typeof Scenario.VideoClip; precisions: string[] }[] {
  const all = resultProjection(points, DEFAULT_RESULTS_STATE);
  return all.options.models.map((model) => {
    const { workloads } = videoPowerXCells(points, { model, workload: null, precisions: [] });
    const precisions = workloads.flatMap(
      (workload) =>
        videoPowerXCells(points, { model, workload: workload.key, precisions: [] }).projection
          .options.precisions,
    );
    return { model, sequence: Scenario.VideoClip, precisions: [...new Set(precisions)] };
  });
}

/** Per-GPU rates over the GPUs that generated the clip, as /vgx's default basis. */
const BASIS = { basis: 'participating' } as const;

/** Per-GPU W, the same denominator token rows use: the boards that generated the clip. */
function powerPerGpu(cell: ResultCell): number | null {
  const { avgPowerW, participating } = cell.point;
  return positive(avgPowerW) && wholeGpus(participating) ? avgPowerW / participating : null;
}

/** The cell's power only when History recorded it valid; never a modeled or zero stand-in. */
export function videoCellPowerValid(cell: ResultCell): boolean {
  return (
    cell.evidence?.powerValid !== false && cell.joulesPerClip !== null && powerPerGpu(cell) !== null
  );
}

/** Video rows carry no token metrics; the chart reads a metric only where a row has its field. */
type VideoInferenceData = Omit<
  InferenceData,
  'tpPerGpu' | 'tpPerMw' | 'costh' | 'costr' | 'costhi' | 'costri'
>;

/**
 * The token boundaries for one clip: the deployment's modeled IT and facility power, and the
 * rated bounds, each scaled from the measured kJ per clip by its watts over the measured GPU
 * watts, as token rows scale J per token.
 */
function videoBoundaryFields(
  hardware: string,
  gpus: number,
  wattsPerGpu: number,
  kjPerClip: number,
  specs: { tdp: number | null; power: number },
): Partial<InferenceData> {
  const modeledSystemPower = modelVideoSystemPower(hardware, gpus, wattsPerGpu);
  const it = modeledItWattsPerGpu({ modeledSystemPower });
  const facility = modeledFacilityWattsPerGpu({ modeledSystemPower });
  const perClip = (watts: number | null) =>
    positive(watts) ? chartMetric((kjPerClip * watts) / wattsPerGpu) : undefined;
  const fields: Partial<InferenceData> = {
    modeledSystemPower,
    gpuProvisionedKjPerClip: perClip(specs.tdp),
    utilityProvisionedKjPerClip: perClip(specs.power * 1000),
  };
  if (it !== null) {
    fields.itModeledWatts = chartMetric(it);
    fields.itModeledKjPerClip = perClip(it);
  }
  if (facility !== null) {
    fields.utilityModeledWatts = chartMetric(facility);
    fields.utilityModeledKjPerClip = perClip(facility);
  }
  // The chart reads a metric where a row has its key, so an absent bound has no key at all.
  return Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined));
}

export function videoPowerXPoint(cell: ResultCell, x: VideoPowerXXMetric): InferenceData | null {
  const hardware = cell.point.hardwareKey;
  const engine = cell.metadata.engine;
  const xValue = X_METRICS[x].value(cell, BASIS);
  if (!hardware || !engine || xValue === null || !Number.isFinite(xValue)) return null;
  const hwKey = `${hardware}_${engine}`;
  const watts = powerPerGpu(cell);
  const specs = getGpuSpecs(hwKey);
  const tdp = specs.tdp ?? 0;
  const valid = videoCellPowerValid(cell);
  const peak = cell.evidence?.peakPowerW;
  const point: VideoInferenceData = {
    x: xValue,
    y: 0,
    hwKey,
    framework: engine,
    model: cell.point.model,
    date: cell.metadata.date ?? '',
    tp: cell.point.participating ?? 0,
    conc: cell.point.concurrency ?? 0,
    precision: cell.metadata.precision,
    run_url: detailLinks(cell.point).find((link) => link.action === 'run')?.href,
    video: {
      key: resultsPointKey(cell),
      id: cell.point.id,
      runId: cell.point.runId,
      artifactId: cell.point.artifactId,
      cell: cell.point.cell,
      allocated: cell.point.allocated,
      validClips: cell.point.valid,
      p50Seconds: X_METRICS.p50.value(cell, BASIS),
      videosPerGpuHour: X_METRICS.videosPerGpuHour.value(cell, BASIS),
      powerValid: valid,
      powerSamples: cell.evidence?.powerSamples ?? null,
      peakWattsPerGpu:
        valid && positive(peak) && wholeGpus(cell.point.participating)
          ? peak / cell.point.participating
          : null,
      enforcedLimitWattsPerGpu:
        positive(cell.point.enforcedLimitW) && wholeGpus(cell.point.participating)
          ? cell.point.enforcedLimitW / cell.point.participating
          : null,
      tdpWatts: tdp > 0 ? tdp : null,
    },
    ...(valid && watts !== null
      ? {
          measuredKjPerClip: chartMetric(cell.joulesPerClip! / 1000),
          measuredAvgPower: chartMetric(watts),
          // Over Time lists the deployments with a valid trace, as token rows do.
          measuredPowerTimeline: chartMetric(watts),
          ...(tdp > 0 ? { measuredPowerPercentTdp: chartMetric((watts / tdp) * 100) } : {}),
          ...videoBoundaryFields(
            hardware,
            cell.point.participating!,
            watts,
            cell.joulesPerClip! / 1000,
            specs,
          ),
        }
      : {}),
  };
  return point as InferenceData;
}

/** The rows `useChartData` and the views API both read, in `transformBenchmarkRows`' shape. */
export function videoPowerXData(
  cells: readonly ResultCell[],
  x: VideoPowerXXMetric,
): { points: InferenceData[]; hardwareConfig: HardwareConfig } {
  // The chart draws a line per GPU and run date; one workflow run that crosses midnight must
  // stay one line, so every row carries its run's first date.
  const runDates = new Map<string, string>();
  for (const cell of cells) {
    const date = cell.metadata.date ?? '';
    const first = runDates.get(cell.point.runId);
    if (first === undefined || (date !== '' && (first === '' || date < first)))
      runDates.set(cell.point.runId, date);
  }
  const points = cells.flatMap((cell) => {
    const point = videoPowerXPoint(cell, x);
    return point ? [{ ...point, date: runDates.get(cell.point.runId) ?? point.date }] : [];
  });
  const hardwareConfig: HardwareConfig = {};
  for (const point of points)
    hardwareConfig[point.hwKey] ??= {
      ...getHardwareConfig(point.hwKey, point.model),
      name: point.hwKey,
    };
  return { points, hardwareConfig };
}

/** One deployment's GPU-only headroom, from History's average and observed peak draw. */
export interface VideoHeadroomRow {
  key: string;
  hwKey: string;
  gpus: number;
  precision: string;
  avgWatts: number;
  peakWatts: number | null;
  tdpWatts: number;
  avgPercentTdp: number;
  peakPercentTdp: number | null;
  /** 100 − observed peak % of TDP; null without a recorded peak. */
  headroomPercent: number | null;
  /** The limit the run enforced per GPU, when it recorded one. */
  enforcedLimitWatts: number | null;
  /** More GPUs per GW of GPU power sized at the observed peak than at the TDP rating, in %. */
  sizingGainPercent: number | null;
}

/**
 * Headroom and sizing for the video scenario, GPU board power only. History records each run's
 * average and observed aggregate peak (÷ GPUs), not the P90 token rows publish, so these read
 * the observed peak; rows without valid power or a TDP are left out, never filled in.
 */
export function videoHeadroomRows(points: readonly InferenceData[]): VideoHeadroomRow[] {
  // GPU by GPU in registry order, then by GPU count, as the deployment menus list them.
  return videoPowerDeployments(points).deployments.flatMap((point) => {
    const avg = point.measuredAvgPower?.y;
    const tdp = point.video?.tdpWatts ?? null;
    if (!point.video?.powerValid || !positive(avg) || tdp === null) return [];
    const peak = point.video.peakWattsPerGpu;
    const peakPercent = peak === null ? null : (peak / tdp) * 100;
    return [
      {
        key: point.video.key,
        hwKey: point.hwKey,
        gpus: point.tp,
        precision: point.precision,
        avgWatts: avg,
        peakWatts: peak,
        tdpWatts: tdp,
        avgPercentTdp: (avg / tdp) * 100,
        peakPercentTdp: peakPercent,
        headroomPercent: peakPercent === null ? null : 100 - peakPercent,
        enforcedLimitWatts: point.video.enforcedLimitWattsPerGpu,
        sizingGainPercent: peak === null ? null : (tdp / peak - 1) * 100,
      },
    ];
  });
}

/** One GPU's share of a deployment's measured energy, from the artifact's `power.per_gpu`. */
export interface VideoGpuBreakdownRow {
  index: number;
  uuid: string;
  role: string | null;
  kjPerClip: number;
  sharePercent: number;
}

/**
 * Breakdown by GPU and role: each GPU's window energy over the valid clips. Empty unless every
 * GPU recorded its energy, so the shares always add up to the deployment's measured energy.
 */
export function videoGpuBreakdown(
  chips: readonly { index: number; uuid: string; role: string | null; energyJ: number | null }[],
  validClips: number | null,
): VideoGpuBreakdownRow[] {
  if (!positive(validClips) || chips.length === 0) return [];
  if (chips.some((chip) => !positive(chip.energyJ))) return [];
  const total = chips.reduce((sum, chip) => sum + chip.energyJ!, 0);
  return chips.map((chip) => ({
    index: chip.index,
    uuid: chip.uuid,
    role: chip.role,
    kjPerClip: chip.energyJ! / validClips / 1000,
    sharePercent: (chip.energyJ! / total) * 100,
  }));
}

/** "B200 · SGLang · 2 GPUs · BF16": the deployment a video row stands for. */
/** A deployment named by its GPU count: `8 GPUs`, `8 块 GPU`. */
export const videoGpuCountName = (gpus: number, locale: 'en' | 'zh'): string =>
  locale === 'zh' ? `${gpus} 块 GPU` : `${gpus} GPU${gpus === 1 ? '' : 's'}`;

export function videoDeploymentLabel(
  point: Pick<InferenceData, 'hwKey' | 'framework' | 'tp' | 'precision'>,
  locale: 'en' | 'zh',
): string {
  const engine = point.framework ?? '';
  const hardware = String(point.hwKey).slice(0, engine ? -(engine.length + 1) : undefined);
  return [
    hardwareLabel(hardware),
    runtimeLabel(engine, []),
    videoGpuCountName(point.tp, locale),
    point.precision.toUpperCase(),
  ]
    .filter(Boolean)
    .join(' · ');
}

/**
 * The deployments with valid measured power, in the legend's hardware order and then by GPU
 * count, and the one Over Time opens on: as token Over Time opens on the load most GPUs cover,
 * the GPU count most GPUs ran (the larger on a tie), on the first GPU in legend order.
 */
export function videoPowerDeployments<T extends Pick<InferenceData, 'hwKey' | 'tp' | 'video'>>(
  points: readonly T[],
): { deployments: T[]; preferred: T | null } {
  const deployments = points
    .filter((point) => point.video?.powerValid)
    .toSorted(
      (a, b) =>
        getModelSortIndex(a.hwKey) - getModelSortIndex(b.hwKey) ||
        a.hwKey.localeCompare(b.hwKey) ||
        a.tp - b.tp,
    );
  const gpus = mostCoveredConcurrency(
    deployments.map((point) => ({ conc: point.tp, hwKey: point.hwKey })),
  );
  return {
    deployments,
    preferred: deployments.find((point) => point.tp === gpus) ?? deployments[0] ?? null,
  };
}

/** The server and facility parts video runs never measure, as Breakdown lists them. */
export const VIDEO_POWERX_NOT_MEASURED_PARTS = {
  en: [
    'CPU and host memory',
    'NIC and network share',
    'Fans and PSU loss',
    'Facility overhead (PUE)',
  ],
  zh: ['CPU 与主机内存', 'NIC 与网络分摊', '风扇与电源损耗', '数据中心开销（PUE）'],
} as const;

export const VIDEO_POWERX_NOT_MEASURED_REASON = {
  en: 'VideoGenX runs record GPU board power only, so these parts of the server and facility are neither measured nor modeled here.',
  zh: 'VideoGenX 运行只记录 GPU 板卡功耗，因此服务器与数据中心的这些部分既未测量，也未在此建模。',
} as const;

/** One line for the GPU comparison: the parts not measured and why. */
export const VIDEO_POWERX_NOT_MEASURED = {
  en: `Not measured: ${VIDEO_POWERX_NOT_MEASURED_PARTS.en.join(', ')}. ${VIDEO_POWERX_NOT_MEASURED_REASON.en}`,
  zh: `未测量：${VIDEO_POWERX_NOT_MEASURED_PARTS.zh.join('、')}。${VIDEO_POWERX_NOT_MEASURED_REASON.zh}`,
} as const;

/** What video runs never collect, named wherever a PowerX row would otherwise show it. */
export const VIDEO_POWERX_UNAVAILABLE = {
  it: 'Video runs collect GPU board power only; no CPU, host memory, NIC or fan components are measured.',
  facility: 'Video runs record no IT draw, so there is no facility (PUE) boundary to apply.',
  p90: 'Video History records each run’s average and observed peak power, not a P75/P90 sample statistic.',
  tokenUnits: 'Video workloads generate clips, not tokens: energy is per clip.',
} as const;

/**
 * `/api/v1/views/video?view=powerx`: the rows and headroom PowerX draws for one video model and
 * workload, from the same cells and transforms as the chart.
 */
export function videoPowerXView(
  points: VideoPoint[],
  selection: VideoPowerXSelection & { x: VideoPowerXXMetric },
) {
  const { projection, cells, workloads, workload } = videoPowerXCells(points, selection);
  const { points: rows } = videoPowerXData(cells, selection.x);
  return {
    model: selection.model,
    workload,
    workloads: workloads.map(({ key, label }) => ({ key, label })),
    precisions: projection.precisions,
    x: {
      metric: selection.x,
      label: videoXAxisLabel(selection.x, 'en'),
      better: videoXBetter(selection.x),
    },
    rows: rows.map((row) => ({
      key: row.video!.key,
      runId: row.video!.runId,
      pointId: row.video!.id,
      hwKey: row.hwKey,
      engine: row.framework,
      gpus: row.tp,
      concurrency: row.conc,
      precision: row.precision,
      date: row.date,
      x: row.x,
      validClips: row.video!.validClips,
      powerValid: row.video!.powerValid,
      powerSamples: row.video!.powerSamples,
      kjPerClip: row.measuredKjPerClip?.y ?? null,
      wattsPerGpu: row.measuredAvgPower?.y ?? null,
      percentTdp: row.measuredPowerPercentTdp?.y ?? null,
      peakWattsPerGpu: row.video!.peakWattsPerGpu,
      tdpWatts: row.video!.tdpWatts,
    })),
    headroom: videoHeadroomRows(rows),
    boundary: 'gpu' as const,
    unavailable: VIDEO_POWERX_UNAVAILABLE,
  };
}

/**
 * /pwx Over Time for one /vgx deployment: its model, workload and precision in the video
 * scenario, with the deployment preselected. Engines /vgx does not chart for the GPU fall back
 * to PowerX's first deployment, as an unknown `i_vpoint` does.
 */
export function powerXVideoHref(cell: ResultCell, workload: string | null, locale: Locale) {
  const params = new URLSearchParams({
    g_model: cell.point.model,
    i_seq: Scenario.VideoClip,
    ...(workload ? { i_vwork: workload } : {}),
    i_prec: cell.metadata.precision,
    i_metric: 'y_measuredPowerTimeline',
    i_vpoint: resultsPointKey(cell),
  });
  return `${localePath('/pwx', locale)}?${params}`;
}
