import { describe, expect, it } from 'bun:test';
import { getAllNews, newsEntryUrl, newsAnchorUrl } from '@/lib/news/news';
import { GET } from './route';

const read = (query = '') => GET(new Request(`https://example.org/api/v1/news${query}`));

describe('public news', () => {
  it('retains every RSS identity and target in publication order', async () => {
    const response = await read();
    expect(response.headers.get('Cache-Control')).toBe('public, max-age=0, s-maxage=300');
    const { entries } = await response.json();
    const all = getAllNews();
    expect(entries).toHaveLength(all.length);
    for (const [i, entry] of all.entries()) {
      expect(entries[i]).toMatchObject({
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
