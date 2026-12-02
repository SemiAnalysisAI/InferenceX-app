import { describe, expect, it } from 'bun:test';
import type { Json } from './bundle';
import { deploymentSettings, settingsDiff, type SettingId } from './settings';

// Values of three published B200 Wan2.2 cells (runs 43669876970 and 46122791984), cut down to the
// fields the settings read.
const IMAGE =
  'vllm/vllm-omni:v0.32.0@sha256:6b44ee504a0dc3a21eacf72e7dc5da318b7bcc8ed0e349dc928e67278414430c';
interface Recorded {
  run: string;
  date: string;
  gpus: number;
  usp: number;
  precision: string;
  host: string;
  commit: string;
  client: string;
  spec?: Record<string, Json>;
}
const BF16 = {
  run: '43669876970',
  date: '2026-11-15',
  precision: 'bf16',
  commit: '6d0e65f9dc02b5d8a05a2e383bf3402e3f2df240',
  client: '465b110fa6dd25f1156bf09d389e4ad0a1edcd7033936f26db7c78b480d9ddbf',
};
const bf16x2: Recorded = { ...BF16, gpus: 2, usp: 1, host: 'im-b200-c003' };
const bf16x4: Recorded = { ...BF16, gpus: 4, usp: 2, host: 'im-b200-c001' };
const fp8x4: Recorded = {
  run: '46122791984',
  date: '2026-11-28',
  gpus: 4,
  usp: 2,
  precision: 'fp8',
  host: 'im-b200-c002',
  commit: '204c87d71433ba9c5f9bfba5f8f2a5bfbd0216ea',
  client: 'd4b023fbfae9b82ae6a61c1634f99a45a3d80d78a1b6644dce04f37032f891c3',
};
const argv = (r: Recorded) => [
  'vllm',
  'serve',
  '/mnt/hf_hub_cache/models--Wan-AI--Wan2.2-T2V-A14B-Diffusers/snapshots/5be7df9619b54f4e2667b2755bc6a756675b5cd7',
  '--omni',
  '--num-gpus',
  String(r.gpus),
  '--tensor-parallel-size',
  '1',
  '--cfg-parallel-size',
  '2',
  '--usp',
  String(r.usp),
  '--ring',
  '1',
  '--vae-patch-parallel-size',
  String(r.gpus),
  ...(r.precision === 'fp8' ? ['--quantization', 'fp8'] : []),
  '--vae-use-tiling',
  '--init-timeout',
  '3600',
];
const settings = (r: Recorded) =>
  deploymentSettings(
    {
      ci: {
        source_sha: r.commit,
        slurm_job: { AllocTRES: 'billing=1,cpu=192,gres/gpu=8,mem=2000G,node=1' },
      },
      documents: new Map<string, Json>([
        [
          'gpu/c1/aggregate.json',
          {
            precision: r.precision,
            image: IMAGE,
            cluster: 'b200-nscale',
            workers: [{ hosts: [r.host], num_gpus: r.gpus, role: 'video-server' }],
          },
        ],
      ]),
    },
    {
      id: 'c1',
      spec: r.spec ?? {
        baseline: { argv: argv(r), name: 'vllm-omni' },
        gpu_uuids: Array.from({ length: r.gpus }, (_, index) => `GPU-${index}`),
        server: { tp_size: 1, ulysses_degree: r.usp },
      },
      run: { configuration: { runtime: 'vllm-omni', client_source_sha256: r.client } },
    },
    {
      runId: r.run,
      observedAt: `${r.date}T04:00:04.947111Z`,
      runtime: '5917730a4b02aedb44d374173cdc1b10484ccd52',
      participating: r.gpus,
      results: {
        engine: 'vllm-omni',
        precision: r.precision,
      } as NonNullable<Parameters<typeof deploymentSettings>[2]['results']>,
    },
  );
const valueOf = (list: ReturnType<typeof settings>, id: SettingId) =>
  list.find((setting) => setting.id === id)?.value;
const recorded = (value: unknown) => ({ state: 'recorded', value });

describe('deployment settings', () => {
  it('shows what two GPU counts of one run changed, CFG parallel included', () => {
    const diff = settingsDiff(settings(bf16x2), settings(bf16x4));
    expect(diff.changed).toEqual([
      { id: 'gpus', baseline: recorded(2), candidate: recorded(4) },
      { id: 'sequence_parallel', baseline: recorded(1), candidate: recorded(2) },
      { id: 'vae_patch_parallel', baseline: recorded(2), candidate: recorded(4) },
      { id: 'hosts', baseline: recorded(['im-b200-c003']), candidate: recorded(['im-b200-c001']) },
    ]);
    expect(diff.same).toEqual(
      expect.arrayContaining([
        { id: 'allocated_gpus', value: recorded(8) },
        { id: 'tensor_parallel', value: recorded(1) },
        { id: 'cfg_parallel', value: recorded(2) },
        { id: 'vae_tiling', value: recorded(true) },
        { id: 'image', value: recorded('vllm/vllm-omni:v0.32.0') },
        // The launch passed no such flag, so the engine default applied on both sides.
        { id: 'attention_backend', value: { state: 'unset' } },
      ]),
    );
    expect(diff.unrecorded).toEqual([
      'compute_precision',
      'text_encoder_precision',
      'vae_precision',
      'optimizations',
    ]);
  });

  it('tells a precision change from the run, commit and host that changed with it', () => {
    const diff = settingsDiff(settings(bf16x4), settings(fp8x4));
    expect(diff.changed.map(({ id }) => id)).toEqual([
      'weight_precision',
      'quantization',
      'run',
      'measured',
      'source_commit',
      'hosts',
      'client_build',
    ]);
    // An unset flag against a recorded one is a change, never a match.
    expect(diff.changed[1]).toEqual({
      id: 'quantization',
      baseline: { state: 'unset' },
      candidate: recorded('fp8'),
    });
  });

  it('leaves the split unrecorded without a launch record, and prefers the deployment block', () => {
    const bare = settings({ ...bf16x4, spec: { gpu_uuids: ['GPU-0', 'GPU-1'] } });
    for (const id of ['tensor_parallel', 'sequence_parallel', 'cfg_parallel', 'ring'] as const)
      expect(valueOf(bare, id)).toEqual({ state: 'unrecorded' });
    const declared = settings({
      ...bf16x4,
      spec: {
        baseline: { argv: argv({ ...bf16x4, usp: 4 }) },
        gpu_uuids: ['GPU-0', 'GPU-1', 'GPU-2', 'GPU-3'],
        deployment: {
          gpu_factors: { tp_size: 1, cfg_parallel_size: 2, ulysses_degree: 2, ring_degree: null },
          quantization: null,
        },
      },
    });
    expect(valueOf(declared, 'sequence_parallel')).toEqual(recorded(2));
    // Null in the block: the launch passed no such flag.
    expect(valueOf(declared, 'ring')).toEqual({ state: 'unset' });
    // A key the block omits still reads from the launch flags.
    expect(valueOf(declared, 'vae_patch_parallel')).toEqual(recorded(4));
  });
});
