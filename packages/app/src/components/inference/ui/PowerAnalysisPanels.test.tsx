// @test-environment jsdom

import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi, mock } from 'bun:test';

import type { AggDataEntry, InferenceData } from '@/components/inference/types';
import { PowerXSurfaceProvider } from '@/components/inference/ui/powerx-surface-provider';
import type { BenchmarkRow } from '@/lib/api/api';
import { getHardwareConfig } from '@/lib/catalog/constants';
import { overlayRunColor } from '@/lib/charts/overlay-run-style';
import { modelSystemPower } from '@/lib/power/modeled-system-power';
import { modelVideoSystemPower } from '@/lib/power/video-system-power';
import { modeledFacilityWattsPerGpu } from '@/lib/power/power-basis';
import { VIDEO_X_FIELDS } from '@/lib/power/video-powerx';
import { getDisplayLabel } from '@/lib/shared/utils';
import {
  compareAt,
  CompareAtProbe,
  resetCompareAt,
  setCompareAt,
} from '@/test/powerx-compare-at-probe';

const urlState = {
  params: {} as Record<string, string | undefined>,
  setUrlParams: vi.fn(),
};
const track = (() => vi.fn())();
mock.module('@/lib/i18n/use-locale', () => ({ useLocale: () => 'en' }));
mock.module('@/lib/analytics/analytics', () => ({ track }));
mock.module('@/hooks/useUrlState', () => ({
  useUrlState: () => ({
    getUrlParam: (key: string) => urlState.params[key],
    setUrlParams: urlState.setUrlParams,
  }),
}));
mock.module('@/hooks/useThemeColors', () => ({
  useThemeColors: () => ({ resolveColor: (key: string) => `var(--${key})` }),
}));
// The overlay-run context, set per test for the `?unofficialrun=` cases.
const unofficial = {
  runIndexByUrl: {} as Record<string, number>,
  unofficialRunInfos: [] as { id: number; branch: string }[],
};
mock.module('@/providers/unofficial-run-provider', () => ({
  useUnofficialRun: () => unofficial,
}));
// jsdom has no media queries: the pointer type and the viewport are flipped per test for
// the touch and phone branches.
const media = { coarsePointer: false, mobile: false };
const actual = { ...(await import('@/hooks/useMediaQuery')) };
mock.module('@/hooks/useMediaQuery', () => ({
  ...actual,
  useIsCoarsePointer: () => media.coarsePointer,
  useIsMobileViewport: () => media.mobile,
}));
// jsdom has no measured layout; the stub runs the charts' D3 layers on fixed scales.
mock.module('@/lib/d3-chart/D3Chart', () => import('./d3-chart-test-stub'));
mock.module('@/components/ui/chart-buttons', () => ({
  ChartButtons: () => <div data-testid="chart-buttons" />,
}));

// The video drill-in reads its deployment's artifact; it stays loading here.
mock.module('@/components/video-benchmark/use-published-cell', () => ({
  usePublishedCell: () => ({ status: 'loading' }),
}));

import PowerAnalysisPanels from './PowerAnalysisPanels';
import type { PowerXRole } from '../powerx/powerx-role';

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const metric = (y: number) => ({ y, roof: false });
const MODEL = 'dsv4pro';

const breakdownRow = (gpuWatts: number, framework: string) =>
  ({
    model: 'qwen3.5',
    hardware: 'b200',
    framework,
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
    isl: 8192,
    osl: 1024,
    conc: 1,
    offload_mode: 'off',
    image: 'lmsysorg/sglang:v0.5.19-cu130',
    date: '2026-09-23',
    run_url: 'https://example.invalid/runs/900000001',
    metrics: {
      power_valid: 1,
      power_metric_schema_version: 2,
      avg_power_w: gpuWatts,
      avg_total_gpu_power_w: gpuWatts * 8,
      median_intvty: 100,
    },
  }) as unknown as BenchmarkRow;

