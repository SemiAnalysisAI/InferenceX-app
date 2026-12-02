import { allocatedGpus } from './allocation';
import { at, rows, text, type Bundle, type Json } from './bundle';
import type { VideoPoint } from './metrics';
import { participatingGpuCount, type ServingCell } from './serving';

/**
 * What a published cell says about one setting. `unset`: the recorded launch passed no such flag,
 * so the engine's default applied and the artifact does not say which. `unrecorded`: the artifact
 * holds nothing that could tell.
 */
export type SettingValue =
  | { state: 'recorded'; value: string | number | boolean | readonly string[] }
  | { state: 'unset' }
  | { state: 'unrecorded' };

/** How a launch setting is recorded: the producer's deployment block, the launch flags, the server record. */
const LAUNCH = {
  tensor_parallel: {
    block: ['gpu_factors', 'tp_size'],
    flags: ['--tensor-parallel-size', '--tp-size'],
    server: 'tp_size',
  },
  sequence_parallel: {
    block: ['gpu_factors', 'ulysses_degree'],
    flags: ['--usp', '--ulysses-degree'],
    server: 'ulysses_degree',
  },
  cfg_parallel: { block: ['gpu_factors', 'cfg_parallel_size'], flags: ['--cfg-parallel-size'] },
  ring: { block: ['gpu_factors', 'ring_degree'], flags: ['--ring'] },
  vae_patch_parallel: {
    block: ['vae_patch_parallel_size'],
    flags: ['--vae-patch-parallel-size'],
  },
  vae_tiling: { block: ['vae_tiling'], flags: ['--vae-use-tiling'] },
  quantization: { block: ['quantization'], flags: ['--quantization'] },
  attention_backend: {
    block: ['attention_backend'],
    flags: ['--diffusion-attention-backend', '--attention-backend'],
    server: 'attention_backend',
  },
  torch_compile: { block: ['torch_compile'], flags: ['--enable-torch-compile'] },
  cpu_offload: {
    block: ['dit_cpu_offload'],
    flags: ['--dit-cpu-offload'],
    server: 'dit_cpu_offload',
  },
} satisfies Record<string, { block: string[]; flags: string[]; server?: string }>;

/** The producer records none of these: no artifact names a compute, text-encoder or VAE dtype. */
const NEVER_RECORDED = ['compute_precision', 'text_encoder_precision', 'vae_precision'] as const;

export type SettingId =
  | keyof typeof LAUNCH
  | (typeof NEVER_RECORDED)[number]
  | 'gpus'
  | 'allocated_gpus'
  | 'engine'
  | 'image'
  | 'image_digest'
  | 'runtime_revision'
  | 'weight_precision'
  | 'optimizations'
  | 'run'
  | 'measured'
  | 'source_commit'
  | 'cluster'
  | 'hosts'
  | 'client_build';

export interface DeploymentSetting {
  id: SettingId;
  value: SettingValue;
}

const UNRECORDED: SettingValue = { state: 'unrecorded' };

/** A recorded scalar; an absent, empty or structured value is unrecorded. */
function recorded(value: Json | undefined): SettingValue {
  return (typeof value === 'string' && value !== '') ||
    (typeof value === 'number' && Number.isFinite(value)) ||
    typeof value === 'boolean'
    ? { state: 'recorded', value }
    : UNRECORDED;
}

/** A flag's value as typed on the command line: "2" is 2, "false" is false, a bare flag is true. */
function flagValue(argv: readonly string[], flags: readonly string[]): SettingValue {
  for (const [index, token] of argv.entries()) {
    const [name, inline] = token.split('=', 2);
    if (!flags.includes(name)) continue;
    const next = argv[index + 1];
    const raw = inline ?? (next === undefined || next.startsWith('--') ? 'true' : next);
    if (raw === 'true' || raw === 'false') return { state: 'recorded', value: raw === 'true' };
    return { state: 'recorded', value: /^-?\d+(?:\.\d+)?$/u.test(raw) ? Number(raw) : raw };
  }
  return { state: 'unset' };
}

