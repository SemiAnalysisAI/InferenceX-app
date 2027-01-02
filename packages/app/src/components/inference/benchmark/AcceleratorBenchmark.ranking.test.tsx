// @test-environment jsdom
import { expect, it, vi } from 'bun:test';
import { useState } from 'react';

import { Model, Scenario } from '@/lib/catalog/data-mappings';
import { $$, click, contains, dispatch, get, render } from '@/test/dom';
import { createMockInferenceData, withProviders } from '@/test/mock-providers';
import { AcceleratorBenchmark } from './AcceleratorBenchmark';
import { ink } from './BenchmarkPlot';
import type { BenchmarkSelection, Pair } from './benchmark-data';

const model = Model.DeepSeek_V4_1_Flash;
function curve(hwKey: string, from: number, to: number, high: number, low: number) {
  const framework = hwKey.split('_')[1];
  return [
    createMockInferenceData({ model, hwKey, framework, x: from, y: high }),
    createMockInferenceData({ model, hwKey, framework, x: to, y: low }),
  ];
}

const officialRows = [
  ...curve('b200_trt', 200, 600, 350, 300),
  createMockInferenceData({ model, hwKey: 'b200_trt', framework: 'trt', x: 400, y: 325 }),
  ...curve('h200_trt', 200, 600, 250, 200),
  ...curve('h100_trt', 200, 600, 150, 100),
  ...curve('b300_vllm', 100, 120, 300, 270),
  ...curve('mi355x_vllm', 100, 120, 200, 80),
  ...curve('tpuv7_sglang', 100, 120, 180, 160),
];
const run = 'https://github.com/org/repo/actions/runs/101';
const overlayRows = [
  ...curve('h200_trt', 200, 600, 350, 100),
  ...curve('b200_trt', 200, 600, 260, 230),
  ...curve('h100_trt', 200, 600, 150, 100),
].map((row) => ({ ...row, run_url: run }));

function Ranking({ initial, loading = false }: { initial: BenchmarkSelection; loading?: boolean }) {
  const [selection, setSelection] = useState(initial);
  const overlay = initial.source === run;
  return (
    <AcceleratorBenchmark
      phoneViewport
      modelPicker={null}
      rows={{
        officialRows: initial.pair ? [] : officialRows,
        overlayRows: overlay ? overlayRows : [],
      }}
      loading={loading}
      runIndexByUrl={overlay ? { [run]: 0 } : {}}
      selection={selection}
      onSelectionChange={setSelection}
      onFull={vi.fn()}
    />
  );
}

function rankingPage(pair: Pair | null, source: string, loading = false) {
  return withProviders(<Ranking initial={{ pair, source, target: 350 }} loading={loading} />, {
    inference: {
      selectedModel: model,
      selectedScenario: Scenario.AgenticTraces,
      selectedYAxisMetric: 'y_tokensPerDollarH',
      memoryBasis: pair ? 'by-use' : 'provisioned',
    },
    globalFilters: {},
  });
}

function show(pair: Pair | null = null, source = 'official') {
  render(rankingPage(pair, source));
}

function colors(names: string[]) {
  const lines = $$('svg .dot-group');
  const rows = $$('[data-testid="system-ranking"] li button');
  return names.map((name, i) => {
    expect(lines[i].textContent).toContain(name);
    expect(rows[i].textContent).toContain(name);
    const color = lines[i].getAttribute('color');
    expect(get('span', rows[i]).style.backgroundColor).toBe(color);
    expect(get('i > i', rows[i]).style.backgroundColor).toBe(color);
    return color;
  });
}

function speedInput() {
  return get<HTMLInputElement>('input[type=range]');
}

function speed(target: number) {
  const slider = speedInput();
  slider.valueAsNumber = target;
  dispatch(slider, new Event('input', { bubbles: true }));
}

it('keeps plot labels, ranks and bars in sync across a drag and a subsequent direct edit', () => {
  show();
  const slider = speedInput();
  const pointer = { bubbles: true, pointerId: 2, button: 0 };
  const palette = colors(['B200', 'H200', 'H100']);
  expect(new Set(palette).size).toBe(3);
  dispatch(slider, new PointerEvent('pointerdown', pointer));
  speed(100);
  expect(colors(['B300', 'MI355X', 'TPU7x'])).toEqual(palette);
  speed(110);
  expect(colors(['B300', 'TPU7x', 'MI355X'])).toEqual([palette[0], palette[2], palette[1]]);
  dispatch(slider, new PointerEvent('pointerup', pointer));
  speed(100);
  expect(colors(['B300', 'MI355X', 'TPU7x'])).toEqual(palette);
});

it('only marks the whole ranking as estimated when every value is interpolated', () => {
  show();
  const label = contains('span', 'Est. tok/$');
  speed(400);
  expect(label.textContent).toBe('tok/$');
  const rows = $$('[data-testid="system-ranking"] li');
  expect(rows[0].textContent).toContain('At target');
  expect(rows[1].textContent).toContain('Estimate');
  speed(200);
  expect(label.textContent).toBe('At target · tok/$');
});

it('returns to the committed speed when a refresh removes the slider mid-drag', () => {
  const view = render(rankingPage(null, 'official'));
  speed(400);
  dispatch(
    speedInput(),
    new PointerEvent('pointerdown', { bubbles: true, pointerId: 2, button: 0 }),
  );
  speed(110);
  expect(speedInput().valueAsNumber).toBe(110);
  view.rerender(rankingPage(null, 'official', true));
  expect($$('input[type=range]')).toHaveLength(0);
  view.rerender(rankingPage(null, 'official'));
  expect(speedInput().valueAsNumber).toBe(400);
  speed(350);
  expect(speedInput().valueAsNumber).toBe(350);
});

it('uses catalog names on a fresh linked comparison with no by-use prices', () => {
  show({ subject: 'tpuv7', baseline: 'trn3' });
  click(contains('button', 'TPU7x vs Trainium3 PDS'));
  expect($$('select').map((select) => get('option:checked', select).textContent)).toEqual([
    'TPU7x',
    'Trainium3 PDS',
  ]);
});

function dashes() {
  return $$('svg .dot-group').map((line) => get('path', line).getAttribute('stroke-dasharray'));
}

it('preserves overlay dashes through a rank change and resets slots when switching runs', () => {
  show(null, run);
  const overlay = [ink(0, 0), ink(1, 0), ink(2, 0)];
  expect(colors(['H200', 'B200', 'H100'])).toEqual(overlay);
  const before = dashes();
  expect(new Set(before).size).toBe(3);
  speed(400);
  expect(colors(['B200', 'H200', 'H100'])).toEqual([overlay[1], overlay[0], overlay[2]]);
  expect(dashes()).toEqual([before[1], before[0], before[2]]);
  click(contains('button', /^Official$/u));
  expect(colors(['B200', 'H200', 'H100'])).toEqual([ink(0, null), ink(1, null), ink(2, null)]);
});