function point(
  id: number,
  hwKey: 'b200_sglang' | 'b200_vllm' | 'h200_sglang',
  conc: number,
  interactivity: number,
  watts: number,
  runUrl = 'https://example.invalid/runs/900000001',
): InferenceData {
  const framework = hwKey === 'b200_vllm' ? 'vllm' : 'sglang';
  return {
    id,
    hwKey,
    hw: hwKey.startsWith('h200') ? 'H200' : 'B200',
    framework,
    model: MODEL,
    precision: 'fp8',
    physicalChips: 8,
    tp: 8,
    decode_tp: 8,
    conc,
    date: '2026-09-23',
    run_url: runUrl,
    benchmark_type: 'single_turn',
    disagg: false,
    x: interactivity,
    y: watts,
    mean_tpot_intvty: interactivity,
    median_intvty: interactivity,
    output_tput_per_gpu: 50,
    measuredAvgPower: metric(watts),
    measuredJPerOutputToken: metric(10),
    utilityModeledWatts: metric(1),
    modeledSystemPower: modelSystemPower(breakdownRow(watts, framework)),
  } as unknown as InferenceData;
}

// Two chips whose sweeps overlap: Compare at 60 is exactly a vLLM point, and 20 and the
// default 80 tok/s/user are exactly SGLang points.
const sglang = [
  point(1, 'b200_sglang', 64, 20, 640),
  point(2, 'b200_sglang', 16, 45, 520),
  point(3, 'b200_sglang', 4, 80, 380),
  point(4, 'b200_sglang', 1, 120, 250),
];
const vllm = [
  point(11, 'b200_vllm', 64, 30, 700),
  point(12, 'b200_vllm', 16, 60, 560),
  point(13, 'b200_vllm', 4, 100, 420),
  point(14, 'b200_vllm', 1, 150, 300),
];
// A lighter chip that the registry lists after B200: the old watts order put it first.

const label = (hwKey: string) => getDisplayLabel(getHardwareConfig(hwKey, MODEL));
const SGLANG_TITLE = `${label('b200_sglang')} FP8 across load`;
const VLLM_TITLE = `${label('b200_vllm')} FP8 across load`;

let container: HTMLDivElement;
let root: Root;

const mount = (
  data: InferenceData[],
  overlayData: InferenceData[] = [],
  role: PowerXRole = 'all',
) => {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  act(() => {
    root.render(
      <PowerXSurfaceProvider>
        <CompareAtProbe />
        <PowerAnalysisPanels
          breakdownView="area"
          data={data}
          overlayData={overlayData}
          xField="mean_tpot_intvty"
          xLabel="Interactivity (output tok/s/user)"
          chartId="chart-0"
          placement="before"
          role={role}
        />
      </PowerXSurfaceProvider>,
    );
  });
};
const unmount = () => {
  act(() => root.unmount());
  container.remove();
};

beforeEach(() => {
  urlState.params = {};
  urlState.setUrlParams.mockClear();
  track.mockClear();
  media.coarsePointer = false;
  media.mobile = false;
  unofficial.runIndexByUrl = {};
  unofficial.unofficialRunInfos = [];
  resetCompareAt();
  mount([...sglang, ...vllm]);
});

afterEach(unmount);

const drilldowns = () => container.querySelectorAll('[data-testid="power-chip-compare-drilldown"]');
const drilldownTitle = () =>
  container.querySelector('[data-testid="power-chip-compare-drilldown"] h3')?.textContent;
const expandedRow = () =>
  container.querySelector<HTMLButtonElement>(
    '[data-testid="power-chip-compare-row"][aria-expanded="true"]',
  );
const cardName = (row: Element) =>
  row.querySelector('[data-testid="power-chip-compare-name"]')?.textContent;
const rowFor = (title: string) =>
  [...container.querySelectorAll<HTMLButtonElement>('[data-testid="power-chip-compare-row"]')].find(
    (row) => title.startsWith(cardName(row) ?? '\0'),
  );
const clickRow = (row: Element) =>
  act(() => row.dispatchEvent(new MouseEvent('click', { bubbles: true })));
const mouse = (target: Element, type: 'mouseover' | 'mouseout') =>
  act(() => target.dispatchEvent(new MouseEvent(type, { bubbles: true })));
