import type { Locale } from '@/lib/i18n/i18n';

export interface RedesignVariant {
  n: number;
  name: Record<Locale, string>;
}

/** The three `?uiv=<n>` takes on the Command Workbench concept. The picker, tests and evidence read from here. */
export const REDESIGN_VARIANTS: readonly RedesignVariant[] = [
  { n: 1, name: { en: 'Night Console', zh: '夜间控制台' } },
  { n: 2, name: { en: 'Daylight Ledger', zh: '日间账本' } },
  { n: 3, name: { en: 'Signal Contrast', zh: '高对比信号' } },
];
