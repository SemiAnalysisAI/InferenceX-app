import { describe, expect, it } from 'bun:test';
import type { Json } from './bundle';
import { deploymentSettings, gpuLayout, type SettingId } from './settings';

// Values of three published B200 Wan2.2 cells (runs 43669876970 and 46122791984) and the run record
// of the 8-GPU one (artifact 14145429596), cut down to the fields the settings read.
const IMAGE =
  'vllm/vllm-omni:v0.32.0@sha256:6b44ee504a0dc3a21eacf72e7dc5da318b7bcc8ed0e349dc928e67278414430c';
interface Recorded {
  gpus: number;
  usp: number;
  precision: string;
  host: string;
  commit: string;
  client: string;
  spec?: Json;
}
const BF16 = {
  precision: 'bf16',
  commit: '6d0e65f9dc02b5d8a05a2e383bf3402e3f2df240',
  client: '465b110fa6dd25f1156bf09d389e4ad0a1edcd7033936f26db7c78b480d9ddbf',
};
const bf16x4: Recorded = { ...BF16, gpus: 4, usp: 2, host: 'im-b200-c001' };
const bf16x8: Recorded = { ...BF16, gpus: 8, usp: 4, host: 'im-b200-c002' };
const fp8x4: Recorded = {
  gpus: 4,
  usp: 2,
  precision: 'fp8',
  host: 'im-b200-c002',
  commit: '204c87d71433ba9c5f9bfba5f8f2a5bfbd0216ea',
  client: 'd4b023fbfae9b82ae6a61c1634f99a45a3d80d78a1b6644dce04f37032f891c3',
};
const PLAN: Json = {
  cases: [11, 23, 37, 53, 111, 11, 23].map((seed) => ({ case_id: `drum-taps-s${seed}`, seed })),
  generation: {
    boundary_ratio: 0.875,
    flow_shift: 12,
    fps: 16,
    frame_count: 81,
    guidance_scale: 4,
    guidance_scale_2: 3,
    height: 480,
    num_inference_steps: 40,
    width: 832,
  },
  model_revision: '5be7df9619b54f4e2667b2755bc6a756675b5cd7',
  warmup_runs: 1,
};
const LIMITS: Json = {
  attempt_timeout_seconds: 900,
  max_media_bytes: 536870912,
  poll_interval_seconds: 0.1,
  socket_timeout_seconds: 30,
};
const argv = (r: Recorded) =>
  [
    'vllm serve /mnt/hf_hub_cache/models--Wan-AI--Wan2.2-T2V-A14B-Diffusers/snapshots/5be7df9619b54f4e2667b2755bc6a756675b5cd7',
    `--omni --num-gpus ${r.gpus} --tensor-parallel-size 1 --cfg-parallel-size 2 --usp ${r.usp} --ring 1`,
    `--vae-patch-parallel-size ${r.gpus}${r.precision === 'fp8' ? ' --quantization fp8' : ''}`,
    '--vae-use-tiling --init-timeout 3600',
  ].flatMap((line) => line.split(' '));
