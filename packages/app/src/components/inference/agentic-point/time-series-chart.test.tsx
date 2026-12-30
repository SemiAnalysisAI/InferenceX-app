// @test-environment jsdom

import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'bun:test';

import { StackedAreaChart, TimeSeriesChart } from './time-series-chart';
import {
  KvCacheUtilizationCard,
  PrefixCacheHitRateCard,
  PromptTokenSourceCard,
  RequestActivityCard,
  ThroughputCard,
} from './server-metric-cards';
import { counterAvailability } from './counter-availability';
import type { PointMeta } from '@/hooks/api/use-trace-server-metrics';
import type { PhaseSlicedSeries, ServerSeriesLike } from './phase-slice';
import { requestChartData } from './request-charts';

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// Glyphs are as wide as the font size, so a 10px "60,000,000" is 100px.
class FakeOffscreenCanvas {
  getContext() {
    return {
      font: '',
      measureText(this: { font: string }, text: string) {
        const size = Number(/(?<size>\d+)px/u.exec(this.font)?.groups?.size ?? 10);
        return { width: text.length * size };
      },
    };
  }
}

const originalCanvas = globalThis.OffscreenCanvas;
beforeAll(() => {
  globalThis.OffscreenCanvas = FakeOffscreenCanvas as unknown as typeof OffscreenCanvas;
});
afterAll(() => {
  globalThis.OffscreenCanvas = originalCanvas;
});

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function yTickLabels(): SVGTextElement[] {
  return [...container.querySelectorAll<SVGTextElement>('text[text-anchor="end"]')].filter((text) =>
    /^[\d,.]+$/u.test(text.textContent ?? ''),
  );
}

function press(slider: Element, key: string) {
  act(() => {
    slider.dispatchEvent(new window.KeyboardEvent('keydown', { key, bubbles: true }));
  });
}

