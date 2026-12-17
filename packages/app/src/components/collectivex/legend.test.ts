import { expect, it } from 'bun:test';

import {
  collectiveXBackendLabel,
  collectiveXRangeBands,
  collectiveXSeriesForRun,
  collectiveXSeriesLabel,
  workloadsWithVariants,
} from './data';
import { collectiveXLegend, compactLegend } from './legend';
import {
  collectiveXKnownSupport,
  COLLECTIVEX_KNOWN_LIBRARIES,
  COLLECTIVEX_KNOWN_SKUS,
  COLLECTIVEX_KNOWN_WORKLOADS,
} from './known-support';
import { makeMixedWorkloadDataset } from './test-fixture';
import type { CollectiveXSeries } from './types';

const [deepseek, kimi, candidate] = makeMixedWorkloadDataset().series;

it.each(['en', 'zh'] as const)(
  'keeps full series, candidate and band identities behind compact rows (%s)',
  (locale) => {
    const series = collectiveXSeriesForRun([candidate, kimi], '160');
    const legend = collectiveXLegend(series, locale, new Set());
    expect(legend.caption).toBe(
      `B200 · EP8 · ${locale === 'zh' ? '常规' : 'Normal'} · BF16 · Kimi K3.1 Pro · #1 = DeepEP V2 · #2 = DeepEP V2.6 †`,
    );
    expect(legend.items.map((i) => i.label)).toEqual(['DeepEP V2', 'DeepEP V2.6 †']);
    expect(legend.items[1].name).toBe(series[0].series_id);
    expect(legend.items[1].title).toContain('1×8');
    expect(legend.items[1].accessibleLabel).toBe(collectiveXSeriesLabel(candidate, locale));
    const bands = collectiveXRangeBands(series, 'pair_period', 'p50', 'latency', locale);
    const range = collectiveXLegend(series, locale, new Set(), bands);
    expect(range.items[0].label).toBe('B200');
    expect(range.items[0].title).toBe('B200 · EP8 · Kimi K3.1 Pro');
    expect(range.caption).not.toContain('DeepEP');
    expect(range.caption).toContain('BF16');
    expect(bands[0].points[0].members[0].label).toBe(
      `DeepEP V2.6 † · ${locale === 'zh' ? '常规' : 'Normal'}`,
    );
    expect(collectiveXLegend([], locale, new Set())).toEqual({ caption: '', items: [] });
    expect(collectiveXLegend([series[0]], locale, new Set()).items[0].label).toBe('DeepEP V2.6 †');
  },
);

it.each(['en', 'zh'] as const)(
  'keeps every supported configuration identifiable across mixed dimensions (%s)',
  (locale) => {
    const names = ['DeepEP V2', 'DeepEP V2.6', 'MoRI', 'UCCL-EP', 'NCCL EP', 'FlashInfer EP'];
    expect(COLLECTIVEX_KNOWN_LIBRARIES.map(collectiveXBackendLabel)).toEqual(names);
    for (const [id, name] of [
      ['nixl', 'NIXL'],
      ['mooncake', 'Mooncake'],
      ['__proto__', '__proto__'],
      ['constructor', 'constructor'],
      ['future', 'future'],
    ]) {
      expect(collectiveXBackendLabel(id)).toBe(name);
    }
    const rows: CollectiveXSeries[] = [];
    for (const workload of COLLECTIVEX_KNOWN_WORKLOADS) {
      const base = workload === kimi.workload ? kimi : deepseek;
      const support = collectiveXKnownSupport(workload)!;
      for (const mode of ['low-latency', 'normal'] as const) {
        for (const sku of COLLECTIVEX_KNOWN_SKUS) {
          for (const backend of COLLECTIVEX_KNOWN_LIBRARIES) {
            for (const ep of [8, 16] as const) {
              if (support[mode][sku][backend][`ep${ep}` as const].status !== 'works') continue;
              for (const precision of ['bf16', 'fp8'] as const) {
                rows.push({
                  ...base,
                  series_id: String(rows.length),
                  backend,
                  mode,
                  precision,
                  system: { ...base.system, sku, ep_size: ep },
                  maturity: 'candidate',
                });
              }
            }
          }
        }
      }
    }
    const series = collectiveXSeriesForRun(rows, '1');
    const legend = collectiveXLegend(series, locale, new Set());
    expect(legend.items.length).toBeGreaterThan(300);
    expect(new Set(legend.items.map((i) => i.label)).size).toBe(rows.length);
    expect(legend.caption).toContain('DSV4 = DeepSeek V4 Pro');
    expect(legend.caption).toContain('K3.1 = Kimi K3.1 Pro');
    for (const item of legend.items) {
      expect(item.oneLine.dense).toBe(true);
      expect(item.label).toContain('†');
      expect(item.label).not.toContain('#');
      expect(item.accessibleLabel).toContain(locale === 'zh' ? '解码' : 'Decode');
    }
  },
);

