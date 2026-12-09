import { snapTo } from './widget-hash';

/**
 * Pure generator behind the run-config widget on /pwx/tutorial. Each snippet is one real
 * matrix entry in InferenceX at `INFERENCEX_CONFIG_REVISION`, cut to its first search-space
 * row, with the power fields the reader picks; readers see the config, not the launcher code.
 *
 * Power policy at that revision (`infx/launch/drivers/srt/power.py` `decide_power`):
 * every multi-node point on a cluster with a GPU exporter measures GPU power without a field,
 * AMD clusters through their native exporter, and CPU power where the cluster declares a
 * `cpu-power-exporter`; `power: true` makes a failed window fail the point, and `cpu-power: true`
 * beside it does the same for the CPU leg. Single-node rows reject `power`; a single-node
 * fixed-sequence row takes `cpu-power: true` alone.
 */

export const INFERENCEX_CONFIG_REVISION = '5b9b8564';
export const INFERENCEX_CONFIGS_URL = `https://github.com/SemiAnalysisAI/InferenceX/blob/${INFERENCEX_CONFIG_REVISION}/inferencex-e2e/configs/CONFIGS.md`;

export const RUN_PLATFORMS = ['hgx', 'nvl72', 'amd'] as const;
export type RunPlatform = (typeof RUN_PLATFORMS)[number];
export const RUN_TOPOLOGIES = ['single', 'multi'] as const;
export type RunTopology = (typeof RUN_TOPOLOGIES)[number];
export const RUN_WORKLOADS = ['fixed', 'agentx'] as const;
export type RunWorkload = (typeof RUN_WORKLOADS)[number];
export const RUN_STRICTNESS = ['best-effort', 'require', 'require-cpu'] as const;
export type RunStrictness = (typeof RUN_STRICTNESS)[number];

export interface RunConfigSelection {
  platform: RunPlatform;
  topology: RunTopology;
  workload: RunWorkload;
  strictness: RunStrictness;
}

export const DEFAULT_RUN_CONFIG: RunConfigSelection = {
  platform: 'hgx',
  topology: 'multi',
  workload: 'fixed',
  strictness: 'best-effort',
};

/** Why an option cannot be picked with the rest of the selection. */
export type RunConfigBlock =
  | 'nvl72-single-fixed'
  | 'single-require'
  | 'hgx-cpu'
  | 'single-agentx-cpu';

export type RunConfigNote =
  | 'multi-default'
  | 'multi-require'
  | 'cpu-require'
  | 'single-node'
  | 'single-cpu'
  | 'nvl72-grace'
  | 'amd-exporter';

/** No HGX cluster declares a `cpu-power-exporter`; NVL72 (ACPI) and AMD (RAPL) clusters do. */
const HAS_CPU_EXPORTER: Record<RunPlatform, boolean> = { hgx: false, nvl72: true, amd: true };

export function workloadBlock(
  selection: Pick<RunConfigSelection, 'platform' | 'topology'>,
  workload: RunWorkload,
): RunConfigBlock | null {
  return selection.platform === 'nvl72' && selection.topology === 'single' && workload === 'fixed'
    ? 'nvl72-single-fixed'
    : null;
}

export function strictnessBlock(
  selection: Pick<RunConfigSelection, 'platform' | 'topology' | 'workload'>,
  strictness: RunStrictness,
): RunConfigBlock | null {
  const single = selection.topology === 'single';
  if (strictness === 'require' && single) return 'single-require';
  if (strictness !== 'require-cpu') return null;
  if (!HAS_CPU_EXPORTER[selection.platform]) return 'hgx-cpu';
  if (single && selection.workload === 'agentx') return 'single-agentx-cpu';
  return null;
}

