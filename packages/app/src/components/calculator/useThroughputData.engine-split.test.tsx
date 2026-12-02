// @test-environment jsdom

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'bun:test';

import { type DrafterVariant, resolveDrafterVariant } from '@semianalysisai/inferencex-constants';

import type { BenchmarkRow } from '@/lib/api/api';
import { Model, Scenario } from '@/lib/catalog/data-mappings';

import { useThroughputData } from './useThroughputData';

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const RUN_URL = 'https://github.com/org/repo/actions/runs/999';

function kimiRow(id: number, hardware: string, framework: string, spec_method: string) {
  return {
    id,
    hardware,
    framework,
    model: 'kimik3.1',
    precision: 'fp4',
    spec_method,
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
    conc: 64,
    image: 'example.invalid/inference:fixture',
    metrics: {
      tput_per_gpu: 450,
      output_tput_per_gpu: 400,
      input_tput_per_gpu: 50,
      median_intvty: 12.5,
      p90_intvty: 12.5,
      median_e2el: 2.3,
      p90_ttft: 0.5,
    },
    date: '2026-11-20',
    run_url: null,
  } as BenchmarkRow;
}

// One GPU per engine so the group keys name the engine.
const ROWS = [
  kimiRow(1, 'b200', 'vllm', 'mtp'),
  kimiRow(2, 'h200', 'dynamo-sglang', 'draft_model'),
  kimiRow(3, 'b300', 'infera-sglang', 'none'),
  kimiRow(4, 'mi355x', 'tokenspeed', 'mtp'),
];
const OVERLAY_ROWS = ROWS.map((row) => ({ ...row, id: row.id + 100, run_url: RUN_URL }));

type Result = ReturnType<typeof useThroughputData>;
let latest: Result | null = null;

function Probe({ drafter }: { drafter: DrafterVariant | null }) {
  latest = useThroughputData(
    Model.Kimi_K3_1_Pro,
    Scenario.OneK_OneK,
    ['fp4'],
    '',
    { rows: OVERLAY_ROWS, runIndexByUrl: { [RUN_URL]: 0 } },
    undefined,
    ROWS,
    true,
    undefined,
    undefined,
    false,
    undefined,
    drafter,
  );
  return null;
}

let root: Root;
let client: QueryClient;

const bases = (groups: Record<string, unknown>) =>
  Object.keys(groups)
    .map((key) => key.split('_')[0])
    .toSorted();

function groupsFor(drafter: DrafterVariant | null) {
  act(() =>
    root.render(createElement(QueryClientProvider, { client }, createElement(Probe, { drafter }))),
  );
  return {
    official: bases(latest!.gpuDataByGroupKey),
    overlay: bases(latest!.overlayGpuDataByGroupKey),
  };
}

beforeEach(() => {
  latest = null;
  client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
  root = createRoot(document.createElement('div'));
});

afterEach(() => {
  act(() => root.unmount());
  client.clear();
});

describe('useThroughputData engine split', () => {
  it('keeps SGLang (wrappers included) and other engines on the SGLang graph, official and overlay', () => {
    const expected = ['b300', 'h200', 'mi355x'];
    expect(groupsFor(resolveDrafterVariant(Model.Kimi_K3_1_Pro, 'sglang'))).toEqual({
      official: expected,
      overlay: expected,
    });
  });

  it('keeps vLLM and other engines on the vLLM graph, official and overlay', () => {
    const expected = ['b200', 'mi355x'];
    expect(groupsFor(resolveDrafterVariant(Model.Kimi_K3_1_Pro, 'vllm'))).toEqual({
      official: expected,
      overlay: expected,
    });
  });

  it('keeps every row without an engine variant', () => {
    const expected = ['b200', 'b300', 'h200', 'mi355x'];
    expect(groupsFor(null)).toEqual({ official: expected, overlay: expected });
  });
});
