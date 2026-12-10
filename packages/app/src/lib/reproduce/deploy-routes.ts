import type { LaunchStep } from '@semianalysisai/inferencex-db/lib/launch-record';

import { HW_REGISTRY } from '@semianalysisai/inferencex-constants';

import { isRunnerLocalImage } from './launch-command';
import type { ReproducePayload } from './reproduce-payload';

/**
 * Environment variables srtctl/Dynamo set for orchestration (process discovery, NIXL KV
 * transfer side channels, internal ports). A plain single-host engine process does not
 * need them, and their recorded values (IPs, ports) only made sense on the original cluster.
 */
const ORCHESTRATION_ENV =
  /^(?:DYN_\w+|HEAD_NODE_IP|VLLM_NIXL_\w+|NIXL_\w+|VLLM_PORT|ETCD_\w+|NATS_\w+)$/u;

/**
 * Synthetic-acceptance switches InferenceX sets for AgentX throughput runs and unsets for
 * evals, which verify drafts for real (InferenceX `infx/srt_slurm/synthetic_acceptance.py`,
 * `build_overrides`): SGLang, TRT-LLM, and TileRT read them from the environment.
 */
const SYNTHETIC_ENV =
  /^(?:SGLANG_SIMULATE_ACC_\w+|TLLM_SPEC_DECODE_FORCE_NUM_ACCEPTED_TOKENS|TILERT_SIMULATE_ACC_\w+)$/u;

/** TokenSpeed and ATOM take the simulated acceptance length as an engine flag. */
const SYNTHETIC_FLAGS = new Set([
  '--synthetic-acceptance-length',
  '--spec-decode-acceptance-length',
]);

/** Flags srtctl adds to pin a worker to its GPU slice; Docker's --gpus does that instead. */
const ORCHESTRATION_FLAGS = new Set(['--device-ids']);

const SYNTHETIC_PATTERN =
  /"rejection_sample_method"\s*:\s*"synthetic"|synthetic_acceptance_length|synthetic-acceptance-length|spec-decode-acceptance-length|SGLANG_SIMULATE_ACC_|TLLM_SPEC_DECODE_FORCE_NUM_ACCEPTED_TOKENS|TILERT_SIMULATE_ACC_/u;

const ENV_ASSIGNMENT = /\s+(?=[A-Za-z_]\w*=)/u;

export interface SyntheticAcceptance {
  /** The fixed acceptance length the run simulated, when recorded. */
  length: string | null;
}

function launchText(payload: ReproducePayload | null): string {
  const steps = payload?.logs?.launch?.steps ?? [];
  const files = payload?.logs?.config_files ?? [];
  const args = payload?.logs?.engine?.engine_args?.args;
  // Structured startup args nest the speculative config as a string or an object.
  const argText =
    args && typeof args === 'object'
      ? [
          JSON.stringify(args),
          ...Object.values(args as Record<string, unknown>).map((value) =>
            typeof value === 'string' ? value : JSON.stringify(value ?? null),
          ),
        ]
      : [];
  return [
    ...steps.map((step) => `${step.env ?? ''} ${step.command}`),
    ...files.map((file) => file.text),
    ...argText,
  ].join('\n');
}

/**
 * InferenceX benchmarks speculative decoding with a fixed ("golden") acceptance length so
 * runs are comparable. The engine then accepts draft tokens without verifying them, which
 * keeps throughput faithful but makes generated text wrong. Detect it so the instructions
 * can warn and the single-host command can drop it.
 */
export function detectSyntheticAcceptance(
  payload: ReproducePayload | null,
): SyntheticAcceptance | null {
  const text = launchText(payload);
  if (!SYNTHETIC_PATTERN.test(text)) return null;
  const length =
    /"synthetic_acceptance_length"\s*:\s*(?<value>[\d.]+)/u.exec(text)?.groups?.value ??
    /SGLANG_SIMULATE_ACC_LEN=(?<value>[\d.]+)/u.exec(text)?.groups?.value ??
    /TILERT_SIMULATE_ACC_LEN=(?<value>[\d.]+)/u.exec(text)?.groups?.value ??
    /--(?:synthetic|spec-decode)-acceptance-length[= ](?<value>[\d.]+)/u.exec(text)?.groups
      ?.value ??
    null;
  return { length };
}

