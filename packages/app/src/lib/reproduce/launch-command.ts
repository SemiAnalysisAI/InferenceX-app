import type { LaunchStep } from '@semianalysisai/inferencex-db/lib/launch-record';
import type { ReproduceLogs } from '@semianalysisai/inferencex-db/queries/reproduce';

export type LaunchCommand =
  | { kind: 'recorded'; file: string; script: string }
  | { kind: 'engine-args'; file: string; engine: 'vLLM' | 'SGLang'; text: string }
  | { kind: 'unavailable'; reason: 'no-logs' | 'not-recorded' };

const ENV_ASSIGNMENT = /\s+(?=[A-Za-z_]\w*=)/u;
/** Variables that only name one run's resources, which another cluster must not reuse. */
const RUN_ONLY_ENV = /^TRTLLM_EPLB_SHM_NAME=/u;
/** Flags whose value is a path on the original runner and that serving does not need. */
const RUNNER_PATH_FLAG = /\s--dump-config-to(?:=|\s+)\S+/gu;
const IPV4 = /\b\d{1,3}(?:\.\d{1,3}){3}\b/gu;

/**
 * True for an image file a runner imported for pyxis (e.g. a `.sqsh` on its shared
 * filesystem). Such paths exist only on InferenceX's clusters, so show the pullable
 * image reference instead.
 */
export function isRunnerLocalImage(image: string): boolean {
  return image.startsWith('/') || /\.(?:sqsh|squashfs)$/u.test(image);
}

/**
 * The original cluster's nodes, numbered in the order a script first names them, so every
 * step and the benchmark client call the same node by the same placeholder.
 */
interface Nodes {
  hosts: string[];
  ips: string[];
}

/**
 * Host part of a `scheme://host` endpoint (etcd, NATS, HTTP) that may not be a step host.
 * Only dotless names: cluster node names have none, public hosts such as huggingface.co do.
 */
