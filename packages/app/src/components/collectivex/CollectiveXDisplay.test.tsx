// @test-environment jsdom
import { afterEach, expect, it, mock } from 'bun:test';

import { $, $$, click, contains, eventually, fakeLayout, get, render } from '@/test/dom';

import { makeMixedWorkloadDataset, makeCollectiveXSeries } from './test-fixture';

let dataset = makeMixedWorkloadDataset();
mock.module('@/hooks/api/use-collectivex', () => ({
  useCollectiveXRuns: () => ({ data: { runs: [dataset.run] } }),
  useCollectiveXRunDatasets: () => [{ data: dataset }],
  useCollectiveXChangelog: () => ({ data: { entries: [] } }),
}));

const { default: CollectiveXDisplay } = await import('./CollectiveXDisplay');

const model = () => get('[data-testid="collectivex-model-select"]');
const chart = () => get('[data-testid="collectivex-main-chart"]');
const versions = () =>
  $$('[data-testid="collectivex-known-version"]').map((item) => item.textContent);

afterEach(() => {
  dataset = makeMixedWorkloadDataset();
  window.history.replaceState(null, '', '/');
});

it('switches models without leaking series, measured versions, or coverage and omits the default from shares', async () => {
  window.history.replaceState(null, '', '/colx?cx_view=series');
  fakeLayout(1280);
  render(<CollectiveXDisplay />);
  expect(model().textContent).toBe('Kimi K3.1 Pro');
  expect($('[data-testid="collectivex-routing-select"]')).toBeNull();
  expect(get('dl').textContent).toContain('2/3');
  expect(versions()).toEqual(['kimi-build', '2.6']);
  expect(chart().textContent).toContain('DeepEP V2.6');
  await eventually(() => expect($$('.line-path', chart())).toHaveLength(2));

  click(model());
  click(await eventually(() => contains('[role="option"]', 'DeepSeek V4 Pro')));
  await eventually(() => expect(model().textContent).toBe('DeepSeek V4 Pro'));
  expect(window.location.search).toContain('cx_workload=deepseek-v4-pro');
  expect(get('dl').textContent).toContain('2/2');
  expect(versions()).toEqual(['deepseek-build']);
  expect(chart().textContent).not.toContain('Kimi K3.1 Pro');
  await eventually(() => expect($$('.line-path', chart())).toHaveLength(1));

  click(model());
  click(await eventually(() => contains('[role="option"]', 'Kimi K3.1 Pro')));
  await eventually(() => expect(window.location.search).toBe('?cx_view=series'));
});

it('restores a shared model before building range bands', async () => {
  window.history.replaceState(null, '', '/colx?cx_workload=deepseek-v4-pro');
  fakeLayout(1280);
  render(<CollectiveXDisplay />);
  expect(model().textContent).toBe('DeepSeek V4 Pro');
  expect(get('[data-testid="collectivex-workload-description"]').textContent).toContain(
    'uniform routing',
  );
  expect(chart().textContent).not.toContain('Kimi K3.1 Pro');
  await eventually(() => expect($$('[data-testid="collectivex-range-band"]')).toHaveLength(1));
});

it('restores EP16 from an old link and drops incompatible parameters on a model switch', async () => {
  window.history.replaceState(
    null,
    '',
    '/colx?cx_ep=16&cx_precision=fp8&cx_sku=b200&cx_view=series',
  );
  fakeLayout(1280);
  render(<CollectiveXDisplay />);
  expect(model().textContent).toBe('DeepSeek V4 Pro');
  expect(get('[data-testid="collectivex-ep-select"]').textContent).toBe('EP16');
  expect(chart().textContent).toContain('fp8');
  click(model());
  click(await eventually(() => contains('[role="option"]', 'Kimi K3.1 Pro')));
  await eventually(() => expect(window.location.search).toBe('?cx_sku=b200&cx_view=series'));
  expect(model().textContent).toBe('Kimi K3.1 Pro');
  expect(get('[data-testid="collectivex-ep-select"]').textContent).toBe('EP8');
});

