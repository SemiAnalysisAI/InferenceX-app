// @test-environment jsdom
import { expect, it, vi } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';

import { localeTag } from '@/lib/i18n/i18n';
import { click, get, render } from '@/test/dom';

import { QuotesContent } from './quotes-content';
import { QUOTES, orgAnchorId } from './quotes-data';
import { SUPPORTER_GROUPS } from './supporter-groups';

for (const locale of ['en', 'zh'] as const) {
  it(`renders each ${locale} quote exactly once in order with its original attribution`, () => {
    const markup = renderToStaticMarkup(<QuotesContent locale={locale} />);
    const page = new DOMParser().parseFromString(markup, 'text/html');
    const articles = [...page.querySelectorAll('article')];
    expect(page.querySelector('main')?.lang).toBe(localeTag(locale));
    expect(page.querySelector('blockquote, #supporter-wall')?.tagName).toBe('BLOCKQUOTE');
    expect(articles).toHaveLength(QUOTES.length);
    expect(articles[0].querySelector('blockquote strong')?.textContent).toContain('InferenceX');
    expect(page.querySelector('a[href="#supporter-statements"]')?.textContent).toContain(
      String(articles.length - 1),
    );
    const orgs = new Set<string>();
    for (const [index, quote] of QUOTES.entries()) {
      const article = articles[index];
      const text = locale === 'zh' ? (quote.textZh ?? quote.text) : quote.text;
      const title = locale === 'zh' ? (quote.titleZh ?? quote.title) : quote.title;
      expect(article.querySelector('blockquote')?.textContent).toBe(`“${text}”`);
      expect(article.querySelector('footer')?.textContent).toContain(quote.name);
      if (title) expect(article.querySelector('footer')?.textContent).toContain(title);
      expect(article.querySelector('footer a')?.getAttribute('href')).toBe(quote.link);
      if (quote.logo) {
        const image = article.querySelector('footer img');
        expect(image?.getAttribute('src')).toBe(`/logos/${quote.logo}`);
        expect(image?.getAttribute('alt')).toBe(quote.org);
      }
      expect(article.id).toBe(orgs.has(quote.org) ? '' : orgAnchorId(quote.org));
      orgs.add(quote.org);
    }
    for (const anchor of page.querySelectorAll('a[href^="#"]')) {
      expect(page.querySelectorAll(anchor.getAttribute('href')!)).toHaveLength(1);
    }
    for (const { id, logos } of SUPPORTER_GROUPS) {
      const tiles = page.querySelectorAll(`[data-testid="supporter-group-${id}"] li`);
      expect(tiles).toHaveLength(logos.length);
      for (const [index, { label, quoteOrg }] of logos.entries()) {
        const tile = tiles[index];
        expect(tile.textContent).toBe(label);
        const button = tile.querySelector('button');
        if (quoteOrg) {
          const anchor = orgAnchorId(quoteOrg);
          expect(button?.getAttribute('aria-label')).toContain(label);
          expect(button?.getAttribute('aria-controls')).toBe(anchor);
          expect(page.querySelectorAll(`article#${anchor} blockquote`)).toHaveLength(1);
        } else {
          expect(button).toBeNull();
        }
      }
    }
  });
}

it('preserves locale and query when a logo moves focus to its shareable quote', () => {
  const original = window.location.href;
  try {
    window.history.replaceState(null, '', '/zh/quotes?ref=home#supporter-wall');
    render(<QuotesContent locale="zh" />);
    const target = get('#quote-morph');
    const scroll = vi.fn();
    target.scrollIntoView = scroll;
    click(get('button[aria-label="查看 Morph 的评价"]'));
    expect(document.activeElement).toBe(target);
    expect(window.location.pathname).toBe('/zh/quotes');
    expect(window.location.search).toBe('?ref=home');
    expect(window.location.hash).toBe('#quote-morph');
    expect(scroll).toHaveBeenCalledWith({ behavior: 'instant', block: 'start' });
  } finally {
    window.history.replaceState(null, '', original);
  }
});
