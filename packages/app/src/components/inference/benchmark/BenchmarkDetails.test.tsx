// @test-environment jsdom
import { afterEach, describe, expect, it, mock, vi } from 'bun:test';

import type { InferenceData } from '@/components/inference/types';
import { getGpuSpecs } from '@/lib/catalog/constants';
import { Model } from '@/lib/catalog/data-mappings';
import { BenchmarkPlot } from './BenchmarkPlot';
import { $$, click, contains, get, render } from '@/test/dom';
import { ComparisonTable, PointDetails, Rates } from './BenchmarkDetails';
import { TargetMeasurements } from './TargetMeasurements';
import { compareAt, type Reading } from './benchmark-data';

let locale: 'en' | 'zh' = 'en';
mock.module('@/lib/i18n/use-locale', () => ({ useLocale: () => locale }));
mock.module('@/lib/analytics/analytics', () => ({ track: vi.fn() }));
afterEach(() => {
  locale = 'en';
});

const metric = { y: 150, roof: false };
const point: InferenceData = {
  hwKey: 'b300_vllm',
  framework: 'vllm',
  precision: 'fp4',
  date: '2026-12-23~r123~1of2',
  actualDate: '2026-11-13',
  tp: 4,
  physicalChips: 12,
  conc: 32,
  x: 300,
  y: 150,
  tpPerGpu: metric,
  tpPerMw: metric,
  costh: metric,
  costr: metric,
  costhi: metric,
  costri: metric,
};
const subject: Reading = {
  gpu: 'b300',
  name: 'B300',
  hwKey: point.hwKey,
  framework: 'vllm',
  label: 'vLLM',
  precision: 'fp4',
  date: '2026-12-23',
  source: 'official',
  runIndex: null,
  preview: true,
  points: [point, { ...point, x: 400, y: 100, actualDate: undefined }],
  value: 125,
};

const offloadDetails = (values: Partial<InferenceData>) => (
  <PointDetails point={{ ...point, ...values }} row={subject} units="tok/$" />
);

