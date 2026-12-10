import { describe, expect, it } from 'bun:test';

import type { ReproduceLogs } from '@semianalysisai/inferencex-db/queries/reproduce';

import { buildLaunchCommand, isRunnerLocalImage, sglangLaunchCommand } from './launch-command';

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

const decodeWorker = (index: number, host: string, port: number, rank: number) => ({
  kind: 'worker' as const,
  role: 'decode',
  index,
  hosts: [host],
  env: `HF_HOME=/hf NCCL_X=1 VLLM_PORT=${port}`,
  command: `python3 -m dynamo.vllm --model /model --data-parallel-start-rank ${rank}`,
});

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
        '# prefill worker 0 on a, b\nenv \\\n  DYN_LOG=info,x=warn \\\n  HF_HOME=/hf \\\n  python3 -m sglang.launch_server --tp 8',
        '# sglang-router 0 on a\npython -m sglang_router.launch_router --pd-disaggregation',
        '# benchmark client\nagentx profile --concurrency 8',
      ].join('\n\n'),
    });
  });

  it('names the pullable image instead of a runner-local squashfs file', () => {
    const recorded = logs({
      launch_file: 'sweep_2.log',
      launch: {
        container: '/data/home/sa-shared/gharunners/squash/vllm_vllm-openai_kimi_sha256_5c24.sqsh',
        srtctl_version: null,
        recipe: null,
        resources: { nodes: null, cpu: null, gpus: null },
        steps: [
          {
            kind: 'worker',
            role: 'agg',
            index: 0,
            hosts: [],
            env: null,
            command: 'vllm serve',
          },
        ],
      },
    });
    const withImage = buildLaunchCommand(recorded, 'vllm/vllm-openai:kimi@sha256:5c24');
    const withoutImage = buildLaunchCommand(recorded);
    expect(withImage.kind === 'recorded' && withImage.script).toBe(
      '# Container: vllm/vllm-openai:kimi@sha256:5c24\n\n# agg worker 0\nvllm serve',
    );
    expect(withoutImage.kind === 'recorded' && withoutImage.script).toBe(
      '# agg worker 0\nvllm serve',
    );
  });

  it('recognizes runner-local image files', () => {
    expect(isRunnerLocalImage('/mnt/lustre01/users-public/sa-shared/x.sqsh')).toBe(true);
    expect(isRunnerLocalImage('x.squashfs')).toBe(true);
    expect(isRunnerLocalImage('registry-1.docker.io#vllm/vllm-openai:sha256:abc')).toBe(false);
    expect(isRunnerLocalImage('lmsysorg/sglang:v0.5.22')).toBe(false);
  });

  it('shows logged engine arguments as JSON instead of inventing a command', () => {
    expect(
      buildLaunchCommand(
        logs({
          engine_file: 'server.log',
          engine: {
            engine_args: {
              source: 'vllm-non-default-args',
              args: { tensor_parallel_size: 8 },
            },
            versions: { nccl: null, cuda: null, tensorrt_llm: null },
          },
        }),
      ),
    ).toEqual({
      kind: 'engine-args',
      file: 'server.log',
      engine: 'vLLM',
      text: '{\n  "tensor_parallel_size": 8\n}',
      command: null,
      omitted: 0,
      nodeArgs: [],
    });
  });

  it('distinguishes a missing log bundle from logs without launch facts', () => {
    expect(buildLaunchCommand(null)).toEqual({
      kind: 'unavailable',
      reason: 'no-logs',
    });
    expect(buildLaunchCommand(logs({ engine_file: 'server.log' }))).toEqual({
      kind: 'unavailable',
      reason: 'not-recorded',
    });
  });

  it('prints shared worker env once and repeated processes as their differences', () => {
    const command = buildLaunchCommand(
      logs({
        launch_file: 'sweep_1.log',
        launch: {
          container: null,
          srtctl_version: null,
          recipe: null,
          resources: { nodes: null, cpu: null, gpus: null },
          steps: [decodeWorker(0, 'n1', 20000, 0), decodeWorker(0, 'n2', 20050, 4)],
        },
      }),
      null,
      { collapseRepeats: true },
    );
    expect(command.kind === 'recorded' && command.script).toBe(
      [
        '# Environment every worker below shares\nexport HF_HOME=/hf\nexport NCCL_X=1',
        '# decode worker 0 on n1\nenv \\\n  VLLM_PORT=20000 \\\n  python3 -m dynamo.vllm --model /model --data-parallel-start-rank 0',
        '# decode worker 0 on n2\n# same environment and command as decode worker 0 on n1, except:\n#   VLLM_PORT=20050  in place of  VLLM_PORT=20000\n#   4  in place of  0',
      ].join('\n\n'),
    );
  });

  it('keeps every process whole in the copyable script by default', () => {
    const command = buildLaunchCommand(
      logs({
        launch_file: 'sweep_1.log',
        launch: {
          container: null,
          srtctl_version: null,
          recipe: null,
          resources: { nodes: null, cpu: null, gpus: null },
          steps: [decodeWorker(0, 'n1', 20000, 0), decodeWorker(0, 'n2', 20050, 4)],
        },
      }),
    );
    const script = command.kind === 'recorded' ? command.script : '';
    expect(script).not.toContain('same environment and command');
    expect(script).toContain('--data-parallel-start-rank 4');
  });

  it('reports the per-node SGLang flags the rebuilt command leaves out', () => {
    const { command, nodeArgs } = sglangLaunchCommand({
      model_path: 'Org/M',
      dist_init_addr: '10.0.0.1:5000',
      node_rank: 0,
      host: null,
      stream_interval: 10,
      enable_two_batch_overlap: true,
    });
    expect(nodeArgs).toEqual(['--dist-init-addr', '--node-rank']);
    expect(command).toContain('--stream-interval 10');
    expect(command).toContain('--enable-two-batch-overlap');
  });

  it('rebuilds an SGLang command from the arguments that shape serving', () => {
    const { command, omitted } = sglangLaunchCommand({
      model_path: 'Org/M',
      tp_size: 8,
      trust_remote_code: true,
      disable_cuda_graph: false,
      random_seed: 42,
      enable_hierarchical_cache: false,
      hicache_ratio: 2,
      disaggregation_mode: 'null',
      disaggregation_transfer_backend: 'mooncake',
      speculative_num_steps: null,
      chat_template: "{{ 'x' }}",
    });
    expect(command).toBe(
      "python3 -m sglang.launch_server \\\n  --model-path Org/M \\\n  --tp-size 8 \\\n  --trust-remote-code \\\n  --chat-template '{{ '\\''x'\\'' }}'",
    );
    expect(omitted).toBe(7);
  });
});