function launchSetting(spec: Json, id: keyof typeof LAUNCH): SettingValue {
  const source: { block: string[]; flags: string[]; server?: string } = LAUNCH[id];
  const key = source.block.at(-1)!;
  const block = at(spec, 'deployment', ...source.block.slice(0, -1));
  if (block !== null && typeof block === 'object' && !Array.isArray(block) && key in block)
    return block[key] === null ? { state: 'unset' } : recorded(block[key]);
  const argv = rows(at(spec, 'baseline', 'argv')).map(text);
  if (argv.length > 0) return flagValue(argv, source.flags);
  return source.server === undefined ? UNRECORDED : recorded(at(spec, 'server', source.server));
}

const fact = (id: SettingId, value: Json | undefined): DeploymentSetting => ({
  id,
  value: recorded(value),
});

/**
 * Every deployment setting of one published serving cell, in display order: what served, how it
 * was split, what ran, then where the measurement came from. Nothing falls back to a default.
 */
export function deploymentSettings(
  bundle: Pick<Bundle, 'ci' | 'documents'>,
  cell: Pick<ServingCell, 'id' | 'spec' | 'run'>,
  point: Pick<VideoPoint, 'runId' | 'observedAt' | 'runtime' | 'results'>,
): DeploymentSetting[] {
  const aggregate = bundle.documents.get(`gpu/${cell.id}/aggregate.json`) ?? null;
  const [image, digest] = text(at(aggregate, 'image')).split('@', 2);
  const hosts = [
    ...new Set(
      rows(at(aggregate, 'workers')).flatMap((worker) => rows(at(worker, 'hosts')).map(text)),
    ),
  ].filter(Boolean);
  const optimizations = at(cell.run, 'configuration', 'optimizations');
  const launch = (id: keyof typeof LAUNCH): DeploymentSetting => ({
    id,
    value: launchSetting(cell.spec, id),
  });
  return [
    fact('gpus', participatingGpuCount(cell.spec)),
    fact('allocated_gpus', allocatedGpus(bundle)),
    launch('tensor_parallel'),
    launch('sequence_parallel'),
    launch('cfg_parallel'),
    launch('ring'),
    launch('vae_patch_parallel'),
    launch('vae_tiling'),
    fact('engine', point.results?.engine),
    fact('image', image),
    fact('image_digest', digest),
    fact('runtime_revision', point.runtime),
    fact('weight_precision', point.results?.precision),
    launch('quantization'),
    ...NEVER_RECORDED.map((id) => ({ id, value: UNRECORDED })),
    launch('attention_backend'),
    {
      id: 'optimizations',
      value: Array.isArray(optimizations)
        ? { state: 'recorded', value: optimizations.map(text).filter(Boolean).toSorted() }
        : UNRECORDED,
    },
    launch('torch_compile'),
    launch('cpu_offload'),
    fact('run', point.runId),
    fact('measured', point.observedAt?.slice(0, 10)),
    fact('source_commit', at(bundle.ci, 'source_sha')),
    fact('cluster', at(aggregate, 'cluster')),
    { id: 'hosts', value: hosts.length > 0 ? { state: 'recorded', value: hosts } : UNRECORDED },
    fact('client_build', at(cell.run, 'configuration', 'client_source_sha256')),
  ];
}

export interface SettingsDiff {
  changed: { id: SettingId; baseline: SettingValue; candidate: SettingValue }[];
  same: DeploymentSetting[];
  /** Settings neither side records. */
  unrecorded: SettingId[];
}

/**
 * Which settings differ between two cells. A value recorded on one side and unset or unrecorded
 * on the other is a change, never a match.
 */
export function settingsDiff(
  baseline: readonly DeploymentSetting[],
  candidate: readonly DeploymentSetting[],
): SettingsDiff {
  const diff: SettingsDiff = { changed: [], same: [], unrecorded: [] };
  for (const { id, value } of baseline) {
    const other = candidate.find((setting) => setting.id === id)?.value ?? UNRECORDED;
    if (value.state === 'unrecorded' && other.state === 'unrecorded') diff.unrecorded.push(id);
    else if (JSON.stringify(value) === JSON.stringify(other)) diff.same.push({ id, value });
    else diff.changed.push({ id, baseline: value, candidate: other });
  }
  return diff;
}
