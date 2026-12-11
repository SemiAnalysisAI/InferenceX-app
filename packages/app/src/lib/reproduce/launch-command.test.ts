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

const workerOn = (index: number, host: string, ip: string) => ({
  kind: 'worker',
  role: 'decode',
  index,
  hosts: [host],
  env: null,
  command: `python3 -m x --host ${ip} --peer gpu-1`,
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
        '# Container: lmsysorg/sglang:v0.5.22\n# srtctl 2.59.1',
        '# prefill worker 0 (one process across 2 nodes: <node-0>, <node-1>)\nenv \\\n  DYN_LOG=info,x=warn \\\n  HF_HOME=/hf \\\n  python3 -m sglang.launch_server --tp 8',
        '# sglang-router 0 (on <node-0>)\npython -m sglang_router.launch_router --pd-disaggregation',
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

  it('replaces cluster hosts and IPs, and drops runner paths and per-run names', () => {
    const command = buildLaunchCommand({
      files: [],
      launch_file: 'sweep.log',
      engine_file: null,
      engine: null,
      config_files: [],
      fingerprints: [],
      benchmark_command: null,
      launch: {
        container: 'img',
        srtctl_version: null,
        recipe: 'b200-dgxc-slurm_7',
        resources: { nodes: null, cpu: null, gpus: null },
        steps: [
          {
            kind: 'worker',
            role: 'prefill',
            index: 0,
            hosts: ['gpu-3'],
            env: 'ETCD_ENDPOINTS=http://gpu-3:2379 HEAD_NODE_IP=192.168.2.54 TRTLLM_EPLB_SHM_NAME=moe_shared_ab12',
            command:
              'python3 -m dynamo.sglang --host 0.0.0.0 --dump-config-to /home/sa-shared/gharunners/x/gpu-3_config.json --tp 8',
          },
        ],
      },
    } as never);
    expect(command.kind === 'recorded' && command.script).toBe(
      '# Container: img\n\n# prefill worker 0 (on <node-0>)\nenv \\\n  ETCD_ENDPOINTS=http://<node-0>:2379 \\\n  HEAD_NODE_IP=<node-ip-0> \\\n  python3 -m dynamo.sglang --host 0.0.0.0 --tp 8',
    );
  });

  it('numbers distinct nodes and addresses across steps and the benchmark client', () => {
    const command = buildLaunchCommand({
      files: [],
      launch_file: 'sweep.log',
      engine_file: null,
      engine: null,
      config_files: [],
      fingerprints: [],
      benchmark_command: 'bench --url http://10.0.0.2:8000 --host gpu-2',
      launch: {
        container: null,
        srtctl_version: null,
        recipe: null,
        resources: { nodes: null, cpu: null, gpus: null },
        steps: [workerOn(0, 'gpu-1', '10.0.0.1'), workerOn(1, 'gpu-2', '10.0.0.2')],
      },
    } as never);
    expect(command.kind === 'recorded' && command.script).toBe(
      '# decode worker 0 (on <node-0>)\npython3 -m x --host <node-ip-0> --peer <node-0>\n\n# decode worker 1 (on <node-1>)\npython3 -m x --host <node-ip-1> --peer <node-0>\n\n# benchmark client\nbench --url http://<node-ip-1>:8000 --host <node-1>',
    );
  });

  it('masks node-like endpoint hosts outside the step hosts and keeps service and public hosts', () => {
    const command = buildLaunchCommand({
      files: [],
      launch_file: 'sweep.log',
      engine_file: null,
      engine: null,
      config_files: [],
      fingerprints: [],
      benchmark_command: null,
      launch: {
        container: null,
        srtctl_version: null,
        recipe: null,
        resources: { nodes: null, cpu: null, gpus: null },
        steps: [
          {
            kind: 'worker',
            role: 'decode',
            index: 0,
            hosts: ['gpu-7'],
            env: 'ETCD_ENDPOINTS=http://watchtower-teal-cn01:2379 NATS_SERVER=nats://nats:4222 HF_ENDPOINT=https://huggingface.co',
            command: 'python3 -m x --mode decode',
          },
        ],
      },
    } as never);
    expect(command.kind === 'recorded' && command.script).toBe(
      '# decode worker 0 (on <node-0>)\nenv \\\n  ETCD_ENDPOINTS=http://<node-1>:2379 \\\n  NATS_SERVER=nats://nats:4222 \\\n  HF_ENDPOINT=https://huggingface.co \\\n  python3 -m x --mode decode',
    );
  });

  it('drops SGLang argument families the run did not enable', () => {
    const command = buildLaunchCommand({
      files: [],
      launch_file: null,
      engine_file: 'server.log',
      engine: {
        engine_args: {
          source: 'sglang-server-args',
          args: {
            tp_size: 8,
            speculative_algorithm: 'EAGLE',
            speculative_num_steps: 2,
            speculative_ngram_max_bfs_breadth: 10,
            random_seed: 123,
            eplb_rebalance_num_iterations: 1000,
            disaggregation_mode: 'null',
            disaggregation_transfer_backend: 'mooncake',
            kt_method: 'AMXINT4',
            offload_mode: 'cpu',
            offload_group_size: -1,
          },
        },
      },
      config_files: [],
      fingerprints: [],
      benchmark_command: null,
      launch: null,
    } as never);
    expect(command.kind === 'engine-args' && JSON.parse(command.text)).toEqual({
      tp_size: 8,
      speculative_algorithm: 'EAGLE',
      speculative_num_steps: 2,
    });
  });

  it('cleans vLLM arguments of nested nulls, enum reprs, and the duplicate model tag', () => {
    const command = buildLaunchCommand({
      files: [],
      launch_file: null,
      engine_file: 'server.log',
      engine: {
        engine_args: {
          source: 'vllm-non-default-args',
          args: {
            model: 'm',
            model_tag: 'm',
            compilation_config: {
              cudagraph_mode: 'CUDAGraphMode.FULL_AND_PIECEWISE',
              level: null,
              cache_dir: '',
              static_all_moe_layers: [],
              use_inductor: false,
            },
          },
        },
      },
      config_files: [],
      fingerprints: [],
      benchmark_command: null,
      launch: null,
    } as never);
    expect(command.kind === 'engine-args' && JSON.parse(command.text)).toEqual({
      model: 'm',
      compilation_config: { cudagraph_mode: 'FULL_AND_PIECEWISE', use_inductor: false },
    });
  });

  it('keeps only the SGLang arguments that are set', () => {
    const command = buildLaunchCommand({
      files: [],
      launch_file: null,
      engine_file: 'server.log',
      engine: {
        engine_args: {
          source: 'sglang-server-args',
          args: { tp_size: 8, device: 'cuda', seed: null, enable_x: false, mode: 'null', list: [] },
        },
      },
      config_files: [],
      fingerprints: [],
      benchmark_command: null,
      launch: null,
    } as never);
    expect(command.kind === 'engine-args' && JSON.parse(command.text)).toEqual({ tp_size: 8 });
  });
});
