// @test-environment jsdom
import { expect, it, mock } from 'bun:test';

import { $$, render } from '@/test/dom';
import ChartLegendItem from '@/components/ui/chart-legend-item';
import { collectiveXRangeBands, collectiveXSeriesForRun, workloadsWithVariants } from './data';
import { collectiveXLegend } from './legend';
import { makeMixedWorkloadDataset } from './test-fixture';

// The 368px desktop sidebar has about 313px of usable text width. Make the
// actual row component measure a fixed slot, including its safety margin.
const room = 313;
const width = (value: string) =>
  [...value].reduce((sum, c) => sum + (/\p{Script=Han}/u.test(c) ? 12 : 7), 0);
mock.module('@/lib/d3-chart/dynamic-margins', () => ({
  measureTextWidth: width,
  useFontsVersion: () => 0,
}));
mock.module('@/lib/i18n/use-locale', () => ({ useLocale: () => 'en' }));

function desktopRows(legend: ReturnType<typeof collectiveXLegend>) {
  const original = Object.getOwnPropertyDescriptor(Element.prototype, 'clientWidth')!;
  Object.defineProperty(Element.prototype, 'clientWidth', {
    configurable: true,
    get: () => room + 1,
  });
  try {
    const mounted = render(
      <ul>
        {legend.items.map((item) => (
          <ChartLegendItem
            key={item.name}
            {...item}
            sidebarMode
            color="#000"
            isActive
            onClick={() => {}}
          />
        ))}
      </ul>,
    );
    const rows = $$('[data-export-label]', mounted.container).map((slot) => slot.textContent);
    mounted.unmount();
    expect(new Set(rows).size).toBe(rows.length);
    for (const text of rows) expect(width(text)).toBeLessThanOrEqual(room);
    return rows;
  } finally {
    Object.defineProperty(Element.prototype, 'clientWidth', original);
  }
}

it.each(['en', 'zh'] as const)(
  'keeps unidentified Series and Range variants traceable at desktop width (%s)',
  (locale) => {
    const series = collectiveXSeriesForRun(
      makeMixedWorkloadDataset()
        .series.slice(0, 3)
        .map((s) => ({ ...s, workload: null })),
      '160',
    );
    const variants = workloadsWithVariants(series);
    for (const bands of [
      undefined,
      collectiveXRangeBands(series, 'dispatch', 'p50', 'latency', locale, variants),
    ]) {
      const legend = collectiveXLegend(series, locale, variants, bands);
      const rows = desktopRows(legend);
      if (locale === 'en') expect(rows.some((text) => /R\d+/u.test(text))).toBe(true);
      for (const [i, text] of rows.entries()) {
        const variant = text.match(/R\d+/u)?.[0];
        if (variant) {
          const source = legend.items[i].accessibleLabel;
          const mapping = legend.caption.split(`${variant} = `)[1].split(/ · R\d+ = /u)[0];
          for (const part of ['384', '896', '3584', '7168', 'top-6', 'top-16']) {
            if (source.includes(part)) expect(mapping).toContain(part);
          }
        } else {
          expect(text).toBe(legend.items[i].label);
          expect(text).toMatch(/384|896/u);
        }
      }
    }
  },
);

it.each(['en', 'zh'] as const)(
  'maps both candidate pools and their routing and shape at desktop width (%s)',
  (locale) => {
    const [base, kimi] = makeMixedWorkloadDataset().series;
    const series = collectiveXSeriesForRun(
      [
        ...['b200-dgxc', 'b200-nscale'].map((sku) => ({
          ...kimi,
          system: { ...kimi.system, sku },
          backend: 'flashinfer-ep',
          maturity: 'candidate' as const,
        })),
        {
          ...base,
          workload: kimi.workload,
          system: { ...base.system, sku: 'h200' },
          hidden: null,
          topk: null,
          experts: null,
        },
      ],
      '160',
    );
    const legend = collectiveXLegend(series, locale, workloadsWithVariants(series));
    const rows = desktopRows(legend);
    for (const [i, pool] of ['b200-dgxc', 'b200-nscale'].entries()) {
      const key = locale === 'zh' ? `B200（${i + 1}）` : `B200 (${i + 1})`;
      const text = rows.find((row) => row.includes(key))!;
      expect(text).toContain('FlashInfer EP †');
      expect(legend.caption).toContain(
        `${key} = ${locale === 'zh' ? `B200（${pool}）` : `B200 (${pool})`}`,
      );
      const variant = text.match(/R\d+/u)?.[0];
      expect(legend.caption).toContain(`${variant} = SPEED-Bench`);
    }
    expect(legend.caption).toContain('top-k —');
  },
);
