export const MONOCHROME_LOGO_FILES: ReadonlySet<string> = new Set([
  'amd.svg',
  'openai.svg',
  'google.svg',
]);

export function isMonochromeLogo(file: string): boolean {
  return MONOCHROME_LOGO_FILES.has(file);
}

// Black-on-transparent marks with a brand accent: invert for dark mode, then
// rotate the hue back so the accent keeps its color (Amazon's orange smile).
export const DARK_INVERT_HUE_LOGO_FILES: ReadonlySet<string> = new Set(['amazon-color.svg']);

/** Tailwind classes that keep a `/logos` file legible on the dark theme. */
export function logoDarkModeClass(file: string): string | undefined {
  if (DARK_INVERT_HUE_LOGO_FILES.has(file)) return 'dark:invert dark:hue-rotate-180';
  if (isMonochromeLogo(file)) return 'dark:invert';
  return undefined;
}

export const MODEL_DEVELOPER_LOGOS: Record<string, string> = {
  'Alibaba (Qwen)': 'qwen-color.svg',
  Amazon: 'amazon-color.svg',
  DeepSeek: 'deepseek-color.svg',
  Meta: 'meta-color.svg',
  MiniMax: 'minimax-color.svg',
  'Moonshot AI': 'kimi-color.svg',
  OpenAI: 'openai.svg',
  'Z.ai (Zhipu AI)': 'zai-color.svg',
};

export function getModelDeveloperLogo(developer: string): string | undefined {
  return MODEL_DEVELOPER_LOGOS[developer];
}
