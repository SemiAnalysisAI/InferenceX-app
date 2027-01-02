// @test-environment jsdom
import { expect, it, mock, vi } from 'bun:test';
import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';

import { Model } from '@/lib/catalog/data-mappings';
import { $$, click, get, render } from '@/test/dom';
import { createMockInferenceData } from '@/test/mock-providers';
import { PointDetails } from './BenchmarkDetails';
import { TargetMeasurements } from './TargetMeasurements';
import type { Reading } from './benchmark-data';

const track = vi.fn();
mock.module('@/lib/analytics/analytics', () => ({ track }));

function reading(xs: number[], changes: Partial<Reading> = {}): Reading {
  return {
    gpu: 'b200',
    name: 'B200',
    hwKey: 'b200_trt',
    framework: 'trt',
    label: 'TRTLLM',
    precision: 'fp4',
    source: 'official',
    runIndex: null,
    date: '2026-12-23',
    preview: false,
    value: 500,
    points: xs.map((x, id) =>
      createMockInferenceData({
        x,
        y: 900 - x,
        id,
        hwKey: changes.hwKey ?? 'b200_trt',
        framework: changes.framework ?? 'trt',
        precision: changes.precision ?? 'fp4',
      }),
    ),
    ...changes,
  };
}

it('uses a common speed scale for only the immediate neighbours and opens the selected run', () => {
  const first = reading([1, 300, 500, 700]);
  const second = reading([350, 425], {
    gpu: 'mi355x',
    name: 'MI355X',
    hwKey: 'mi355x_sglang',
    framework: 'sglang',
    label: 'SGLang',
    precision: 'fp8',
  });
  const onPoint = vi.fn();
  const { container } = render(
    <TargetMeasurements
      rows={[first, second]}
      speed={400}
      units="tok/$"
      onPoint={onPoint}
      tableColor={(row) => (row.gpu === 'b200' ? 'green' : 'red')}
    />,
  );
  expect($$('section svg[color]').map((node) => node.getAttribute('color'))).toEqual([
    'green',
    'green',
    'red',
    'red',
  ]);
  expect($$('circle').map((node) => node.getAttribute('cx'))).toEqual([
    '0%',
    '100%',
    '25%',
    '62.5%',
  ]);
  const guide = get('svg line[stroke-dasharray]');
  expect([guide.getAttribute('x1'), guide.getAttribute('x2')]).toEqual(['50%', '50%']);
  expect(container.textContent).toContain('different frameworks and precisions');
  expect($$('section button small').map((node) => node.textContent)).toEqual([
    '−100.00',
    '+100.00',
    '−50.00',
    '+25.00',
  ]);
  expect(get('section[aria-label="MI355X"]').textContent).toContain('SGLang · FP8');
  click($$('section button')[3]);
  expect(track).toHaveBeenCalledWith('inference_benchmark_measurement_opened', {
    gpu: 'mi355x',
    point_id: 1,
  });
  expect(onPoint).toHaveBeenCalledWith({ row: second, point: second.points[1] });
});

it('plots a single exact measurement on the target alongside the other accelerator’s two runs', () => {
  const sampled = reading([275, 400, 500]);
  const estimated = reading([350, 450], {
    gpu: 'b300',
    name: 'B300',
    hwKey: 'b300_trt',
  });
  const view = render(
    <TargetMeasurements rows={[sampled, estimated]} speed={400} units="tok/$" onPoint={vi.fn()} />,
  );
  const [first, second] = $$('section');
  expect(first.textContent).toContain('Run at 400');
  expect(second.textContent).toContain('Estimate at 400');
  expect($$('button', first)).toHaveLength(1);
  expect($$('button', second)).toHaveLength(2);
  expect(get('button', first).getAttribute('aria-label')).toContain('Chips —');
  expect(get('button', first).getAttribute('aria-label')).toContain('At target, 0 tok/s/user');
  view.rerender(
    <TargetMeasurements
      rows={[sampled, estimated]}
      speed={400}
      units="tok/$"
      onPoint={vi.fn()}
      tableColor={() => 'green'}
    />,
  );
  expect(get('circle').getAttribute('cx')).toBe(
    get('svg line[stroke-dasharray]').getAttribute('x1'),
  );
});

it('distinguishes a near hit from an exact run, including after changing speed', () => {
  const row = reading([350, 399.999, 400.002]);
  const props = { rows: [row], units: 'tok/s/chip', onPoint: vi.fn() };
  const { container, rerender } = render(<TargetMeasurements {...props} speed={400} />);
  expect(container.textContent).toContain('Estimate at 400');
  const [below, above] = $$('button');
  expect(below.textContent).toContain('399.999');
  expect(above.textContent).toContain('400.002');
  expect(get('small', below).textContent).toBe('−0.001');
  expect(get('small', above).textContent).toBe('+0.002');
  expect(below.getAttribute('aria-label')).toContain('Below target, −0.001 tok/s/user');
  expect(above.getAttribute('aria-label')).toContain('Above target, +0.002 tok/s/user');
  rerender(<PointDetails row={row} point={row.points[1]} units={props.units} />);
  expect(container.textContent).toContain('399.999 tok/s/user');
  rerender(<TargetMeasurements {...props} rows={[{ ...row, value: 550 }]} speed={350} />);
  expect(container.textContent).toContain('Run at 350');
  expect($$('button')).toHaveLength(1);
  expect(get('button').textContent).toContain('At target');
  expect(container.querySelector('circle')).toBeNull();
  expect(container.textContent).not.toContain('Estimate');
});

