import type { LaunchStep } from '@semianalysisai/inferencex-db/lib/launch-record';
import type { ReproduceLogs } from '@semianalysisai/inferencex-db/queries/reproduce';

export type LaunchCommand =
  | { kind: 'recorded'; file: string; script: string }
  | { kind: 'engine-args'; file: string; engine: 'vLLM' | 'SGLang'; text: string }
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
  return step.kind === 'worker'
    ? `${step.role} worker ${step.index}`
    : step.kind === 'frontend'
      ? `${step.role} ${step.index}`
      : step.role;
}

function stepHeading(step: LaunchStep): string {
  const name = stepName(step);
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

function ownEnv(step: LaunchStep, shared: Set<string>): string[] {
  return envAssignments(step).filter((assignment) => !shared.has(assignment));
}

function stepLines(step: LaunchStep, shared: Set<string>): string[] {
  if (!step.command) return ["# (the log does not record this process's command)"];
  const env = ownEnv(step, shared);
  if (env.length === 0) return [step.command];
  return ['env \\', ...env.map((assignment) => `  ${assignment} \\`), `  ${step.command}`];
}

/** A repeated process prints as its differing words when at most this many words differ. */
const MAX_CHANGED_WORDS = 12;

/**
 * A process that repeats an earlier one of the same role word for word except for a few values
 * (rank, port, node index) prints as those values: multi-node workers otherwise repeat kilobytes.
 */
function repeatLines(step: LaunchStep, first: LaunchStep, shared: Set<string>): string[] | null {
  if (!step.command || !first.command) return null;
  const a = [...ownEnv(first, shared), ...first.command.split(/\s+/u)];
  const b = [...ownEnv(step, shared), ...step.command.split(/\s+/u)];
  if (a.length !== b.length) return null;
  const changed = b.flatMap((word, i) =>
    word === a[i] ? [] : [`#   ${word}  in place of  ${a[i]}`],
  );
  if (changed.length > MAX_CHANGED_WORDS) return null;
  const reference = `# same environment and command as ${stepName(first)}${first.hosts[0] ? ` on ${first.hosts[0]}` : ''}`;
  return changed.length === 0 ? [reference] : [`${reference}, except:`, ...changed];
}

/**
 * Render the launch a point's logs recorded as a shell script. srtctl sweep logs record each
 * process's exact environment and command. Runs launched without srtctl only have the arguments
 * the engine printed at startup, which vLLM and SGLang log and other engines do not, so those are
 * shown as JSON rather than rebuilt into a command line the run never executed. `image` is the
 * point's pullable image, shown in place of a runner-local image file. `collapseRepeats` prints
 * repeated same-role processes as their differences; the copyable script keeps them whole.
 */
export function buildLaunchCommand(
  logs: ReproduceLogs | null,
  image: string | null = null,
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
        ? ['# Environment every worker below shares', ...[...shared].map((a) => `export ${a}`)]
        : [];
    const firstOfRole = new Map<string, LaunchStep>();
    const blocks = launch.steps.map((step) => {
      const key = `${step.kind}:${step.role}`;
      const first = firstOfRole.get(key);
      if (!first) firstOfRole.set(key, step);
      const repeat = collapseRepeats && first ? repeatLines(step, first, shared) : null;
      return [stepHeading(step), ...(repeat ?? stepLines(step, shared))].join('\n');
    });
    const client = logs.benchmark_command && `# benchmark client\n${logs.benchmark_command}`;
    return {
      kind: 'recorded',
      file: logs.launch_file,
      script: [header.join('\n'), sharedBlock.join('\n'), ...blocks, client]
        .filter(Boolean)
        .join('\n\n'),
    };
  }
  const args = logs.engine?.engine_args;
  if (args && logs.engine_file) {
    return {
      kind: 'engine-args',
      file: logs.engine_file,
      engine: args.source === 'vllm-non-default-args' ? 'vLLM' : 'SGLang',
      text: JSON.stringify(args.args, null, 2),
    };
  }
  return { kind: 'unavailable', reason: 'not-recorded' };
}