const settings = (r: Recorded) =>
  deploymentSettings(
    {
      ci: { source_sha: r.commit },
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
      run: {
        plan: PLAN,
        configuration: {
          runtime: 'vllm-omni',
          client_source_sha256: r.client,
          identity_verification: 'operator_declared',
          limits: LIMITS,
        },
      },
    },
    {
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
const UNSET = { state: 'unset' };
const UNRECORDED = { state: 'unrecorded' };

// The launch of the published 8-GPU MI355X MiniMax-H3 cell (run 42764611392).
const H3_ARGV = [
  'vllm serve /logs/video/server/model-view --omni --num-gpus 8 --tensor-parallel-size 1 --usp 8',
  '--ring 1 --text-encoder-tp-size 8 --vae-patch-parallel-size 8 --vae-parallel-mode tile',
  '--vae-use-tiling --diffusion-attention-backend FLASH_ATTN',
].flatMap((line) => line.split(' '));
/** The VAE and text-encoder split a spec records. */
const stage = (spec: Json) => {
  const list = settings({ ...bf16x4, spec });
  return Object.fromEntries(
    (['vae_parallel_mode', 'text_encoder_tp', 'encoder_parallel'] as const).map((id) => [
      id,
      valueOf(list, id),
    ]),
  );
};

/** The settings of a launch typed as `tokens`, whose server record says TP 4. */
const launched = (...tokens: string[]) =>
  settings({
    ...bf16x4,
    spec: { baseline: { argv: ['vllm', 'serve', ...tokens] }, server: { tp_size: 4 } },
  });

describe('deployment settings', () => {
  it('reads a cell’s launch, image, host and run record, CFG parallel included', () => {
    expect(settings(bf16x4)).toEqual(
      expect.arrayContaining([
        { id: 'gpus', value: recorded(4) },
        { id: 'tensor_parallel', value: recorded(1) },
        { id: 'cfg_parallel', value: recorded(2) },
        { id: 'sequence_parallel', value: recorded(2) },
        { id: 'vae_patch_parallel', value: recorded(4) },
        { id: 'vae_tiling', value: recorded(true) },
        { id: 'image', value: recorded('vllm/vllm-omni:v0.32.0') },
        { id: 'hosts', value: recorded(['im-b200-c001']) },
        // The launch passed no such flag, so the engine default applied.
        { id: 'attention_backend', value: UNSET },
        { id: 'quantization', value: UNSET },
        { id: 'vae_precision', value: UNRECORDED },
        { id: 'resolution', value: recorded('832×480') },
        { id: 'seeds', value: recorded(['11', '23', '37', '53', '111']) },
        { id: 'model_revision', value: recorded('5be7df9619b54f4e2667b2755bc6a756675b5cd7') },
        { id: 'frames', value: recorded(81) },
        { id: 'fps', value: recorded(16) },
        { id: 'steps', value: recorded(40) },
        { id: 'guidance', value: recorded(4) },
        { id: 'guidance_2', value: recorded(3) },
        { id: 'flow_shift', value: recorded(12) },
        // Wan2.2 plans name no RNG policy.
        { id: 'rng_policy', value: UNRECORDED },
        { id: 'warmup_runs', value: recorded(1) },
        { id: 'identity_verification', value: recorded('operator_declared') },
        { id: 'request_timeout', value: recorded(900) },
        { id: 'socket_timeout', value: recorded(30) },
        { id: 'poll_interval', value: recorded(0.1) },
        { id: 'media_limit', value: recorded(536870912) },
      ]),
    );
    expect(valueOf(settings(fp8x4), 'quantization')).toEqual(recorded('fp8'));
  });

  it('reads the spellings vLLM accepts, and a flag absent beside --config as unrecorded', () => {
    expect(valueOf(launched('-tp', '2'), 'tensor_parallel')).toEqual(recorded(2));
    expect(valueOf(launched('--tensor_parallel_size=2'), 'tensor_parallel')).toEqual(recorded(2));
    // The file may set TP, so the server record speaks for it; nothing records the ring degree.
    expect(valueOf(launched('--config', 'serve.yaml'), 'tensor_parallel')).toEqual(recorded(4));
    expect(valueOf(launched('--config', 'serve.yaml'), 'ring')).toEqual(UNRECORDED);
    expect(valueOf(launched('--omni'), 'ring')).toEqual(UNSET);
    // `-tp` after a bare flag is the next flag, not its value; a repeated flag keeps its last value.
    const tiled = launched('--vae-use-tiling', '-tp', '2');
    expect([valueOf(tiled, 'vae_tiling'), valueOf(tiled, 'tensor_parallel')]).toEqual([
      recorded(true),
      recorded(2),
    ]);
    expect(valueOf(launched('--tensor-parallel-size', '1', '-tp', '2'), 'tensor_parallel')).toEqual(
      recorded(2),
    );
  });

  it('accounts for all 8 GPUs of a Wan2.2 cell once its CFG-parallel flag is read', () => {
    // TP 1 × CFG 2 × Ulysses 4 × ring 1.
    expect(gpuLayout(settings(bf16x8))).toEqual({ cfg: 2, product: 8, gpus: 8 });
    // The server record alone names TP and Ulysses: 1 × 4 is not claimed as the whole layout.
    const bare = settings({
      ...bf16x8,
      spec: {
        gpu_uuids: Array.from({ length: 8 }, (_, index) => `GPU-${index}`),
        server: { tp_size: 1, ulysses_degree: 4 },
      },
    });
    expect(gpuLayout(bare)).toEqual({ cfg: null, product: null, gpus: 8 });
  });

  it('prefers the deployment block for the stage split and leaves an absent value unrecorded', () => {
    expect(stage({ baseline: { argv: H3_ARGV } })).toEqual({
      vae_parallel_mode: recorded('tile'),
      text_encoder_tp: recorded(8),
      encoder_parallel: UNSET,
    });
    expect(
      stage({
        baseline: { argv: H3_ARGV },
        deployment: { text_encoder_tp_size: 4, vae_parallel_mode: null },
      }),
    ).toEqual({
      vae_parallel_mode: UNSET,
      text_encoder_tp: recorded(4),
      encoder_parallel: UNSET,
    });
    // SGLang's server record names the encoder split; nothing names the other two.
    expect(stage({ server: { tp_size: 2, ulysses_degree: 4, encoder_parallel: 'auto' } })).toEqual({
      vae_parallel_mode: UNRECORDED,
      text_encoder_tp: UNRECORDED,
      encoder_parallel: recorded('auto'),
    });
    // An artifact that records nothing yields no value at all: nothing falls back to a default.
    const empty = deploymentSettings(
      { ci: null, documents: new Map() },
      { id: 'c1', spec: null, run: null },
      { runtime: '', participating: null },
    );
    expect(new Set(empty.map(({ value }) => value.state))).toEqual(new Set(['unrecorded']));
  });
});
