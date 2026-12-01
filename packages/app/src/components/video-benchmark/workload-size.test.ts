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
const WAN = {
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

describe('workloadSize', () => {
  it('counts each model’s latent tokens, guided forwards and DiT FLOPs per clip', () => {
    // H3: 37 latent frames × 24 × 42 video tokens plus 207 audio steps × 2 channels.
    expect(workloadSize(H3)).toEqual({
      latentTokens: 37_710,
      ditForwards: 49,
      ditFlops: 171_098_376_744_960_000,
    });
    // Wan2.2: 21 × 30 × 52 tokens; CFG doubles the 40 steps.
    expect(workloadSize(WAN)).toEqual({
      latentTokens: 32_760,
      ditForwards: 80,
      ditFlops: 132_991_250_595_840_000,
    });
    expect(workloadSize({ ...H3, model_id: 'example/unknown' })).toBeNull();
  });

  it('states one clip as PFLOP and as a multiple of another workload', () => {
    const h3 = workloadSize(H3)!;
    const wan = workloadSize(WAN)!;
    expect([pflop(h3), pflop(wan)]).toEqual([171, 133]);
    expect([timesOther(h3, wan), timesOther(wan, h3)]).toEqual([1.29, 0.78]);
  });
});