describe('PowerAnalysisPanels inline drill-down', () => {
  it('follows Compare at to the chip nearest the new interactivity, parts list included', () => {
    const heading = () =>
      container.querySelector('[data-testid="power-parts-heading"]')?.textContent;
    // The default Compare at, 80 tok/s/user, is SGLang c4; 60 is vLLM c16.
    expect(heading()).toBe(`${label('b200_sglang')} FP8 · c4 · 80 tok/s/user`);
    setCompareAt(60);
    expect(drilldownTitle()).toBe(VLLM_TITLE);
    expect(heading()).toBe(`${label('b200_vllm')} FP8 · c16 · 60 tok/s/user`);
    setCompareAt(20);
    expect(drilldowns()).toHaveLength(1);
    expect(drilldownTitle()).toBe(SGLANG_TITLE);
    // The drill-down opens right under its chip's row, not after the list.
    expect(expandedRow()!.nextElementSibling).toBe(drilldowns()[0]);
    // The list re-reads the new chip at its c64 point: GPU 640 W, the heaviest row first.
    expect(heading()).toBe(`${label('b200_sglang')} FP8 · c64 · 20 tok/s/user`);
    const rows = [...container.querySelectorAll<HTMLElement>('[data-testid="power-part-row"]')];
    expect(rows[0].dataset.category).toBe('gpu');
    expect(rows[0].querySelector('[data-testid="power-part-watts"]')?.textContent).toBe('640 W');
    // PowerX counts the facility overhead by default: a facility row and band.
    expect(rows.map((row) => row.dataset.category)).toContain('facility');
    expect(
      container.querySelectorAll('[data-testid="power-chip-compare-segment"][data-band="facility"]')
        .length,
    ).toBeGreaterThan(0);
  });

  it('stays collapsed after Collapse until a bar is clicked, even when Compare at moves, and a second click closes it', () => {
    act(() =>
      container
        .querySelector<HTMLButtonElement>('[data-testid="power-breakdown-collapse"]')!
        .click(),
    );
    expect(drilldowns()).toHaveLength(0);
    expect(expandedRow()).toBeNull();
    setCompareAt(20);
    expect(drilldowns()).toHaveLength(0);
    clickRow(rowFor(VLLM_TITLE)!);
    expect(drilldowns()).toHaveLength(1);
    expect(drilldownTitle()).toBe(VLLM_TITLE);
    // Clicking the open bar closes it again.
    clickRow(rowFor(VLLM_TITLE)!);
    expect(drilldowns()).toHaveLength(0);
  });

  it('lights a layer hovered on a bar on that chip only, official or overlay', () => {
    const RUN_URL = 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/780/attempts/1';
    const overlay = [
      point(61, 'h200_sglang', 64, 25, 300, RUN_URL),
      point(62, 'h200_sglang', 16, 50, 250, RUN_URL),
      point(63, 'h200_sglang', 4, 90, 200, RUN_URL),
    ];
    unofficial.runIndexByUrl = { [RUN_URL]: 0 };
    unofficial.unofficialRunInfos = [{ id: 780, branch: 'hover-run' }];
    unmount();
    mount([...sglang, ...vllm, ...overlay], overlay);
    // The rows: SGLang, vLLM, the overlay run.
    const lit = () =>
      rows().map((row) => segmentsOf(row).some((s) => s.dataset.emphasis === 'highlighted'));
    mouse(segmentsOf(runRow('hover-run'))[0], 'mouseover');
    expect(lit()).toEqual([false, false, true]);
    mouse(segmentsOf(runRow('hover-run'))[0], 'mouseout');
    mouse(segmentsOf(rowFor(VLLM_TITLE)!)[0], 'mouseover');
    expect(lit()).toEqual([false, true, false]);
  });
});

const rows = () => [
  ...container.querySelectorAll<HTMLButtonElement>('[data-testid="power-chip-compare-row"]'),
];
const partRows = () => [
  ...container.querySelectorAll<HTMLButtonElement>('[data-testid="power-part-row"]'),
];
const partsToggle = () =>
  container.querySelector<HTMLButtonElement>('[data-testid="power-parts-toggle"]');
const segmentsOf = (row: HTMLElement) => [
  ...row.querySelectorAll<HTMLElement>('[data-testid="power-chip-compare-segment"]'),
];

const phone = (data = [...sglang, ...vllm], overlayData: InferenceData[] = []) => {
  unmount();
  media.mobile = true;
  media.coarsePointer = true;
  mount(data, overlayData);
};

