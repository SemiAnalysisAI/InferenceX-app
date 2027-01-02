// The embedded chart contract accepts both palettes. The website always uses light.
export const APP_THEMES = ['light', 'dark'];

// Embed boot and isolation checks use these keys to exclude retired classes and assets.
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

export function isDarkTheme(theme: string | undefined): boolean {
  return theme === 'dark';
}

export function chartPaletteTheme(theme: string): string {
  return isDarkTheme(theme) ? 'dark' : 'light';
}

export function hasDarkTheme(element: Element): boolean {
  return element.classList.contains('dark');
}
