import { existsSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'bun:test';

import { HW_REGISTRY, MODEL_REGISTRY } from '@semianalysisai/inferencex-constants';

import { getAllNews, type NewsEntry, newsComparisonHref, newsSnapshotHref } from './news';

const CONTENT = path.join(import.meta.dirname, '../../../content');
const PUBLIC = path.join(import.meta.dirname, '../../../public');
const MODEL_SLUGS = new Set(Object.values(MODEL_REGISTRY).map((model) => model.slug));

/** Engine of a dashboard hardware key: `vr200_dynamo-trt` and `vr200_trt` both run TensorRT-LLM. */
function engineOf(key: string): string {
  return key
    .slice(key.indexOf('_') + 1)
    .replace(/^(?:dynamo|llmd)-/u, '')
    .replace(/_mtp$/u, '');
}

const fakeEntry = (id: string, date: string, publishedAt = `${date}T00:00:00Z`) =>
  ({ id, date, publishedAt }) as NewsEntry;

describe('news entries', () => {
  const entries = getAllNews();

  it('opens the Muse Spark efficiency comparison at P90 end-to-end latency', () => {
    const snapshot = entries.find(
      (entry) => entry.id === '2026-12-14-agentx-jalapeno-muse-spark',
    )?.snapshot;
    if (!snapshot) throw new Error('Missing OpenAI Jalapeño snapshot');
    const query = new URL(newsSnapshotHref(snapshot), 'https://example.org').searchParams;
    expect(query.get('i_gpus')).toBe('jalapeno_teacup,vr200_dynamo-trt');
    expect(query.get('i_xmode')).toBe('e2e');
    expect(query.get('i_metric')).toBe('y_tpPerMw');
    expect(query.get('i_focus')).toBe('jalapeno_teacup');
  });

  it('draws MI355X in neon with rulers against B300 and GB300 NVL72 per TCO', () => {
    const snapshot = entries.find(
      (entry) => entry.id === '2026-12-21-dsv41-flash-mi355x-vllm-dynamic-eplb',
    )?.snapshot;
    if (!snapshot) throw new Error('Missing MI355X vLLM snapshot');
    const query = new URL(newsSnapshotHref(snapshot), 'https://example.org').searchParams;
    expect(query.get('i_gpus')).toBe('mi355x_vllm,b300_vllm,gb300_dynamo-vllm');
    expect(query.get('i_metric')).toBe('y_tokensPerDollarH');
    expect(query.get('i_neon')).toBe('1');
    expect(query.get('i_neon_keys')).toBe('mi355x_vllm');
    expect(query.get('i_rulers')).toBe(
      '150|roofline-mi355x_vllm_fp4|roofline-b300_vllm_fp4;150|roofline-gb300_dynamo-vllm_fp4|roofline-mi355x_vllm_fp4',
    );
  });

  it('pins the two B200 runs without changing the dashboard date or unpinned links', () => {
    const view = entries.find(
      (entry) => entry.id === '2026-12-14-qwen38-flash-next-b200-sglang',
    )?.compare;
    if (!view) throw new Error('Missing B200 comparison');
    const query = (runs: typeof view.runs) =>
      new URL(newsComparisonHref({ ...view, runs }), 'https://example.org').searchParams;
    const pinned = query(view.runs);
    expect(pinned.get('g_rundate')).toBe('2026-12-14');
    expect(pinned.get('i_dates')).toBe('2026-11-29~r46227481371,2026-12-14~r48390981473');
    expect(pinned.get('i_focus_date')).toBe('2026-12-14~r48390981473');
    expect(query(undefined).get('i_dates')).toBe('2026-11-29,2026-12-14');
    expect(query(undefined).get('i_focus_date')).toBe('2026-12-14');
  });

  it('use unique ids', () => {
    expect(new Set(entries.map((entry) => entry.id)).size).toBe(entries.length);
  });

  it('use date-prefixed kebab-case ids', () => {
    const malformed = entries.filter(
      (entry) => !/^\d{4}-\d{2}-\d{2}-[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(entry.id),
    );
    expect(malformed.map((entry) => entry.id)).toEqual([]);
  });

  it('draws every pinned setup on the TPU7x DeepSeek dashboard links', () => {
    for (const id of [
      '2026-12-18-tpu7x-vllm-deepseek-v41-flash',
      '2026-12-18-tpu7x-sglang-deepseek-v41-flash',
    ]) {
      const snapshot = entries.find((e) => e.id === id)?.snapshot;
      if (!snapshot) throw new Error(id);
      const query = new URLSearchParams(newsSnapshotHref(snapshot).split('?')[1]);
      expect(query.get('i_best')).toBe('0');
      expect(query.get('i_gpus')?.split(',')).toHaveLength(3);
    }
  });

  it('give every entry a UTC publishedAt on its date', () => {
    for (const entry of entries) {
      expect(entry.publishedAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);
      const time = new Date(entry.publishedAt);
      const eastern = time.toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
      expect([entry.publishedAt.slice(0, 10), eastern]).toContain(entry.date);
    }
  });

  it('sort by date, then newest publishedAt, then id', () => {
    const sorted = getAllNews([
      fakeEntry('2026-12-17-b', '2026-12-17'),
      fakeEntry('2026-12-18-b', '2026-12-18'),
      fakeEntry('2026-12-18-early', '2026-12-18', '2026-12-18T09:00:00Z'),
      fakeEntry('2026-12-18-a', '2026-12-18'),
      fakeEntry('2026-12-18-late', '2026-12-18', '2026-12-18T21:00:00Z'),
      fakeEntry('2026-12-17-a', '2026-12-17'),
    ]);
    expect(sorted.map((e) => e.id)).toEqual([
      '2026-12-18-late',
      '2026-12-18-early',
      '2026-12-18-a',
      '2026-12-18-b',
      '2026-12-17-a',
      '2026-12-17-b',
    ]);
  });

  it('link to models, articles and hardware pages that exist', () => {
    const broken = entries.flatMap((entry) => {
      const href = entry.href ?? '';
      const model = /^\/infx\/inference\/(?<slug>[^/?#]+)/u.exec(href)?.groups?.slug;
      if (model) return MODEL_SLUGS.has(model) ? [] : [href];
      const page = /^\/(?<dir>blog|hardware)\/(?<slug>[^/?#]+)/u.exec(href)?.groups;
      if (page) return existsSync(path.join(CONTENT, page.dir, `${page.slug}.mdx`)) ? [] : [href];
      return [];
    });
    expect(broken).toEqual([]);
  });

  it('show logos that exist', () => {
    const missing = entries.filter((entry) => !existsSync(path.join(PUBLIC, entry.logo)));
    expect(missing.map((entry) => entry.logo)).toEqual([]);
  });

  it('compare an earlier snapshot with one published by the entry date', () => {
    const misordered = entries.filter(
      ({ compare, date }) => compare && !(compare.before < compare.after && compare.after <= date),
    );
    expect(misordered.map((entry) => entry.id)).toEqual([]);
  });

  it('open their dashboard snapshot on the entry date', () => {
    const misdated = entries.filter(({ snapshot, date }) => snapshot && snapshot.date !== date);
    expect(misdated.map((entry) => entry.id)).toEqual([]);
  });

  it('show only hardware the dashboard knows in comparisons and snapshots', () => {
    const unknown = entries.flatMap((entry) =>
      [
        ...(entry.compare?.gpus ?? []),
        ...(entry.snapshot ? [entry.snapshot.system, ...(entry.snapshot.pinned ?? [])] : []),
        ...(entry.accelerator ? [`${entry.accelerator}_`] : []),
      ].filter((key) => !Object.hasOwn(HW_REGISTRY, key.split('_')[0])),
    );
    expect(unknown).toEqual([]);
  });

  it('never draw two engines on one chip', () => {
    const mixed = entries.filter((entry) => {
      const keys =
        entry.compare?.gpus ??
        (entry.snapshot?.pinned && [entry.snapshot.system, ...entry.snapshot.pinned]) ??
        [];
      const engines = new Map<string, string>();
      return keys.some((key) => {
        const chip = key.slice(0, key.indexOf('_'));
        const engine = engines.get(chip);
        engines.set(chip, engineOf(key));
        return engine !== undefined && engine !== engineOf(key);
      });
    });
    expect(mixed.map((entry) => entry.id)).toEqual([]);
  });

  it('draw the speculative decoding line a fixed-length announcement is about', () => {
    const missing = entries.filter(
      ({ compare, en }) =>
        compare?.sequence &&
        /\bMTP\b|\bEAGLE/u.test(`${en.title} ${en.summary}`) &&
        !compare.gpus.some((key) => key.endsWith('_mtp')),
    );
    expect(missing.map((entry) => entry.id)).toEqual([]);
  });

  it('open every optimization on its before and after curves', () => {
    const missing = entries.filter((entry) => entry.tag === 'optimization' && !entry.compare);
    expect(missing.map((entry) => entry.id)).toEqual([]);
  });
});