/** Moves a blocked pick (an old share link, or a platform switch) onto the nearest valid one. */
export function normalizeRunConfig(selection: RunConfigSelection): RunConfigSelection {
  let next = selection;
  if (workloadBlock(next, next.workload)) next = { ...next, workload: 'agentx' };
  if (strictnessBlock(next, next.strictness)) {
    const fallback: RunStrictness =
      next.strictness === 'require-cpu' && !strictnessBlock(next, 'require')
        ? 'require'
        : 'best-effort';
    next = { ...next, strictness: fallback };
  }
  return next;
}

export interface RunConfig {
  file: string;
  entry: string;
  yaml: string;
  notes: RunConfigNote[];
}

const MASTER_FILE: Record<RunPlatform, string> = {
  hgx: 'configs/nvidia-master.yaml',
  nvl72: 'configs/nvidia-master.yaml',
  amd: 'configs/amd-master.yaml',
};

interface Snippet {
  entry: string;
  head: string[];
  scenario: string[];
  /** The search-space row; power fields are appended after it. */
  row: string[];
  /** A worker block printed after the power fields. */
  tail?: string[];
}

const FIXED_SCENARIO = ['  scenarios:', '    fixed-seq-len:', '    - isl: 8192', '      osl: 1024'];
const AGENTX_SCENARIO = ['  scenarios:', '    agentic-coding:', '    -'];

function head(runner: string, multinode: boolean, recipeDir: string, disagg?: boolean): string[] {
  return [
    `  runner: ${runner}`,
    `  multinode: ${multinode}`,
    ...(disagg === undefined ? [] : [`  disagg: ${disagg}`]),
    `  srt-recipe-dir: ${recipeDir}`,
  ];
}

