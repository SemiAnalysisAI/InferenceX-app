import { describe, expect, it } from 'bun:test';

import type { InferenceData } from '@/components/inference/types';

import {
  buildAgentDeployInstructions,
  extractAgentDeployTemplateVars,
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

describe('buildAgentDeployInstructions', () => {
  it('renders the standard template with recorded launch command, config files, and runtime variables', () => {
    const output = buildAgentDeployInstructions({
      point: officialPoint,
      payload: recordedPayload,
      origin: 'https://inferencex.semianalysis.com',
    });

    expect(output).not.toMatch(/\{\{\w+\}\}/u);
    expect(output).not.toContain('Not recorded');
    expect(output).not.toContain('unofficial run overlay');
    expect(output).toContain('# Deploy InferenceX Benchmark Configuration');
    expect(output).toContain('- Benchmark ID: #4242');
    expect(output).toContain('- Precision: FP4');
    expect(output).toContain(
      '- Target Parallelism Config: Prefill: 32 GPUs, 16 workers, TP=2, EP=2, DP Attention=true | Decode: 32 GPUs, 1 worker, TP=32, EP=32, DP Attention=true',
    );
    expect(output).toContain('- Container Image: lmsysorg/sglang:v0.5.0-cu128');
    expect(output).toContain('- Driver Version: 570.124');
    expect(output).toContain('- CUDA Version: 12.8');
    expect(output).toContain('driver version 570.124, CUDA version 12.8');
    expect(output).toContain('## Recorded Launch Command');
    expect(output).toContain('python3 -m sglang.launch_server --tp 32');
    expect(output).toContain('NCCL_DEBUG=INFO');
    expect(output).toContain('## Saved Config Files');
    expect(output).toContain('### configs/serve.yaml');
    expect(output).toContain('## Stored Configuration (JSON)');
    expect(output).toContain('## Agent Instructions');
  });

  it('uses the engine-args heading and omits Saved Config Files when none exist', () => {
    const engineArgsPayload = {
      ...recordedPayload,
      logs: {
        ...recordedPayload.logs!,
        launch: null,
        launch_file: null,
        engine_file: 'server.log',
        engine: {
          engine_args: {
            source: 'vllm-non-default-args',
            args: { tensor_parallel_size: 8, quantization: 'fp4' },
          },
          versions: {},
        },
        config_files: [],
      },
    } as unknown as ReproducePayload;

    const output = buildAgentDeployInstructions({
      point: officialPoint,
      payload: engineArgsPayload,
      origin: 'https://inferencex.semianalysis.com',
    });

    expect(output).not.toContain('Not recorded');
    expect(output).toContain('## Recorded Engine Startup Arguments');
    expect(output).toContain('Startup arguments printed by vLLM in `server.log`');
    expect(output).toContain('"tensor_parallel_size": 8');
    expect(output).not.toContain('## Saved Config Files');
  });

  it('omits unrecorded fields without printing Not recorded when payload is null', () => {
    const output = buildAgentDeployInstructions({
      point: officialPoint,
      payload: null,
      origin: 'https://inferencex.semianalysis.com',
    });

    expect(output).not.toContain('Not recorded');
    expect(output).not.toContain('- Driver Version:');
    expect(output).not.toContain('- CUDA Version:');
    expect(output).toContain('## Launch Command');
    expect(output).toContain('https://inferencex.semianalysis.com/api/v1/reproduce?id=4242');
    expect(output).not.toContain('## Saved Config Files');
  });

  it('renders unofficial run note and omits persisted-only sections for overlays', () => {
    const overlayPoint = {
      ...officialPoint,
      id: -1,
      disagg: false,
      decode_tp: 8,
      decode_dcp_size: 8,
      decode_ep: undefined,
      decode_dp_attention: undefined,
      spec_decoding: undefined,
      kv_offloading: 'none',
      kv_offload_backend: undefined,
      router_name: undefined,
    } as unknown as InferenceData;

    const output = buildAgentDeployInstructions({
      point: overlayPoint,
      payload: null,
      origin: 'https://inferencex.semianalysis.com',
    });

    expect(output).not.toContain('Not recorded');
    expect(output).toContain('unofficial run overlay');
    expect(output).toContain('- Benchmark ID: Unofficial run');
    expect(output).toContain('- Target Parallelism Config: TP=8, DCP=8');
    expect(output).not.toContain('- Speculative Decoding:');
    expect(output).not.toContain('- KV Offloading:');
    expect(output).not.toContain('- Router:');
    expect(output).not.toContain('/api/v1/reproduce?id=');
    expect(output).not.toContain('## Launch Command');
    expect(output).not.toContain('## Saved Config Files');
  });

  it('extracts typed template variables cleanly', () => {
    const vars = extractAgentDeployTemplateVars({ point: officialPoint, payload: recordedPayload });
    expect(vars.driver_version).toBe('570.124');
    expect(vars.cuda_version).toBe('12.8');
    expect(vars.precision).toBe('FP4');
    expect(vars.container_image).toBe('lmsysorg/sglang:v0.5.0-cu128');
  });
});
