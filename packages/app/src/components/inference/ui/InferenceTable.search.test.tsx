// @test-environment jsdom
import { expect, it } from 'bun:test';

import { chartDefinitions } from '@/components/inference/metric-registry';
import type { ChartDefinition, InferenceData } from '@/components/inference/types';
import { $$, get, render, type } from '@/test/dom';

import InferenceTable from './InferenceTable';

const point = (hwKey: string, y: number) =>
  ({
    hwKey,
    precision: 'fp4',
    tp: 8,
    conc: 64,
    x: 40,
    tpPerGpu: { y, roof: false },
    tput_per_gpu: y,
  }) as unknown as InferenceData;

const data = [
  point('gb300_dynamo-vllm', 1354956.4),
  point('gb300_dynamo-sglang', 900),
  point('b200_vllm', 800),
  point('mi355x_vllm', 700),
];
const e2e = (chartDefinitions as ChartDefinition[]).find(({ chartType }) => chartType === 'e2e')!;

it.each([
  ['gb300 vllm', ['GB300 NVL72 (Dynamo vLLM)']],
  ['sglang fp4', ['GB300 NVL72 (Dynamo SGLang)']],
  ['amd', ['MI355X (vLLM)']],
  ['1,354,956', ['GB300 NVL72 (Dynamo vLLM)']],
  ['mi355x sglang', []],
])('finds the rows for "%s"', (query, chips) => {
  render(<InferenceTable data={data} chartDefinition={e2e} selectedYAxisMetric="y_tpPerGpu" />);
  type(get('input[aria-label="Search table"]'), query);
  expect($$('tbody td:first-child:not([colspan])').map((cell) => cell.textContent)).toEqual(chips);
});
