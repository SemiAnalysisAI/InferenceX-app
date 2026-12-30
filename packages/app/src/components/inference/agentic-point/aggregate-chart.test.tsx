// @test-environment jsdom
import { afterAll, beforeAll, expect, it } from 'bun:test';

import { $$, dispatch, eventually, focus, get, hover, press, render } from '@/test/dom';
import { stubGlobal, unstubAllGlobals } from '@/test/helpers';

import { AggregateChart } from './aggregate-chart';
import { AggregatesGrid } from './aggregates-grid';
import type { BenchmarkSibling } from '@/hooks/api/use-benchmark-siblings';
import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';

beforeAll(() => {
  stubGlobal(
    'OffscreenCanvas',
    class {
      getContext() {
        return { font: '', measureText: (text: string) => ({ width: text.length * 6 }) };
      }
    },
  );
});
afterAll(() => unstubAllGlobals());

it.each([
  ['/infx/inference', 'phase boundaries', 'missing seconds', 'measured zero'],
  ['/zh/infx/inference', '阶段边界', '末尾缺失的数据', '实测值为零'],
])(
  'explains chart windows, clipped tails and gaps on hover and tap in %s',
  async (path, sample, partial, gap) => {
    render(
      <PathnameContext.Provider value={path}>
        <AggregateChart
          unit="%"
          unavailable="Unavailable"
          points={[
            { label: 'A', values: { mean: 0 }, chartSample: true, missingEndSeconds: 2 },
            { label: 'B', values: {} },
          ]}
        />
      </PathnameContext.Provider>,
    );
    for (const [key, copy] of [
      ['sample', sample],
      ['partial', partial],
      ['gap', gap],
    ] as const) {
      const trigger = get(`[data-testid="option-help-aggregate-${key}"]`);
      if (key === 'sample') hover(trigger);
      else {
        dispatch(trigger, new PointerEvent('pointerover', { bubbles: true, pointerType: 'touch' }));
        expect(trigger.getAttribute('aria-expanded')).toBe('false');
        dispatch(trigger, new MouseEvent('click', { bubbles: true }));
      }
      await eventually(() =>
        expect(get(`[data-testid="option-help-content-aggregate-${key}"]`).textContent).toContain(
          copy,
        ),
      );
      press('Escape');
      await eventually(() => expect(trigger.getAttribute('aria-expanded')).toBe('false'));
    }
  },
);

it('announces each configuration, including gaps in the percentile data', () => {
  render(
    <AggregateChart
      unit="ms"
      points={[
        { label: 'Batch 1', values: { p50: 12 }, chartSample: true },
        { label: 'Batch 2', values: {} },
        { label: 'Batch 4', values: { p99: 30 } },
      ]}
    />,
  );
  const slider = get('[role="slider"]');
  expect(slider.getAttribute('aria-label')).toBe('Percentiles by configuration (ms)');
  focus(slider);
  expect(slider.getAttribute('aria-valuetext')).toContain('P50: 12');
  expect(slider.getAttribute('aria-valuetext')).toContain('Chart samples within profiling window');
  expect(document.body.textContent).toContain('Ambiguous boundary samples are excluded');
  press('ArrowRight', slider);
  expect(slider.getAttribute('aria-valuetext')).toContain('Batch 2');
  expect(slider.getAttribute('aria-valuetext')).toContain('Unavailable');
  expect(get('[role="tooltip"]').textContent).toContain('Unavailable');
  press('ArrowRight', slider);
  expect(slider.getAttribute('aria-valuetext')).toContain('P99: 30');
  expect(slider.getAttribute('aria-valuetext')).not.toContain('Chart samples');
});

const DISAGGREGATED = [
  'TP16/DCP16 · c=1',
  '1xTEP8/DCP8+2xTP16/DCP16 · c=16 · off=ON',
  '1xTEP8/DCP8+1xTP16/DCP16 · c=48 · off=ON',
  '1xTEP8/DCP8+2xTP16/DCP16 · c=48 · off=ON',
  '2xDEP8+1xDEP32/DCP4 · c=512 · off=ON',
  '2xDEP8+1xDEP32/DCP4 · c=768 · off=ON',
  '2xDEP16+1xDEP32/DCP4 · c=1536 · off=ON',
  '2xDEP16+1xDEP32/DCP4 · c=2176 · off=ON',
];
const MANY = Array.from({ length: 24 }, (_, i) => `TP8 · c=${i + 1}`);