/** Split a recorded command line into shell words, keeping quoted JSON intact and honoring backslash escapes. */
export function splitShellWords(command: string): string[] {
  const words: string[] = [];
  let current = '';
  let quote: "'" | '"' | null = null;
  let started = false;
  let escaped = false;
  for (const char of command) {
    if (escaped && char === '\n' && quote !== '"') {
      escaped = false; // a line continuation joins the lines
      continue;
    }
    if (escaped) {
      // Inside double quotes a backslash escapes only `"`, `\`, `$`, and a backtick.
      if (quote === '"' && !'"\\$`'.includes(char)) current += '\\';
      current += char;
      escaped = false;
      started = true;
      continue;
    }
    if (char === '\\' && quote !== "'") {
      escaped = true;
      continue;
    }
    if (quote) {
      if (char === quote) quote = null;
      else current += char;
      continue;
    }
    if (char === "'" || char === '"') {
      quote = char;
      started = true;
      continue;
    }
    if (/\s/u.test(char)) {
      if (started) words.push(current);
      current = '';
      started = false;
      continue;
    }
    current += char;
    started = true;
  }
  if (started) words.push(current);
  return words;
}

export function shellQuote(word: string): string {
  return /^[\w@%+=:,./-]+$/u.test(word) ? word : `'${word.replaceAll("'", `'\\''`)}'`;
}

/** Shell operators a wrapped `bash -c` script uses between commands; they stay unquoted. */
const SHELL_OPERATORS = new Set(['&&', '||', ';', '|']);

/**
 * `bash -lc '<script>'` (or `sh -c`): the index of the script word, so its inner engine command
 * can be converted too. Null when the command is not wrapped.
 */
function wrappedScriptIndex(words: string[]): number | null {
  if (!/(?:^|\/)(?:ba)?sh$/u.test(words[0] ?? '')) return null;
  const flag = words.findIndex((word, i) => i > 0 && /^-[a-z]*c[a-z]*$/u.test(word));
  return flag !== -1 && flag + 1 < words.length ? flag + 1 : null;
}

/** vLLM: evals swap the synthetic sampler for block verification and drop the fixed length. */
function realSpecConfig(value: string): string {
  try {
    const parsed = JSON.parse(value) as Record<string, unknown>;
    if (
      parsed.rejection_sample_method !== 'synthetic' &&
      !('synthetic_acceptance_length' in parsed)
    ) {
      return value;
    }
    delete parsed.synthetic_acceptance_length;
    parsed.rejection_sample_method = 'block';
    return JSON.stringify(parsed);
  } catch {
    return value;
  }
}

/** Kimi's vLLM parsers stop on unverified drafts, so synthetic Kimi runs launched without them. */
const KIMI_PARSER_FLAGS = ['--enable-auto-tool-choice', '--tool-call-parser', '--reasoning-parser'];

export interface RealVerification {
  /** The converted command, wrapper included, as shell words. */
  words: string[];
  /** The engine's own words (inside a `bash -c` wrapper when there is one), for flag lookups. */
  engineWords: string[];
  env: string[];
  /** Settings the synthetic run overrode that the recorded command cannot restore. */
  notes: string[];
}

function splitFlag(word: string): [string, string | undefined] {
  const index = word.indexOf('=');
  return index > 0 && word.startsWith('--')
    ? [word.slice(0, index), word.slice(index + 1)]
    : [word, undefined];
}

/**
 * A recorded worker's command and environment with orchestration-only settings removed and
 * speculative decoding switched to real verification, the way InferenceX runs evals
 * (`build_overrides` with `EVAL_ONLY=true`).
 */
export function toRealVerification(command: string, env: string | null): RealVerification {
  const outer = splitShellWords(command);
  const scriptIndex = wrappedScriptIndex(outer);
  const words = scriptIndex === null ? outer : splitShellWords(outer[scriptIndex]);
  const cleaned: string[] = [];
  const notes: string[] = [];
  const syntheticTokenSpeed = words.some(
    (word) => splitFlag(word)[0] === '--synthetic-acceptance-length',
  );
  let syntheticVllm = false;
  for (let i = 0; i < words.length; i++) {
    const [flag, inline] = splitFlag(words[i]);
    if (ORCHESTRATION_FLAGS.has(flag) || SYNTHETIC_FLAGS.has(flag)) {
      if (inline === undefined) i++;
      continue;
    }
    if (flag === '--speculative-config') {
      const value = inline ?? words[i + 1] ?? '';
      const real = realSpecConfig(value);
      syntheticVllm ||= real !== value;
      if (inline === undefined) {
        cleaned.push(flag, real);
        i++;
      } else {
        cleaned.push(`${flag}=${real}`);
      }
      continue;
    }
    // TokenSpeed synthetic runs force the greedy sampler; evals restore a verifying one.
    if (syntheticTokenSpeed && flag === '--sampling-backend') {
      if (inline === undefined) i++;
      continue;
    }
    cleaned.push(words[i]);
  }
  if (syntheticTokenSpeed) {
    const algorithm = (flagValue(words, '--speculative-algorithm') ?? '').toLowerCase();
    if (algorithm === 'dflash') {
      cleaned.push('--sampling-backend', 'triton');
      if (!cleaned.includes('--enable-speculative-sampling')) {
        cleaned.push('--enable-speculative-sampling');
      }
    } else if (algorithm === 'mtp') {
      cleaned.push('--sampling-backend', 'flashinfer');
    } else {
      notes.push(
        "TokenSpeed synthetic acceptance replaced the recipe's sampler and verification flags (`--sampling-backend`, `--enable-speculative-sampling`, `--speculative-rejection-sample-method`); take them from the recipe (Route A) before serving.",
      );
    }
  }
  if (
    syntheticVllm &&
    /kimi/iu.test(command) &&
    !KIMI_PARSER_FLAGS.some((parserFlag) => cleaned.some((word) => word.startsWith(parserFlag)))
  ) {
    notes.push(
      'Kimi synthetic runs launch without `--enable-auto-tool-choice`, `--tool-call-parser`, and `--reasoning-parser`; restore them from the recipe (Route A) for tool calling and reasoning output.',
    );
  }
  const keptEnv = (env ?? '')
    .split(ENV_ASSIGNMENT)
    .filter(Boolean)
    .filter((assignment) => {
      const name = assignment.split('=')[0];
      return !ORCHESTRATION_ENV.test(name) && !SYNTHETIC_ENV.test(name);
    });
  const wrapped =
    scriptIndex === null
      ? cleaned
      : [
          ...outer.slice(0, scriptIndex),
          cleaned.map((word) => (SHELL_OPERATORS.has(word) ? word : shellQuote(word))).join(' '),
          ...outer.slice(scriptIndex + 1),
        ];
  return { words: wrapped, engineWords: cleaned, env: keptEnv, notes };
}

function flagValue(words: string[], flag: string): string | null {
  for (let i = 0; i < words.length; i++) {
    if (words[i] === flag) return words[i + 1] ?? null;
    if (words[i].startsWith(`${flag}=`)) return words[i].slice(flag.length + 1);
  }
  return null;
}

const DOCKER_HUB_HOSTS = new Set(['docker.io', 'registry-1.docker.io', 'index.docker.io']);

/**
 * Pyxis spelling `registry#repo:sha256:x` → Docker's `registry/repo@sha256:x`. The Docker Hub
 * host is dropped (Docker's default); any other registry host is kept.
 */
export function dockerImageReference(image: string): string {
  const hash = image.indexOf('#');
  const host = hash === -1 ? null : image.slice(0, hash);
  const path = hash === -1 ? image : image.slice(hash + 1);
  const reference = host && !DOCKER_HUB_HOSTS.has(host) ? `${host}/${path}` : path;
  if (reference.includes('@')) return reference;
  return reference.replace(/:sha256:/u, '@sha256:');
}

/**
 * The weights path the engine loads: `--model`/`--model-path`, or the positional argument of
 * `vllm serve <model>`. Null when the command names no absolute local path.
 */
function modelPathOf(words: string[]): string | null {
  const flagged = flagValue(words, '--model-path') ?? flagValue(words, '--model');
  const serveIndex = words.indexOf('serve');
  const positional =
    serveIndex !== -1 && words[serveIndex + 1] && !words[serveIndex + 1].startsWith('-')
      ? words[serveIndex + 1]
      : null;
  const path = flagged ?? positional;
  return path?.startsWith('/') && !path.startsWith('/tmp') ? path : null;
}

/** `hf:Org/Name` from a saved srtctl config's `model.path`. */
export function huggingFaceModel(payload: ReproducePayload | null): string | null {
  for (const file of payload?.logs?.config_files ?? []) {
    const match = /^\s*path:\s*['"]?hf:(?<repo>[^\s'"]+)/mu.exec(file.text);
    if (match?.groups?.repo) return match.groups.repo;
  }
  return null;
}

/** The pinned image as the saved srtctl config names it (`repo:tag@sha256:…`), when stored. */
function savedContainer(payload: ReproducePayload | null): string | null {
  for (const file of payload?.logs?.config_files ?? []) {
    const match = /^\s*container:\s*['"]?(?<image>[^\s'"]+)/mu.exec(file.text);
    if (match?.groups?.image && !isRunnerLocalImage(match.groups.image)) {
      return match.groups.image;
    }
  }
  return null;
}

export interface SingleHostDeployment {
  image: string;
  /** Path the recorded command loads weights from inside the container, e.g. `/model`. */
  modelMount: string | null;
  huggingFaceModel: string | null;
  servedModelName: string | null;
  port: string;
  gpuCount: number | null;
  vendor: GpuVendor;
  /** Host RAM (GB) the recorded CPU KV-offload buffer reserves, when it does. */
  hostOffloadGb: number | null;
  dockerCommand: string;
  /** Settings to restore by hand before serving; see `toRealVerification`. */
  notes: string[];
}

export type GpuVendor = 'nvidia' | 'amd' | 'other';

/**
 * The accelerator vendor from the hardware registry, else the hardware key (`mi355x`) or a ROCm
 * image. TPUs, Trainium, and other accelerators are `other`: no Docker GPU route applies to them.
 */
export function gpuVendor(hardware: string | null | undefined, image: string | null): GpuVendor {
  const base = (hardware ?? '').toLowerCase().split(/[-_]/u)[0] ?? '';
  const registered = HW_REGISTRY[base]?.vendor ?? HW_REGISTRY[hardware ?? '']?.vendor;
  if (registered === 'NVIDIA') return 'nvidia';
  if (registered === 'AMD') return 'amd';
  if (registered) return 'other';
  if (/^mi\d/iu.test(base) || /rocm/iu.test(image ?? '')) return 'amd';
  if (/^(?:tpu|trn|inf\d|gaudi|ascend)/iu.test(base)) return 'other';
  return 'nvidia';
}

/** The served model name a recorded launch or saved config sets, when it does. */
export function servedModelNameOf(payload: ReproducePayload | null): string | null {
  for (const step of payload?.logs?.launch?.steps ?? []) {
    const name = flagValue(splitShellWords(step.command), '--served-model-name');
    if (name) return name;
  }
  for (const file of payload?.logs?.config_files ?? []) {
    const match = /^\s*served-model-name:\s*['"]?(?<name>[^\s'"]+)/mu.exec(file.text);
    if (match?.groups?.name) return match.groups.name;
  }
  return null;
}

function workerSteps(steps: LaunchStep[]): LaunchStep[] {
  return steps.filter((step) => step.kind === 'worker');
}

/**
 * A `docker run` for a run whose recorded launch is one engine process on one host. Multi-worker,
 * disaggregated, or routed launches have no single-host equivalent, so they return null.
 */
export function buildSingleHostDeployment(
  payload: ReproducePayload | null,
  fallbackImage: string | null,
  gpuCount: number | null,
  hardware: string | null = null,
): SingleHostDeployment | null {
  const launch = payload?.logs?.launch;
  if (!launch) return null;
  const workers = workerSteps(launch.steps);
  const others = launch.steps.filter((step) => step.kind !== 'worker' && step.role !== 'benchmark');
  if (workers.length !== 1 || others.length > 0 || workers[0].hosts.length > 1) return null;
  const [worker] = workers;

  const recorded =
    launch.container && !isRunnerLocalImage(launch.container) ? launch.container : null;
  const rawImage = savedContainer(payload) ?? fallbackImage ?? recorded;
  if (!rawImage) return null;
  const image = dockerImageReference(rawImage);
  const vendor = gpuVendor(hardware, image);
  if (vendor === 'other') return null;

  const { words, engineWords, env, notes } = toRealVerification(worker.command, worker.env);
  const port = flagValue(engineWords, '--port') ?? '8000';
  const servedModelName = flagValue(engineWords, '--served-model-name');
  const modelMount = modelPathOf(engineWords);
  const offloadBytes = /"cpu_bytes_to_use"\s*:\s*(?<bytes>\d+)/u.exec(worker.command)?.groups
    ?.bytes;
  const hostOffloadGb = offloadBytes ? Math.round(Number(offloadBytes) / 1e9) : null;

  const indices =
    gpuCount && gpuCount > 0 ? Array.from({ length: gpuCount }, (_, i) => i).join(',') : null;
  // ROCm containers get the GPUs through /dev/kfd and /dev/dri, not the NVIDIA runtime.
  const gpuAccess =
    vendor === 'amd'
      ? [
          'docker run --rm --device=/dev/kfd --device=/dev/dri --group-add video \\',
          '  --security-opt seccomp=unconfined --ipc=host --network=host \\',
          ...(indices ? [`  -e HIP_VISIBLE_DEVICES=${indices} \\`] : []),
        ]
      : [
          `docker run --rm --gpus ${indices ? `'"device=${indices}"'` : 'all'} --ipc=host --network=host \\`,
        ];
  const lines = [
    ...gpuAccess,
    ...(modelMount ? [`  -v /path/to/local/weights:${modelMount} \\`] : []),
    '  -v ~/.cache:/root/.cache \\',
    ...env.map((assignment) => `  -e ${shellQuote(assignment)} \\`),
    `  --entrypoint '' ${shellQuote(image)} \\`,
    `  ${words.map(shellQuote).join(' ')}`,
  ];
  return {
    image,
    modelMount,
    huggingFaceModel: huggingFaceModel(payload),
    servedModelName,
    port,
    gpuCount,
    vendor,
    hostOffloadGb,
    dockerCommand: lines.join('\n'),
    notes,
  };
}

export interface SrtSlurmDeployment {
  commit: string;
  recipe: string;
  srtctlVersion: string | null;
}

/** The srt-slurm recipe and InferenceX commit that produced a run launched through srtctl. */
export function buildSrtSlurmDeployment(
  payload: ReproducePayload | null,
): SrtSlurmDeployment | null {
  const launch = payload?.logs?.launch;
  const commit = payload?.run?.head_sha;
  if (!launch?.recipe || !commit) return null;
  return {
    commit,
    recipe: launch.recipe,
    srtctlVersion: launch.srtctl_version,
  };
}