describe('PowerAnalysisPanels on a PowerX phone (compact chip cards, folded parts)', () => {
  it('colours an overlay run’s compact card and its folded parts with the run colour', () => {
    const RUN_URL = 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/777/attempts/1';
    const overlay = [
      point(31, 'h200_sglang', 64, 25, 300, RUN_URL),
      point(32, 'h200_sglang', 16, 50, 250, RUN_URL),
      point(33, 'h200_sglang', 4, 90, 200, RUN_URL),
    ];
    unofficial.runIndexByUrl = { [RUN_URL]: 0 };
    unofficial.unofficialRunInfos = [{ id: 777, branch: 'phone-rows' }];
    phone([...sglang, ...vllm, ...overlay], overlay);
    const cards = rows();
    // Official chips first, the overlay line after them.
    expect(cards).toHaveLength(3);
    const card = cards[2];
    expect(card.dataset.layout).toBe('compact');
    expect(cardName(card)).toContain('phone-rows');
    expect(
      card.querySelector<HTMLElement>('[data-testid="power-chip-compare-swatch"]')?.style
        .backgroundColor,
    ).toBe(overlayRunColor(0));
    expect(segmentsOf(card).length).toBeGreaterThan(0);
    // The thin phone bar carries no in-bar watt labels.
    for (const segment of segmentsOf(card)) {
      expect(segment.getAttribute('style')).toContain('--overlay-run-0');
      expect(segment.textContent).toBe('');
    }
    // Its drill-down lists the run's parts in the run colour, folded like an official chip's.
    if (card.getAttribute('aria-expanded') !== 'true') clickRow(card);
    expect(cardName(expandedRow()!)).toContain('phone-rows');
    expect(container.querySelector('[data-testid="power-parts-heading"]')?.textContent).toContain(
      'phone-rows',
    );
    expect(partRows()).toHaveLength(3);
    for (const item of partRows()) {
      expect(
        item.querySelector<HTMLElement>('[data-testid="power-part-bar"]')?.getAttribute('style'),
      ).toContain('--overlay-run-0');
    }
    expect(partsToggle()!.textContent).toMatch(/^All \d+ parts · across load$/u);
  });
});

// A disaggregated run: 16 prefill GPUs at 971 W and 16 decode GPUs at 914 W.
const disaggregated = (p: InferenceData): InferenceData =>
  ({
    ...p,
    disagg: true,
    num_prefill_gpu: 16,
    num_decode_gpu: 16,
    measuredPrefillAvgPower: metric(971),
    measuredDecodeAvgPower: metric(914),
  }) as InferenceData;
const poolSegments = (row: HTMLElement) =>
  segmentsOf(row).filter((segment) => segment.dataset.pool !== undefined);
const runRow = (branch: string) => rows().find((row) => cardName(row)?.includes(branch))!;

describe('PowerAnalysisPanels under a GPU role', () => {
  it('splits official and overlay disaggregated GPU layers by pool, keeping aggregated ones whole', () => {
    const PD_URL = 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/778/attempts/1';
    const AGG_URL = 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/779/attempts/1';
    const overlay = [
      disaggregated(point(41, 'h200_sglang', 64, 25, 300, PD_URL)),
      disaggregated(point(42, 'h200_sglang', 16, 50, 250, PD_URL)),
      point(51, 'b200_vllm', 64, 25, 600, AGG_URL),
      point(52, 'b200_vllm', 16, 50, 500, AGG_URL),
    ];
    unofficial.runIndexByUrl = { [PD_URL]: 0, [AGG_URL]: 1 };
    unofficial.unofficialRunInfos = [
      { id: 778, branch: 'pd-run' },
      { id: 779, branch: 'agg-run' },
    ];
    unmount();
    mount([...sglang.map(disaggregated), ...vllm, ...overlay], overlay, 'decode');
    // Both overlay runs stop at 50 tok/s/user: compare there, where each has a point.
    setCompareAt(50);
    const [official, pdRun] = [rowFor(SGLANG_TITLE)!, runRow('pd-run')];
    // Decode keeps the prefill pool on the bar, dimmed; the modeled layers stay whole.
    for (const row of [official, pdRun]) {
      const pools = poolSegments(row).map((s) => `${s.dataset.pool}:${s.dataset.poolEmphasis}`);
      expect(pools).toEqual(['prefill:dimmed', 'decode:shown']);
    }
    expect(segmentsOf(official).filter((s) => s.dataset.band === 'server')).toHaveLength(1);
    // Highlighting another layer fades both pools, the one decode leaves out still fainter.
    const serverKey = container.querySelector(
      '[data-testid="power-chip-compare-legend-item"][data-band="server"]',
    )!;
    act(() => serverKey.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })));
    expect(poolSegments(official).map((s) => s.style.opacity)).toEqual(['0.075', '0.25']);
    act(() => serverKey.dispatchEvent(new MouseEvent('mouseout', { bubbles: true })));
    for (const segment of poolSegments(pdRun))
      expect(segment.getAttribute('style')).toContain('--overlay-run-0');
    // Aggregated chips and runs stay listed, never split into 0 W pools.
    for (const row of [rowFor(VLLM_TITLE)!, runRow('agg-run')]) {
      expect(row.dataset.roleSplit).toBe('whole');
      expect(poolSegments(row)).toHaveLength(0);
    }
    expect(
      container.querySelector('[data-testid="power-chip-compare-unsplit-note"]')?.textContent,
    ).toContain('every GPU does both prefill and decode');
    expect(container.querySelector('[data-testid="power-chip-compare-role-note"]')).not.toBeNull();
  });
});

