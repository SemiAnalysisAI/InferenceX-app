import { describe, expect, it } from 'bun:test';
import { getAllPosts, getPostBySlug } from '@/lib/blog/blog';
import { getAllHardwarePages, getHardwarePageBySlug } from '@/lib/hardware/hardware';
import { getAllWhitepapers } from '@/lib/content/whitepapers';
import { getChipPage, getChipHw } from '@/lib/catalog/chip-pages';
import { getAllGlossaryEntries } from '@/lib/content/glossary';
import { SITE_URL } from '@semianalysisai/inferencex-constants';
import { SUPPORTER_GROUPS } from '@/components/quotes/supporter-groups';
import { GET } from './route';

const read = (params: Record<string, string>) =>
  GET(new Request(`https://example.org/api/v1/content?${new URLSearchParams(params)}`));
async function entries(params: Record<string, string>) {
  const response = await read(params);
  expect(response.status).toBe(200);
  const result = await response.json();
  return result.entries;
}

describe('published content', () => {
  for (const locale of ['en', 'zh'] as const) {
    it(`reads only published ${locale} article and hardware bodies by canonical path`, async () => {
      const list = await entries({ locale });
      expect(new Set(list.map((entry: { path: string }) => entry.path)).size).toBe(list.length);
      for (const item of list) {
        expect(item.detail).toBeNull();
        expect(item.url).toBe(SITE_URL + (locale === 'zh' ? '/zh' : '') + item.path);
      }
      const [article] = await entries({ locale, section: 'blog', tag: 'agentx' });
      const post = getAllPosts(locale, true).find((p) => p.tags?.includes('agentx'))!;
      expect(article.path).toBe(`/blog/${post.slug}`);
      const [full] = await entries({ locale, path: article.path });
      expect(full.detail.mdx).toEqual(getPostBySlug(post.slug, locale)?.raw);
      expect(full.detail.readingTime).toBe(post.readingTime);
      const hardware = getAllHardwarePages(locale, true)[0];
      const [result] = await entries({ locale, path: `/hardware/${hardware.slug}` });
      expect(result.detail.lede).toBe(hardware.lede);
      expect(result.detail.mdx).toBe(getHardwarePageBySlug(hardware.slug, locale)?.raw);
      const paper = getAllWhitepapers()[0];
      const [whitepaper] = await entries({ locale, path: `/whitepaper/${paper.slug}` });
      expect(whitepaper.detail.pdfUrl).toBe(SITE_URL + paper.pdfPath);
      expect(whitepaper.detail.keyFindings).toEqual(paper[locale].keyFindings);
    });
  }
  it('preserves glossary search, category, initial and the selected definition', async () => {
    const term = getAllGlossaryEntries().find(
      (t) => t.category === 'Hardware' && /^[A-Z]/u.test(t.term),
    )!;
    const matches = await entries({
      section: 'glossary',
      q: ` ${term.term.toLowerCase()}`,
      category: term.category,
      letter: term.term[0],
    });
    expect(matches.length).toBeGreaterThan(0);
    for (const match of matches) {
      expect(match.category).toBe(term.category);
      expect(match.title.toUpperCase().startsWith(term.term[0])).toBe(true);
    }
    const [detail] = await entries({ path: `/glossary/${term.slug}` });
    expect(detail.detail.definition).toBe(term.definition);
    expect(await entries({ section: 'glossary', q: 'no-matching-term-xyz' })).toEqual([]);
  });
  it('retains chip units, translated quotes and model text', async () => {
    const [chip] = await entries({ path: '/chips/h100' });
    const { costh, power, tdp } = getChipHw(getChipPage('h100')!);
    expect(chip.detail).toMatchObject({ costh, power, tdp });
    const [quotes] = await entries({ path: '/quotes', locale: 'zh' });
    expect(quotes.detail.quotes[0].text).toMatch(/[\u3400-\u9FFF]/u);
    const orgs = new Set(quotes.detail.quotes.map((quote: { org: string }) => quote.org));
    expect(quotes.detail.supporterGroups).toEqual(
      SUPPORTER_GROUPS.map((group) => ({
        id: group.id,
        label: group.label.zh,
        supporters: group.logos.map(({ label, logo, quoteOrg }) => ({
          name: label,
          logo,
          quoteOrg: quoteOrg ?? null,
        })),
      })),
    );
    for (const { supporters } of quotes.detail.supporterGroups)
      for (const { quoteOrg } of supporters) if (quoteOrg) expect(orgs).toContain(quoteOrg);
    const [model] = await entries({ path: '/model/deepseek-r1' });
    expect(model.detail.mdx).toContain('DeepSeek');
  });
  it('rejects invalid selectors and never treats a path as a URL or filename', async () => {
    for (const query of [
      '?section=invalid',
      '?locale=xx',
      '?foo=1',
      '?q=no',
      '?tag=agentx',
      '?section=glossary&letter=AA',
      '?path=/about&section=guides',
      '?locale=en&locale=en',
    ]) {
      const bad = await GET(new Request(`https://example.org/api/v1/content${query}`));
      expect(bad.status).toBe(400);
    }
    for (const path of [
      '/blog/../test',
      'https://example.org',
      '/feedback',
      '/api/v1/news/notify',
      '/pwx/tutorial',
      '/hardware/not-published',
      '/blog/unpublished',
    ]) {
      const response = await read({ path });
      expect(response.status).toBe(404);
      expect(await response.json()).toEqual({ error: 'Not found' });
    }
  });
});
