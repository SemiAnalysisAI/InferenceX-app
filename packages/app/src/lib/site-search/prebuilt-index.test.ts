// @test-environment jsdom
import { describe, expect, it } from 'bun:test';

import { AGENTX_ROUTE } from '@/lib/routing/dashboard-routes';

import type { SeedPage } from './extract';
import {
  buildPrebuiltIndex,
  corpusPaths,
  MAX_HTML_BYTES,
  type RenderedPage,
} from './prebuilt-index';

function html(title: string, main: string): string {
  return `<!doctype html><html><head><title>${title} | InferenceX</title></head><body><main>${main}</main></body></html>`;
}

const seed = (path: string, title: string): SeedPage => ({
  path,
  title,
  description: `${title} summary`,
  group: 'Pages',
});

const parse = (source: string) => new DOMParser().parseFromString(source, 'text/html');

function site(pages: Record<string, RenderedPage | string>) {
  return (path: string): RenderedPage | null => {
    const page = pages[path];
    if (page === undefined) return null;
    return typeof page === 'string' ? { html: page, path } : page;
  };
}

describe('corpusPaths', () => {
  it('lists dashboard and core pages before llms.txt pages, without duplicates', () => {
    const paths = corpusPaths([seed('/chips/b200', 'B200'), seed('/about', 'About')]);
    expect(paths.indexOf(AGENTX_ROUTE.path)).toBeLessThan(paths.indexOf('/chips/b200'));
    expect(paths.filter((p) => p === '/about')).toHaveLength(1);
    expect(paths.at(-1)).toBe('/chips/b200');
  });

  it('keeps Accuracy Evals and Submissions, which only the footer links to', () => {
    expect(corpusPaths([])).toEqual(
      expect.arrayContaining(['/infx/evaluation', '/infx/submissions']),
    );
  });
});

describe('buildPrebuiltIndex', () => {
  it('indexes rendered sections and keeps a summary for pages with no usable HTML', async () => {
    const index = await buildPrebuiltIndex({
      locale: 'en',
      seeds: [seed('/chips/b200', 'NVIDIA B200'), seed('/api', 'API Reference')],
      render: site({
        '/chips/b200': html('NVIDIA B200', '<h2 id="power">Power</h2><p>1000 W TDP.</p>'),
        '/api': html('API', `<p>${'x'.repeat(MAX_HTML_BYTES)}</p>`),
      }),
      parse,
    });
    expect(index.docs.find((d) => d.url === '/chips/b200#power')).toMatchObject({
      section: 'Power',
      text: '1000 W TDP.',
      source: 'page',
    });
    expect(index.docs.filter((d) => d.url === '/api')).toEqual([
      {
        url: '/api',
        pageTitle: 'API Reference',
        text: 'API Reference summary · Pages',
        source: 'seed',
      },
    ]);
    expect(index.paths).toContain('/chips/b200');
  });

  it('stores redirected pages under their final path and indexes a shared destination once', async () => {
    const memBw = {
      html: html('Memory bandwidth', '<h2 id="sweep">Sweep</h2><p>Okapi.</p>'),
      path: '/ubx/mem-bw',
    };
    const index = await buildPrebuiltIndex({
      locale: 'en',
      seeds: [seed('/ubx/mem-bw', 'Memory bandwidth')],
      render: site({ '/ubx': memBw, '/ubx/mem-bw': memBw }),
      parse,
    });
    expect(index.docs.filter((d) => d.url === '/ubx/mem-bw#sweep')).toHaveLength(1);
    expect(index.docs.some((d) => d.url.startsWith('/ubx#') || d.url === '/ubx')).toBe(false);
    expect(index.paths).toEqual(expect.arrayContaining(['/ubx', '/ubx/mem-bw']));
  });

  it('uses the Chinese page when it exists and the English page when it does not', async () => {
    const index = await buildPrebuiltIndex({
      locale: 'zh',
      seeds: [seed('/chips/b200', 'B200'), seed('/blog/untranslated-post', 'Untranslated')],
      render: site({
        '/zh/chips/b200': html('B200 中文', '<p>Blackwell 中文页面</p>'),
        '/chips/b200': html('B200', '<p>English B200</p>'),
        '/blog/untranslated-post': html('Untranslated', '<p>Sunflower rack scale.</p>'),
      }),
      parse,
    });
    const urls = index.docs.map((d) => d.url);
    expect(urls).toContain('/zh/chips/b200');
    expect(urls).not.toContain('/chips/b200');
    expect(urls).toContain('/blog/untranslated-post');
    expect(urls).not.toContain('/zh/blog/untranslated-post');
  });
});
