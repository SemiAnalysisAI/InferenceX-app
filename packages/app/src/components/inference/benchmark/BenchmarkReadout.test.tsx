// @test-environment jsdom
import { expect, it } from 'bun:test';
import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';

import { Model } from '@/lib/catalog/data-mappings';
import { $$, get, render } from '@/test/dom';
import { createMockInferenceData } from '@/test/mock-providers';
import { BenchmarkReadout } from './BenchmarkReadout';
import { comparisonLineWidth, comparisonReadout, isReadoutSeries } from './comparison-readout';
import type { BenchmarkSelection } from './benchmark-data';

const model = Model.DeepSeek_V4_1_Flash;
const run = 'https://github.com/org/repo/actions/runs/101';
const pair = { subject: 'b200', baseline: 'mi355x' };
const selector = '[data-testid="benchmark-readout"]';
const curve = (hwKey: string, value: number) =>
  [300, 500].map((x) =>
    createMockInferenceData({
      model,
      hwKey,
      framework: hwKey.split('_')[1],
      x,
      y: value + 400 - x,
    }),
  );
const officialRows = [...curve('b200_trt', 200), ...curve('mi355x_vllm', 300)];
const overlayRows = [...curve('b200_trt', 500), ...curve('mi355x_vllm', 400)].map((row) => ({
  ...row,
  run_url: run,
}));
const props = {
  model,
  rows: { officialRows, overlayRows },
  runIndexByUrl: { [run]: 0 },
  selection: { source: 'official', target: 400, pair },
  metric: 'y_tokensPerDollarH',
  memoryBasis: 'by-use' as const,
};

const resolveRows = (selection: BenchmarkSelection = props.selection) =>
  comparisonReadout(selection, props.rows, model, props.runIndexByUrl);

it('reads both accelerators in the chosen order at one speed and never mixes sources', () => {
  const official = resolveRows()!;
  const custom = resolveRows({ ...props.selection, source: run })!;
  const view = render(
    <BenchmarkReadout readout={official} metric={props.metric} memoryBasis={props.memoryBasis} />,
  );
  const values = () => $$('strong', get(selector)).map((node) => node.textContent);
  expect(values()).toEqual(['400', '200', '300']);
  expect(get(selector).textContent).toContain('B200 200');
  expect(get(selector).textContent).toContain('MI355X 300');
  expect(get(selector).textContent).toContain('Owned · By use');
  expect(get(selector).textContent).toContain('Est. tok/$');
  view.rerender(
    <BenchmarkReadout readout={custom} metric={props.metric} memoryBasis={props.memoryBasis} />,
  );
  expect(values()).toEqual(['400', '500', '400']);
  expect(get(selector).textContent).toContain('Unofficial 1');
});

it('names only the source, hardware, precision and date that supplied the reading', () => {
  const { results } = resolveRows({ ...props.selection, source: run })!;
  const [row] = overlayRows;
  expect(isReadoutSeries(results, row, true)).toBe(true);
  expect(isReadoutSeries(results, row, false)).toBe(false);
  expect(isReadoutSeries(results, { ...row, run_url: `${run}2` }, true)).toBe(false);
  expect(isReadoutSeries(results, { ...row, hwKey: 'b200_vllm' }, true)).toBe(false);
  expect(isReadoutSeries(results, { ...row, curve_date: '2023-02-07' }, true)).toBe(false);
  expect(isReadoutSeries(results, { ...row, precision: 'bf16' }, true)).toBe(false);
});

it('names the subject and baseline with their signed difference when the pair is reversed', () => {
  const settings = { metric: props.metric, memoryBasis: props.memoryBasis };
  const { container, rerender } = render(
    <BenchmarkReadout readout={resolveRows()!} {...settings} />,
  );
  const result = () => get('[aria-live="polite"]', get(selector, container)).textContent;
  expect(result()).toContain('B200 vs MI355X −33.3%');
  const reverse = { subject: pair.baseline, baseline: pair.subject };
  rerender(
    <BenchmarkReadout
      readout={resolveRows({ ...props.selection, pair: reverse })!}
      {...settings}
    />,
  );
  expect(result()).toContain('MI355X vs B200 +50.0%');
  rerender(
    <BenchmarkReadout readout={resolveRows({ ...props.selection, pair: null })!} {...settings} />,
  );
  expect(result()).not.toContain('%');
});

it('emphasizes only the chosen pair from its actual source, leaving ordinary charts alone', () => {
  const custom = resolveRows({ ...props.selection, source: run })!;
  const [first] = overlayRows;
  const baseline = comparisonLineWidth(undefined, first, true);
  expect(comparisonLineWidth(custom, first, true)).toBeGreaterThan(baseline);
  expect(comparisonLineWidth(custom, first, false)).toBeLessThan(baseline);
  expect(comparisonLineWidth(custom, { ...first, precision: 'fp8' }, true)).toBeLessThan(baseline);
  expect(comparisonLineWidth({ ...custom, pair: null }, first, true)).toBe(baseline);
  expect(comparisonLineWidth(undefined, first, false)).toBe(2.5);
});

it('announces estimated and exact readings separately when only the first accelerator ran at the requested speed', () => {
  const result = comparisonReadout(
    props.selection,
    { officialRows: [...officialRows, { ...officialRows[0], x: 400, y: 200 }], overlayRows: [] },
    model,
    {},
  )!;
  render(
    <BenchmarkReadout readout={result} metric={props.metric} memoryBasis={props.memoryBasis} />,
  );
  const score = get('[aria-live="polite"]', get(selector)).textContent;
  expect(score).toContain('tok/$');
  expect(score).toContain('B200 200 At target');
  expect(score).toContain('MI355X 300 Estimate');
  expect(score).not.toContain('Est. tok/$');
});

it('omits an unavailable pair, missing run and targets outside measurement coverage', () => {
  expect(
    comparisonReadout(
      props.selection,
      { officialRows: curve('b200_trt', 200), overlayRows },
      model,
      props.runIndexByUrl,
    ),
  ).toBeNull();
  expect(resolveRows({ ...props.selection, source: 'missing' })).toBeNull();
  expect(resolveRows({ ...props.selection, target: 501 })).toBeNull();
});

it('uses the ranking leader, localized units and no monetary assumptions for throughput', () => {
  render(
    <PathnameContext.Provider value="/zh/infx/inference/deepseek-v41-flash">
      <BenchmarkReadout
        readout={resolveRows({ ...props.selection, pair: null })!}
        chartRef={{ current: null }}
        metric="y_tpPerGpu"
        memoryBasis="provisioned"
      />
    </PathnameContext.Provider>,
  );
  expect(get(selector).textContent).toContain('#1 MI355X 300');
  expect(get(selector).textContent).toContain('估算 tok/s/chip');
  expect(get(selector).textContent).not.toContain('$');
  expect(get(selector).querySelector('button')?.ariaLabel).toContain('400 tok/s/user');
});