/** A video deployment row as `videoPowerXData` draws it, on the GPU-count axis. */
const videoPoint = (gpus: number, wattsPerGpu: number) => {
  const modeledSystemPower = modelVideoSystemPower('h200', gpus, wattsPerGpu);
  return {
    hwKey: 'h200_sglang',
    framework: 'sglang',
    precision: 'bf16',
    tp: gpus,
    conc: 1,
    x: gpus,
    y: 400,
    date: '2026-12-01',
    measuredAvgPower: metric(wattsPerGpu),
    modeledSystemPower,
    utilityModeledWatts: metric(modeledFacilityWattsPerGpu({ modeledSystemPower })!),
    video: {
      key: `run:h200:${gpus}`,
      id: `h200-${gpus}:c1`,
      runId: 'run',
      artifactId: 1,
      cell: null,
      allocated: gpus,
      validClips: 20,
      p50Seconds: 240 / gpus,
      videosPerGpuHour: null,
      powerValid: true,
      powerSamples: 100,
      peakWattsPerGpu: wattsPerGpu + 50,
      tdpWatts: 700,
    },
  } as unknown as InferenceData;
};

describe('PowerAnalysisPanels for the video scenario', () => {
  it('stacks the modeled parts of the deployment at Compare At, with its GPUs behind the GPU row', async () => {
    unmount();
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
    act(() => {
      root.render(
        <PowerXSurfaceProvider>
          <CompareAtProbe range={[4, 8]} axis="gpus" />
          <PowerAnalysisPanels
            breakdownView="bars"
            data={[videoPoint(4, 500), videoPoint(8, 600)]}
            overlayData={[]}
            // The chart's video x field, cast as ChartDisplay casts x_scale_field.
            xField={VIDEO_X_FIELDS.gpus as keyof AggDataEntry}
            xLabel="GPUs per deployment"
            chartId="chart-0"
            placement="before"
            role="all"
          />
        </PowerXSurfaceProvider>,
      );
    });
    const row = container.querySelector('[data-testid="power-chip-compare-row"]')!;
    // The default is the geometric middle of 4–8 GPUs, 6, nearest the 8-GPU deployment.
    expect(compareAt.value).toBe(6);
    expect(row.textContent).toContain('8 GPUs');
    setCompareAt(4);
    expect(row.textContent).toContain('4 GPUs');
    const categories = [
      ...container.querySelectorAll<HTMLElement>('[data-testid="power-part-row"]'),
    ].map((part) => part.dataset.category);
    expect(categories).toContain('cpu');
    expect(categories).toContain('facility');
    const toggle = container.querySelector<HTMLButtonElement>(
      '[data-testid="power-part-gpu-detail-toggle"]',
    )!;
    expect(
      toggle.closest('li')?.querySelector<HTMLElement>('[data-testid="power-part-row"]')?.dataset
        .category,
    ).toBe('gpu');
    act(() => toggle.click());
    const split = () =>
      document.querySelector(`[id="${toggle.getAttribute('aria-controls')}"] [role="status"]`);
    // The per-GPU split is loaded on demand; wait for its chunk.
    for (let i = 0; i < 50 && !split(); i++)
      await act(
        () =>
          new Promise<void>((resolve) => {
            setTimeout(resolve, 10);
          }),
      );
    expect(split()).not.toBeNull();
  });
});
