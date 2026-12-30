// @test-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { expect, it, mock } from 'bun:test';

import type { EvaluationChartData } from '@/components/evaluation/types';
import * as UnofficialRunProvider from '@/providers/unofficial-run-provider';
import { $$, get, render, type } from '@/test/dom';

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

it.each([
  ['amd', ['MI355X MoRI SGLang']],
  ['gb200 vllm', ['GB200 NVL72 Dynamo vLLM']],
])('finds the rows for "%s"', (query, chips) => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <EvaluationTable data={data} />
    </QueryClientProvider>,
  );
  type(get('input[aria-label="Search table"]'), query);
  expect($$('tbody td:first-child').map((cell) => cell.textContent)).toEqual(chips);
});
