import {
  bucketPowerSeries,
  type GpuPowerSeries,
} from '@semianalysisai/inferencex-db/power-series/power-series';

import { estimateSampleIntervalMs } from '@/components/gpu-power/telemetry-smoothing';
import { computeGpuStats, type GpuMetricRow, type GpuStats } from '@/components/gpu-power/types';
import type { TelemetrySeries } from '@/components/gpu-power/GpuTelemetryPanels';

import { at, entries, number, rows, text, type Bundle } from './bundle';
import { powerTrace } from './results-evidence';
import type { ServingCell } from './serving';

/** One GPU of a video power document, numbered as its telemetry rows are. */
export interface VideoPowerChip {
  index: number;
  uuid: string;
  /** Producer role such as `h3-server`; not a prefill/decode split. */
  role: string | null;
  /** Measurement-window energy InferenceX integrated for this GPU. */
  energyJ: number | null;
  /** Longest gap between this GPU's samples, as InferenceX validated it. */
  maxSampleGapS: number | null;
}

export interface VideoPowerTelemetry extends TelemetrySeries {
  chips: VideoPowerChip[];
}

const iso = (unixSeconds: number) => new Date(unixSeconds * 1000).toISOString();

/**
 * A cell's measurement-window power as per-GPU telemetry rows, the shape the PowerX telemetry
 * chart and per-chip table read. Null whenever `powerTrace` yields nothing, so it keeps every
 * validity rule there: invalid power, or a trace without samples in the window, shows nothing.
 * GPUs are numbered in the document's `gpu_uuids` order, sampled or not; an unlisted sampled UUID
 * follows them.
 */
export function videoPowerTelemetry(
  bundle: Pick<Bundle, 'documents'>,
  cell: ServingCell,
): VideoPowerTelemetry | null {
  const trace = powerTrace(bundle, cell);
  const start = number(at(cell.power, 'window', 'start_unix'));
  const end = number(at(cell.power, 'window', 'end_unix'));
  if (trace.length === 0 || start === null || end === null) return null;

  const listed = rows(at(cell.power, 'gpu_uuids')).map(text).filter(Boolean);
  const sampled = trace.flatMap((sample) => Object.keys(sample.perGpuWatts));
  // A listed GPU keeps its position even without samples, so later GPUs keep their chip numbers.
  const uuids = [...new Set([...listed, ...[...new Set(sampled)].toSorted()])];
  const indexOf = new Map(uuids.map((uuid, index) => [uuid, index]));

  const data: GpuMetricRow[] = trace.flatMap((sample) => {
    const timestamp = iso(sample.unixSeconds);
    return Object.entries(sample.perGpuWatts)
      .map(([uuid, power]) => ({ timestamp, index: indexOf.get(uuid)!, power }))
      .toSorted((a, b) => a.index - b.index);
  });

  // Only per-GPU readings draw per-chip lines; a total alone is not a chip's telemetry.
  if (data.length === 0) return null;

  const perGpu = new Map(entries(at(cell.power, 'per_gpu')));
  const chips = uuids.map((uuid, index) => ({
    index,
    uuid,
    role: text(at(perGpu.get(uuid) ?? null, 'role')) || null,
    energyJ: number(at(perGpu.get(uuid) ?? null, 'energy_j')),
    maxSampleGapS: number(at(perGpu.get(uuid) ?? null, 'max_sample_gap_s')),
  }));

  // `source` names the harness (`srt-slurm`); the semantics scope names the sensor's collector,
  // e.g. `gpu_device_board_as_reported_by_dcgm`. `collectorLabel` reads it as an AgentX producer.
  const producer = text(at(cell.power, 'semantics', 'scope')) || text(at(cell.power, 'source'));
  return {
    id: cell.id,
    artifactName: `video_power_${cell.id}`,
    vendor: producer || 'unknown',
    sidecars: producer ? { context: { producer } } : {},
    sampleIntervalS:
      trace.length > 1
        ? estimateSampleIntervalMs(
            trace.map((s) => ({ ms: s.unixSeconds * 1000, value: s.watts })),
          ) / 1000
        : null,
    sampleCount: data.length,
    gpuCount: uuids.length,
    startedAt: iso(start),
    endedAt: iso(end),
    data,
    chips,
  };
}

/** The same telemetry bucketed for the PowerX timeline (`GpuPowerSeries`). */
export function videoPowerSeries(
  bundle: Pick<Bundle, 'documents'>,
  cell: ServingCell,
  bucketSeconds = 1,
): GpuPowerSeries | null {
  const telemetry = videoPowerTelemetry(bundle, cell);
  return telemetry && bucketPowerSeries(telemetry.artifactName, telemetry.data, bucketSeconds);
}

/**
 * Each GPU with the power statistics the per-chip table shows (`computeGpuStats` over the same
 * rows), for the read-only API. Empty when the cell has no per-GPU telemetry.
 */
export function videoPowerChips(
  bundle: Pick<Bundle, 'documents'>,
  cell: ServingCell,
): (VideoPowerChip & { stats: Omit<GpuStats, 'gpuIndex'> | null })[] {
  const telemetry = videoPowerTelemetry(bundle, cell);
  if (!telemetry) return [];
  const stats = computeGpuStats(telemetry.data, 'power');
  return telemetry.chips.map((chip) => {
    const row = stats.find((entry) => entry.gpuIndex === chip.index);
    if (!row) return { ...chip, stats: null };
    const { gpuIndex: _gpuIndex, ...rest } = row;
    return { ...chip, stats: rest };
  });
}
