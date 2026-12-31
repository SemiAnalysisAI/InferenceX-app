export const APP_THEMES = ['light', 'dark'];

// Match the background of older saved preferences to avoid a flash of the opposite mode.
export const RETIRED_THEME_COLORS: Record<string, 'light' | 'dark'> = {
  kart: 'dark',
  doom: 'dark',
  halo: 'dark',
  minecraft: 'dark',
  csgo: 'dark',
  gta: 'dark',
  'orange-chicken': 'light',
  excalidraw: 'light',
  lego: 'light',
  ghibli: 'light',
  simpsons: 'light',
  'south-park': 'light',
};

export function nextTheme(theme: string | undefined): string {
  return theme === 'light' ? 'dark' : 'light';
}

export function isDarkTheme(theme: string | undefined): boolean {
  return theme === 'dark';
}

export function chartPaletteTheme(theme: string): string {
  return isDarkTheme(theme) ? 'dark' : 'light';
}

export function hasDarkTheme(element: Element): boolean {
  return element.classList.contains('dark');
}
