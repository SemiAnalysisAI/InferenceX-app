import { describe, expect, it } from 'bun:test';
import { SITE_URL } from '@semianalysisai/inferencex-constants';
import { QUOTES, orgAnchorId } from '@/components/quotes/quotes-data';
import { getAllNews, newsEntryUrl, newsAnchorUrl } from '@/lib/news/news';
import { newsLogos } from '@/lib/news/news-facets';
import { GET } from './route';

const read = (query = '') => GET(new Request(`https://example.org/api/v1/news${query}`));

describe('public news', () => {
  it('keeps the headline-only RTX result and both live SGLang curves in each locale', async () => {
    const id = '2026-12-17-agentx-rtx6000pro-muse-spark-open-sglang';
    for (const locale of ['en', 'zh']) {
      const response = await read(`?id=${id}&locale=${locale}&vendor=nvidia&engine=sglang`);
      const { entries } = await response.json();
      expect(entries).toHaveLength(1);
      expect(entries[0]).toMatchObject({
        id,
        summary: '',
        accelerator: 'rtx6000pro',
        engines: ['sglang'],
        vendors: ['nvidia'],
        url: `${SITE_URL}${locale === 'zh' ? '/zh' : ''}/infx/inference/muse-spark-open?i_best=0&i_active=h200_sglang%2Crtx6000pro_sglang`,
      });
    }
  });

  it('keeps vendor=aws links scoped to Amazon hardware with the Amazon mark', async () => {
    for (const locale of ['en', 'zh']) {
      const response = await read(`?vendor=aws&locale=${locale}`);
      const { params, options, entries } = await response.json();
      expect(params.vendor).toEqual(['aws']);
      expect(options.vendors).toContainEqual({ value: 'aws', label: 'Amazon' });
      expect(entries).toContainEqual(
        expect.objectContaining({
          id: '2026-11-25-trainium3-results',
          logo: `${SITE_URL}/logos/amazon-color.svg`,
          vendors: ['aws'],
        }),
      );
      for (const entry of entries) expect(entry.vendors).toContain('aws');
    }
  });

  it('links the initial collection and each later supporter to their localized pages', async () => {
    for (const locale of ['en', 'zh']) {
      const response = await read(`?tag=supporter&locale=${locale}`);
      const { entries } = await response.json();
      const prefix = locale === 'zh' ? '/zh' : '';
      const targets = new Set(
        QUOTES.map(({ org }) => `${SITE_URL}${prefix}/quotes#${orgAnchorId(org)}`),
      );
      const seen = new Set<string>();
      for (const entry of entries) {
        expect(entry.tag).toBe('supporter');
        if (entry.id === '2026-02-07-supporter-first-quotes') {
          expect(entry.url).toBe(`${SITE_URL}${prefix}/quotes`);
          expect(entry.title).toContain('20');
          continue;
        }
        expect(targets.has(entry.url)).toBe(true);
        expect(seen.has(entry.url)).toBe(false);
        seen.add(entry.url);
      }
      expect(entries.at(-1).id).toBe('2026-02-07-supporter-first-quotes');
      expect(seen.has(`${SITE_URL}${prefix}/quotes#quote-gpu-mode`)).toBe(true);
      expect(seen.has(`${SITE_URL}${prefix}/quotes#quote-red-hat`)).toBe(true);
      expect(entries).toContainEqual(
        expect.objectContaining({
          date: '2026-12-07',
          title:
            locale === 'zh'
              ? 'TokenSpeed 成为 InferenceX 支持者和贡献者'
              : 'TokenSpeed Joins InferenceX as an Supporter & Contributor',
          url: `${SITE_URL}${prefix}/quotes#quote-tokenspeed`,
        }),
      );
      expect(entries).toContainEqual(
        expect.objectContaining({
          date: '2026-03-20',
          title:
            locale === 'zh'
              ? 'DatologyAI 成为 InferenceX 支持者'
              : 'DatologyAI Joins InferenceX as an Supporter',
          url: `${SITE_URL}${prefix}/quotes#quote-datologyai`,
        }),
      );
    }
  });

  it('finds disaggregated MI355X results by their underlying engines', async () => {
    for (const locale of ['en', 'zh']) {
      const vllm = await read(`?locale=${locale}&engine=vllm&vendor=amd`);
      const atom = await read(`?locale=${locale}&engine=atom&vendor=amd`);
      const { entries: vllmEntries } = await vllm.json();
      expect(vllmEntries).toContainEqual(
        expect.objectContaining({
          id: '2026-05-27-mi355x-vllm-disagg',
          engines: ['vllm'],
          badge: `${SITE_URL}/logos/vllm.svg`,
        }),
      );
      const { entries } = await atom.json();
      for (const id of [
        '2026-06-12-dsv4-mi355x-atom-disagg',
        '2026-06-25-minimax-m3-mi355x-mooncake-atom',
      ]) {
        expect(entries).toContainEqual(expect.objectContaining({ id, engines: ['atom'] }));
      }
    }
  });

  it('retains the original targets and archive anchors in publication order', async () => {
    const response = await read();
    expect(response.headers.get('Cache-Control')).toBe('public, max-age=0, s-maxage=300');
    const { entries } = await response.json();
    const all = getAllNews();
    expect(entries).toHaveLength(all.length);
    for (const [i, entry] of all.entries()) {
      const { src, badge } = newsLogos(entry);
      expect(entries[i]).toMatchObject({
        logo: new URL(src, SITE_URL).href,
        badge: badge ? new URL(badge, SITE_URL).href : null,
        accelerator: entry.accelerator ?? null,
        id: entry.id,
        date: entry.date,
        ...entry.en,
        anchor: newsAnchorUrl(entry.id),
        url: newsEntryUrl(entry),
      });
      expect(entries[i].compare).toEqual(entry.compare ?? null);
      expect(entries[i].snapshot).toEqual(entry.snapshot ?? null);
    }
  });
  it('keeps engine badges on results but returns a new model’s first chip as metadata only', async () => {
    const response = await read();
    const { entries } = await response.json();
    expect(entries).toContainEqual(
      expect.objectContaining({
        id: '2026-12-08-sglang-1-0-glm-53-flash-mi325x',
        logo: `${SITE_URL}/logos/amd-mark.svg`,
        badge: `${SITE_URL}/logos/sglang-mark.svg`,
        accelerator: null,
      }),
    );
    expect(entries).toContainEqual(
      expect.objectContaining({
        id: '2026-12-11-amazon-ergo',
        logo: `${SITE_URL}/logos/amazon-color.svg`,
        badge: null,
        accelerator: 'b200',
        vendors: [],
      }),
    );
  });
  it('preserves external publication targets in both locales without presenting them as dashboard results', async () => {
    const publications = getAllNews().filter((entry) => entry.href?.startsWith('https://'));
    expect(publications.length).toBeGreaterThan(0);
    for (const locale of ['en', 'zh'] as const) {
      const response = await read(`?locale=${locale}`);
      const { entries } = await response.json();
      for (const entry of publications) {
        expect(entries).toContainEqual(
          expect.objectContaining({
            ...entry[locale],
            id: entry.id,
            date: entry.date,
            url: entry.href,
            anchor: newsAnchorUrl(entry.id, locale),
            compare: null,
            snapshot: null,
          }),
        );
      }
    }
  });
  it('matches any selected engine and the selected vendor; unknown facet values are ignored', async () => {
    const response = await read('?engine=vllm,sglang&vendor=amd,junk&locale=zh');
    const { params, entries, options } = await response.json();
    expect(params.vendor).toEqual(['amd']);
    expect(options.engines).toContainEqual({ value: 'vllm', label: 'vLLM' });
    expect(options.vendors).toContainEqual({ value: 'amd', label: 'AMD' });
    expect(entries.length).toBeGreaterThan(0);
    const engines = new Set();
    for (const entry of entries) {
      expect(entry.vendors).toContain('amd');
      expect(entry.engines.some((value: string) => params.engine.includes(value))).toBe(true);
      for (const engine of entry.engines) engines.add(engine);
      expect(entry.anchor).toBe(newsAnchorUrl(entry.id, 'zh'));
      expect(entry.url).toContain('/zh/infx/inference?');
    }
    expect(engines.has('vllm') && engines.has('sglang')).toBe(true);
  });
  it('supports permanent IDs, categories, localization and empty intersections', async () => {
    const entry = getAllNews()[0];
    const response = await read(`?locale=zh&id=${entry.id}&tag=${entry.tag}`);
    const result = await response.json();
    expect(result.entries).toHaveLength(1);
    expect(result.entries[0]).toMatchObject(entry.zh);
    const missing = await read('?id=missing');
    expect(await missing.json()).toMatchObject({ entries: [] });
    for (const query of [
      '?tag=constructor',
      '?locale=zh&locale=en',
      '?id=',
      '?unofficialrun=123',
    ]) {
      const bad = await read(query);
      expect(bad.status).toBe(400);
    }
  });
});
