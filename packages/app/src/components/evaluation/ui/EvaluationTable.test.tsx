// @test-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { expect, it, mock } from 'bun:test';

import type { EvaluationChartData } from '@/components/evaluation/types';
import * as UnofficialRunProvider from '@/providers/unofficial-run-provider';
import { $$, get, render, setViewport, type } from '@/test/dom';

const actualUnofficialRun = { ...UnofficialRunProvider };
mock.module('@/providers/unofficial-run-provider', () => ({
  ...actualUnofficialRun,
  useUnofficialRun: () => ({ runIndexByUrl: {} }),
}));

const { default: EvaluationTable } = await import('./EvaluationTable');

const row = (evalResultId: number, hwKey: string, hwLabel: string, engineLabel: string) =>
  ({
    evalResultId,
    hwKey,
    hwLabel,
    engineLabel,
    score: 0.98,
    precision: 'fp4',
    benchmark: 'gsm8k',
    date: '2026-10-29',
    conc: 256,
    tp: 8,
    ep: 8,
    disagg: false,
  }) as EvaluationChartData;

const data = [
  row(1, 'gb200_dynamo-vllm', 'GB200 NVL72', 'Dynamo vLLM'),
  row(2, 'mi355x_mori-sglang', 'MI355X', 'MoRI SGLang'),
  row(3, 'b200_vllm', 'B200', 'vLLM'),
];

const renderTable = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <EvaluationTable data={data} />
    </QueryClientProvider>,
  );

const firstHeaders = () =>
  $$('thead th')
    .slice(0, 3)
    .map((cell) => cell.textContent);

it('puts the score next to the chip on a phone', () => {
  renderTable();
  expect(firstHeaders()).toEqual(['Chip', 'Precision', 'Score']);
  setViewport(390, 844);
  expect(firstHeaders()).toEqual(['Chip', 'Score', 'Precision']);
  expect($$('tbody td:nth-child(2)').map((cell) => cell.textContent)).toEqual([
    '0.98',
    '0.98',
    '0.98',
  ]);
});

it.each([
  ['amd', ['MI355X MoRI SGLang']],
  ['gb200 vllm', ['GB200 NVL72 Dynamo vLLM']],
])('finds the rows for "%s"', (query, chips) => {
  renderTable();
  type(get('input[aria-label="Search table"]'), query);
  expect($$('tbody td:first-child').map((cell) => cell.textContent)).toEqual(chips);
});