describe('time series keyboard navigation', () => {
  it('localizes the slider and retains the exact sample when 1 / 49 * 49 rounds down', () => {
    act(() =>
      root.render(
        <PathnameContext.Provider value="/zh/infx/inference">
          <TimeSeriesChart
            durationS={49}
            yFmt={String}
            series={[
              {
                name: '吞吐量',
                color: 'red',
                data: [
                  { t: 0, value: 0 },
                  { t: 1, value: 1 },
                ],
              },
            ]}
          />
        </PathnameContext.Provider>,
      ),
    );
    const slider = container.querySelector('[role="slider"]')!;
    expect(slider.getAttribute('aria-label')).toBe('吞吐量随时间的变化');
    press(slider, 'End');
    expect(slider.getAttribute('aria-valuetext')).toContain('吞吐量: 1');
  });

  it('visits the distinct visible sample times and interpolates the other lines', async () => {
    act(() =>
      root.render(
        <TimeSeriesChart
          durationS={20}
          yAxisLabel="Tokens"
          series={[
            {
              name: 'Input',
              color: 'red',
              data: [
                { t: 2, value: 10 },
                { t: 17, value: 40 },
                { t: 21, value: 50 },
              ],
            },
            {
              name: 'Output',
              color: 'blue',
              data: [
                { t: -1, value: 0 },
                { t: 3, value: 5 },
                { t: 17, value: 8 },
              ],
            },
            { name: 'Hidden', color: 'gray', hideFromHover: true, data: [{ t: 5, value: 7 }] },
          ]}
        />,
      ),
    );
    await act(async () => {
      await import('@/components/ui/chart-legend');
    });
    const slider = container.querySelector('[role="slider"]')!;
    expect(slider.getAttribute('aria-label')).toBe('Input, Output (Tokens) over time');
    expect(slider.getAttribute('aria-valuemax')).toBe('3');
    expect(slider.getAttribute('aria-valuetext')).toContain('2s');
    press(slider, 'ArrowRight');
    const value = slider.getAttribute('aria-valuetext');
    expect(value).toContain('3s');
    expect(value).toContain('Input: 12');
    expect(value).toContain('Output: 5');
    expect(value).not.toContain('Hidden');
    expect(container.querySelector('[role="tooltip"]')?.textContent).toContain('3s');
    press(slider, 'End');
    expect(slider.getAttribute('aria-valuetext')).toContain('17s');
    act(() =>
      container.querySelector<HTMLButtonElement>('button[aria-label="Hide Output"]')!.click(),
    );
    expect(slider.getAttribute('aria-valuemax')).toBe('2');
    expect(slider.getAttribute('aria-valuetext')).not.toContain('Output');
    expect(container.querySelector('path[stroke="blue"]')).toBeNull();
    act(() => container.querySelector<HTMLInputElement>('input[id$="-Output"]')!.click());
    expect(slider.getAttribute('aria-valuemax')).toBe('3');
    expect(container.querySelector('path[stroke="blue"]')).not.toBeNull();
  });

  it('steps through irregular stacked samples and announces cumulative shares by source', () => {
    act(() =>
      root.render(
        <StackedAreaChart
          durationS={30}
          sourceSeries={{
            local_compute: [
              { t: 1, value: 3 },
              { t: 6, value: Number.NaN },
              { t: 24, value: 2 },
            ],
            local_cache_hit: [
              { t: 4, value: 1 },
              { t: 24, value: 4 },
            ],
          }}
        />,
      ),
    );
    const slider = container.querySelector('[role="slider"]')!;
    expect(slider.getAttribute('aria-label')).toContain('reported token sources');
    expect(slider.getAttribute('aria-valuemax')).toBe('3');
    press(slider, 'ArrowRight');
    const value = slider.getAttribute('aria-valuetext');
    expect(value).toContain('4s');
    expect(value).toContain('Prefill: 75.00%');
    expect(value).toContain('HBM Cache Hit: 25.00%');
    press(slider, 'End');
    expect(slider.getAttribute('aria-valuetext')).toContain('Prefill: 50.00%');
  });

  it('keeps external KV transfers distinct from CPU offload in legends and tooltips', () => {
    act(() =>
      root.render(
        <StackedAreaChart
          durationS={1}
          sourceSeries={{
            external_kv_transfer: [{ t: 0, value: 3 }],
            'cache hit (CPU offload)': [{ t: 0, value: 1 }],
          }}
        />,
      ),
    );
    const text = container.querySelector('[role="slider"]')?.getAttribute('aria-valuetext');
    expect(text).toContain('External KV transfer: 75.00%');
    expect(text).toContain('CPU offload hit: 25.00%');
    expect(container.querySelectorAll('path[fill="#22c55e"]')).toHaveLength(1);
  });

  it('distinguishes no denominator, staggered reporting and measured zero on the shared grid', () => {
    act(() =>
      root.render(
        <StackedAreaChart
          durationS={30}
          sourceSeries={{
            local_compute: [
              { t: 0, value: 0 },
              { t: 2, value: 1 },
              { t: 2, value: 2 },
            ],
            local_cache_hit: [{ t: 2, value: 0 }],
            external_kv_transfer: [{ t: 28, value: 1 }],
            'cache hit (CPU offload)': [],
          }}
        />,
      ),
    );
    const slider = container.querySelector('[role="slider"]')!;
    const readout = () => slider.getAttribute('aria-valuetext');
    expect(readout()).toContain('Prefill: N/A');
    expect(readout()).not.toContain('%');
    press(slider, 'ArrowRight');
    expect(readout()).toContain('HBM Cache Hit: 0.00%');
    expect(readout()).toContain('External KV transfer: N/A');
    press(slider, 'End');
    expect(readout()).toContain('Prefill: 75.00%');
    expect(readout()).toContain('External KV transfer: 25.00%');
    expect(readout()).not.toContain('CPU');
  });

  // Profiling totals compressed to two ticks. The denominator includes
  // external reuse at prefill, but not a second copy at decode handoff.
  it.each([
    [449650, 3_778_365_760, 1_532_814_080, 216_614_001, 5_527_793_841, '68.35%', '27.73%'],
    [448878, 1_208_959_488, 2_983_705_472, 192_792_388, 4_385_457_348, '27.57%', '68.04%'],
    [448910, 1_271_610_880, 2_359_381_760, 164_402_725, 3_795_395_365, '33.50%', '62.16%'],
  ] as const)(
    'matches the prefill profiling shares for #%i',
    (_, local, external, compute, total, chip, transfer) => {
      expect(local + external + compute).toBe(total);
      act(() =>
        root.render(
          <StackedAreaChart
            durationS={2}
            sourceSeries={{
              local_compute: [{ t: 0, value: compute }],
              local_cache_hit: [{ t: 1, value: local }],
              external_kv_transfer: [{ t: 1, value: external }],
            }}
          />,
        ),
      );
      const slider = container.querySelector('[role="slider"]')!;
      press(slider, 'End');
      expect(slider.getAttribute('aria-valuetext')).toContain(`HBM Cache Hit: ${chip}`);
      expect(slider.getAttribute('aria-valuetext')).toContain(`External KV transfer: ${transfer}`);
    },
  );

  it('treats the legacy ATOM offload bucket as external, not proven CPU residence', () => {
    act(() =>
      root.render(
        <StackedAreaChart
          durationS={1}
          atom
          sourceSeries={{ 'cache hit (CPU offload)': [{ t: 0, value: 2 }] }}
        />,
      ),
    );
    expect(container.textContent).toContain('External KV');
    expect(container.textContent).not.toContain('CPU');
    expect(container.querySelector('path[fill="#22c55e"]')).toBeNull();
  });

  it('does not assign unclassified TRT hits to GPU or CPU memory', () => {
    act(() =>
      root.render(
        <StackedAreaChart
          durationS={1}
          combinedCache
          sourceSeries={{
            'cache hit': [{ t: 0, value: 3 }],
            'compute (miss)': [{ t: 0, value: 1 }],
          }}
        />,
      ),
    );
    const value = container.querySelector('[role="slider"]')?.getAttribute('aria-valuetext');
    expect(value).toContain('Combined cache hit: 75.00%');
    expect(container.textContent).not.toMatch(/HBM|CPU|GPU/);
  });

  it('does not call combined TRT reuse an HBM hit on the Chinese chart', () => {
    act(() =>
      root.render(
        <PathnameContext.Provider value="/zh/infx/inference">
          <StackedAreaChart
            durationS={1}
            combinedCache
            sourceSeries={{ 'cache hit (HBM)': [{ t: 0, value: 1 }] }}
          />
        </PathnameContext.Provider>,
      ),
    );
    expect(container.textContent).toContain('芯片 + CPU 综合命中');
    expect(container.textContent).not.toContain('HBM');
  });
});

