// @test-environment jsdom
import { beforeEach, describe, expect, it, mock, vi } from 'bun:test';
import { click, get, render, contains } from '@/test/dom';
import { PairPicker, PairSummary } from './BenchmarkComparison';
import { compareAt, type Reading } from './benchmark-data';

mock.module('@/lib/analytics/analytics', () => ({ track: vi.fn() }));

let locale = 'en';
mock.module('@/lib/i18n/use-locale', () => ({ useLocale: () => locale }));

const pair = { subject: 'b300', baseline: 'b200' };
const prompt = '350 tok/s/user';

function reading(gpu: string, value: number, precision = 'fp4', label = 'SGLang'): Reading {
  const framework = label.toLowerCase();
  return {
    gpu,
    name: gpu.toUpperCase(),
    hwKey: `${gpu}_${framework}`,
    precision,
    framework,
    label,
    date: '2026-12-23',
    source: 'official',
    runIndex: null,
    preview: false,
    points: [
      { x: 300, y: value },
      { x: 400, y: value },
    ] as Reading['points'],
    value,
  };
}

const shared = [reading('b300', 100), reading('b200', 125)];
const mixed = [...shared, reading('b300', 150, 'fp4', 'vLLM')];

function show(rows: Reading[]) {
  render(<PairSummary comparison={compareAt(rows, pair)!} prompt={prompt} />);
  return get('h2').textContent;
}

function picker(rows: Reading[], speed = 350) {
  const onView = vi.fn();
  const { container } = render(
    <PairPicker
      selected={pair}
      names={new Map(rows.map((row) => [row.gpu, row.name]))}
      curves={rows}
      speed={speed}
      ranked={rows}
      units="tok/$"
      onView={onView}
    />,
  );
  return { container, onView };
}

beforeEach(() => {
  locale = 'en';
});

describe('accelerator comparison', () => {
  it('uses the higher estimate even if selecting only shared software would reverse the winner', () => {
    expect(show(mixed)).toBe('B300 leads by 20.0%');
    expect(get('p').textContent).toBe('Compared with B200 · 350 tok/s/user');
  });

  it('previews both accelerators and recomputes against the new baseline when swapped', () => {
    const { container, onView } = picker(mixed);
    const summary = get('[aria-live="polite"]');
    expect(summary.textContent).toMatch(/B300 vs B200.*\+20\.0%.*150 tok\/\$.*125 tok\/\$/su);
    expect(container.textContent).not.toMatch(/vLLM|SGLang|framework/u);
    click(get('button[aria-label="Swap accelerators"]'));
    expect(summary.textContent).toMatch(/B200 vs B300.*−16\.7%/u);
    click(contains('button', 'View comparison'));
    expect(onView).toHaveBeenCalledWith({ subject: 'b200', baseline: 'b300' }, 350);
  });

  it('only offers the closest speed on explicit confirmation', () => {
    const { container, onView } = picker(shared, 440);
    expect(container.textContent).toContain('No comparison at 440');
    expect(onView).not.toHaveBeenCalled();
    click(contains('button', 'Compare at 400 tok/s/user'));
    expect(onView).toHaveBeenCalledWith(pair, 400);
  });

  it('keeps a pair without any common speeds unavailable', () => {
    const { container } = picker([
      shared[0],
      { ...shared[1], points: shared[1].points.map((pt) => ({ ...pt, x: pt.x + 110 })) },
    ]);
    expect(container.textContent).toContain('no speeds in common');
    expect(contains('button', 'View comparison').hasAttribute('disabled')).toBe(true);
  });

  it('states a deficit without changing the denominator', () => {
    expect(show(shared)).toBe('B300 trails by 20.0%');
  });
  it('handles an exact tie', () => {
    expect(show([reading('b300', 125), shared[1]])).toBe('Even at this speed');
  });
  it('localizes the direction and magnitude', () => {
    locale = 'zh';
    expect(show(mixed)).toBe('B300 领先 20.0%');
  });
});
