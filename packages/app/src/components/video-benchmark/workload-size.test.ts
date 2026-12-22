import { describe, expect, it } from 'bun:test';

import { pflop, timesOther, workloadSize } from './workload-size';

// Expected values are derived by hand from SGLang's latent shapes and the checkpoints' weight shapes.
const H3 = {
  model_id: 'MiniMaxAI/MiniMax-H3',
  generation: {
    width: 1344,
    height: 768,
    frame_count: 124,
    fps: 24,
    audio_channels: 2,
    num_inference_steps: 49,
  },
};
// Wan2.2's v1 (832×480) and v2 (1280×720) plans share every setting but the resolution.
const WAN_V1_480P = {
  model_id: 'Wan-AI/Wan2.2-T2V-A14B-Diffusers',
  generation: {
    width: 832,
    height: 480,
    frame_count: 81,
    fps: 16,
    num_inference_steps: 40,
    guidance_scale: 4,
    guidance_scale_2: 3,
  },
};
const WAN_V2_720P = {
  ...WAN_V1_480P,
  generation: { ...WAN_V1_480P.generation, width: 1280, height: 720 },
};

describe('workloadSize', () => {
  it('counts each model’s latent tokens, guided forwards and DiT FLOPs per clip', () => {
    // H3: 37 latent frames × 24 × 42 video tokens plus 207 audio steps × 2 channels.
    expect(workloadSize(H3)).toEqual({
      latentTokens: 37_710,
      ditForwards: 49,
      ditFlops: 171_098_376_744_960_000,
    });
    // Wan2.2 v1: 21 × 30 × 52 tokens; CFG doubles the 40 steps.
    expect(workloadSize(WAN_V1_480P)).toEqual({
      latentTokens: 32_760,
      ditForwards: 80,
      ditFlops: 132_991_250_595_840_000,
    });
    // Wan2.2 v2: 21 × 45 × 80 tokens, where the quadratic attention term outgrows the weights.
    expect(workloadSize(WAN_V2_720P)).toEqual({
      latentTokens: 75_600,
      ditForwards: 80,
      ditFlops: 519_154_591_334_400_000,
    });
    expect(workloadSize({ ...H3, model_id: 'example/unknown' })).toBeNull();
  });

  it('states one clip as PFLOP and as a multiple of another workload', () => {
    const h3 = workloadSize(H3)!;
    const v1 = workloadSize(WAN_V1_480P)!;
    const v2 = workloadSize(WAN_V2_720P)!;
    expect([pflop(h3), pflop(v1), pflop(v2)]).toEqual([171, 133, 519]);
    // H3 takes more work than Wan2.2 v1 but about a third of Wan2.2 v2.
    expect([timesOther(h3, v1), timesOther(v1, h3)]).toEqual([1.29, 0.78]);
    expect([timesOther(v2, h3), timesOther(h3, v2)]).toEqual([3.03, 0.33]);
  });
});