it('keeps individual shape fields distinct and never guesses a band mode from its first member', () => {
  const series = collectiveXSeriesForRun(
    [
      kimi,
      { ...kimi, series_id: 'other', topk: null },
      { ...kimi, mode: 'low-latency', series_id: 'low' },
    ],
    '7',
  );
  const variants = workloadsWithVariants(series);
  const legend = collectiveXLegend(series, 'en', variants);
  expect(legend.caption).toContain('DeepEP V2');
  expect(legend.caption).toContain('Token width 3584');
  expect(legend.items.map((i) => i.label)).toEqual([
    'Normal · top-16',
    'Normal · top-k —',
    'Low-latency · top-16',
  ]);
  const bands = collectiveXRangeBands(series, 'dispatch', 'p50', 'latency');
  const aggregate = collectiveXLegend(series, 'en', variants, bands);
  expect(aggregate.caption).not.toContain('Normal');
  expect(aggregate.items.map((i) => i.label).toSorted()).toEqual(['top-16', 'top-k —']);
});

it('qualifies collisions without rewriting raw pools and numbers otherwise identical rows', () => {
  const series = collectiveXSeriesForRun(
    ['b200-a', 'b200-b', 'b200-a'].map((sku, i) => ({
      ...kimi,
      series_id: String(i),
      system: { ...kimi.system, sku },
    })),
    '1',
  );
  const legend = collectiveXLegend(series, 'zh', new Set());
  expect(legend.items[0].accessibleLabel).toEndWith(' #1');
  expect(legend.items[2].accessibleLabel).toEndWith(' #3');
  expect(legend.items[0].title).not.toBe(legend.items[2].title);
  expect(legend.items.map((i) => i.label)).toEqual([
    'B200（b200-a） #1',
    'B200（b200-b）',
    'B200（b200-a） #3',
  ]);
  expect(
    collectiveXRangeBands(series, 'dispatch', 'p50', 'latency', 'zh')[0].points[0].members[0].label,
  ).toContain('B200（b200-a） · DeepEP V2 · 常规');
});

it.each(['en', 'zh'] as const)(
  'keys shortened pool names in a mixed-model caption (%s)',
  (locale) => {
    const rows = [deepseek, kimi].flatMap((base) =>
      ['b200-nscale', 'b200-dgxc'].map((sku) => ({
        ...base,
        series_id: `${base.series_id}-${sku}`,
        system: { ...base.system, sku },
      })),
    );
    const legend = collectiveXLegend(collectiveXSeriesForRun(rows, '160'), locale, new Set());
    expect(legend.caption).toContain(
      locale === 'zh' ? 'B200（2） = B200（b200-nscale）' : 'B200 (2) = B200 (b200-nscale)',
    );
    expect(new Set(legend.items.map((row) => row.label)).size).toBe(4);
    for (const row of legend.items) {
      expect(row.title).toMatch(/b200-(?:nscale|dgxc)/u);
      expect(row.label).toMatch(/b200-(?:nscale|dgxc)/u);
      expect(row.oneLine.fallback).toMatch(/B200[ （(]+[12]/u);
    }
  },
);

it('uses the same hardware order for Series and SKU bands independent of source order', () => {
  const series = collectiveXSeriesForRun(
    ['mi355x', 'gb300', 'b200-nscale', 'h200-dgxc'].map((sku, i) => ({
      ...kimi,
      series_id: String(i),
      system: { ...kimi.system, sku },
    })),
    '160',
  );
  const bands = collectiveXRangeBands(series, 'pair_period', 'p50', 'latency');
  const labels = collectiveXLegend(series, 'en', new Set()).items.map((row) => row.label);
  expect(
    collectiveXLegend(series, 'en', new Set(), bands.toReversed()).items.map((row) => row.label),
  ).toEqual(labels);
  expect(
    collectiveXLegend(series.toReversed(), 'en', new Set()).items.map((row) => row.label),
  ).toEqual(labels);
});

it('reserves normalized literal labels and suffixes across independently resized rows', () => {
  const values = ['replay', 'replay', 'replay #1', 'two words', 'two  words', 'V1', '#1'];
  const rows = values.map((routing, i) => ({
    id: String(i),
    dimensions: { routing },
    full: routing,
  }));
  const { items } = compactLegend(rows, 'routing', 'en');
  expect(items[2].label).toBe('replay #1');
  expect(new Set(items.map((i) => i.accessibleLabel)).size).toBe(values.length);
  const owners = new Map<string, string>();
  for (const item of items) {
    for (const text of [item.label, item.oneLine.fallback, item.oneLine.id]) {
      const visible = text.trim().replaceAll(/\s+/gu, ' ');
      expect(owners.get(visible) ?? item.name).toBe(item.name);
      owners.set(visible, item.name);
    }
  }
});

it('spells out Low-latency alongside hardware, backend and top-k', () => {
  const series = collectiveXSeriesForRun(
    [
      { ...deepseek, series_id: 'a', system: { ...deepseek.system, sku: 'h200' } },
      {
        ...deepseek,
        series_id: 'b',
        mode: 'low-latency',
        system: { ...deepseek.system, sku: 'h200' },
      },
      { ...deepseek, series_id: 'c', backend: 'nccl-ep', topk: 8 },
    ],
    '160',
  );
  const legend = collectiveXLegend(series, 'en', workloadsWithVariants(series));
  expect(legend.items.map((item) => item.label)).toContain('H200 DeepEP V2 Low-latency top-6');
  expect(legend.caption).not.toContain('LL');
});
