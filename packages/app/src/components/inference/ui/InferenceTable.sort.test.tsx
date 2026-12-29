// @test-environment jsdom
import { expect, it } from 'bun:test';

import { chartDefinitions } from '@/components/inference/metric-registry';
import type { ChartDefinition, InferenceData } from '@/components/inference/types';
import { $$, click, render, setViewport } from '@/test/dom';

import InferenceTable from './InferenceTable';

const point = (conc: number, p90_ttft: number | undefined, p90_e2el: number) =>
  ({
    hwKey: 'b200_vllm',
    precision: 'fp4',
    tp: 8,
    conc,
    x: p90_e2el,
    tpPerGpu: { y: 100 + conc, roof: false },
    tput_per_gpu: 100 + conc,
    p90_ttft,
    p90_e2el,
  }) as unknown as InferenceData;

const data = [point(1, 1, 30), point(2, undefined, 5), point(3, 3, 10), point(4, 2, 20)];
const e2e = (chartDefinitions as ChartDefinition[]).find(({ chartType }) => chartType === 'e2e')!;
const table = (xLabel: string) => (
  <InferenceTable
    data={data}
    chartDefinition={{ ...e2e, x_label: xLabel }}
    selectedYAxisMetric="y_tpPerGpu"
  />
);
const headers = () => $$('thead tr:last-child th');
const names = () => headers().map((cell) => cell.textContent);
const header = (name: string) => headers().find((cell) => cell.textContent === name)!;
const column = (name: string) =>
  $$('tbody tr').map((row) => row.children[headers().indexOf(header(name))]?.textContent);
const sorted = () =>
  headers()
    .filter((cell) => cell.getAttribute('aria-sort') !== 'none')
    .map((cell) => `${cell.textContent} ${cell.getAttribute('aria-sort')}`);

it('starts with the plotted values on a phone and keeps the sort when it is turned', () => {
  const plotted = ['Token Throughput per Chip (tok/s/chip)', 'Interactivity (tok/s/user)'];
  render(table('Interactivity (tok/s/user)'));
  expect(names().slice(0, 3)).toEqual(['Chip', 'Precision', 'Parallelism']);
  click(header('Interactivity (tok/s/user)'));

  setViewport(390, 844);
  expect(names().slice(0, 5)).toEqual(['Chip', ...plotted, 'Precision', 'Parallelism']);
  expect(sorted()).toEqual(['Interactivity (tok/s/user) descending']);
  expect($$('tbody tr').map((row) => row.children[2].textContent)).toEqual([
    '30.0',
    '20.0',
    '10.0',
    '5.0',
  ]);
});

it('sorts rows without a value last in both directions', () => {
  render(table('Interactivity (tok/s/user)'));
  click(header('P90 TTFT (s)'));
  expect(column('P90 TTFT (s)')).toEqual(['3.000', '2.000', '1.000', '—']);
  click(header('P90 TTFT (s)'));
  expect(column('P90 TTFT (s)')).toEqual(['1.000', '2.000', '3.000', '—']);
});

it('keeps the sort on its column when the X axis takes another column away', () => {
  const { rerender } = render(table('Interactivity (tok/s/user)'));
  click(header('P90 E2E Latency (s)'));
  rerender(table('P90 Time to First Token (s)'));
  expect(sorted()).toEqual(['P90 E2E Latency (s) descending']);
  expect(column('P90 E2E Latency (s)')).toEqual(['30.000', '20.000', '10.000', '5.000']);
});

it('does not sort by another column when the X axis takes the sorted one away', () => {
  const { rerender } = render(table('Interactivity (tok/s/user)'));
  click(header('P90 TTFT (s)'));
  rerender(table('P90 Time to First Token (s)'));
  expect(sorted()).toEqual([]);
});