it.each([
  ['long labels in a desktop column', 672, DISAGGREGATED],
  ['long labels on a phone', 358, DISAGGREGATED],
  ['many labels on a phone', 358, MANY],
])('draws %s whole and apart from each other', (_, width, labels) => {
  render(
    <AggregateChart
      unit="tokens"
      width={width}
      height={260}
      points={labels.map((label) => ({ label, values: { p50: 1000 } }))}
    />,
  );
  const height = Number(get('svg').getAttribute('viewBox')!.split(' ').at(-1));
  const drawn = $$('svg text[transform]').map((text) => {
    const { degrees, x, y } = /rotate\(-(?<degrees>[\d.]+) (?<x>[\d.]+) (?<y>[\d.]+)\)/u.exec(
      text.getAttribute('transform')!,
    )!.groups!;
    const slant = (Number(degrees) * Math.PI) / 180;
    const length = text.textContent.length * 6;
    return {
      x: Number(x),
      slant,
      start: Number(x) - length * Math.cos(slant),
      end: Number(y) + length * Math.sin(slant),
    };
  });
  expect(drawn).toHaveLength(labels.length);
  for (const [i, label] of drawn.entries()) {
    expect(label.start).toBeGreaterThanOrEqual(0);
    expect(label.end).toBeLessThanOrEqual(height);
    if (i > 0)
      expect((label.x - drawn[i - 1]!.x) * Math.sin(label.slant)).toBeGreaterThanOrEqual(10);
  }
  const plot = get('[role="slider"]');
  expect(Number(plot.getAttribute('width'))).toBeGreaterThan(width / 2);
  expect(Number(plot.getAttribute('height'))).toBe(154);
});

it('gives the mean and every percentile a color of its own', () => {
  render(<AggregateChart unit="ms" points={[{ label: 'A', values: { mean: 2, p95: 3 } }]} />);
  const swatches = $$('span').filter((span) => span.style.backgroundColor);
  expect(swatches).toHaveLength(6);
  expect(new Set(swatches.map((span) => span.style.backgroundColor)).size).toBe(6);
});

it('marks only chart-sampled metrics within a configuration', () => {
  const values = { n: 1, mean: 0.6, p50: 0.6, p75: 0.6, p90: 0.6, p95: 0.6, p99: 0.6 };
  render(
    <PathnameContext.Provider value="/zh/infx/inference">
      <AggregatesGrid
        siblings={[{ id: 3, conc: 8, decode_tp: 1, decode_ep: 1 } as BenchmarkSibling]}
        aggregates={{
          3: {
            id: 3,
            isl: null,
            osl: null,
            kvCacheUtil: values,
            prefixCacheHitRate: values,
            serverChartWindow: {
              startNs: 1,
              endNs: 2,
              kvCacheUtil: true,
              missingEndSeconds: 23.378,
            },
          },
        }}
        isLoading={false}
      />
    </PathnameContext.Provider>,
  );
  const sliders = document.querySelectorAll('[role="slider"]');
  expect(sliders).toHaveLength(2);
  expect(sliders[0]?.getAttribute('aria-valuetext')).toContain('profiling 阶段内的图表样本');
  expect(sliders[0]?.getAttribute('aria-valuetext')).toContain('末尾缺少 23.378 秒');
  expect(sliders[1]?.getAttribute('aria-valuetext')).not.toContain('23.378');
  expect(sliders[1]?.getAttribute('aria-valuetext')).not.toContain('profiling');
});

it.each([
  [
    '/infx/inference',
    'No valid request samples',
    'No valid KV utilization samples',
    'No verified cache intervals',
  ],
  [
    '/zh/infx/inference',
    '没有有效的请求样本',
    '没有有效的 KV cache 利用率样本',
    '没有经过核实的 cache 命中率采样区间',
  ],
])(
  'explains unsupported aggregates but plots a measured zero in %s',
  async (path, request, kv, prefix) => {
    const values = { n: 1, mean: 0, p50: 0, p75: 0, p90: 0, p95: 0, p99: 0 };
    render(
      <PathnameContext.Provider value={path}>
        <AggregatesGrid
          siblings={[{ id: 3, conc: 8, decode_tp: 1, decode_ep: 1 } as BenchmarkSibling]}
          aggregates={{
            3: {
              id: 3,
              isl: values,
              osl: null,
              kvCacheUtil: { ...values, n: 0 },
              prefixCacheHitRate: values,
            },
          }}
          blockedPrefixId={3}
          isLoading={false}
        />
      </PathnameContext.Provider>,
    );
    for (const reason of [request, kv, prefix]) expect(document.body.textContent).toContain(reason);
    expect(document.querySelectorAll('[role="slider"]')).toHaveLength(1);
    expect(get('[role="slider"]').getAttribute('aria-valuetext')).toContain('P50: 0');
    const titles = document.querySelectorAll('section h2');
    const snippets = path.startsWith('/zh/')
      ? ['输入 token 数', '实际生成的 token 数', '容量占比', '权重相同']
      : ['input length', 'tokens it generated', 'capacity in use', 'Each interval counts equally'];
    expect(titles).toHaveLength(snippets.length);
    for (const [i, title] of titles.entries()) {
      const trigger = title.closest('section')!.querySelector('[data-slot="info-help"]')!;
      hover(trigger);
      await eventually(() => expect(get('[role="dialog"]').textContent).toContain(snippets[i]!));
      press('Escape');
      await eventually(() => expect(trigger.getAttribute('aria-expanded')).toBe('false'));
    }
  },
);
