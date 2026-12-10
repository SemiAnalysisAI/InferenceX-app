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

function stepHeading(step: LaunchStep): string {
  const name =
    step.kind === 'worker'
      ? `${step.role} worker ${step.index}`
      : step.kind === 'frontend'
        ? `${step.role} ${step.index}`
        : step.role;
  return `# ${name}`;
}

function stepLines(step: LaunchStep): string[] {
  // A frontend srtctl started without logging its command records an empty one.
  if (!step.command) return ["# (the log does not record this process's command)"];
  if (!step.env) return [step.command];
  const assignments = step.env.split(ENV_ASSIGNMENT).filter(Boolean);
  return ['env \\', ...assignments.map((assignment) => `  ${assignment} \\`), `  ${step.command}`];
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
      launch.recipe && `# Recipe: ${launch.recipe}`,
    ].filter(Boolean);
    const blocks = launch.steps.map((step) => [stepHeading(step), ...stepLines(step)].join('\n'));
    const client = logs.benchmark_command && `# benchmark client\n${logs.benchmark_command}`;
    return {
      kind: 'recorded',
      file: logs.launch_file,
      script: [header.join('\n'), ...blocks, client].filter(Boolean).join('\n\n'),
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
