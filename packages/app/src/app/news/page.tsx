import type { Metadata } from 'next';

import { NewsIndexContent } from '@/components/news/news-index-content';
import { UivSlot } from '@/components/redesign/uiv-slot';
import { enAlternates } from '@/lib/i18n/i18n';
import { SITE_URL, SITE_NAME } from '@semianalysisai/inferencex-constants';
import { socialMetadata } from '@/lib/seo/social-metadata';

export const metadata: Metadata = {
  title: 'News',
  description: `Important ${SITE_NAME} updates: new hardware, models, and benchmark results on the dashboard, also available as an RSS feed.`,
  alternates: {
    ...enAlternates('/news'),
    types: { 'application/rss+xml': `${SITE_URL}/news/feed.xml` },
  },
  ...socialMetadata({
    title: `News | ${SITE_NAME}`,
    description: 'New hardware, models, and benchmark results on the InferenceX dashboard.',
    url: `${SITE_URL}/news`,
    locale: 'en',
  }),
};

export default function NewsPage() {
  return (
    <main className="relative">
      <UivSlot slot="band" page="news" locale="en" />
      <NewsIndexContent locale="en" />
    </main>
  );
}
