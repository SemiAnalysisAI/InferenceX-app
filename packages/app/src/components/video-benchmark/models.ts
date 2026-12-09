/** Video models by Hugging Face id. An unlisted model shows its id and no logo. */
const MODELS: Record<string, { label: string; logo: string }> = {
  'MiniMaxAI/MiniMax-H3': { label: 'MiniMax H3', logo: 'minimax-color.svg' },
};

export const modelLabel = (id: string): string => MODELS[id]?.label ?? id;

/** A file under `/logos`. */
export const modelLogo = (id: string): string | null => MODELS[id]?.logo ?? null;
