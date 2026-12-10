import type { LaunchStep } from '@semianalysisai/inferencex-db/lib/launch-record';
import type { ReproduceLogs } from '@semianalysisai/inferencex-db/queries/reproduce';

export type LaunchCommand =
  | { kind: 'recorded'; file: string; script: string }
  | {
      kind: 'engine-args';
      file: string;
      engine: 'vLLM' | 'SGLang';
      text: string;
      /** SGLang only: a launch command rebuilt from the arguments that shape serving. */
      command: string | null;
      /** How many printed arguments the rebuilt command leaves out. */
      omitted: number;
      /** Per-node flags (`--dist-init-addr`, `--node-rank`, `--host`) left for each host to set. */
      nodeArgs: string[];
    }
  | { kind: 'unavailable'; reason: 'no-logs' | 'not-recorded' };

const ENV_ASSIGNMENT = /\s+(?=[A-Za-z_]\w*=)/u;

/**
 * True for an image file a runner imported for pyxis (e.g. a `.sqsh` on its shared
 * filesystem). Such paths exist only on InferenceX's clusters, so show the pullable
 * image reference instead.
 */
export function isRunnerLocalImage(image: string): boolean {
  return image.startsWith('/') || /\.(?:sqsh|squashfs)$/u.test(image);
}

function stepName(step: LaunchStep): string {
  const name =
    step.kind === 'worker'
      ? `${step.role} worker ${step.index}`
      : step.kind === 'frontend'
        ? `${step.role} ${step.index}`
        : step.role;
  return step.hosts.length > 0 ? `${name} on ${step.hosts[0]}` : name;
}

function stepHeading(step: LaunchStep): string {
  const name =
    step.kind === 'worker'
      ? `${step.role} worker ${step.index}`
      : step.kind === 'frontend'
        ? `${step.role} ${step.index}`
        : step.role;
  return step.hosts.length > 0 ? `# ${name} on ${step.hosts.join(', ')}` : `# ${name}`;
}

function envAssignments(step: LaunchStep): string[] {
  return step.env ? step.env.split(ENV_ASSIGNMENT).filter(Boolean) : [];
}

/** Assignments every process with an environment sets identically, when two or more do. */
function sharedAssignments(steps: LaunchStep[]): Set<string> {
  const withEnv = steps.filter((step) => step.env);
  if (withEnv.length < 2) return new Set();
  const [first, ...rest] = withEnv.map((step) => new Set(envAssignments(step)));
  return new Set([...first!].filter((assignment) => rest.every((set) => set.has(assignment))));
}

function stepLines(step: LaunchStep, shared: Set<string>): string[] {
  if (!step.command) return ["# (the log does not record this process's command)"];
  const assignments = envAssignments(step).filter((assignment) => !shared.has(assignment));
  if (assignments.length === 0) return [step.command];
  return ['env \\', ...assignments.map((assignment) => `  ${assignment} \\`), `  ${step.command}`];
}

/** Changed hunks between two token lists, from their longest common subsequence. */
function tokenHunks(a: string[], b: string[]): { from: string[]; to: string[] }[] {
  const lcs = Array.from({ length: a.length + 1 }, () =>
    Array.from({ length: b.length + 1 }, () => 0),
  );
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      lcs[i]![j] =
        a[i] === b[j] ? lcs[i + 1]![j + 1]! + 1 : Math.max(lcs[i + 1]![j]!, lcs[i]![j + 1]!);
    }
  }
  const hunks: { from: string[]; to: string[] }[] = [];
  let hunk: { from: string[]; to: string[] } | null = null;
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      hunk = null;
      i++;
      j++;
      continue;
    }
    if (!hunk) hunks.push((hunk = { from: [], to: [] }));
    if (j < b.length && (i >= a.length || lcs[i]![j + 1]! >= lcs[i + 1]![j]!))
      hunk.to.push(b[j++]!);
    else hunk.from.push(a[i++]!);
  }
  return hunks;
}

/** A repeated process prints as a diff when it has at most this many small changed spans. */
const MAX_DIFF_HUNKS = 12;
const MAX_HUNK_TOKENS = 4;
const MAX_DIFF_CELLS = 1_000_000;

