import type { Locale } from '@/lib/i18n/i18n';

const STRINGS = {
  en: {
    inSection: (label: string, section: string) => `${label}, ${section}`,
  },
  zh: {
    inSection: (label: string, section: string) => `${label}，${section}`,
  },
} as const;

/**
 * How assistive technology names a legend entry that stands under a small heading: the visible
 * label, then the heading. The same label can stand under two headings ("bf16" under "1 chip"
 * and under "1 NeuronCore"), and the heading is what tells the two checkboxes apart. An entry
 * under no heading keeps its visible label as its name, so this returns `undefined` for it.
 */
export function trainium3LegendName(
  locale: Locale,
  label: string,
  section: string | undefined,
): string | undefined {
  return section === undefined ? undefined : STRINGS[locale].inSection(label, section);
}
