import { describe, expect, it } from 'bun:test';

import type { InferenceData } from '@/components/inference/types';

import { buildAgentDeployInstructions } from './agent-deploy-instructions';
import type { LaunchCommand } from './launch-command';
import type { ReproducePayload } from './reproduce-payload';

const point = {
  id: 42,
  hwKey: 'b200_sglang',
  framework: 'sglang',
  model: 'dsr1',
  precision: 'fp4',
  conc: 64,
  image: 'lmsysorg/sglang:v0.5.0',
  run_url: 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/9',
} as unknown as InferenceData;

const payload = { run: { run_url: null, head_sha: 'abc123' } } as unknown as ReproducePayload;

const build = (command: LaunchCommand | null, p: InferenceData = point) =>
  buildAgentDeployInstructions({
    point: p,
    payload: p.id === -1 ? null : payload,
    command,
    origin: 'https://inferencex.semianalysis.com/',
  });

describe('buildAgentDeployInstructions', () => {
  it('inlines a recorded launch with sources and the stored configuration', () => {
    const output = build({ kind: 'recorded', file: 'sweep.log', script: 'python3 -m x --tp 8' });
    expect(output).toContain('dsr1, b200_sglang, sglang, FP4, concurrency 64');
    expect(output).toContain('https://inferencex.semianalysis.com/api/v1/reproduce?id=42');
    expect(output).toContain('https://github.com/SemiAnalysisAI/InferenceX/tree/abc123');
    expect(output).toContain(
      '## Recorded Launch Command (from `sweep.log`)\n\n```bash\npython3 -m x --tp 8\n```',
    );
    expect(output).toContain('"image": "lmsysorg/sglang:v0.5.0"');
    expect(output).not.toContain('for fair benchmarking');
    expect(output).not.toContain('frontend or router');
    expect(output).toContain('tooling (Docker)');
  });

  it('adds speculative-decoding, disaggregated, weights, and config-file steps only where they apply', () => {
    const script =
      '# prefill worker 0\npython3 -m dynamo.trtllm --model-path /model --extra-engine-args /logs/p.yaml --rejection_sample_method=synthetic --synthetic-acceptance-length 3';
    const output = build({ kind: 'recorded', file: 'sweep.log', script }, {
      ...point,
      spec_decoding: 'mtp',
      disagg: true,
      is_multinode: true,
    } as InferenceData);
    expect(output).toContain('change it to `standard` and keep any other method as recorded');
    expect(output).toContain(
      'remove the fixed-acceptance settings it records (`--synthetic-acceptance-length`)',
    );
    expect(output).not.toContain('SGLANG_SIMULATE_ACC_');
    expect(output).toContain('`/model` is the mount point for the dsr1 weights (FP4)');
    expect(output).toContain('`logs.config_files`');
    expect(output).toContain('send one chat completion to the frontend or router port');
    expect(output).toContain('Slurm with pyxis');
  });

  it('mounts weights only for a bare /model path', () => {
    const output = build({
      kind: 'recorded',
      file: 's.log',
      script: 'x --model-path /models/dsr1',
    });
    expect(output).not.toContain('`/model` is the mount point');
  });

  it('asks for the frontend when the record names it without a command', () => {
    const output = buildAgentDeployInstructions({
      point: { ...point, disagg: true } as InferenceData,
      payload: {
        ...payload,
        logs: { launch: { steps: [{ kind: 'frontend', command: '' }] } },
      } as unknown as ReproducePayload,
      command: { kind: 'recorded', file: 's.log', script: 'x' },
      origin: 'https://inferencex.semianalysis.com',
    });
    expect(output).toContain('The record has no frontend command. Start etcd, NATS');
  });

  it('sends the agent to the reproduce record when it did not load', () => {
    const output = buildAgentDeployInstructions({
      point,
      payload: null,
      command: null,
      origin: 'https://inferencex.semianalysis.com',
    });
    expect(output).toContain(
      'The launch record did not load when this prompt was copied. Fetch https://inferencex.semianalysis.com/api/v1/reproduce?id=42 first',
    );
    expect(output).not.toContain('No launch was recorded');
    expect(output).not.toContain('No launch command was recorded');
    expect(output).toContain('The launch record did not load here');
  });

  it('sends the agent to the recipe when no launch was recorded', () => {
    const output = build(null, { ...point, image: undefined } as InferenceData);
    expect(output).toContain('No launch was recorded for this point');
    expect(output).toContain('Deploy with the container image and serving flags from that recipe');
    expect(output).toContain('ignore the `runners/launch_*` scripts');
    expect(output).toContain('`nvidia-master.yaml` or `amd-master.yaml`');
  });

  it('points to the reproduce record for a large launch and says when none was recorded', () => {
    const large = build({ kind: 'recorded', file: 'sweep.log', script: 'x'.repeat(20_000) });
    expect(large).toContain(
      'Too long to inline; read it from `https://inferencex.semianalysis.com/api/v1/reproduce?id=42`',
    );
    expect(large).not.toContain('x'.repeat(20_000));
    const none = build({ kind: 'unavailable', reason: 'not-recorded' });
    expect(none).toContain('No launch was recorded for this point');
    expect(none).not.toContain('No launch command was recorded');
  });

  it('promises only what the record holds and builds from engine args when that is all there is', () => {
    const output = buildAgentDeployInstructions({
      point,
      payload: {
        ...payload,
        logs: { engine: { engine_args: { args: {} } }, config_files: [], fingerprints: [] },
      } as unknown as ReproducePayload,
      command: { kind: 'engine-args', file: 'server.log', engine: 'SGLang', text: '{}' },
      origin: 'https://inferencex.semianalysis.com',
    });
    expect(output).toContain(
      'Reproduce record (stored configuration and run, engine startup arguments)',
    );
    expect(output).toContain("Only the engine's startup arguments were recorded");
    expect(output).not.toContain('trust the launch record');
  });

  it('corrects GPU counts that multiplied tensor by expert parallelism', () => {
    const output = build(null, {
      ...point,
      decode_tp: 8,
      decode_ep: 8,
      physicalChips: 64,
    } as unknown as InferenceData);
    expect(output).toContain('"physical_chips": 8');
    expect(output).toContain('corrected from the stored 64');
  });

  it('keeps a GPU count that context parallelism explains, and finds the sampler in JSON configs', () => {
    expect(
      build(null, {
        ...point,
        decode_tp: 8,
        decode_ep: 8,
        decode_pcp_size: 8,
        physicalChips: 64,
      } as unknown as InferenceData),
    ).toContain('"physical_chips": 64');
    const output = buildAgentDeployInstructions({
      point: { ...point, spec_decoding: 'mtp' } as InferenceData,
      payload: {
        ...payload,
        logs: {
          config_files: [{ file: 'c.json', text: '{"rejection_sample_method": "synthetic"}' }],
        },
      } as unknown as ReproducePayload,
      command: { kind: 'recorded', file: 's.log', script: 'x' },
      origin: 'https://inferencex.semianalysis.com',
    });
    expect(output).toContain('change it to `standard`');
  });

  it('corrects an expert-parallel count under DP attention, which reuses the tensor-parallel GPUs', () => {
    const output = build(null, {
      ...point,
      decode_tp: 8,
      decode_ep: 8,
      dp: 8,
      decode_dp_attention: true,
      physicalChips: 64,
    } as unknown as InferenceData);
    expect(output).toContain('"physical_chips": 8');
  });

  it('points runs from before the master configs to the workflow templates', () => {
    const output = build(null, { ...point, date: '2025-10-01' } as InferenceData);
    expect(output).toContain('`.github/workflows/*-tmpl.yml`');
    expect(output).not.toContain('nvidia-master.yaml');
  });

  it('flags a disaggregated row stored as single-node', () => {
    const output = build(null, {
      ...point,
      disagg: true,
      is_multinode: false,
      physicalChips: 36,
    } as unknown as InferenceData);
    expect(output).toContain('`is_multinode` is stored as false, but 36 GPUs');
  });

  it('counts the etcd and NATS node beside the GPU workers', () => {
    const script =
      '# decode worker 0 (on <node-0>)\nenv \\\n  ETCD_ENDPOINTS=http://<node-1>:2379 \\\n  x';
    expect(build({ kind: 'recorded', file: 's.log', script })).toContain(
      'The launch also needs one node besides the GPU workers (<node-1>)',
    );
  });

  it('counts a service step on its own node, and flags addresses it cannot place', () => {
    const service =
      '# decode worker 0 (on <node-0>)\nx\n\n# frontend 0 (on <node-1>)\npython3 -m dynamo.frontend';
    expect(build({ kind: 'recorded', file: 's.log', script: service })).toContain(
      'The launch also needs one node besides the GPU workers (<node-1>)',
    );
    const address = '# decode worker 0 (on <node-0>)\nenv \\\n  HEAD_NODE_IP=<node-ip-0> \\\n  x';
    expect(build({ kind: 'recorded', file: 's.log', script: address })).toContain(
      'do not say which node they belong to',
    );
  });

  it('omits a legacy disaggregated split that repeats the whole deployment per role', () => {
    const output = build(null, {
      ...point,
      disagg: true,
      num_prefill_gpu: 72,
      num_decode_gpu: 72,
      prefill_tp: 72,
      decode_tp: 72,
      prefill_num_workers: 0,
      decode_num_workers: 0,
      physicalChips: 72,
    } as unknown as InferenceData);
    expect(output).toContain('did not record its prefill/decode split');
    expect(output).not.toContain('"tp": 72');
    expect(output).toContain('nodes, ');
  });

  it('keeps equal-sized pools that run on different chips and names each pool chip', () => {
    const output = build(null, {
      ...point,
      disagg: true,
      num_prefill_gpu: 72,
      num_decode_gpu: 72,
      prefill_tp: 72,
      decode_tp: 72,
      prefill_num_workers: 0,
      decode_num_workers: 0,
      physicalChips: 144,
      prefill_hw: 'b200',
      decode_hw: 'sn50',
    } as unknown as InferenceData);
    expect(output).not.toContain('did not record its prefill/decode split');
    expect(output).toContain('"tp": 72');
    expect(output).toContain('"hardware": "b200"');
    expect(output).toContain('"hardware": "sn50"');
  });

  it('copies unofficial overlays from the point alone', () => {
    const output = build(null, { ...point, id: -1 } as InferenceData);
    expect(output).toContain('unofficial run overlay');
    expect(output).not.toContain('/api/v1/reproduce');
    expect(output).toContain(
      '- Workflow run: https://github.com/SemiAnalysisAI/InferenceX/actions/runs/9',
    );
  });
});
