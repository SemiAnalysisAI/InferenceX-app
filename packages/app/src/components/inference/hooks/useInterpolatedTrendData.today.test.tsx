// @test-environment jsdom
import { act, useState } from 'react';
import { afterEach, expect, it, mock } from 'bun:test';

import type { BenchmarkRow } from '@/lib/api/api';
import { Model, Scenario } from '@/lib/catalog/data-mappings';
import type { TrendDataPoint } from '@/components/inference/types';
import { render } from '@/test/dom';
import { setSystemTime, useRealTimers } from '@/test/helpers';

function row(conc: number, intvty: number, tput: number): BenchmarkRow {
  return {
    id: conc,
    hardware: 'h200',
    framework: 'trt',
    model: 'dsr1',
    precision: 'fp8',
    spec_method: 'none',
    disagg: false,
    is_multinode: false,
    prefill_tp: 8,
    prefill_ep: 1,
    prefill_dp_attention: false,
    prefill_num_workers: 0,
    decode_tp: 8,
    decode_ep: 1,
    decode_dp_attention: false,
    decode_num_workers: 0,
    num_prefill_gpu: 8,
    num_decode_gpu: 8,
    benchmark_type: 'single_turn',
    offload_mode: 'off',
    isl: 1024,
    osl: 1024,
    conc,
    image: 'test',
    metrics: { tput_per_gpu: tput, median_intvty: intvty },
    date: '2026-03-01',
    run_url: null,
  } as BenchmarkRow;
}

// React Query serves the same history array for the whole session (staleTime Infinity).
const ROWS = [row(16, 80, 300), row(32, 50, 500), row(64, 30, 800), row(128, 15, 1100)];
const query = {
  data: ROWS,
  isLoading: false,
  error: null,
  refetch: () => Promise.resolve(undefined),
};
mock.module('@/hooks/api/use-trend-history', () => ({ useTrendHistory: () => query }));

// Loaded after the history mock above is registered.
const { useInterpolatedTrendData } = await import('./useInterpolatedTrendData');

const PRECISIONS = ['fp8'];
let latest = new Map<string, TrendDataPoint[]>();
let rerender: () => void = () => {};

function Harness() {
  const [, setTick] = useState(0);
  rerender = () => setTick((value) => value + 1);
  latest = useInterpolatedTrendData({
    selectedModel: Model.DeepSeek_R1,
    selectedScenario: Scenario.EightK_OneK,
    selectedPrecisions: PRECISIONS,
    selectedYAxisMetric: 'y_tpPerGpu',
    pickedTarget: 40,
    activeHwKeys: new Set(),
    availableDates: [],
    enabled: true,
  }).trendLines;
  return null;
}

afterEach(() => useRealTimers());

it('extends trend lines to the new UTC day after midnight passes', () => {
  setSystemTime(new Date('2026-06-01T23:59:00Z'));
  render(<Harness />);
  const lastDates = () => [...latest.values()].map((points) => points.at(-1)?.date);
  expect(latest.size).toBeGreaterThan(0);
  expect(lastDates()).toEqual(lastDates().map(() => '2026-06-01'));

  setSystemTime(new Date('2026-06-02T00:01:00Z'));
  act(() => rerender());
  expect(lastDates()).toEqual(lastDates().map(() => '2026-06-02'));
});
