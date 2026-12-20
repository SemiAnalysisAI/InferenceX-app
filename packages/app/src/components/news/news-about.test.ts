import { describe, expect, it } from 'bun:test';

import { QUOTES } from '@/components/quotes/quotes-data';
import { getAllNews } from '@/lib/news/news';
import { newsFacets } from '@/lib/news/news-facets';

import { NEWS_ABOUT_FACTS, newsAboutQuote } from './news-about';
import { NEWS_ABOUT_VARIANT, NEWS_ABOUT_VARIANTS } from './news-about-variant';

describe('NewsAbout', () => {
  it('ships a listed variant', () => {
    expect(NEWS_ABOUT_VARIANTS).toContain(NEWS_ABOUT_VARIANT);
  });

  it('counts only what the registries hold', () => {
    expect(NEWS_ABOUT_FACTS.chips).toBeGreaterThan(0);
    expect(NEWS_ABOUT_FACTS.vendors).toBeGreaterThan(1);
    expect(NEWS_ABOUT_FACTS.models).toBeGreaterThan(0);
    expect(NEWS_ABOUT_FACTS.endorsements).toBe(QUOTES.length);
    expect(NEWS_ABOUT_FACTS.organizations).toBeLessThanOrEqual(QUOTES.length);
  });

  it('quotes a leader from the vendor of a single-vendor entry', () => {
    for (const entry of getAllNews()) {
      const quote = newsAboutQuote(entry);
      expect(QUOTES).toContain(quote);
      const { vendors } = newsFacets(entry);
      if (vendors.length === 1 && ['NVIDIA', 'AMD', 'Google'].includes(vendors[0]))
        expect(quote.org).toBe(vendors[0]);
      if (vendors.length === 1 && vendors[0] === 'AWS') expect(quote.org).toBe('Amazon');
    }
  });

  it('names leaders who have published quotes', () => {
    for (const name of ['Jensen Huang', 'Dr. Lisa Su', 'Bill Jia', 'Nafea Bshara'])
      expect(QUOTES.some((quote) => quote.name === name)).toBe(true);
  });
});
