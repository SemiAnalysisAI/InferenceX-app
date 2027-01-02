// @test-environment jsdom
import { expect, it } from 'bun:test';
import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';

import { Model } from '@/lib/catalog/data-mappings';
import { $$, click, contains, eventually, focus, get, press, render } from '@/test/dom';
import { createMockInferenceData } from '@/test/mock-providers';
import { TargetRunContext } from './TargetRunContext';
import { comparisonReadout, readoutAt } from './comparison-readout';

const model = Model.DeepSeek_V4_1_Flash;
const pair = { subject: 'b200', baseline: 'mi355x' };
const officialRows = [
  createMockInferenceData({ model, x: 300, y: 320 }),
  createMockInferenceData({ model, x: 400, y: 200 }),
  createMockInferenceData({ model, x: 500, y: 120 }),
  ...[399.999, 460].map((x, index) =>
    createMockInferenceData({
      model,
      hwKey: 'mi355x_vllm',
      framework: 'vllm',
      x,
      y: index ? 160 : 280,
      actualDate: '2025-02-19',
      physicalChips: 4,
    }),
  ),
];
const readout = (rows = officialRows, accelerators: typeof pair | null = pair) =>
  comparisonReadout(
    { source: 'official', target: 400, pair: accelerators },
    { officialRows: rows, overlayRows: [] },
    model,
    {},
  )!;
const props = { metric: 'y_tokensPerDollarH', memoryBasis: 'provisioned' } as const;
const runs = () => get<HTMLDetailsElement>('[data-testid="benchmark-runs"]');
const labels = () =>
  $$('section button', runs()).map((button) => button.getAttribute('aria-label'));
const dialog = '[role="dialog"]';

it('uses the selected overlay on every series marker without borrowing official colors', () => {
  const run = 'https://github.com/org/repo/actions/runs/101';
  const custom = comparisonReadout(
    { source: run, target: 400, pair },
    { officialRows, overlayRows: officialRows.map((row) => ({ ...row, run_url: run })) },
    model,
    { [run]: 0 },
  )!;
  render(<TargetRunContext {...props} readout={custom} />);
  const markers = $$('section svg[color]');
  expect(markers).toHaveLength(3);
  for (const node of markers) expect(node.getAttribute('color')).toBe('var(--overlay-run-0)');
});

it('opens the pair in comparison order, distinguishing exact runs from nearby samples as speed changes', () => {
  const initial = readout();
  const view = render(<TargetRunContext {...props} readout={initial} />);
  expect(runs().open).toBe(true);
  expect(get('summary').textContent).toContain('Nearest measurements');
  expect(get('summary').textContent).toContain('400 tok/s/user');
  expect($$('section').map((row) => row.getAttribute('aria-label'))).toEqual(['B200', 'MI355X']);
  expect(labels()).toEqual([
    expect.stringMatching(/B200, P90 speed 400\.00 .*At target/u),
    expect.stringMatching(/MI355X, P90 speed 399\.999 .*Below target/u),
    expect.stringMatching(/MI355X, P90 speed 460\.00 .*Above target/u),
  ]);
  view.rerender(<TargetRunContext {...props} readout={readoutAt(initial, 460)!} />);
  expect(get('summary').textContent).toContain('460 tok/s/user');
  expect(labels()).toEqual([
    expect.stringMatching(/B200, P90 speed 400\.00 .*Below target/u),
    expect.stringMatching(/B200, P90 speed 500\.00 .*Above target/u),
    expect.stringMatching(/MI355X, P90 speed 460\.00 .*At target/u),
  ]);
  click(get('summary'));
  expect(runs().open).toBe(false);
  expect(contains('h3', 'All measurements').closest('details')).toBeNull();
});

it('opens the actual measurement by keyboard and returns focus on Escape', async () => {
  render(<TargetRunContext {...props} readout={readout()} />);
  const trigger = contains('section button', '399.999');
  focus(trigger);
  press('enter');
  const sheet = await eventually(() => get(dialog));
  expect(document.activeElement).toBe(contains('h2', 'Run details', sheet));
  expect(sheet.textContent).toContain('MI355X');
  const field = (name: string) => contains('dt', name, sheet).nextElementSibling?.textContent;
  expect(field('P90 speed')).toBe('399.999 tok/s/user');
  expect(field('Calculated')).toBe('280 tok/$');
  expect(field('Chips')).toBe('4');
  expect(field('Test date')).toBe('19 Feb 2025');
  press('esc');
  await eventually(() => expect(document.activeElement).toBe(trigger));
  expect($$(dialog).length).toBe(0);
});

it('starts with the ranking collapsed and shows the leading chip’s measurements in Chinese', async () => {
  render(
    <PathnameContext.Provider value="/zh/infx/inference/deepseek-v41-flash">
      <TargetRunContext {...props} metric="y_tpPerGpu" readout={readout(officialRows, null)} />
    </PathnameContext.Provider>,
  );
  expect(runs().open).toBe(false);
  expect(get('h3').textContent).toBe('全部实测数据');
  click(contains('summary', '相邻实测数据'));
  expect(runs().open).toBe(true);
  expect($$('section')).toHaveLength(1);
  expect(get('section').getAttribute('aria-label')).toBe('MI355X');
  const trigger = contains('section button', '460.00');
  click(trigger);
  const sheet = await eventually(() => get(dialog));
  expect(sheet.textContent).toContain('测试详情');
  expect(sheet.textContent).toContain('160 tok/s/chip');
  expect(sheet.textContent).not.toContain('$');
  click(get('button[aria-label="关闭"]', sheet));
  await eventually(() => expect(document.activeElement).toBe(trigger));
  expect($$(dialog).length).toBe(0);
});

it('closes a run that stays on the same curve but no longer brackets the target', () => {
  const initial = readout();
  const view = render(<TargetRunContext {...props} readout={initial} />);
  click(contains('section button', '399.999'));
  expect(get(dialog).textContent).toContain('399.999 tok/s/user');
  view.rerender(<TargetRunContext {...props} readout={readoutAt(initial, 460)!} />);
  expect(runs().textContent).not.toContain('399.999');
  expect($$(dialog).length).toBe(0);
});

it('dismisses an obsolete run when a fresh snapshot replaces it at the same speed', async () => {
  const view = render(<TargetRunContext {...props} readout={readout()} />);
  click(contains('section button', '399.999'));
  expect(get(dialog).textContent).toContain('280 tok/$');
  const refreshed = officialRows.map((row) =>
    row.x === 399.999 ? { ...row, y: 310, actualDate: '2025-02-24' } : row,
  );
  view.rerender(<TargetRunContext {...props} readout={readout(refreshed)} />);
  await eventually(() => expect($$(dialog).length).toBe(0));
  // Returning to cached data must not resurrect the old dialog.
  view.rerender(<TargetRunContext {...props} readout={readout()} />);
  expect($$(dialog).length).toBe(0);
  view.rerender(<TargetRunContext {...props} readout={readout(refreshed)} />);
  const replacement = contains('section button', '399.999');
  expect(replacement.textContent).toContain('24 Feb 2025');
  click(replacement);
  expect(get(dialog).textContent).toContain('310 tok/$');
  expect(get(dialog).textContent).not.toContain('280 tok/$');
});