const renderAt = (result: Reading, speed = 400) => (
  <PathnameContext.Provider value="/zh/infx/inference">
    <TargetMeasurements rows={[result]} speed={speed} units="tok/s/chip" onPoint={vi.fn()} />
  </PathnameContext.Provider>
);

it('keeps overlay, preview, split chip count and stitched date information local to each run in Chinese', () => {
  const sample = createMockInferenceData({
    hwKey: 'vr200_dynamo-sglang',
    model: Model.Qwen3_8_Flash_Next,
    benchmark_type: 'agentic_traces',
    precision: 'fp4',
    date: '2026-12-23~r123~1of2',
    actualDate: '2026-11-13',
    x: 350,
    disagg: true,
    num_prefill_gpu: 4,
    num_decode_gpu: 8,
  });
  const run = 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/123';
  const row = reading([], {
    gpu: 'vr200',
    name: 'Vera Rubin NVL72',
    preview: true,
    hwKey: sample.hwKey,
    points: [sample, { ...sample, x: 450, actualDate: undefined, run_url: run, physicalChips: 16 }],
  });
  const { container, rerender } = render(renderAt(row));
  const [first, second] = $$('button');
  expect(first.getAttribute('aria-label')).toContain(
    '芯片数 12，测试日期 2026年11月13日，低于目标，−50.00 tok/s/user，预览',
  );
  expect(second.getAttribute('aria-label')).toContain(
    '芯片数 16，测试日期 2026年12月23日，高于目标，+50.00 tok/s/user',
  );
  expect(first.textContent).toContain('预览');
  expect(second.textContent).not.toContain('预览');
  expect(container.textContent).not.toContain('~r123');
  rerender(renderAt(row, 450));
  expect(container.textContent).not.toContain('预览');
  expect(container.textContent).toContain('450 时的测试结果');
  rerender(renderAt({ ...row, source: run, runIndex: 0, preview: false }));
  expect(container.textContent).not.toContain('预览');
  expect($$('button')).toHaveLength(2);
});

it('marks an estimate influenced by a preview neighbour without marking the two public runs', () => {
  const row = reading([300, 350, 450, 500], {
    gpu: 'vr200',
    name: 'Vera Rubin NVL72',
    hwKey: 'vr200_dynamo-sglang',
    framework: 'dynamo-sglang',
    label: 'Dynamo SGLang',
    preview: true,
  });
  row.points = row.points.map((point, index) => ({
    ...point,
    model: Model.Qwen3_8_Flash_Next,
    benchmark_type: 'agentic_traces',
    run_url: index ? 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/123' : undefined,
  }));
  const { rerender } = render(renderAt(row));
  expect(get('section strong').textContent).toContain('预览');
  expect($$('button')).toHaveLength(2);
  for (const button of $$('button')) {
    expect(button.textContent).not.toContain('预览');
    expect(button.getAttribute('aria-label')).not.toContain('预览');
  }
  rerender(renderAt(row, 350));
  expect(get('section').textContent).not.toContain('预览');
  rerender(renderAt(row, 300));
  expect(get('button').textContent).toContain('预览');
});

it('names both chip pools on just the mixed run, preserves its precision and respects private layouts', () => {
  const row = reading([350, 450], {
    gpu: 'sn50',
    name: 'SN50',
    hwKey: 'sn50_trt',
    precision: 'fp8',
  });
  const mixed = {
    ...row.points[0],
    disagg: true,
    num_prefill_gpu: 192,
    num_decode_gpu: 128,
    prefill_hw: 'b200',
    decode_hw: 'sn50',
  };
  row.points[0] = mixed;
  const { rerender } = render(
    <TargetMeasurements rows={[row]} speed={400} units="tok/$" onPoint={vi.fn()} />,
  );
  const [first, second] = $$('button');
  const pools = '192 × B200 prefill + 128 × SN50 decode · FP8';
  expect(first.getAttribute('aria-label')).toContain('Chips 320');
  expect(first.getAttribute('aria-label')).toContain(pools);
  expect(first.textContent).toContain(pools);
  expect(second.textContent).not.toContain('prefill');
  rerender(renderAt(row));
  expect(get('button').textContent).toContain('192 × B200 预填充 + 128 × SN50 解码 · FP8');
  const hidden = { ...mixed, model: Model.MiniMax_M4, physicalChips: 320 };
  rerender(renderAt({ ...row, points: [hidden, row.points[1]] }));
  expect(get('button').getAttribute('aria-label')).toContain('芯片数 —');
  expect(get('button').textContent).not.toContain('B200');
  expect(get('button').textContent).not.toContain('320');
});
