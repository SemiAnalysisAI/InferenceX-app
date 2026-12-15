// @test-environment jsdom
import { afterEach, expect, it, mock } from 'bun:test';

import { $, $$, click, contains, eventually, fakeLayout, get, render } from '@/test/dom';

import { makeMixedWorkloadDataset } from './test-fixture';

const dataset = makeMixedWorkloadDataset();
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
