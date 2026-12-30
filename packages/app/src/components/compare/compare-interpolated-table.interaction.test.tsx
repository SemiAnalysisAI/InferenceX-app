// @test-environment jsdom
import { createElement } from 'react';
import { describe, expect, it, mock, vi } from 'bun:test';

mock.module('@/lib/analytics/analytics', () => ({ track: vi.fn() }));
mock.module('@/lib/i18n/use-locale', () => ({ useLocale: () => 'en' }));

import type { GPUDataPoint } from '@/components/calculator/types';
import { $, clear, focus, get, press, render, settle, type } from '@/test/dom';
import { CompareInterpolatedTable } from './compare-interpolated-table';

const point = (hwKey: string, interactivity: number, throughput: number): GPUDataPoint => ({
  hwKey,
  interactivity,
  throughput,
  outputThroughput: throughput,
  inputThroughput: 0,
  concurrency: 64,
  tp: 8,
  precision: 'fp8',
  costh: 1.5,
  costr: 1.2,
  costhi: 0.8,
  costri: 0.6,
  costhOutput: 2.2,
  costrOutput: 1.8,
  tpPerMw: 1200,
  inputTpPerMw: 300,
  outputTpPerMw: 1100,
});

describe('CompareInterpolatedTable target input', () => {
  it('blurs the input after Enter commits a target', async () => {
    render(
      createElement(CompareInterpolatedTable, {
        model: 'DeepSeek-R1-0528',
        aLabel: 'H100',
        bLabel: 'B200',
        ssrRows: [],
        defaultTargets: [20],
        interactivityRange: { min: 1, max: 100 },
        gpuDataPointsA: [],
        gpuDataPointsB: [],
      }),
    );
    const input = get<HTMLInputElement>('input');
    focus(input);
    press('Enter', input);
    await settle();

    expect(document.activeElement).not.toBe(input);
  });

  it('shows no value for a chip at a typed speed it never reached', () => {
    render(
      createElement(CompareInterpolatedTable, {
        model: 'DeepSeek-R1-0528',
        aLabel: 'H100',
        bLabel: 'B200',
        ssrRows: [],
        defaultTargets: [20],
        interactivityRange: { min: 10, max: 90 },
        gpuDataPointsA: [point('h100_vllm', 10, 800), point('h100_vllm', 40, 200)],
        gpuDataPointsB: [
          point('b200_vllm', 10, 900),
          point('b200_vllm', 40, 250),
          point('b200_dynamo-sglang_mtp', 10, 700),
          point('b200_dynamo-sglang_mtp', 80, 350),
          point('b200_atom', 90, 300),
        ],
        visibleMetricLabels: ['Throughput (tok/s/chip)'],
      }),
    );
    const input = get<HTMLInputElement>('input');
    clear(input);
    type(input, '10');
    expect(get('tbody').textContent).toBe(
      'Throughput (tok/s/chip)H100800B200900EngineH100vLLMB200vLLM',
    );
    clear(input);
    type(input, '80');
    expect(get('tbody').textContent).toBe(
      'Throughput (tok/s/chip)H100—B200350EngineH100—B200Dynamo SGLang, MTP',
    );
    expect($('[data-testid="atom-engine-footnote"]')).toBeNull();
    clear(input);
    type(input, '90');
    expect(get('tbody').textContent).toBe(
      'Throughput (tok/s/chip)H100—B200300EngineH100—B200ATOM¹',
    );
    expect($('[data-testid="atom-engine-footnote"]')).not.toBeNull();
  });
});
