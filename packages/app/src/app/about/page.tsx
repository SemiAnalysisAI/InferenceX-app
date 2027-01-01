import type { Metadata } from 'next';

import { AboutArticle } from '@/components/about/about-article';
import { ABOUT_CONTENT } from '@/components/about/about-content';
import { enAlternates } from '@/lib/i18n/i18n';
import { socialMetadata } from '@/lib/seo/social-metadata';
import { SITE_URL } from '@semianalysisai/inferencex-constants';

const about = ABOUT_CONTENT.en;

export const metadata: Metadata = {
  title: 'About',
  description: about.summary,
  alternates: enAlternates('/about'),
  ...socialMetadata({
    title: 'About | InferenceX',
    description: about.summary,
    url: `${SITE_URL}/about`,
    locale: 'en',
  }),
};

export default function AboutPage() {
  return <AboutArticle locale="en" />;
}