const points = (value: number) => [{ t: 0, value }];

function cacheFixture(hitKey: string | null): PhaseSlicedSeries<ServerSeriesLike> {
  return {
    durationS: 1,
    series: {
      prefixCacheHitRate: hitKey ? points(0.75) : [],
      prefixCacheHitsTps: hitKey ? points(3) : [],
      prefillTps: points(4),
      promptTokensBySource: hitKey ? { [hitKey]: points(3), 'compute (miss)': points(1) } : {},
      decodeTps: [],
      queueDepth: [],
      kvCacheUsage: points(0.6),
      kvCacheUsageByEngine: [],
      hostKvCacheUsage: [],
    },
  };
}

function renderCacheCards(path: string, combinedCache: boolean, hitKey: string | null) {
  const props = { sliced: cacheFixture(hitKey), combinedCache, scopeLabel: 'Frontend' };
  act(() =>
    root.render(
      <PathnameContext.Provider value={path}>
        <PrefixCacheHitRateCard {...props} promptDenominator={false} />
        <PromptTokenSourceCard {...props} atom={false} />
      </PathnameContext.Provider>,
    ),
  );
}

it('keeps client completions without a queue selector for a metadata-only response', () => {
  const { phases } = requestChartData({
    startNs: 0,
    durationS: 1,
    phases: ['profiling'],
    columns: {
      cid: Float64Array.of(0),
      phase: Float64Array.of(0),
      startUs: Float64Array.of(0),
      endUs: Float64Array.of(1e6),
      ttftMs: Float64Array.of(Number.NaN),
      tpotMs: Float64Array.of(Number.NaN),
      isl: Float64Array.of(111),
      osl: Float64Array.of(27),
      cancelled: Float64Array.of(0),
    },
  });
  act(() =>
    root.render(
      <RequestActivityCard
        sliced={undefined}
        scopeLabel={null}
        requestCharts={phases.profiling}
        requestChartsLoading={false}
        onViewChange={() => {}}
      />,
    ),
  );
  expect(container.textContent).toContain('Cumulative Completed Requests · Client');
  expect(container.querySelector('[data-testid="request-activity-toggle"]')).toBeNull();
  expect(container.querySelector('[role="slider"]')).not.toBeNull();
});

