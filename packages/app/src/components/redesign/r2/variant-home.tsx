import type { Locale } from '@/lib/i18n/i18n';

import { HomeHero } from './home-hero';
import { ProofMasthead } from './proof-masthead';
import { WhatChanged } from './what-changed';

/**
 * The variant home: a "what changed" rail, the live chart, then the compact proof masthead. It is
 * mounted for everyone and shown only under html[data-uiv], so the shipped home is untouched.
 */
export function VariantHome({ locale }: { locale: Locale }) {
  return (
    <div data-r2="variant-home">
      <WhatChanged locale={locale} />
      <HomeHero locale={locale} />
      <ProofMasthead locale={locale} />
    </div>
  );
}
