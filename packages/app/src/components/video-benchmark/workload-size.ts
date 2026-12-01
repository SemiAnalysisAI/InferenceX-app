import { at, number, text, type Json } from './bundle';

/** Per-clip DiT work of one workload, rule 19 of the VideoGenX standard. */
export interface WorkloadSize {
  /** Latent tokens in one DiT self-attention sequence: video, plus audio generated jointly. */
  latentTokens: number;
  /** Denoising steps × guidance branches. */
  ditForwards: number;
  /** forwards × (2 × token weights × tokens + 4 × tokens² × attention width × layers). */
  ditFlops: number;
}

interface DitArchitecture {
  latentFrames: (frames: number) => number;
  spatialCompression: number;
  /** Latent cells per token: time, height, width. */
  patch: readonly [number, number, number];
  audioTokens: (frames: number, generation: Json) => number;
  guidanceBranches: (generation: Json) => number;
  layers: number;
  /** Heads × head dimension, which can exceed the hidden size. */
  attentionWidth: number;
  /** Weights that multiply every token in one forward; per-timestep adaLN is excluded. */
  tokenWeights: number;
}

// Sources are the SGLang revisions the published workloads ran on (sgl-project/sglang@297e54fd,
// python/sglang/multimodal_gen) and the checkpoints' safetensors shapes.
const ARCHITECTURES: Record<string, DitArchitecture> = {
  'MiniMaxAI/MiniMax-H3': {
    // minimax_h3/time_request.py: frames are 17n+5 and become 5n+2 latent frames.
    latentFrames: (frames) => (frames <= 5 ? 2 : Math.floor((frames - 5) / 17) * 5 + 2),
    spatialCompression: 16,
    patch: [1, 2, 2],
    // 40 Hz audio latents, one row per channel, packed into the video's sequence.
    audioTokens: (frames, generation) =>
      Math.round((frames / (number(at(generation, 'fps')) ?? 24)) * 40) *
      (number(at(generation, 'audio_channels')) ?? 2),
    // CFG-distilled: one forward per step.
    guidanceBranches: () => 1,
    layers: 50,
    attentionWidth: 56 * 128,
    // Q, K, V and O at 7168 × 5376 plus a 14336-wide SwiGLU, in each of 50 layers.
    tokenWeights: 50 * 5376 * (4 * 7168 + 3 * 14336),
  },
  'Wan-AI/Wan2.2-T2V-A14B-Diffusers': {
    latentFrames: (frames) => Math.floor((frames - 1) / 4) + 1,
    spatialCompression: 8,
    patch: [1, 2, 2],
    audioTokens: () => 0,
    // One of the two 14B experts runs per step, with and without the prompt under CFG.
    guidanceBranches: (generation) => ((number(at(generation, 'guidance_scale')) ?? 1) > 1 ? 2 : 1),
    layers: 40,
    attentionWidth: 5120,
    // Self-attention Q, K, V, O, cross-attention Q, O and a 13824-wide FFN in each of 40 layers.
    tokenWeights: 40 * (6 * 5120 * 5120 + 2 * 5120 * 13824),
  },
};

/** The workload's per-clip DiT work, or null when its model or shape is not known. */
export function workloadSize(plan: Json): WorkloadSize | null {
  const architecture = ARCHITECTURES[text(at(plan, 'model_id'))];
  const generation = at(plan, 'generation');
  const frames = number(at(generation, 'frame_count')),
    width = number(at(generation, 'width')),
    height = number(at(generation, 'height')),
    steps = number(at(generation, 'num_inference_steps'));
  if (!architecture || !frames || !width || !height || !steps) return null;
  const [pt, ph, pw] = architecture.patch;
  const cells = architecture.spatialCompression;
  const tokens =
    Math.ceil(architecture.latentFrames(frames) / pt) *
      Math.ceil(height / cells / ph) *
      Math.ceil(width / cells / pw) +
    architecture.audioTokens(frames, generation);
  const forwards = steps * architecture.guidanceBranches(generation);
  const perForward =
    2 * architecture.tokenWeights * tokens +
    4 * tokens * tokens * architecture.attentionWidth * architecture.layers;
  return { latentTokens: tokens, ditForwards: forwards, ditFlops: forwards * perForward };
}

export interface WorkloadSizeUnits {
  tokens: string;
  forwards: string;
  flops: (pflop: number) => string;
}
/** Tokens, forwards and FLOPs in one line, FLOPs as PFLOP to three significant digits. */
export function workloadSizeSummary(size: WorkloadSize, units: WorkloadSizeUnits): string {
  return [
    `${size.latentTokens.toLocaleString('en-US')} ${units.tokens}`,
    `${size.ditForwards} ${units.forwards}`,
    units.flops(Number((size.ditFlops / 1e15).toPrecision(3))),
  ].join(' · ');
}