function processTokens(step: LaunchStep, shared: Set<string>): string[] {
  return [
    ...envAssignments(step).filter((assignment) => !shared.has(assignment)),
    ...step.command.split(/\s+/u),
  ];
}

/**
 * A process that repeats an earlier one of the same role with a few changed tokens (rank,
 * node index) prints as that difference: multi-node workers otherwise repeat kilobytes of flags.
 */
function repeatLines(step: LaunchStep, first: LaunchStep, shared: Set<string>): string[] | null {
  if (!step.command || !first.command) return null;
  const a = processTokens(first, shared);
  const b = processTokens(step, shared);
  // The diff table is a.length × b.length; past this, print the process in full.
  if (a.length * b.length > MAX_DIFF_CELLS) return null;
  const hunks = tokenHunks(a, b);
  const small = hunks.every(
    (hunk) => hunk.from.length <= MAX_HUNK_TOKENS && hunk.to.length <= MAX_HUNK_TOKENS,
  );
  if (hunks.length > MAX_DIFF_HUNKS || !small) return null;
  if (hunks.length === 0) return [`# same environment and command as ${stepName(first)}`];
  return [
    `# same environment and command as ${stepName(first)}, except:`,
    ...hunks.map(
      (hunk) =>
        `#   ${hunk.to.length > 0 ? hunk.to.join(' ') : '(nothing)'}  in place of  ${hunk.from.length > 0 ? hunk.from.join(' ') : '(nothing)'}`,
    ),
  ];
}

/** SGLang ServerArgs that shape serving; the rest are defaults or values derived from these. */
const SGLANG_KEY_ARGS = new Set([
  'model_path',
  'tokenizer_path',
  'served_model_name',
  'port',
  'trust_remote_code',
  'dtype',
  'quantization',
  'kv_cache_dtype',
  'context_length',
  'mem_fraction_static',
  'max_running_requests',
  'max_total_tokens',
  'chunked_prefill_size',
  'max_prefill_tokens',
  'page_size',
  'schedule_policy',
  'tp_size',
  'pp_size',
  'dp_size',
  'ep_size',
  'nnodes',
  'enable_dp_attention',
  'enable_dp_lm_head',
  'attention_backend',
  'prefill_attention_backend',
  'decode_attention_backend',
  'moe_runner_backend',
  'moe_a2a_backend',
  'moe_dense_tp_size',
  'deepep_mode',
  'ep_num_redundant_experts',
  'enable_eplb',
  'disable_radix_cache',
  'cuda_graph_max_bs',
  'disable_cuda_graph',
  'enable_torch_compile',
  'speculative_algorithm',
  'speculative_draft_model_path',
  'speculative_num_steps',
  'speculative_eagle_topk',
  'speculative_num_draft_tokens',
  'reasoning_parser',
  'tool_call_parser',
  'chat_template',
  'enable_hierarchical_cache',
  'hicache_ratio',
  'hicache_size',
  'hicache_write_policy',
  'hicache_io_backend',
  'hicache_mem_layout',
  'hicache_storage_backend',
  'disaggregation_mode',
  'disaggregation_transfer_backend',
  'enable_mixed_chunk',
  'stream_interval',
  'enable_two_batch_overlap',
  'enable_single_batch_overlap',
  'load_balance_method',
  'cuda_graph_bs',
  'enable_nccl_nvls',
  'enable_symm_mem',
]);

/** Per-node settings the rebuilt command cannot carry over: each host sets its own. */
const SGLANG_NODE_ARGS = ['dist_init_addr', 'node_rank', 'host'];

function shellQuote(value: string): string {
  return /^[\w@%+=:,./-]+$/u.test(value) ? value : `'${value.replaceAll("'", String.raw`'\''`)}'`;
}

