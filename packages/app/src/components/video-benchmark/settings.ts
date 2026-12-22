import { at, number, rows, text, type Bundle, type Json } from './bundle';
import type { VideoPoint } from './metrics';
import type { ServingCell } from './serving';

/**
 * What a published cell says about one setting. `unset`: the recorded launch passed no such flag,
 * so the engine's default applied and the artifact does not say which. `unrecorded`: the artifact
 * holds nothing that could tell.
 */
type SettingValue =
  | { state: 'recorded'; value: string | number | boolean | readonly string[] }
  | { state: 'unset' }
  | { state: 'unrecorded' };

interface LaunchSource {
  block: string[];
  flags: string[];
  server?: string;
}

/** How a launch setting is recorded: the producer's deployment block, the launch flags, the server record. */
const LAUNCH = {
  tensor_parallel: {
    block: ['gpu_factors', 'tp_size'],
    flags: ['--tensor-parallel-size', '--tp-size', '-tp'],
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
  vae_parallel_mode: { block: ['vae_parallel_mode'], flags: ['--vae-parallel-mode'] },
  text_encoder_tp: { block: ['text_encoder_tp_size'], flags: ['--text-encoder-tp-size'] },
  encoder_parallel: {
    block: ['encoder_parallel'],
    flags: ['--encoder-parallel'],
    server: 'encoder_parallel',
  },
} satisfies Record<string, LaunchSource>;

/** Where a cell's run record keeps each workload and client setting. */
const RUN = {
  model_revision: ['plan', 'model_revision'],
  frames: ['plan', 'generation', 'frame_count'],
  fps: ['plan', 'generation', 'fps'],
  steps: ['plan', 'generation', 'num_inference_steps'],
  guidance: ['plan', 'generation', 'guidance_scale'],
  guidance_2: ['plan', 'generation', 'guidance_scale_2'],
  flow_shift: ['plan', 'generation', 'flow_shift'],
  rng_policy: ['plan', 'fairness', 'reference_identity', 'rng_policy'],
  warmup_runs: ['plan', 'warmup_runs'],
  identity_verification: ['configuration', 'identity_verification'],
  request_timeout: ['configuration', 'limits', 'attempt_timeout_seconds'],
  socket_timeout: ['configuration', 'limits', 'socket_timeout_seconds'],
  poll_interval: ['configuration', 'limits', 'poll_interval_seconds'],
  media_limit: ['configuration', 'limits', 'max_media_bytes'],
} satisfies Record<string, string[]>;

/** The producer records none of these: no artifact names a compute, text-encoder or VAE dtype. */
const NEVER_RECORDED = ['compute_precision', 'text_encoder_precision', 'vae_precision'] as const;

export type SettingId =
  | keyof typeof LAUNCH
  | keyof typeof RUN
  | (typeof NEVER_RECORDED)[number]
  | 'gpus'
  | 'image'
  | 'image_digest'
  | 'runtime_revision'
  | 'weight_precision'
  | 'optimizations'
  | 'source_commit'
  | 'cluster'
  | 'hosts'
  | 'client_build'
  | 'resolution'
  | 'seeds';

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

/** vLLM's parser reads `--tensor_parallel_size` as `--tensor-parallel-size`. */
const flagName = (token: string) => {
  const [name] = token.split('=', 1);
  return name.startsWith('--') ? name.replaceAll('_', '-') : name;
};

/** `--name` or `-tp` names a flag; `-1` is a value. */
export const isFlag = (token: string) => /^--?[a-z]/iu.test(token);

/**
 * A flag's value as typed on the command line: "2" is 2, "false" is false, a bare flag is true.
 * The last occurrence wins, as in argparse. A flag absent beside `--config` is unrecorded: vLLM
 * reads the rest of its arguments from that file.
 */
function flagValue(argv: readonly string[], flags: readonly string[]): SettingValue {
  const index = argv.findLastIndex((token) => flags.includes(flagName(token)));
  if (index === -1)
    return argv.some((token) => flagName(token) === '--config') ? UNRECORDED : { state: 'unset' };
  const token = argv[index];
  const next = argv[index + 1];
  const raw = token.includes('=')
    ? token.slice(token.indexOf('=') + 1)
    : next === undefined || isFlag(next)
      ? 'true'
      : next;
  if (raw === 'true' || raw === 'false') return { state: 'recorded', value: raw === 'true' };
  return { state: 'recorded', value: /^-?\d+(?:\.\d+)?$/u.test(raw) ? Number(raw) : raw };
}

/** The server command line a cell's spec records, token by token; empty before it was recorded. */
export const launchArgv = (spec: Json): string[] => rows(at(spec, 'baseline', 'argv')).map(text);

function launchSetting(spec: Json, source: LaunchSource): SettingValue {
  const key = source.block.at(-1)!;
  const block = at(spec, 'deployment', ...source.block.slice(0, -1));
  if (block !== null && typeof block === 'object' && !Array.isArray(block) && key in block)
    return block[key] === null ? { state: 'unset' } : recorded(block[key]);
  const argv = launchArgv(spec);
  const flag = argv.length > 0 ? flagValue(argv, source.flags) : UNRECORDED;
  if (flag.state !== 'unrecorded' || source.server === undefined) return flag;
  return recorded(at(spec, 'server', source.server));
}

const fact = (id: SettingId, value: Json | undefined): DeploymentSetting => ({
  id,
  value: recorded(value),
});

/**
 * Every setting one published serving cell records: what served, how its launch split the GPUs and
 * the VAE and text-encoder stages, what its run generated, how its client was limited and where
 * the measurement came from. Nothing falls back to a default.
 */
export function deploymentSettings(
  bundle: Pick<Bundle, 'ci' | 'documents'>,
  cell: Pick<ServingCell, 'id' | 'spec' | 'run'>,
  point: Pick<VideoPoint, 'runtime' | 'results' | 'participating'>,
): DeploymentSetting[] {
  const aggregate = bundle.documents.get(`gpu/${cell.id}/aggregate.json`) ?? null;
  const [image, digest] = text(at(aggregate, 'image')).split('@', 2);
  const hosts = [
    ...new Set(
      rows(at(aggregate, 'workers')).flatMap((worker) => rows(at(worker, 'hosts')).map(text)),
    ),
  ].filter(Boolean);
  const optimizations = at(cell.run, 'configuration', 'optimizations');
  const width = number(at(cell.run, 'plan', 'generation', 'width'));
  const height = number(at(cell.run, 'plan', 'generation', 'height'));
  const seeds = [
    ...new Set(
      rows(at(cell.run, 'plan', 'cases')).flatMap((item) => number(at(item, 'seed')) ?? []),
    ),
  ].map(String);
  return [
    fact('gpus', point.participating),
    ...Object.entries(LAUNCH).map(([id, source]) => ({
      id: id as keyof typeof LAUNCH,
      value: launchSetting(cell.spec, source),
    })),
    fact('image', image),
    fact('image_digest', digest),
    fact('runtime_revision', point.runtime),
    fact('weight_precision', point.results?.precision),
    ...NEVER_RECORDED.map((id) => ({ id, value: UNRECORDED })),
    {
      id: 'optimizations',
      value: Array.isArray(optimizations)
        ? { state: 'recorded', value: optimizations.map(text).filter(Boolean).toSorted() }
        : UNRECORDED,
    },
    fact('source_commit', at(bundle.ci, 'source_sha')),
    fact('cluster', at(aggregate, 'cluster')),
    { id: 'hosts', value: hosts.length > 0 ? { state: 'recorded', value: hosts } : UNRECORDED },
    fact('client_build', at(cell.run, 'configuration', 'client_source_sha256')),
    fact('resolution', width !== null && height !== null ? `${width}×${height}` : null),
    { id: 'seeds', value: seeds.length > 0 ? { state: 'recorded', value: seeds } : UNRECORDED },
    ...Object.entries(RUN).map(([id, path]) => fact(id as keyof typeof RUN, at(cell.run, ...path))),
  ];
}

interface GpuLayout {
  /** CFG-parallel branches; null when the launch set none or the artifact records none. */
  cfg: number | null;
  /** The factors the launch set, multiplied; null when one of the four is unrecorded. */
  product: number | null;
  /** GPUs serving one request, which a complete layout multiplies to. */
  gpus: number | null;
}

/** The factors that split a request's GPUs, which multiply to its GPU count. */
export const GPU_FACTORS = [
  'tensor_parallel',
  'cfg_parallel',
  'sequence_parallel',
  'ring',
] as const satisfies readonly SettingId[];

/** How a cell's GPU factors account for its GPUs. A factor the launch left unset is left out, never assumed. */
export function gpuLayout(settings: readonly DeploymentSetting[]): GpuLayout {
  const value = (id: SettingId) => settings.find((setting) => setting.id === id)?.value;
  const count = (id: SettingId) => {
    const found = value(id);
    return found?.state === 'recorded' && typeof found.value === 'number' ? found.value : null;
  };
  const factors = GPU_FACTORS.map((id) => (value(id)?.state === 'unset' ? 1 : count(id)));
  return {
    cfg: count('cfg_parallel'),
    product: factors.reduce<number | null>(
      (product, factor) => (product === null || factor === null ? null : product * factor),
      1,
    ),
    gpus: count('gpus'),
  };
}
