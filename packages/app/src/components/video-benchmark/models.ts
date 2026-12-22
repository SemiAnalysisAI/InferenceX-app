/** Video models by Hugging Face id. An unlisted model shows its id and no logo. */
const MODELS: Record<string, { label: string; logo?: string }> = {
  'MiniMaxAI/MiniMax-H3': { label: 'MiniMax H3', logo: 'minimax-color.svg' },
  // Symbol from https://github.com/Wan-Video/Wan2.2/blob/main/assets/logo.png
  'Wan-AI/Wan2.2-T2V-A14B-Diffusers': { label: 'Wan2.2 T2V A14B', logo: 'wan-mark.webp' },
};

/** A listed video model, the ones a PowerX link can name in `g_model`. */
export const isVideoModelId = (id: string): boolean => Object.hasOwn(MODELS, id);

export const modelLabel = (id: string): string => MODELS[id]?.label ?? id;

/** A file under `/logos`. */
export const modelLogo = (id: string): string | null => MODELS[id]?.logo ?? null;
