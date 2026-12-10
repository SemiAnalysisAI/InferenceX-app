import { describe, expect, it } from 'bun:test';

import type { InferenceData } from '@/components/inference/types';

import {
  buildAgentDeployInstructions,
  configKeyMatchesPoint,
  fenced,
  modelKeysOf,
} from './agent-deploy-instructions';
import type { ReproducePayload } from './reproduce-payload';

const officialPoint = {
  id: 4242,
  hw: 'gb300',
  hwKey: 'gb300_sglang',
  framework: 'sglang',
  model: 'dsr1',
  image: 'lmsysorg/sglang:v0.5.0-cu128',
  run_url: 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/987654',
  date: '2026-11-12',
  tp: 64,
  physicalChips: 64,
  conc: 1024,
  precision: 'fp4',
  benchmark_type: 'agentic_traces',
  disagg: true,
  is_multinode: true,
  prefill_tp: 2,
  prefill_ep: 2,
  prefill_dp_attention: true,
  prefill_num_workers: 16,
  num_prefill_gpu: 32,
  decode_tp: 32,
  decode_ep: 32,
  decode_dp_attention: true,
  decode_num_workers: 1,
  num_decode_gpu: 32,
  kv_offloading: 'dram',
  kv_offload_backend: 'hicache',
  router_name: 'smg',
  router_version: '0.3.1',
} as unknown as InferenceData;

const recordedPayload = {
  id: 4242,
  config: {},
  run: {
    github_run_id: 987654,
    run_attempt: 1,
    head_sha: 'deadbeef1234',
    run_url: 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/987654',
    created_at: null,
  },
  logs: {
    files: ['sweep.log', 'configs/serve.yaml'],
    launch_file: 'sweep.log',
    engine_file: null,
    engine: null,
    config_files: [{ file: 'configs/serve.yaml', text: 'model: deepseek-r1\ntp: 32' }],
    fingerprints: [
      {
        gpu: 'NVIDIA GB300',
        cuda: '12.8',
        driver: '570.124',
        nccl: '2.26.2',
        python: '3.12.8',
        os: 'Ubuntu 24.04',
        frameworks: { sglang: '0.5.0' },
      },
    ],
    benchmark_command: null,
    launch: {
      container: 'lmsysorg/sglang:v0.5.0-cu128',
      srtctl_version: '0.9.1',
      recipe: 'recipes/dsr1_gb300.yaml',
      resources: { nodes: '16', cpu: null, gpus: '64' },
      steps: [
        {
          kind: 'worker',
          role: 'decode',
          index: 0,
          hosts: ['node-0'],
          env: 'NCCL_DEBUG=INFO',
          command: 'python3 -m sglang.launch_server --tp 32',
        },
      ],
    },
  },
} as unknown as ReproducePayload;

const build = (point: InferenceData, payload: ReproducePayload | null = recordedPayload) =>
  buildAgentDeployInstructions({ point, payload, origin: 'https://inferencex.semianalysis.com' });

const withLogs = (logs: Record<string, unknown>, run: Record<string, unknown> = {}) =>
  ({
    ...recordedPayload,
    run: { ...recordedPayload.run, ...run },
    logs: { ...recordedPayload.logs!, ...logs },
  }) as unknown as ReproducePayload;