const SNIPPETS: Record<RunPlatform, Record<RunTopology, Partial<Record<RunWorkload, Snippet>>>> = {
  hgx: {
    single: {
      fixed: {
        entry: 'dsr1-fp4-b200-sglang',
        head: head('cluster:b200-nscale', false, 'dsr1/sglang/b200-fp4'),
        scenario: FIXED_SCENARIO,
        row: [
          'gpus-per-worker: 4',
          'tp: 4',
          'ep: 1',
          'conc-start: 1',
          'conc-end: 32',
          'srt-recipe: 8k1k.yaml',
        ],
      },
      agentx: {
        entry: 'minimaxm31flash-fp4-b200-sglang-agentic-dspark',
        head: head('cluster:b200-nscale', false, 'minimaxm31flash/sglang/b200-fp4-mtp'),
        scenario: AGENTX_SCENARIO,
        row: [
          'gpus-per-worker: 4',
          'tp: 4',
          'spec-decoding: mtp',
          'kv-offloading: none',
          'conc-list: [1, 4, 8, 16, 32]',
          'srt-recipe: agentic.yaml',
        ],
      },
    },
    multi: {
      fixed: {
        entry: 'dsr1-fp4-b200-dynamo-sglang',
        head: head('cluster:b200-nscale', true, 'dsr1/sglang/b200-fp4/8k1k', true),
        scenario: FIXED_SCENARIO,
        row: [
          'conc-list: [64, 128]',
          'srt-recipe: disagg-stp-mtp-variants.yaml:zip_override_stp_lowlat[0]',
        ],
        tail: [
          'prefill: {num-worker: 1, gpus-per-worker: 4, tp: 4, ep: 4, dp-attn: true}',
          'decode: {num-worker: 1, gpus-per-worker: 8, tp: 8, ep: 8, dp-attn: false}',
        ],
      },
      agentx: {
        entry: 'glm5.2-fp4-b200-dynamo-sglang-agentic-agg',
        head: head('cluster:b200-nscale', true, 'glm5.2/sglang/b200-fp4/agentx', false),
        scenario: AGENTX_SCENARIO,
        row: [
          'spec-decoding: mtp',
          'conc-list: [1]',
          'kv-offloading: dram',
          'kv-offload-backend: { name: hicache }',
          'srt-recipe: agg-variants.yaml:override_tp8_c1',
        ],
        tail: ['worker: {num-worker: 1, gpus-per-worker: 8, tp: 8, ep: 1, dp-attn: false}'],
      },
    },
  },
  nvl72: {
    single: {
      agentx: {
        entry: 'dsv41flash-fp4-gb200-sglang-agentic-dspark',
        head: head('cluster:gb200-nv', false, 'dsv41flash/sglang/gb200-fp4-mtp'),
        scenario: AGENTX_SCENARIO,
        row: [
          'gpus-per-worker: 4',
          'tp: 4',
          'ep: 1',
          'kv-offloading: none',
          'spec-decoding: mtp',
          'conc-list: [1, 4, 8, 32]',
          'srt-recipe: agentic.yaml',
        ],
      },
    },
    multi: {
      fixed: {
        entry: 'dsr1-fp4-gb200-dynamo-sglang',
        head: head('gb200', true, 'dsr1/sglang/gb200-fp4/8k1k', true),
        scenario: FIXED_SCENARIO,
        row: [
          'spec-decoding: "none"',
          'conc-list: [4, 8]',
          'srt-recipe: disagg-1p4d-p-tp4-d-tp4-c4x8-stp.yaml',
        ],
        tail: [
          'prefill: {num-worker: 1, gpus-per-worker: 4, tp: 4, ep: 1, dp-attn: false}',
          'decode: {num-worker: 4, gpus-per-worker: 4, tp: 4, ep: 1, dp-attn: false}',
        ],
      },
      agentx: {
        entry: 'glm5.2-fp4-gb200-dynamo-sglang-agentic-agg',
        head: head('cluster:gb200-nv', true, 'glm5.2/sglang/gb200-fp4/agentx', false),
        scenario: AGENTX_SCENARIO,
        row: [
          'spec-decoding: mtp',
          'conc-list: [1]',
          'kv-offloading: dram',
          'kv-offload-backend: { name: hicache }',
          'srt-recipe: agg-variants.yaml:override_tp4_c1',
        ],
        tail: ['worker: {num-worker: 1, gpus-per-worker: 4, tp: 4, ep: 1, dp-attn: false}'],
      },
    },
  },
  amd: {
    single: {
      fixed: {
        entry: 'dsr1-fp4-mi355x-sglang',
        head: head('mi355x', false, 'dsr1/sglang/mi355x-fp4'),
        scenario: FIXED_SCENARIO,
        row: [
          'gpus-per-worker: 4',
          'tp: 4',
          'conc-start: 4',
          'conc-end: 64',
          'srt-recipe: 8k1k.yaml',
        ],
      },
      agentx: {
        entry: 'glm5.2-fp4-mi355x-sglang-agentic-mtp',
        head: head('cluster:mi355x-amds', false, 'glm5.2/sglang/mi355x-fp4-mtp'),
        scenario: AGENTX_SCENARIO,
        row: [
          'gpus-per-worker: 4',
          'tp: 4',
          'ep: 4',
          'kv-offloading: dram',
          'kv-offload-backend: { name: hicache }',
          'conc-list: [4, 8, 10, 12, 14, 16]',
          'spec-decoding: mtp',
          'srt-recipe: agentic.yaml',
        ],
      },
    },
    multi: {
      fixed: {
        entry: 'dsr1-fp4-mi355x-sglang-disagg',
        head: head('cluster:mi355x-amds', true, 'dsr1/sglang/mi355x-fp4/8k1k', true),
        scenario: FIXED_SCENARIO,
        row: [
          'spec-decoding: "none"',
          'conc-list: [1, 2, 4, 8]',
          'srt-recipe: disagg-variants.yaml:override_stp_1p1d_tp8',
        ],
        tail: [
          'prefill: {num-worker: 1, gpus-per-worker: 8, tp: 8, ep: 1, dp-attn: false}',
          'decode: {num-worker: 1, gpus-per-worker: 8, tp: 8, ep: 1, dp-attn: false}',
        ],
      },
      agentx: {
        entry: 'glm5.2-fp4-mi355x-atom-disagg-agentic-mtp',
        head: head('cluster:mi355x-amds', true, 'glm5.2/atom/mi355x-fp4/agentx', true),
        scenario: AGENTX_SCENARIO,
        row: [
          'spec-decoding: "mtp"',
          'conc-list: [56, 72, 96, 112]',
          'kv-offloading: dram',
          'kv-offload-backend: { name: mooncake, version: "206d6340a8b578f44519ccef90bdbfe8483d0231" }',
          'srt-recipe: disagg-variants.yaml:override_1p1d_mcstore',
        ],
        tail: [
          'prefill: { num-worker: 1, gpus-per-worker: 4, tp: 1, pp: 4, ep: 1, dp-attn: false }',
          'decode: { num-worker: 1, gpus-per-worker: 4, tp: 4, dcp-size: 4, ep: 1, dp-attn: false }',
        ],
      },
    },
  },
};

