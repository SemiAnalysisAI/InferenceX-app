import { existsSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'bun:test';

import { HW_REGISTRY, MODEL_REGISTRY } from '@semianalysisai/inferencex-constants';

import { getAllNews } from './news';

const CONTENT = path.join(import.meta.dirname, '../../../content');
const PUBLIC = path.join(import.meta.dirname, '../../../public');
const MODEL_SLUGS = new Set(Object.values(MODEL_REGISTRY).map((model) => model.slug));

describe('news entries', () => {
  const entries = getAllNews();

  it('use unique ids', () => {
    expect(new Set(entries.map((entry) => entry.id)).size).toBe(entries.length);
  });

  it('use date-prefixed kebab-case ids', () => {
    const malformed = entries.filter(
      (entry) => !/^\d{4}-\d{2}-\d{2}-[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(entry.id),
    );
    expect(malformed.map((entry) => entry.id)).toEqual([]);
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
      [...(entry.compare?.gpus ?? []), ...(entry.snapshot?.gpus ?? [])].filter(
        (key) => !Object.hasOwn(HW_REGISTRY, key.split('_')[0]),
      ),
    );
    expect(unknown).toEqual([]);
  });

  it('tag exactly the before-and-after entries as optimizations', () => {
    const mismatched = entries.filter(
      (entry) => (entry.compare !== undefined) !== (entry.tag === 'optimization'),
    );
    expect(mismatched.map((entry) => entry.id)).toEqual([]);
  });
});