/** Rebuild `sglang.launch_server` flags from the key ServerArgs, dropping unset and false ones. */
export function sglangLaunchCommand(args: Record<string, unknown>): {
  command: string;
  omitted: number;
  /** Per-node flags the run set and the rebuilt command leaves for each host to fill in. */
  nodeArgs: string[];
} {
  const flags: string[] = [];
  const inactive = (key: string) =>
    (key.startsWith('hicache_') && args.enable_hierarchical_cache !== true) ||
    (key.startsWith('disaggregation_') &&
      !['prefill', 'decode'].includes(String(args.disaggregation_mode))) ||
    (key.startsWith('speculative_') &&
      key !== 'speculative_algorithm' &&
      !args.speculative_algorithm) ||
    (key === 'deepep_mode' && args.moe_a2a_backend !== 'deepep');
  for (const [key, value] of Object.entries(args)) {
    if (!SGLANG_KEY_ARGS.has(key) || inactive(key)) continue;
    if (value === null || value === false || value === '' || value === 'null' || value === 'None')
      continue;
    if (Array.isArray(value) && value.length === 0) continue;
    const flag = `--${key.replaceAll('_', '-')}`;
    if (value === true) flags.push(flag);
    else if (Array.isArray(value))
      flags.push(`${flag} ${value.map((item) => shellQuote(String(item))).join(' ')}`);
    else if (typeof value === 'object') flags.push(`${flag} ${shellQuote(JSON.stringify(value))}`);
    else flags.push(`${flag} ${shellQuote(String(value))}`);
  }
  return {
    command: ['python3 -m sglang.launch_server', ...flags].join(' \\\n  '),
    omitted: Object.keys(args).length - flags.length,
    nodeArgs: SGLANG_NODE_ARGS.filter(
      (key) => args[key] !== null && args[key] !== undefined && args[key] !== '',
    ).map((key) => `--${key.replaceAll('_', '-')}`),
  };
}

/**
 * Render the launch a point's logs recorded as a copyable shell script. srtctl sweep
 * logs record each process's exact environment and command. Runs launched without
 * srtctl only have the arguments the engine printed at startup, which vLLM and SGLang
 * log and other engines do not, so those are shown as JSON rather than rebuilt into
 * a command line the run never executed. `image` is the point's pullable image, shown in
 * place of a runner-local image file.
 */
export function buildLaunchCommand(
  logs: ReproduceLogs | null,
  image: string | null = null,
  /** Print repeated same-role processes as diffs; the copyable script keeps them whole. */
  { collapseRepeats = false }: { collapseRepeats?: boolean } = {},
): LaunchCommand {
  if (!logs) return { kind: 'unavailable', reason: 'no-logs' };
  if (logs.launch && logs.launch_file) {
    const { launch } = logs;
    const container =
      launch.container && isRunnerLocalImage(launch.container) ? image : launch.container;
    const header = [
      container && `# Container: ${container}`,
      launch.srtctl_version && `# srtctl ${launch.srtctl_version}`,
      launch.recipe && `# Recipe: ${launch.recipe}`,
    ].filter(Boolean);
    const shared = sharedAssignments(launch.steps);
    const sharedBlock =
      shared.size > 0
        ? [
            '# Environment every worker below shares',
            ...[...shared].map((assignment) => `export ${assignment}`),
          ].join('\n')
        : null;
    const firstOfRole = new Map<string, LaunchStep>();
    const blocks = launch.steps.map((step) => {
      const key = `${step.kind}:${step.role}`;
      const first = firstOfRole.get(key);
      const repeat = collapseRepeats && first ? repeatLines(step, first, shared) : null;
      if (!first) firstOfRole.set(key, step);
      return [stepHeading(step), ...(repeat ?? stepLines(step, shared))].join('\n');
    });
    const client = logs.benchmark_command && `# benchmark client\n${logs.benchmark_command}`;
    return {
      kind: 'recorded',
      file: logs.launch_file,
      script: [header.join('\n'), sharedBlock, ...blocks, client].filter(Boolean).join('\n\n'),
    };
  }
  const args = logs.engine?.engine_args;
  if (args && logs.engine_file) {
    const engine = args.source === 'vllm-non-default-args' ? 'vLLM' : 'SGLang';
    const rebuilt =
      engine === 'SGLang' && args.args && typeof args.args === 'object' && !Array.isArray(args.args)
        ? sglangLaunchCommand(args.args as Record<string, unknown>)
        : null;
    return {
      kind: 'engine-args',
      file: logs.engine_file,
      engine,
      text: JSON.stringify(args.args, null, 2),
      command: rebuilt?.command ?? null,
      omitted: rebuilt?.omitted ?? 0,
      nodeArgs: rebuilt?.nodeArgs ?? [],
    };
  }
  return { kind: 'unavailable', reason: 'not-recorded' };
}
