import data from '../../data/ascend-core-profiles.json';
import type { Trainium3Result } from '../../trainium3/dataset';

export const CORE_PROFILE_GPU = 'Ascend 950PR_9579';

export interface CoreProfilePanel {
  readonly condition: string;
  readonly coreType: 'cube' | 'vector';
  readonly launchMode: 'isolated' | 'concurrent';
  readonly coreIds: readonly number[];
  readonly dieGroups: readonly string[];
  readonly matrix: readonly (readonly number[])[];
  readonly unit: 'SYS_CNT ticks';
  readonly stats: {
    readonly withinDieGroupMean: number | null;
    readonly betweenDieGroupMean: number | null;
  };
}

const mean = (xs: number[]) => (xs.length > 0 ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

export function summarizeCoreProfile(
  matrix: readonly (readonly number[])[],
  groups: readonly string[],
) {
  if (matrix.length !== groups.length || matrix.some((row) => row.length !== groups.length)) {
    throw new Error('Core profile dimensions do not match the ID groups');
  }
  const within: number[] = [],
    between: number[] = [];
  matrix.forEach((row, i) =>
    row.forEach((value, j) => {
      if (!Number.isFinite(value) || value < 0 || (i === j && value !== 0))
        throw new Error('Invalid profile distance');
      if (Math.abs(value - matrix[j][i]) > 1e-8)
        throw new Error('Profile matrix must be symmetric');
      if (i < j) (groups[i] === groups[j] ? within : between).push(value);
    }),
  );
  return { withinDieGroupMean: mean(within), betweenDieGroupMean: mean(between) };
}

/**
 * The published copy of the displayed data: this repository's data file at the commit that added
 * it. `sha256` is the hash of that file, which the file in the tree still has (see the test).
 */
const SOURCE = {
  repository: 'SemiAnalysisAI/InferenceX-app',
  commit: '1de1fe014f05cdfb4fd029f5bd6d547a0ffbbdc7',
  path: 'packages/app/src/components/ubenchx/data/ascend-core-profiles.json',
  sha256: '23ab30b0a239afeee14ca6e7924b94b247c3645ab92143d3c93e4d9f50cb0cc1',
} as const;

const SOURCE_URL = `https://github.com/${SOURCE.repository}/blob/${SOURCE.commit}/${SOURCE.path}`;

const PANELS: CoreProfilePanel[] = data.panels.map((panel) => ({
  condition: panel.condition,
  coreType: panel.condition.includes('_cube_') ? 'cube' : 'vector',
  launchMode: panel.condition.endsWith('_isolated') ? 'isolated' : 'concurrent',
  coreIds: panel.coreids,
  dieGroups: panel.dieGroups,
  matrix: panel.matrix,
  unit: 'SYS_CNT ticks',
  stats: summarizeCoreProfile(panel.matrix, panel.dieGroups),
}));

/**
 * The Ascend 950PR core memory-access profile: the object its page draws, `extras.profile` of
 * `hardware=huawei&test=core-memory-profile`, and the Ascend entry of the cross-vendor
 * `test=core-memory-profiles` collection. Built once, so the three cannot disagree.
 */
export const ASCEND_CORE_MEMORY_PROFILE = {
  gpu: CORE_PROFILE_GPU,
  metadata: data.metadata,
  panels: PANELS,
  colorLimits: data.color_limits,
  sourceSha256: data.sourceSha256,
  sourceUrl: SOURCE_URL,
  metric:
    'Mean absolute difference between matched-address latency profiles after averaging six passes per address',
  limitations: [
    'Not core-to-core communication latency or geometric distance',
    'SYS_CNT ticks are not calibrated to clock64 cycles or nanoseconds',
    'Concurrent launches have no grid-wide starting barrier; their fine structure is less repeatable',
    'Runtime-ID die groups are not a recovered physical floorplan',
  ],
};

/** The panels as the CSV export writes them, one row per ordered pair of cores of each panel. */
export function coreProfileCsvTable(panels: readonly CoreProfilePanel[]): {
  headers: string[];
  rows: (string | number)[][];
} {
  return {
    headers: [
      'panel',
      'core_type',
      'launch_mode',
      'row_core_id',
      'row_die_group',
      'column_core_id',
      'column_die_group',
      'mean_abs_diff_sys_cnt_ticks',
    ],
    rows: panels.flatMap((panel) =>
      panel.matrix.flatMap((values, i) =>
        values.map((value, j) => [
          panel.condition,
          panel.coreType,
          panel.launchMode,
          panel.coreIds[i],
          panel.dieGroups[i],
          panel.coreIds[j],
          panel.dieGroups[j],
          value,
        ]),
      ),
    ),
  };
}

const { device, driver, cann, timer, footprintBytes, passes, captureDates } = data.metadata;

/**
 * The profile as a result of the Huawei set, for the read-only API. It has no chart: the four
 * matrices are in `extras.profile`.
 */
export const CORE_MEMORY_PROFILE_RESULT: Trainium3Result = {
  test: 'core-memory-profile',
  metadata: {
    sources: [{ ...SOURCE, url: SOURCE_URL }],
    run: {
      device,
      driver,
      cann,
      timer,
      footprint_bytes: String(footprintBytes),
      passes: String(passes),
      dates: `${captureDates.from} to ${captureDates.to} (${captureDates.timezone})`,
    },
    method:
      'The four 128 MiB matrices of the Ascend 950PR_9579 Cube/Vector run, in extras.profile: 28 Cube and 56 Vector scalar controllers, each with one active core (launchMode isolated) and with concurrent launches. Both core types run the same scalar pointer chase on one allocation; six passes are averaged at each matched address, and a cell is the mean absolute difference between the address profiles of two cores, in raw SYS_CNT ticks. A panel has condition, coreType, launchMode, coreIds (the physical core ids, which have gaps), dieGroups (the runtime-ID group of each core), the full matrix, unit and stats: the mean over unique off-diagonal pairs within a group and between groups, null when a class has no pair. colorLimits is the one colour range of all four panels. extras.profile is the object the cross-vendor test core-memory-profiles returns for gpu=Ascend 950PR_9579.',
    limitations: ASCEND_CORE_MEMORY_PROFILE.limitations,
  },
  charts: [],
  extras: { profile: ASCEND_CORE_MEMORY_PROFILE },
};
