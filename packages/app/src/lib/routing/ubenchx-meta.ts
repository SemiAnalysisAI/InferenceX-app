import type { Metadata } from 'next';

import { SITE_URL } from '@semianalysisai/inferencex-constants';

import { enAlternates, type Locale, zhAlternates } from '@/lib/i18n/i18n';
import { socialMetadata } from '@/lib/seo/social-metadata';

export function ubenchxMetadata(
  title: string,
  description: string,
  path: `/ubx/${string}`,
  locale: Locale,
): Metadata {
  const url = `${SITE_URL}${locale === 'zh' ? '/zh' : ''}${path}`;
  return {
    title,
    description,
    alternates: locale === 'zh' ? zhAlternates(path) : enAlternates(path),
    robots: { index: false, follow: false },
    ...socialMetadata({
      title: `${title} | InferenceX`,
      description,
      url,
      locale,
    }),
  };
}