const URL_HOST = /(?<=[a-z][\w+.-]*:\/\/)[A-Za-z][\w-]*(?=[:/\s"']|$)/gu;
const LOCAL_HOSTS = new Set(['localhost']);

function nodeNumber(list: string[], value: string): number {
  if (!list.includes(value)) list.push(value);
  return list.indexOf(value);
}

function escapeRegExp(text: string): string {
  return text.replaceAll(/[$()*+.?[\\\]^{|}]/gu, String.raw`\$&`);
}

/**
 * Replace the original cluster's node names and IPs with numbered placeholders, so a copied
 * command cannot reach, or be mistaken for, a host that exists only there, while distinct
 * nodes stay distinct.
 */
function placeholderHosts(text: string, nodes: Nodes): string {
  // Skip one- and two-letter names, which would match ordinary words in a command.
  const names = nodes.hosts.filter((host) => host.length >= 3);
  const named =
    names.length > 0
      ? text.replaceAll(
          new RegExp(String.raw`\b(?:${names.map(escapeRegExp).join('|')})\b`, 'gu'),
          (host) => `<node-${nodeNumber(nodes.hosts, host)}>`,
        )
      : text;
  const endpoints = named.replaceAll(URL_HOST, (host) =>
    LOCAL_HOSTS.has(host) ? host : `<node-${nodeNumber(nodes.hosts, host)}>`,
  );
  return endpoints.replaceAll(IPV4, (ip) =>
    ip === '0.0.0.0' || ip === '127.0.0.1' ? ip : `<node-ip-${nodeNumber(nodes.ips, ip)}>`,
  );
}

function stepHeading(step: LaunchStep, nodes: Nodes): string {
  const name =
    step.kind === 'worker'
      ? `${step.role} worker ${step.index}`
      : step.kind === 'frontend'
        ? `${step.role} ${step.index}`
        : step.role;
  const on = step.hosts.map((host) => `<node-${nodeNumber(nodes.hosts, host)}>`);
  if (on.length === 0) return `# ${name}`;
  return on.length === 1
    ? `# ${name} (on ${on[0]})`
    : `# ${name} (one process across ${on.length} nodes: ${on.join(', ')})`;
}

/** Drop a `--flag value` (or bare `--flag`) that repeats an identical earlier one. */
function dedupeFlags(command: string): string {
  const seen = new Set<string>();
  return command.replaceAll(/\s--[\w-]+(?:[= ](?!-)[^\s"'=]+)?(?=\s|$)/gu, (flag) => {
    const key = flag.trim();
    if (seen.has(key)) return '';
    seen.add(key);
    return flag;
  });
}

function stepLines(step: LaunchStep, nodes: Nodes): string[] {
  // A frontend srtctl started without logging its command records an empty one.
  if (!step.command) return ["# (the log does not record this process's command)"];
  const command = placeholderHosts(
    dedupeFlags(step.command.replaceAll(RUNNER_PATH_FLAG, '')),
    nodes,
  );
  const assignments = (step.env ?? '')
    .split(ENV_ASSIGNMENT)
    .filter((assignment) => assignment && !RUN_ONLY_ENV.test(assignment))
    .map((assignment) => placeholderHosts(assignment, nodes));
  if (assignments.length === 0) return [command];
  return ['env \\', ...assignments.map((assignment) => `  ${assignment} \\`), `  ${command}`];
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);

/** Unset values: SGLang prints every argument, set or not. */
const isUnset = (value: unknown): boolean =>
  value === undefined ||
  value === null ||
  value === false ||
  value === '' ||
  value === 'null' ||
  (Array.isArray(value) && value.length === 0) ||
  (isObject(value) && Object.keys(value).length === 0);

/**
 * Argument families SGLang prints whatever the run used: each applies only when the key that
 * enables it is set, so drop the family otherwise. `device` is dropped as CUDA-specific.
 */
const SGLANG_FAMILIES: readonly {
  prefix: RegExp;
  enabledBy: (args: Record<string, unknown>) => boolean;
}[] = [
  { prefix: /^speculative_/u, enabledBy: (args) => !isUnset(args.speculative_algorithm) },
  {
    prefix: /^disaggregation_/u,
    enabledBy: (args) => !isUnset(args.disaggregation_mode) && args.disaggregation_mode !== 'null',
  },
  { prefix: /^hicache_/u, enabledBy: (args) => args.enable_hierarchical_cache === true },
  {
    prefix: /^(?:lora_|max_lora|max_loaded_loras)/u,
    enabledBy: (args) => args.enable_lora === true,
  },
  { prefix: /^kt_/u, enabledBy: (args) => !isUnset(args.kt_weight_path) },
  {
    prefix: /^offload_/u,
    enabledBy: (args) => typeof args.offload_group_size === 'number' && args.offload_group_size > 0,
  },
  { prefix: /^otlp_/u, enabledBy: (args) => args.enable_trace === true },
  {
    prefix: /^ds_heavy_/u,
    enabledBy: (args) =>
      !isUnset(args.ds_heavy_channel_type) && args.enable_double_sparsity === true,
  },
];

/** SGLang prints every server argument; keep the ones that are set and apply to this run. */
function setEngineArgs(args: unknown): unknown {
  if (!isObject(args)) return args;
  return Object.fromEntries(
    Object.entries(args).filter(
      ([key, value]) =>
        key !== 'device' &&
        !isUnset(value) &&
        !SGLANG_FAMILIES.some((family) => family.prefix.test(key) && !family.enabledBy(args)),
    ),
  );
}

/** `CUDAGraphMode.FULL_AND_PIECEWISE` is Python's repr; vLLM's JSON flags take the bare name. */
const ENUM_REPR = /^[A-Z][A-Za-z]+\.(?<value>[A-Z][A-Z0-9_]*)$/u;

/** vLLM's non-default args, with nested nulls dropped and enum reprs turned into values. */
function vllmArgs(args: unknown): unknown {
  const clean = (value: unknown): unknown => {
    if (typeof value === 'string') return value.replace(ENUM_REPR, '$<value>');
    if (Array.isArray(value)) return value.map(clean);
    if (!isObject(value)) return value;
    return Object.fromEntries(
      Object.entries(value)
        .filter(([, inner]) => inner !== null)
        .map(([key, inner]) => [key, clean(inner)]),
    );
  };
  const cleaned = clean(args);
  // `model_tag` is the positional copy of `model`; showing both invites passing it twice.
  if (isObject(cleaned) && cleaned.model_tag !== undefined && cleaned.model_tag === cleaned.model) {
    delete cleaned.model_tag;
  }
  return cleaned;
}

/**
 * Render the launch a point's logs recorded as a copyable shell script. srtctl sweep
 * logs record each process's exact environment and command. Runs launched without
 * srtctl only have the arguments the engine printed at startup, which vLLM and SGLang
 * log and other engines do not, so those are shown as JSON rather than rebuilt into
 * a command line the run never executed.
 */
export function buildLaunchCommand(
  logs: ReproduceLogs | null,
  /** The point's pullable image, shown in place of a runner-local image file. */
  image: string | null = null,
): LaunchCommand {
  if (!logs) return { kind: 'unavailable', reason: 'no-logs' };
  if (logs.launch && logs.launch_file) {
    const { launch } = logs;
    const container =
      launch.container && isRunnerLocalImage(launch.container) ? image : launch.container;
    const header = [
      container && `# Container: ${container}`,
      launch.srtctl_version && `# srtctl ${launch.srtctl_version}`,
    ].filter(Boolean);
    const nodes: Nodes = {
      hosts: [...new Set(launch.steps.flatMap((step) => step.hosts))],
      ips: [],
    };
    const blocks = launch.steps.map((step) =>
      [stepHeading(step, nodes), ...stepLines(step, nodes)].join('\n'),
    );
    const client =
      logs.benchmark_command &&
      `# benchmark client\n${placeholderHosts(logs.benchmark_command, nodes)}`;
    return {
      kind: 'recorded',
      file: logs.launch_file,
      script: [header.join('\n'), ...blocks, client].filter(Boolean).join('\n\n'),
    };
  }
  const args = logs.engine?.engine_args;
  if (args && logs.engine_file) {
    const vllm = args.source === 'vllm-non-default-args';
    return {
      kind: 'engine-args',
      file: logs.engine_file,
      engine: vllm ? 'vLLM' : 'SGLang',
      text: JSON.stringify(vllm ? vllmArgs(args.args) : setEngineArgs(args.args), null, 2),
    };
  }
  return { kind: 'unavailable', reason: 'not-recorded' };
}