function powerFields(selection: RunConfigSelection): string[] {
  if (selection.topology === 'single') {
    return selection.strictness === 'require-cpu' ? ['cpu-power: true'] : [];
  }
  if (selection.strictness === 'require') return ['power: true'];
  if (selection.strictness === 'require-cpu') return ['power: true', 'cpu-power: true'];
  return [];
}

/** Indents a search-space row: the scenario's list item opens on its own `-` line for AgentX. */
function searchSpace(selection: RunConfigSelection, snippet: Snippet): string[] {
  const fields = [...snippet.row, ...powerFields(selection), ...(snippet.tail ?? [])];
  const rows = fields.map((field, index) => `      ${index === 0 ? '- ' : '  '}${field}`);
  const scenario =
    selection.workload === 'agentx'
      ? [...snippet.scenario.slice(0, -1), '    - search-space:']
      : [...snippet.scenario, '      search-space:'];
  return [...scenario, ...rows];
}

export function buildRunConfig(input: RunConfigSelection): RunConfig {
  const selection = normalizeRunConfig(input);
  const snippet = SNIPPETS[selection.platform][selection.topology][selection.workload];
  if (!snippet) throw new Error(`no run-config snippet for ${encodeRunConfig(selection)}`);
  const lines = [
    `${snippet.entry}:`,
    '  # image, model, precision and framework as in the entry',
    ...snippet.head,
    ...searchSpace(selection, snippet),
  ];
  const notes: RunConfigNote[] = [];
  if (selection.topology === 'multi') {
    notes.push(selection.strictness === 'best-effort' ? 'multi-default' : 'multi-require');
    if (selection.strictness === 'require-cpu') notes.push('cpu-require');
  } else {
    notes.push('single-node');
    if (selection.strictness === 'require-cpu') notes.push('single-cpu');
  }
  if (selection.platform === 'nvl72') notes.push('nvl72-grace');
  if (selection.platform === 'amd') notes.push('amd-exporter');
  return {
    file: MASTER_FILE[selection.platform],
    entry: snippet.entry,
    yaml: lines.join('\n'),
    notes,
  };
}

/** `platform_topology_workload_strictness`, e.g. `amd_multi_agentx_require-cpu`. */
export function encodeRunConfig(selection: RunConfigSelection): string {
  const normalized = normalizeRunConfig(selection);
  return [
    normalized.platform,
    normalized.topology,
    normalized.workload,
    normalized.strictness,
  ].join('_');
}

export function decodeRunConfig(raw: string | null): RunConfigSelection {
  const [platform, topology, workload, strictness] = (raw ?? '').split('_');
  const defaults = DEFAULT_RUN_CONFIG;
  return normalizeRunConfig({
    platform: snapTo(platform, RUN_PLATFORMS, defaults.platform),
    topology: snapTo(topology, RUN_TOPOLOGIES, defaults.topology),
    workload: snapTo(workload, RUN_WORKLOADS, defaults.workload),
    strictness: snapTo(strictness, RUN_STRICTNESS, defaults.strictness),
  });
}
