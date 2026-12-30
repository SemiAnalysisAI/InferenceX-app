import { describe, expect, it } from 'bun:test';

import { SITE_URL } from '@semianalysisai/inferencex-constants';

import { getAllNews } from '@/lib/news/news';

import { newsMetadata } from './news-detail';

describe('newsMetadata', () => {
  const [entry] = getAllNews();

  for (const locale of ['en', 'zh'] as const) {
    it(`uses the RSS thumbnail as the ${locale} link-preview image`, () => {
      const meta = newsMetadata(entry.id, locale);
      const image = {
        url: `${SITE_URL}/news/${entry.id}/thumbnail.png`,
        width: 1200,
        height: 630,
        alt: entry[locale].title,
      };
      expect(meta.openGraph?.images).toEqual([image]);
      expect(meta.twitter?.images).toEqual([image]);
    });
  }
});