describe('accelerator benchmark evidence', () => {
  it('keeps published chip rates when a pricing preview drops a curve from the ranking', () => {
    const dropped = { ...subject, gpu: 'gb300', hwKey: 'gb300_tilert' };
    const { container } = render(
      <Rates tcoBasis="external" pair={null} curves={[subject]} reference={[subject, dropped]} />,
    );
    expect($$('tbody th').map((cell) => cell.textContent)).toEqual(['B300', 'GB300 NVL72']);
    expect(container.textContent).toContain('No estimate with this pricing · GB300 NVL72');
    const rates = getGpuSpecs('gb300');
    expect($$('tbody tr:last-child td').map((cell) => cell.textContent)).toEqual([
      `$${rates.costh.toFixed(2)}`,
      `$${rates.costr.toFixed(2)}`,
    ]);
  });

  it('shows a linked pair in order without prior curves and avoids an empty rates table', () => {
    locale = 'zh';
    const pair = { subject: 'gb300', baseline: 'gb200' };
    const { container, rerender } = render(
      <Rates tcoBasis="external" pair={pair} curves={[]} reference={[]} />,
    );
    expect($$('tbody th').map((cell) => cell.textContent)).toEqual(['GB300 NVL72', 'GB200 NVL72']);
    expect(container.textContent).toContain('此计价方式下暂无估算值 · GB300 NVL72、GB200 NVL72');
    rerender(<Rates tcoBasis="external" pair={null} curves={[]} reference={[]} />);
    expect(container.querySelector('table')).toBeNull();
    expect(container.textContent).toContain('当前条件下没有可用的曲线。');
  });

  it('keeps the speed scale and both accelerator lines as the eligible result changes', () => {
    const baseline = {
      ...subject,
      gpu: 'b200',
      name: 'B200',
      hwKey: 'b200_vllm',
      preview: false,
      points: [
        { ...point, x: 380 },
        { ...point, x: 430, y: 100 },
      ],
    };
    const other = {
      ...baseline,
      framework: 'sglang',
      label: 'SGLang',
      hwKey: 'b200_sglang',
      points: subject.points,
    };
    const props = {
      pairMode: true,
      anchor: 350,
      maximum: 1800,
      committed: 350,
      onSpeed: vi.fn(),
    };
    const { rerender } = render(<BenchmarkPlot {...props} curves={[subject, other]} speed={350} />);
    const ruler = get('input[type="range"]');
    expect([ruler.getAttribute('min'), ruler.getAttribute('max')]).toEqual(['275', '425']);
    rerender(<BenchmarkPlot {...props} curves={[subject, baseline]} speed={390} />);
    expect(get('input[type="range"]')).toBe(ruler);
    expect([ruler.getAttribute('min'), ruler.getAttribute('max')]).toEqual(['275', '425']);
    expect(ruler.getAttribute('aria-valuetext')).toBe('390 tok/s/user');
    expect($$('svg .dot-group')).toHaveLength(2);
    expect(get('svg').textContent).toContain('B300');
    expect(get('svg').textContent).toContain('B200');
  });

  it('keeps the preview marker below wrapped accelerator names at a shared endpoint', () => {
    const props = {
      curves: ['Vera Rubin NVL72', 'OpenAI Jalapeño', 'Trainium3 PDS'].map((name) => ({
        ...subject,
        name,
      })),
      pairMode: false,
      anchor: 350,
      maximum: 1800,
      committed: 350,
      speed: 350,
      onSpeed: vi.fn(),
    };
    const { rerender } = render(<BenchmarkPlot {...props} />);
    const labels = $$('svg .dot-group text');
    expect(labels.map((label) => [...label.childNodes].map((node) => node.textContent))).toEqual([
      ['Vera Rubin', 'Preview'],
      ['OpenAI', 'Jalapeño', 'Preview'],
      ['Trainium3', 'PDS', 'Preview'],
    ]);
    const [first, second, third] = labels.map((label) => Number(label.getAttribute('y')));
    expect(Math.min(second - first, third - second)).toBeGreaterThanOrEqual(3 * 14);
    locale = 'zh';
    rerender(<BenchmarkPlot {...props} />);
    expect($$('svg .dot-group text tspan:last-child').map((node) => node.textContent)).toEqual([
      '预览',
      '预览',
      '预览',
    ]);
  });

  it('keeps the measurement date and chip count from the list through to the selected run', () => {
    const onPoint = vi.fn();
    const { rerender, container } = render(
      <TargetMeasurements rows={[subject]} speed={350} units="tok/$" onPoint={onPoint} />,
    );
    const [first, second] = $$('section button');
    expect(first.textContent).toContain('13 Nov 2026');
    expect(first.getAttribute('aria-label')).toBe(
      'B300, P90 speed 300.00 tok/s/user, Calculated 150 tok/$, Chips 12, Test date 13 Nov 2026, Below target, −50.00 tok/s/user',
    );
    expect(second.textContent).toContain('23 Dec 2026');
    expect(container.textContent).not.toContain('~r');
    expect(contains('span', '12', first).textContent).toBe('12');
    click(first);
    expect(onPoint).toHaveBeenCalledWith({ point, row: subject });
    rerender(<PointDetails point={point} row={subject} units="tok/$" />);
    expect(contains('dt', 'Calculated').nextElementSibling?.textContent).toBe('150 tok/$');
    expect(contains('dt', 'Test date').nextElementSibling?.textContent).toBe('13 Nov 2026');
    expect(contains('dt', 'Chips').nextElementSibling?.textContent).toBe('12');
    expect(container.textContent).not.toContain('23 Dec 2026');
  });

  it('announces the units and the selected measurement in Chinese', () => {
    locale = 'zh';
    render(
      <TargetMeasurements rows={[subject]} speed={300} units="tok/s/chip" onPoint={vi.fn()} />,
    );
    const label = get('section button').getAttribute('aria-label');
    expect(label).toContain('B300，P90 速度 300.00 tok/s/user，实测值 150 tok/s/chip，芯片数 12');
    expect(label).toContain('测试日期');
  });

  it('uses the declared KV offload tier before legacy flags, preserving an unknown state', () => {
    const { rerender, container } = render(
      offloadDetails({ kv_offloading: 'dram', offload_mode: 'off' }),
    );
    expect(contains('dt', 'KV offload').nextElementSibling?.textContent).toBe('On');
    rerender(offloadDetails({ kv_offloading: 'none', offload_mode: 'on' }));
    expect(contains('dt', 'KV offload').nextElementSibling?.textContent).toBe('Off');
    rerender(offloadDetails({ offload_mode: 'on' }));
    expect(contains('dt', 'KV offload').nextElementSibling?.textContent).toBe('On');
    rerender(offloadDetails({}));
    expect(container.textContent).not.toContain('KV offload');
  });

  it('keeps a stitched run’s router label local to the selected measurement', () => {
    const row = { ...subject, label: 'SMG vLLM' };
    const { rerender, container } = render(
      <PointDetails point={{ ...point, router_name: 'smg' }} row={row} units="tok/$" />,
    );
    expect(container.textContent).toContain('SMG vLLM');
    rerender(<PointDetails point={point} row={row} units="tok/$" />);
    expect(container.textContent).toContain('vLLM');
    expect(container.textContent).not.toContain('SMG');
  });

  it('distinguishes an official preview from a published point on the same curve and an overlay', () => {
    const sample = {
      ...point,
      model: Model.Qwen3_8_Flash_Next,
      hwKey: 'vr200_dynamo-sglang',
      framework: 'dynamo-sglang',
      benchmark_type: 'agentic_traces',
    };
    const row = { ...subject, name: 'VR200', gpu: 'vr200', hwKey: sample.hwKey };
    const { rerender, container } = render(<PointDetails point={sample} row={row} units="tok/$" />);
    expect(container.textContent).toContain('Preview');
    const run_url = 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/123';
    rerender(<PointDetails point={{ ...sample, run_url }} row={row} units="tok/$" />);
    expect(container.textContent).not.toContain('Preview');
    expect(get('a').getAttribute('href')).toBe(run_url);
    rerender(<PointDetails point={sample} row={{ ...row, runIndex: 0 }} units="tok/$" />);
    expect(container.textContent).not.toContain('Preview');
    const stitched = { ...row, points: [sample, { ...sample, x: 400, run_url }] };
    const best = { subject: stitched, baseline: { ...subject, preview: false }, change: 0 };
    const summary = (speed: number) => (
      <ComparisonTable speed={speed} best={best} units="tok/$" onSelect={vi.fn()} />
    );
    rerender(summary(350));
    expect($$('dt')[0].textContent).toContain('Preview');
    rerender(summary(400));
    expect($$('dt')[0].textContent).not.toContain('Preview');
  });

  it('distinguishes an exact run from an estimate on the other accelerator', () => {
    const testPoint = { ...point, hwKey: 'b200_vllm' };
    const baseline = {
      ...subject,
      gpu: 'b200',
      name: 'B200',
      hwKey: testPoint.hwKey,
      points: [testPoint, { ...testPoint, x: 350, y: 100 }],
      value: 100,
    };
    const best = compareAt([subject, baseline], { subject: 'b300', baseline: 'b200' })!;
    const summary = (units: string) => (
      <ComparisonTable speed={350} best={best} units={units} onSelect={vi.fn()} />
    );
    const { container, rerender } = render(summary('tok/s/chip'));
    const labels = () => $$('dt', container).map((label) => label.textContent);
    expect(labels()[0]).toMatch(/B300.*Estimate.*Multiple dates/u);
    expect(labels()[1]).toMatch(/B200.*Measured.*13 Nov 2026/u);
    rerender(summary('tok/$'));
    expect(labels()[1]).toMatch(/B200.*Calculated.*13 Nov 2026/u);
    locale = 'zh';
    rerender(summary('tok/s/chip'));
    expect(labels()[0]).toContain('估算值');
    expect(labels()[1]).toContain('实测值');
  });

  it('identifies accelerators and keeps the configurations inside the measurement sheet', () => {
    const baseline = {
      ...subject,
      gpu: 'b200',
      name: 'B200',
      hwKey: 'b200_sglang',
      framework: 'sglang',
      label: 'SGLang',
      precision: 'fp8',
      preview: false,
      value: 100,
      points: [],
    };
    const unreleased = {
      ...subject,
      points: subject.points.map((run) => ({ ...run, model: Model.MiniMax_M4 })),
    };
    const best = compareAt([unreleased, baseline], { subject: 'b300', baseline: 'b200' })!;
    const onSelect = vi.fn();
    const { container } = render(
      <ComparisonTable speed={350} best={best} units="tok/$" onSelect={onSelect} />,
    );
    const [left, right] = $$('dt');
    expect(left.textContent).toContain('B300');
    expect(left.textContent).toContain('FP4');
    expect(left.textContent).toContain('Multiple dates');
    expect(left.textContent).toContain('Preview');
    expect(right.textContent).toContain('B200');
    expect(right.textContent).toContain('FP8');
    expect(right.textContent).not.toContain('Preview');
    expect(container.textContent).not.toMatch(/vLLM|SGLang/u);
    expect($$('dd').map((x) => x.textContent)).toEqual(['125 tok/$', '100 tok/$']);
    click(contains('button', 'View measurements'));
    expect(onSelect).toHaveBeenCalledWith(best);
  });
});