describe('combined cache chart coverage', () => {
  it.each([
    ['/infx/inference', 'Full trace: omitted 6 of 1,893', 'No valid prefix cache samples remain'],
    [
      '/zh/infx/inference',
      '完整 trace 共 1,893 个样本，已排除其中 6 个',
      '没有有效的 prefix cache 命中率样本',
    ],
  ])(
    'reports invalid default ratios without affecting worker charts in %s',
    (path, partial, empty) => {
      const renderRate = (prefixMeta?: PointMeta) =>
        act(() =>
          root.render(
            <PathnameContext.Provider value={path}>
              <PrefixCacheHitRateCard
                sliced={cacheFixture('cache hit')}
                scopeLabel={prefixMeta ? 'Service' : 'Worker'}
                prefixMeta={prefixMeta}
                combinedCache
                promptDenominator={false}
              />
            </PathnameContext.Provider>,
          ),
        );
      const meta = {
        id: 439596,
        server_prefix_samples_total: 1893,
        server_prefix_samples_omitted: 6,
      } as PointMeta;
      renderRate(meta);
      expect(container.textContent).toContain(partial);
      expect(container.querySelector('[role="slider"]')).not.toBeNull();
      renderRate({
        ...meta,
        server_prefix_samples_total: 6,
        server_prefix_samples_reason: 'no_valid_samples',
      });
      expect(container.textContent).toContain(empty);
      expect(container.querySelector('[role="slider"]')).toBeNull();
      renderRate();
      expect(container.textContent).not.toContain(partial);
      expect(container.textContent).not.toContain(empty);
      expect(container.querySelector('[role="slider"]')).not.toBeNull();
    },
  );

  it('withholds rejected service counters and stale cache data while retaining KV gauges', () => {
    const availability = counterAvailability(
      { server_counter_status: 'mismatch' } as PointMeta,
      'en',
    );
    const props = { sliced: cacheFixture('cache hit'), scopeLabel: 'Service' };
    act(() =>
      root.render(
        <>
          <ThroughputCard
            {...props}
            unavailable={availability.throughput}
            selected={new Set(['input'])}
            onSelectedChange={() => {}}
          />
          <PrefixCacheHitRateCard
            {...props}
            combinedCache
            unavailable={availability.cache}
            promptDenominator
          />
          <PromptTokenSourceCard
            {...props}
            combinedCache
            unavailable={availability.cache}
            atom={false}
          />
          <KvCacheUtilizationCard sliced={props.sliced} scopeLabel={null} />
        </>,
      ),
    );
    const empty = container.querySelectorAll('[data-testid="agentic-chart-empty"]');
    expect(empty).toHaveLength(3);
    for (const state of empty) expect(state.textContent).toContain('disagree with the client');
    expect(container.textContent).not.toContain('paired hit and prompt counters');
    expect(container.querySelector('[data-testid="throughput-series-select"]')).toBeNull();
    expect(container.querySelectorAll('[role="slider"]')).toHaveLength(1);
    expect(container.querySelector('[role="slider"]')?.getAttribute('aria-valuetext')).toContain(
      '60%',
    );
  });

  it.each([
    ['/infx/inference', 'paired hit and prompt counters', 'Full profiling totals may differ'],
    ['/zh/infx/inference', '能配对的区间', '整个 profiling 阶段的汇总值'],
  ])('explains matched intervals on both charts in %s', (path, coverage, comparison) => {
    renderCacheCards(path, true, 'cache hit');
    const cards = container.querySelectorAll('section');
    expect(cards).toHaveLength(2);
    for (const card of cards) {
      expect(card.textContent).toContain(coverage);
      expect(card.textContent).toContain(comparison);
    }
  });

  it('does not claim paired counters for legacy or non-TRT sources', () => {
    renderCacheCards('/infx/inference', true, 'cache hit (HBM)');
    expect(container.textContent).not.toContain('paired hit and prompt counters');
    renderCacheCards('/infx/inference', false, 'cache hit');
    expect(container.textContent).not.toContain('paired hit and prompt counters');
  });

  it('clears withheld cache intervals even when frontend prompt throughput remains', () => {
    renderCacheCards('/infx/inference', true, 'cache hit');
    expect(container.querySelectorAll('[role="slider"]')).toHaveLength(2);
    renderCacheCards('/infx/inference', true, null);
    expect(container.querySelectorAll('[data-testid="agentic-chart-empty"]')).toHaveLength(2);
    expect(container.querySelector('[role="slider"]')).toBeNull();
    expect(container.textContent).not.toMatch(/paired hit and prompt counters|%/);
  });
});

describe('TimeSeriesChart Y axis', () => {
  it.each([
    ['without a title', undefined, 0],
    ['beside the rotated axis title', 'Tokens / sec', 16],
  ])('keeps eight-digit tick labels inside the chart %s', (_, yAxisLabel, titleRight) => {
    act(() =>
      root.render(
        <TimeSeriesChart
          series={[
            {
              name: 'Unique Input Tokens',
              color: '#000',
              data: [
                { t: 0, value: 0 },
                { t: 60, value: 58_000_000 },
              ],
            },
          ]}
          durationS={60}
          yAxisLabel={yAxisLabel}
        />,
      ),
    );
    const labels = yTickLabels();
    expect(labels.map((label) => label.textContent)).toContain('60,000,000');
    for (const label of labels) {
      const left = Number(label.getAttribute('x')) - (label.textContent ?? '').length * 10;
      expect(left).toBeGreaterThanOrEqual(titleRight);
    }
  });
});
