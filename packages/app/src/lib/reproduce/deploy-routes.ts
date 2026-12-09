import type { LaunchStep } from '@semianalysisai/inferencex-db/lib/launch-record';

import type { ReproducePayload } from './reproduce-payload';

/**
 * Environment variables srtctl/Dynamo set for orchestration (process discovery, NIXL KV
 * transfer side channels, internal ports). A plain single-host engine process does not
 * need them, and their recorded values (IPs, ports) only made sense on the original cluster.
 */
const ORCHESTRATION_ENV = /^(?:DYN_\w+|HEAD_NODE_IP|VLLM_NIXL_\w+|NIXL_\w+|VLLM_PORT)$/u;

/** SGLang's simulated-acceptance switches; vLLM spells it inside --speculative-config. */
const SGLANG_SYNTHETIC_ENV = /^SGLANG_SIMULATE_ACC_\w+$/u;

/** Flags srtctl adds to pin a worker to its GPU slice; Docker's --gpus does that instead. */
const ORCHESTRATION_FLAGS = new Set(['--device-ids']);

const SYNTHETIC_PATTERN =
  /"rejection_sample_method"\s*:\s*"synthetic"|synthetic_acceptance_length|SGLANG_SIMULATE_ACC_/u;

const ENV_ASSIGNMENT = /\s+(?=[A-Za-z_]\w*=)/u;

export interface SyntheticAcceptance {
  /** The fixed acceptance length the run simulated, when recorded. */
  length: string | null;
}

function launchText(payload: ReproducePayload | null): string {
  const steps = payload?.logs?.launch?.steps ?? [];
  const files = payload?.logs?.config_files ?? [];
  return [
    ...steps.map((step) => `${step.env ?? ''} ${step.command}`),
    ...files.map((file) => file.text),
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
    null;
  return { length };
}

/** Split a recorded command line into shell words, keeping single-quoted JSON intact. */
export function splitShellWords(command: string): string[] {
  const words: string[] = [];
  let current = '';
  let quote: "'" | '"' | null = null;
  let started = false;
  for (const char of command) {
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

function shellQuote(word: string): string {
  return /^[\w@%+=:,./-]+$/u.test(word) ? word : `'${word.replaceAll("'", `'\\''`)}'`;
}

function withoutSyntheticSpecConfig(value: string): string {
  try {
    const parsed = JSON.parse(value) as Record<string, unknown>;
    if (
      parsed.rejection_sample_method !== 'synthetic' &&
      !('synthetic_acceptance_length' in parsed)
    ) {
      return value;
    }
    delete parsed.synthetic_acceptance_length;
    if (parsed.rejection_sample_method === 'synthetic') delete parsed.rejection_sample_method;
    return JSON.stringify(parsed);
  } catch {
    return value;
  }
}

/** Engine arguments of a recorded worker with orchestration-only flags and synthetic acceptance removed. */
function cleanEngineWords(command: string): string[] {
  const words = splitShellWords(command);
  const cleaned: string[] = [];
  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const [flag, inline] = word.split(/=(?<rest>.*)/su);
    if (ORCHESTRATION_FLAGS.has(flag)) {
      if (inline === undefined) i++;
      continue;
    }
    if (flag === '--speculative-config') {
      if (inline === undefined) {
        cleaned.push(flag, withoutSyntheticSpecConfig(words[i + 1] ?? ''));
        i++;
      } else {
        cleaned.push(`${flag}=${withoutSyntheticSpecConfig(inline)}`);
      }
      continue;
    }
    cleaned.push(word);
  }
  return cleaned;
}

function cleanEnv(env: string | null): string[] {
  if (!env) return [];
  return env
    .split(ENV_ASSIGNMENT)
    .filter(Boolean)
    .filter((assignment) => {
      const name = assignment.split('=')[0];
      return !ORCHESTRATION_ENV.test(name) && !SGLANG_SYNTHETIC_ENV.test(name);
    });
}

function flagValue(words: string[], flag: string): string | null {
  for (let i = 0; i < words.length; i++) {
    if (words[i] === flag) return words[i + 1] ?? null;
    if (words[i].startsWith(`${flag}=`)) return words[i].slice(flag.length + 1);
  }
  return null;
}

/** `registry#repo:sha256:x` (pyxis spelling of a digest pin) → `repo@sha256:x` for Docker. */
export function dockerImageReference(image: string): string {
  const withoutRegistry = image.includes('#') ? image.slice(image.indexOf('#') + 1) : image;
  if (withoutRegistry.includes('@')) return withoutRegistry;
  return withoutRegistry.replace(/:sha256:/u, '@sha256:');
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
    if (match?.groups?.image) return match.groups.image;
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
  /** Host RAM (GB) the recorded CPU KV-offload buffer reserves, when it does. */
  hostOffloadGb: number | null;
  dockerCommand: string;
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
): SingleHostDeployment | null {
  const launch = payload?.logs?.launch;
  if (!launch) return null;
  const workers = workerSteps(launch.steps);
  const others = launch.steps.filter((step) => step.kind !== 'worker' && step.role !== 'benchmark');
  if (workers.length !== 1 || others.length > 0 || workers[0].hosts.length > 1) return null;
  const [worker] = workers;

  const rawImage = savedContainer(payload) ?? fallbackImage ?? launch.container;
  if (!rawImage) return null;
  const image = dockerImageReference(rawImage);

  const words = cleanEngineWords(worker.command);
  const env = cleanEnv(worker.env);
  const port = flagValue(words, '--port') ?? '8000';
  const servedModelName = flagValue(words, '--served-model-name');
  const modelPath = words.find((word, index) => index > 0 && word.startsWith('/')) ?? null;
  const modelMount = modelPath && !modelPath.startsWith('/tmp') ? modelPath : null;
  const offloadBytes = /"cpu_bytes_to_use"\s*:\s*(?<bytes>\d+)/u.exec(worker.command)?.groups
    ?.bytes;
  const hostOffloadGb = offloadBytes ? Math.round(Number(offloadBytes) / 1e9) : null;

  const gpus =
    gpuCount && gpuCount > 0
      ? `'"device=${Array.from({ length: gpuCount }, (_, i) => i).join(',')}"'`
      : 'all';
  const lines = [
    `docker run --rm --gpus ${gpus} --ipc=host --network=host \\`,
    ...(modelMount ? [`  -v /path/to/local/weights:${modelMount} \\`] : []),
    '  -v ~/.cache:/root/.cache \\',
    ...env.map((assignment) => `  -e ${shellQuote(assignment)} \\`),
    `  --entrypoint '' ${image} \\`,
    `  ${words.map(shellQuote).join(' ')}`,
  ];
  return {
    image,
    modelMount,
    huggingFaceModel: huggingFaceModel(payload),
    servedModelName,
    port,
    gpuCount,
    hostOffloadGb,
    dockerCommand: lines.join('\n'),
  };
}

export interface SrtSlurmDeployment {
  commit: string;
  recipe: string;
  recipeBaseName: string;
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
    // Override variants are named `<base>_<variant>`; base recipe names use dashes only.
    recipeBaseName: launch.recipe.split('_')[0],
    srtctlVersion: launch.srtctl_version,
  };
}
