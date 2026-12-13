import type { ModelName, ScenarioKey } from '@semianalysisai/inferencex-constants';

import { LOGO } from './logos';

export const SUBMISSION_HARDWARE = {
  vr200: { name: 'Vera Rubin NVL72', slug: 'vera-rubin', logo: LOGO.nvidia },
  tpuv7: { name: 'TPUv7', slug: 'tpuv7', logo: LOGO.google },
  jalapeno: { name: 'Jalapeño', slug: 'jalapeno', logo: LOGO.openai },
  trn3: { name: 'Trainium3', slug: 'trainium3', logo: LOGO.amazon },
  gb300: { name: 'GB300 NVL72', slug: 'gb300', logo: LOGO.nvidia },
  b200: { name: 'B200', slug: 'b200', logo: LOGO.nvidia },
  mi355x: { name: 'MI355X', slug: 'mi355x', logo: LOGO.amd },
} as const;

export const SUBMISSION_ENGINES: Record<string, { en: string; zh: string }> = {
  trt: { en: 'TensorRT-LLM', zh: 'TensorRT-LLM' },
  vllm: { en: 'vLLM', zh: 'vLLM' },
  sglang: { en: 'SGLang', zh: 'SGLang' },
  tokenspeed: { en: 'TokenSpeed', zh: 'TokenSpeed' },
  'dynamo-trt': { en: 'Dynamo and TensorRT-LLM', zh: 'Dynamo 和 TensorRT-LLM' },
  'dynamo-vllm': { en: 'Dynamo and vLLM', zh: 'Dynamo 和 vLLM' },
  'dynamo-sglang': { en: 'Dynamo and SGLang', zh: 'Dynamo 和 SGLang' },
  'llmd-vllm': { en: 'llm-d and vLLM', zh: 'llm-d 和 vLLM' },
};

/** One submission in the public results, shown with everything comparable from the same date. */
export interface Submission {
  date: string;
  hardware: keyof typeof SUBMISSION_HARDWARE;
  model: ModelName;
  /** Release that ran, as readers know it. */
  name: string;
  /** Defaults to the agentic scenario. */
  sequence?: ScenarioKey;
  /** One precision key, or several joined with commas. */
  precision: string;
  /** Precisions other systems ran when none ran the submission's, shown alongside it. */
  comparablePrecision?: string;
  /** Dashboard framework keys; fixed-sequence speculative decoding adds `_mtp` (`tilert_mtp`). */
  frameworks: readonly string[];
  /**
   * Other systems' dashboard keys, set only when the best setup per chip would hide the
   * submission behind another setup on its own chip. Lists each other chip's best setup that day.
   */
  pinned?: readonly string[];
  /** No other system had comparable results that day. */
  alone?: true;
  /** Engine graph (`g_engine`) for a model whose engines never share a graph. */
  engine?: string;
  /** The first submission of this hardware and stack for this model. */
  first?: true;
}