describe('buildAgentDeployInstructions', () => {
  it('carries requirements, sources, runtime, the recorded launch, config files, and stored JSON', () => {
    const output = build(officialPoint);
    expect(output).toContain('# Deploy InferenceX Benchmark Configuration');
    expect(output).toContain('- **GPUs:** 64 × ');
    expect(output).toContain('- **Nodes:** 16');
    expect(output).toContain('KV offloading is on, but its size is not recorded');
    expect(output).toContain(
      'gh run view 987654 --repo SemiAnalysisAI/InferenceX --attempt 1 --log',
    );
    expect(output).toContain('- **InferenceX commit:** `deadbeef1234`');
    expect(output).toContain('- Driver: 570.124');
    expect(output).toContain('## Recorded Launch Command');
    expect(output).toContain('NCCL_DEBUG=INFO');
    expect(output).toContain('### configs/serve.yaml');
    expect(output).toContain('## Stored Configuration (JSON)');
    // Disaggregated: the smoke test goes to the frontend, not a worker.
    expect(output).toContain("not to a worker's own port");
    expect(output).not.toContain('unofficial run overlay');
  });

  it('shows startup arguments when no launch was recorded, and points to the config otherwise', () => {
    const engine = build(
      officialPoint,
      withLogs({
        launch: null,
        launch_file: null,
        engine_file: 'server.log',
        engine: {
          engine_args: { source: 'vllm-non-default-args', args: { tensor_parallel_size: 8 } },
        },
        config_files: [],
      }),
    );
    expect(engine).toContain('## Recorded Engine Startup Arguments');
    expect(engine).toContain('"tensor_parallel_size": 8');
    expect(engine).not.toContain('## Saved Config Files');

    const none = build(
      officialPoint,
      withLogs({ launch: null, launch_file: null, config_files: [] }),
    );
    expect(none).toContain(
      'No launch command was recorded. The InferenceX repository at commit `deadbeef1234`',
    );
    expect(none).toContain(`git grep -nE "^(dsr1)-fp4-gb300" -- '*master.yaml'`);
  });

  it('warns about synthetic acceptance wherever the run recorded it', () => {
    const synthetic = withLogs({
      launch: null,
      launch_file: null,
      engine_file: 'server.log',
      engine: {
        engine_args: {
          source: 'vllm-non-default-args',
          args: { speculative_config: { method: 'mtp', rejection_sample_method: 'synthetic' } },
        },
      },
    });
    expect(build(officialPoint, synthetic)).toContain('synthetic speculative-decoding acceptance');
    expect(build(officialPoint)).not.toContain('synthetic speculative-decoding acceptance');
  });

  it('points step 2 and step 4 at what the point actually recorded', () => {
    expect(build(officialPoint)).toContain('2. Deploy with the recorded image and launch command.');
    const engine = build(
      officialPoint,
      withLogs({
        launch: null,
        launch_file: null,
        engine_file: 'server.log',
        engine: { engine_args: { source: 'vllm-non-default-args', args: {} } },
      }),
    );
    expect(engine).toContain(
      '2. Build the launch command from the recorded engine startup arguments',
    );
    expect(engine).toContain("run the benchmark workload (the run's logs show the client command)");
    const withClient = build(
      officialPoint,
      withLogs({
        launch: null,
        launch_file: null,
        engine_file: 'server.log',
        engine: { engine_args: { source: 'vllm-non-default-args', args: {} } },
        benchmark_command: 'python3 bench.py --conc 1024',
      }),
    );
    expect(withClient).toContain('Recorded benchmark client:');
    expect(withClient).toContain('python3 bench.py --conc 1024');
    expect(withClient).toContain('run the recorded benchmark client');
    const none = build(officialPoint, withLogs({ launch: null, launch_file: null }));
    expect(none).toContain('config entry and launch script that Launch Command points to');
    const overlay = build({ ...officialPoint, id: -1 } as InferenceData, null);
    expect(overlay).toContain('no launch command was stored');
    expect(overlay).not.toContain('recorded image and launch command');
  });

  it('lists lock files and large dumps instead of inlining them', () => {
    const output = build(
      officialPoint,
      withLogs({
        config_files: [
          { file: 'logs/config.yaml', text: 'model: x' },
          { file: 'logs/recipe.lock.yaml', text: 'pip: []' },
          { file: 'logs/node0.json', text: 'x'.repeat(20_000) },
        ],
      }),
    );
    expect(output).toContain('### logs/config.yaml');
    expect(output).not.toContain('### logs/recipe.lock.yaml');
    expect(output).toContain(
      '`logs/recipe.lock.yaml`, `logs/node0.json`, available from `https://inferencex.semianalysis.com/api/v1/reproduce?id=4242`',
    );
  });

  it('presents a PR as explaining the recipe only when it changed this config', () => {
    const entry = {
      pr_link: 'https://github.com/SemiAnalysisAI/InferenceX/pull/9',
      description: 'Retune',
      base_ref: 'a',
      head_ref: 'b',
    };
    const matched = build(
      officialPoint,
      withLogs({}, { changelog: [{ ...entry, config_keys: ['dsr1-fp4-gb300-sglang'] }] }),
    );
    expect(matched).toContain('The PR explains the recipe');
    expect(matched).toContain('**InferenceX PR** that changed this config');
    const unmatched = build(
      officialPoint,
      withLogs({}, { changelog: [{ ...entry, config_keys: ['other-fp8-h100-vllm'] }] }),
    );
    expect(unmatched).not.toContain('The PR explains the recipe');
    expect(unmatched).toContain("**InferenceX PR** in this run's changelog");
  });

  it('copies unofficial overlays from the point alone', () => {
    const output = build({ ...officialPoint, id: -1 } as InferenceData, null);
    expect(output).toContain('unofficial run overlay');
    expect(output).not.toContain('## Launch Command');
    expect(output).not.toContain('/api/v1/reproduce?id=');
  });
});

describe('configKeyMatchesPoint', () => {
  const point = {
    model: 'dsr1',
    precision: 'fp8',
    hw: 'mi355x',
    framework: 'sglang',
  } as InferenceData;

  it('matches whole segments, allowing extra ones', () => {
    expect(configKeyMatchesPoint('dsr1-fp8-mi355x-sglang-agentic', point)).toBe(true);
    expect(configKeyMatchesPoint('dsr1-fp4-mi355x-sglang', point)).toBe(false);
  });

  it('keeps plain frameworks apart from their Dynamo and llm-d variants', () => {
    expect(configKeyMatchesPoint('dsr1-fp8-mi355x-dynamo-sglang', point)).toBe(false);
    const trt = { ...point, framework: 'trt' } as InferenceData;
    expect(configKeyMatchesPoint('dsr1-fp8-mi355x-trtllm', trt)).toBe(true);
    expect(configKeyMatchesPoint('dsr1-fp8-mi355x-dynamo-trtllm', trt)).toBe(false);
    const dynamo = { ...point, framework: 'dynamo-sglang' } as InferenceData;
    expect(configKeyMatchesPoint('dsr1-fp8-mi355x-dynamo-sglang', dynamo)).toBe(true);
  });

  it('resolves display names, renamed frameworks, and old model prefixes', () => {
    const display = { ...point, model: 'Llama-3.3-70B-Instruct-FP8', hw: 'h200', framework: 'trt' };
    expect(configKeyMatchesPoint('llama70b-fp8-h200-trt', display as InferenceData)).toBe(true);
    const mori = { ...point, framework: 'mori-sglang' } as InferenceData;
    expect(configKeyMatchesPoint('dsr1-fp8-mi355x-sglang-disagg', mori)).toBe(true);
    expect(modelKeysOf('DeepSeek-V4-Pro')).toEqual(['dsv4', 'dsv4pro']);
  });
});

describe('fenced', () => {
  it('uses a fence longer than any backtick run in the text', () => {
    expect(fenced('a ``` b', 'yaml')).toBe('````yaml\na ``` b\n````');
  });
});
