import { describe, expect, it } from 'bun:test';

import type { ReproduceLogs } from '@semianalysisai/inferencex-db/queries/reproduce';

import { buildLaunchCommand } from './launch-command';

const logs = (overrides: Partial<ReproduceLogs>): ReproduceLogs => ({
  files: ['server.log'],
  launch_file: null,
  engine_file: null,
  launch: null,
  engine: null,
  config_files: [],
  fingerprints: [],
  benchmark_command: null,
  ...overrides,
});

const imageLaunch = (container: string) =>
  logs({
    launch_file: 'sweep_1.log',
    launch: {
      container,
      srtctl_version: null,
      recipe: null,
      resources: { nodes: null, cpu: null, gpus: null },
      steps: [],
    },
  });
const scriptOf = (command: ReturnType<typeof buildLaunchCommand>) =>
  command.kind === 'recorded' ? command.script : '';

describe('buildLaunchCommand', () => {
  it('renders recorded srtctl steps as a runnable script with one env assignment per line', () => {
    const command = buildLaunchCommand(
      logs({
        launch_file: 'sweep_1.log',
        launch: {
          container: 'lmsysorg/sglang:v0.5.22',
          srtctl_version: '2.59.1',
          recipe: 'inferencex-mi355x_06',
          resources: { nodes: null, cpu: null, gpus: null },
          steps: [
            {
              kind: 'worker',
              role: 'prefill',
              index: 0,
              hosts: ['a', 'b'],
              env: 'DYN_LOG=info,x=warn HF_HOME=/hf',
              command: 'python3 -m sglang.launch_server --tp 8',
            },
            {
              kind: 'frontend',
              role: 'sglang-router',
              index: 0,
              hosts: ['a'],
              env: null,
              command: 'python -m sglang_router.launch_router --pd-disaggregation',
            },
          ],
        },
        benchmark_command: 'agentx profile --concurrency 8',
      }),
    );
    expect(command).toEqual({
      kind: 'recorded',
      file: 'sweep_1.log',
      script: [
        '# Container: lmsysorg/sglang:v0.5.22\n# srtctl 2.59.1\n# Recipe: inferencex-mi355x_06',
        '# prefill worker 0\nenv \\\n  DYN_LOG=info,x=warn \\\n  HF_HOME=/hf \\\n  python3 -m sglang.launch_server --tp 8',
        '# sglang-router 0\npython -m sglang_router.launch_router --pd-disaggregation',
        '# benchmark client\nagentx profile --concurrency 8',
      ].join('\n\n'),
    });
  });

  it('shows logged engine arguments as JSON instead of inventing a command', () => {
    expect(
      buildLaunchCommand(
        logs({
          engine_file: 'server.log',
          engine: {
            engine_args: { source: 'vllm-non-default-args', args: { tensor_parallel_size: 8 } },
            versions: { nccl: null, cuda: null, tensorrt_llm: null },
          },
        }),
      ),
    ).toEqual({
      kind: 'engine-args',
      file: 'server.log',
      engine: 'vLLM',
      text: '{\n  "tensor_parallel_size": 8\n}',
    });
  });

  it('marks a process whose command the log did not record', () => {
    const command = buildLaunchCommand(
      logs({
        launch_file: 'sweep_1.log',
        launch: {
          container: null,
          srtctl_version: null,
          recipe: null,
          resources: { nodes: null, cpu: null, gpus: null },
          steps: [
            { kind: 'frontend', role: 'frontend', index: 0, hosts: [], env: null, command: '' },
          ],
        },
      }),
    );
    expect(command.kind === 'recorded' && command.script).toContain(
      "# (the log does not record this process's command)",
    );
  });

  it('shows the pullable image in place of a runner-local image file', () => {
    expect(scriptOf(buildLaunchCommand(imageLaunch('/shared/img.sqsh'), 'org/img:v1'))).toBe(
      '# Container: org/img:v1',
    );
    expect(scriptOf(buildLaunchCommand(imageLaunch('org/img:v2'), 'org/img:v1'))).toBe(
      '# Container: org/img:v2',
    );
  });

  it('distinguishes a missing log bundle from logs without launch facts', () => {
    expect(buildLaunchCommand(null)).toEqual({ kind: 'unavailable', reason: 'no-logs' });
    expect(buildLaunchCommand(logs({ engine_file: 'server.log' }))).toEqual({
      kind: 'unavailable',
      reason: 'not-recorded',
    });
  });
});
