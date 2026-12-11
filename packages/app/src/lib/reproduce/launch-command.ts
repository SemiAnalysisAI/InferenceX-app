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

function stepHeading(step: LaunchStep): string {
  const name =
    step.kind === 'worker'
      ? `${step.role} worker ${step.index}`
      : step.kind === 'frontend'
        ? `${step.role} ${step.index}`
        : step.role;
  return `# ${name}`;
}

function escapeRegExp(text: string): string {
  return text.replaceAll(/[$()*+.?[\\\]^{|}]/gu, String.raw`\$&`);
}

/**
 * Replace the original cluster's node names and IPs with numbered placeholders, so a copied
 * command cannot reach, or be mistaken for, a host that exists only there, while distinct
 * nodes stay distinct.
 */
/** `ips` is shared across one script, so an address keeps its number in every step. */
function placeholderHosts(text: string, hosts: readonly string[], ips: string[]): string {
  // Skip one- and two-letter names, which would match ordinary words in a command.
  const names = hosts.filter((host) => host.length >= 3);
  const named =
    names.length > 0
      ? text.replaceAll(
          new RegExp(String.raw`\b(?:${names.map(escapeRegExp).join('|')})\b`, 'gu'),
          (host) => `<node-${names.indexOf(host)}>`,
        )
      : text;
  return named.replaceAll(IPV4, (ip) => {
    if (ip === '0.0.0.0' || ip === '127.0.0.1') return ip;
    if (!ips.includes(ip)) ips.push(ip);
    return `<node-ip-${ips.indexOf(ip)}>`;
  });
}

function stepLines(step: LaunchStep, hosts: readonly string[], ips: string[]): string[] {
  // A frontend srtctl started without logging its command records an empty one.
  if (!step.command) return ["# (the log does not record this process's command)"];
  const command = placeholderHosts(step.command.replaceAll(RUNNER_PATH_FLAG, ''), hosts, ips);
  const assignments = (step.env ?? '')
    .split(ENV_ASSIGNMENT)
    .filter((assignment) => assignment && !RUN_ONLY_ENV.test(assignment))
    .map((assignment) => placeholderHosts(assignment, hosts, ips));
  if (assignments.length === 0) return [command];
  return ['env \\', ...assignments.map((assignment) => `  ${assignment} \\`), `  ${command}`];
}

/** SGLang prints every server argument; keep the ones that are set and drop CUDA-only `device`. */
function setEngineArgs(args: unknown): unknown {
  if (!args || typeof args !== 'object' || Array.isArray(args)) return args;
  return Object.fromEntries(
    Object.entries(args).filter(
      ([key, value]) =>
        key !== 'device' &&
        value !== null &&
        value !== false &&
        value !== '' &&
        value !== 'null' &&
        !(Array.isArray(value) && value.length === 0),
    ),
  );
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
    const hosts = [...new Set(launch.steps.flatMap((step) => step.hosts))];
    const ips: string[] = [];
    const blocks = launch.steps.map((step) =>
      [stepHeading(step), ...stepLines(step, hosts, ips)].join('\n'),
    );
    const client =
      logs.benchmark_command &&
      `# benchmark client\n${placeholderHosts(logs.benchmark_command, hosts, ips)}`;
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
      text: JSON.stringify(vllm ? args.args : setEngineArgs(args.args), null, 2),
    };
  }
  return { kind: 'unavailable', reason: 'not-recorded' };
}
