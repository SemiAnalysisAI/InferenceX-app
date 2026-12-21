import { JetBrains_Mono } from 'next/font/google';

// Numerals for the redesign variants. `preload: false` keeps the file off the production page:
// it downloads only when a variant's styles use it.
const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  display: 'swap',
  preload: false,
  variable: '--font-uiv-mono',
});

export const UIV_FONT_VARIABLES = jetbrainsMono.variable;
