import type { resultProjection, ResultCell, ResultsState } from './results';

/**
 * The export's columns in order, each with the value it reads from a cell of the overview
 * projection. The header comes from this list too, so the schema holds when filters select no cells.
 */
const COLUMNS: Record<string, (cell: ResultCell, state: ResultsState) => unknown> = {
  channel: (cell) => (cell.overlay ? 'named' : 'official'),
  approved: ({ point }) => point.approved ?? false,
  published_at: ({ point }) => point.publishedAt ?? null,
  run_id: ({ point }) => point.runId,
  artifact_id: ({ point }) => point.artifactId,
  source_manifest_sha256: ({ point }) => point.id.split(':')[0],
  point_id: ({ point }) => point.id,
  cell_id: ({ point }) => point.cell,
  workload_key: ({ point }) => point.workloadKey ?? null,
  workload_sha256: ({ evidence }) => evidence?.workloadHash ?? null,
  model: ({ metadata }) => metadata.model,
  hardware: ({ point }) => point.hardwareKey,
  hardware_name: ({ point }) => point.hardwareName,
  engine: ({ metadata }) => metadata.engine,
  optimizations: ({ metadata }) => metadata.optimizations.join('+') || null,
  precision: ({ metadata }) => metadata.precision,
  mode: ({ metadata }) => metadata.mode,
  resolution: ({ metadata }) => metadata.resolution,
  duration_s: ({ metadata }) => metadata.duration,
  fps: ({ metadata }) => metadata.fps,
  steps: ({ metadata }) => metadata.steps,
  observed_at: ({ point }) => point.observedAt,
  participating_gpus: ({ point }) => point.participating,
  allocated_gpus: ({ point }) => point.allocated,
  scheduled_clips: ({ point }) => point.scheduled,
  completed_clips: ({ point }) => point.completed,
  valid_clips: ({ point }) => point.valid,
  failed_clips: ({ point }) => point.failed,
  attempted_clips: ({ evidence }) => evidence?.attempted ?? null,
  warmup_s: ({ evidence }) => evidence?.warmupSeconds ?? null,
  client_p50_s: (cell) => cell.deliveryP50,
  p95_s: (cell) => cell.p95,
  clips_per_s: (cell) => cell.clipsPerSecond,
  video_seconds_per_s: (cell) => cell.videoSecondsPerSecond,
  deadline_s: (_cell, state) => state.deadlineSeconds,
  deadline_attainment: (cell) => cell.deadlineAttainment,
  deadline_goodput_clips_per_s: (cell) => cell.deadlineGoodput,
  gpu_board_energy_j_per_clip: (cell) => cell.joulesPerClip,
  gpu_board_mean_w: ({ point }) => point.avgPowerW,
  power_valid: ({ evidence }) => evidence?.powerValid ?? null,
  power_samples: ({ evidence }) => evidence?.powerSamples ?? null,
  cost_tier: (_cell, state) => state.costTier,
  participating_cost_usd_per_video: (cell) => cell.cost.participating?.perVideo ?? null,
  participating_cost_usd_per_video_s: (cell) => cell.cost.participating?.perVideoSecond ?? null,
  participating_cost_usd_per_hour: (cell) => cell.cost.participating?.perHour ?? null,
  allocated_cost_usd_per_video: (cell) => cell.cost.allocated?.perVideo ?? null,
  allocated_cost_usd_per_video_s: (cell) => cell.cost.allocated?.perVideoSecond ?? null,
  allocated_cost_usd_per_hour: (cell) => cell.cost.allocated?.perHour ?? null,
};

export const RESULT_CSV_COLUMNS = Object.keys(COLUMNS);

/** One row per selected official or named cell. */
export const resultCsvRows = (
  projection: Pick<ReturnType<typeof resultProjection>, 'cells' | 'overlayCells' | 'state'>,
) =>
  [...projection.cells, ...projection.overlayCells].map((cell) =>
    Object.fromEntries(
      Object.entries(COLUMNS).map(([column, value]) => [column, value(cell, projection.state)]),
    ),
  );
