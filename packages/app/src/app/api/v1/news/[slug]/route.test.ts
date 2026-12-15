import { describe, expect, it } from 'bun:test';
import { SITE_URL } from '@semianalysisai/inferencex-constants';
import { getAllNews, NEWS_TAGS, newsEntryHref } from '@/lib/news/news';
import { validateParams } from '@/lib/views-api/params';
import { VIEW_QUERY_PARAMS } from '@/lib/views-api/registry';
import { GET } from './route';

const read = (slug: string, query = '') =>
  GET(new Request(`https://example.org/api/v1/news/${slug}${query}`), {
    params: Promise.resolve({ slug }),
  });

describe('public news detail', () => {
  it('preserves both languages, destinations and saved selections for every published ID', async () => {
    for (const item of getAllNews()) {
      const response = await read(item.id);
      expect(response.status).toBe(200);
      expect(response.headers.get('cache-control')).toBe('public, max-age=0, s-maxage=300');
      const { params, entry } = await response.json();
      expect(params).toEqual({ slug: item.id, locale: 'en' });
      expect(entry.id).toBe(item.id);
      expect(entry.en).toEqual(item.en);
      expect(entry.zh).toEqual(item.zh);
      expect(entry.social).toEqual(item.social ?? null);
      expect(entry.detailUrls).toEqual({
        en: `${SITE_URL}/news/${item.id}`,
        zh: `${SITE_URL}/zh/news/${item.id}`,
      });
      expect(entry.href).toBe(newsEntryHref(item) ?? null);
      expect(entry.compare).toEqual(item.compare ?? null);
      expect(entry.snapshot).toEqual(item.snapshot ?? null);
      const saved = item.compare ?? item.snapshot;
      if (!saved) {
        expect(entry.savedChartApiUrl).toBeNull();
        continue;
      }
      const chart = new URL(entry.savedChartApiUrl);
      expect(chart.origin + chart.pathname).toBe(`${SITE_URL}/api/v1/views/inference`);
      const query = chart.searchParams;
      validateParams(query, VIEW_QUERY_PARAMS.inference);
      expect(query.get('model')).toBe(saved.model);
      expect(query.get('scenario')).toBe(saved.sequence ?? 'agentic-traces');
      expect(query.get('precisions')).toBe(saved.precision);
      expect(query.get('engine')).toBe(saved.engine ?? null);
      expect(query.get('metric')).toBe(saved.metric ?? null);
      expect(query.get('spec')).toBe(saved.spec ?? null);
      expect(query.get('xmode')).toBe(saved.xmode ?? 'interactivity');
      if (item.compare) {
        const { before, after, gpus, runs } = item.compare;
        expect(query.get('date')).toBe(after);
        expect(query.get('gpus')).toBe(gpus.join(','));
        expect(query.get('dates')).toBe(
          runs ? `${before}~r${runs.before},${after}~r${runs.after}` : `${before},${after}`,
        );
      } else if (item.snapshot) {
        const { date, system, pinned } = item.snapshot;
        expect(query.get('date')).toBe(date);
        expect(query.get('gpus')).toBe(pinned ? [system, ...pinned].join(',') : null);
        expect(query.has('dates')).toBe(false);
      }
    }
  });

  it('returns both post links and both excerpts regardless of locale', async () => {
    for (const locale of ['en', 'zh']) {
      const response = await read('2026-12-14-agentx-jalapeno-muse-spark', `?locale=${locale}`);
      const { entry } = await response.json();
      expect(entry.social).toEqual({
        x: 'https://x.com/SemiAnalysis_/status/2132922319513239687',
        linkedin: 'https://www.linkedin.com/feed/update/urn:li:activity:7538688097178517505',
        excerpt: { en: expect.stringContaining('Jalapeño'), zh: expect.stringContaining('芯片') },
      });
    }
  });

  it('localizes site destinations, but keeps external publications unchanged', async () => {
    const local = await read('2026-10-12-agentx-quickstart', '?locale=zh');
    const { entry } = await local.json();
    expect(entry.tagLabel).toBe(NEWS_TAGS.feature.zh);
    expect(entry.href).toBe('/infx/agentx/quickstart');
    expect(entry.url).toBe(`${SITE_URL}/zh/infx/agentx/quickstart`);
    const external = await read('2026-10-03-rocm-vllm-gating', '?locale=zh');
    const body = await external.json();
    expect(body.entry.url).toBe('https://x.com/SemiAnalysis_/status/2106414027064693164');
  });

  it('returns 404 for missing IDs and rejects invalid, repeated or list-only selectors', async () => {
    const missing = await read('missing');
    expect(missing.status).toBe(404);
    expect(await missing.json()).toEqual({ error: 'Not found' });
    for (const query of ['?locale=de', '?locale=', '?locale=en&locale=zh', '?tag=results']) {
      const response = await read('2026-10-12-agentx-quickstart', query);
      expect(response.status).toBe(400);
    }
  });
});