it('keeps the inferred model when changing EP size removes the last unique filter', async () => {
  window.history.replaceState(null, '', '/colx?cx_precision=fp8');
  fakeLayout(1280);
  render(<CollectiveXDisplay />);
  expect(model().textContent).toBe('DeepSeek V4 Pro');
  expect(get('[data-testid="collectivex-ep-select"]').textContent).toBe('EP16');
  click(get('[data-testid="collectivex-ep-select"]'));
  click(await eventually(() => contains('[role="option"]', 'EP8')));
  await eventually(() => expect(window.location.search).toBe('?cx_workload=deepseek-v4-pro'));
  expect(model().textContent).toBe('DeepSeek V4 Pro');
  expect(get('[data-testid="collectivex-ep-select"]').textContent).toBe('EP8');
});

it('removes the Kimi-only backend and hidden legend state from a DeepSeek share', async () => {
  window.history.replaceState(
    null,
    '',
    '/colx?cx_backend=deepep-v26&cx_hidden=stale&cx_range_hidden=stale',
  );
  fakeLayout(1280);
  render(<CollectiveXDisplay />);
  expect(model().textContent).toBe('Kimi K3.1 Pro');
  click(model());
  click(await eventually(() => contains('[role="option"]', 'DeepSeek V4 Pro')));
  await eventually(() => expect(window.location.search).toBe('?cx_workload=deepseek-v4-pro'));
  expect(get('[data-testid="collectivex-backend-select"]').textContent).toBe('All');
  await eventually(() => expect($$('[data-testid="collectivex-range-band"]')).toHaveLength(1));
});

it.each([true, false])(
  'restores old hidden series and range IDs (DeepSeek only = %s)',
  async (single) => {
    const other = makeCollectiveXSeries();
    dataset.series = [dataset.series[0], other, ...(single ? [] : dataset.series.slice(1, 3))];
    if (single)
      dataset.coverage = dataset.coverage.filter((row) => row.workload === 'deepseek-v4-pro');
    const params = new URLSearchParams({
      cx_hidden: JSON.stringify(['/colx', 'decode:all:all', [`160:${other.series_id}`]]),
      cx_range_hidden: JSON.stringify([
        '/colx',
        'decode:all:all',
        ['160:nvidia_b200_ep8_range'],
        'only',
      ]),
    });
    window.history.replaceState(null, '', `/colx?${params}`);
    fakeLayout(1280);
    render(<CollectiveXDisplay />);
    expect(model().textContent).toBe('DeepSeek V4 Pro');
    await eventually(() => expect($$('[data-testid="collectivex-range-band"]')).toHaveLength(1));
    click(get('[data-testid="collectivex-view-select"]'));
    click(await eventually(() => contains('[role="option"]', 'Series')));
    await eventually(() => expect($$('.line-path', chart())).toHaveLength(1));
    click(get('[data-testid="collectivex-reset-filter"]'));
    await eventually(() => expect($$('.line-path', chart())).toHaveLength(2));
    expect(model().textContent).toBe('DeepSeek V4 Pro');
    if (!single) expect(window.location.search).toContain('cx_workload=deepseek-v4-pro');
  },
);

it('keeps unidentified shapes distinct without describing them as one model', async () => {
  for (const item of [...dataset.series, ...dataset.coverage]) item.workload = null;
  window.history.replaceState(null, '', '/colx');
  fakeLayout(1280);
  render(<CollectiveXDisplay />);
  expect(model().textContent).toBe('Unspecified model');
  expect($('[data-testid="collectivex-workload-description"]')).toBeNull();
  expect(get('dl').textContent).toContain('4/5');
  expect(chart().textContent).toContain('384 experts');
  expect(chart().textContent).toContain('896 experts');
  await eventually(() => expect($$('[data-testid="collectivex-range-band"]')).toHaveLength(2));
});
