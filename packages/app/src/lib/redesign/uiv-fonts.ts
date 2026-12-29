import { Archivo, Inter, JetBrains_Mono, Newsreader, Space_Grotesk } from 'next/font/google';

// Fonts for the redesign variants. `preload: false` keeps them off the production page: the
// files download only when a variant's styles use them.
const newsreader = Newsreader({
  subsets: ['latin'],
  display: 'swap',
  preload: false,
  style: ['normal', 'italic'],
  variable: '--font-uiv-serif',
});
const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  display: 'swap',
  preload: false,
  variable: '--font-uiv-mono',
});
const inter = Inter({
  subsets: ['latin'],
  display: 'swap',
  preload: false,
  variable: '--font-uiv-grotesk',
});
const spaceGrotesk = Space_Grotesk({
  subsets: ['latin'],
  display: 'swap',
  preload: false,
  variable: '--font-uiv-display',
});
const archivo = Archivo({
  subsets: ['latin'],
  display: 'swap',
  preload: false,
  variable: '--font-uiv-poster',
});

export const UIV_FONT_VARIABLES = [newsreader, jetbrainsMono, inter, spaceGrotesk, archivo]
  .map((font) => font.variable)
  .join(' ');
