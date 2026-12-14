// @test-environment jsdom
import { buildDatasetFromNeutral } from '@semianalysisai/inferencex-db/collectivex/reader';
import {
  makeSwapDoc,
  swapMatrix,
  swapMeta,
} from '@semianalysisai/inferencex-db/collectivex/swap-test-fixture';
import { afterEach, expect, it } from 'bun:test';

import { buildShareUrl } from '@/lib/routing/url-state';
import { $, $$, click, contains, eventually, fakeLayout, get, render } from '@/test/dom';

import { CollectiveXSwapSection } from './CollectiveXSwapSection';

const points = () => $$('[data-testid="collectivex-swap-chart"] .point');
const legendBoxes = () =>
  $$<HTMLInputElement>('[data-testid="chart-legend"] input[type="checkbox"]');
const selectedOption = (name: string) =>
  get(`[data-testid="swap-${name}"] [aria-selected="true"]`).textContent;

afterEach(() => {
  window.history.replaceState(null, '', '/');
});

it('restores a shared swap view and ignores unsupported control values', () => {
  window.history.replaceState(
    null,
    '',
    '/colx?cx_suite=swap&cx_swap_view=unknown&cx_swap_metric=latency',
  );
  const dataset = buildDatasetFromNeutral(swapMatrix, [makeSwapDoc()], swapMeta);
  const mount = () =>
    render(
      <CollectiveXSwapSection
        datasets={[dataset]}
        runIndexById={new Map([[dataset.run.run_id, 0]])}
      />,
    );
  fakeLayout(1280);
  mount();
  expect(selectedOption('view')).toBe('Best by SKU');
  expect(selectedOption('metric')).toBe('Latency');
  click(contains('[data-testid="swap-view"] *', 'Series'));
  click(contains('[data-testid="swap-percentile"] *', 'p95'));
  const shared = new URL(buildShareUrl());
  expect(shared.searchParams.get('cx_suite')).toBe('swap');
  window.history.replaceState(null, '', shared.href);
  mount();
  expect(selectedOption('view')).toBe('Series');
  expect(selectedOption('percentile')).toBe('p95');
  expect(selectedOption('metric')).toBe('Latency');
  click(contains('[data-testid="swap-view"] *', 'Best by SKU'));
  expect(window.location.search).not.toContain('cx_swap_view');
});

const view = (label: string) => click(contains('[data-testid="swap-view"] *', label));
const active = () => legendBoxes().filter((box) => box.checked);

it('includes every block count when isolating or restoring a partially visible SKU', () => {
  const doc = makeSwapDoc();
  doc.cases.push({ ...doc.cases[0], num_blocks: 4, payload_bytes: 4096 });
  const datasets = ['170', '171'].map((run_id) =>
    buildDatasetFromNeutral(swapMatrix, [doc], { ...swapMeta, run_id }),
  );
  fakeLayout(1280);
  render(
    <CollectiveXSwapSection
      datasets={datasets}
      runIndexById={new Map(datasets.map((d, i) => [d.run.run_id, i]))}
    />,
  );
  view('Series');
  expect(active()).toHaveLength(4);
  click(get('[data-legend-remove]'));
  expect(active()).toHaveLength(3);
  view('Best by SKU');
  click(legendBoxes()[0]);
  view('Series');
  expect(active()).toHaveLength(2);
  click(active()[0]);
  expect(active()).toHaveLength(1);
  view('Best by SKU');
  click(active()[0]);
  expect(window.location.search).not.toContain('cx_swap_hidden');
  view('Series');
  expect(active()).toHaveLength(4);
});

it('keeps comparison runs independently toggleable and distinguishes their lines', async () => {
  const datasets = ['170', '171'].map((run_id) =>
    buildDatasetFromNeutral(swapMatrix, [makeSwapDoc()], { ...swapMeta, run_id }),
  );
  fakeLayout(1280);
  render(
    <CollectiveXSwapSection
      datasets={datasets}
      runIndexById={
        new Map([
          ['170', 0],
          ['171', 1],
        ])
      }
    />,
  );
  await eventually(() => expect(points()).toHaveLength(4));
  const lines = $$('[data-testid="collectivex-swap-chart"] .line-path');
  expect(lines).toHaveLength(2);
  expect(lines[0].getAttribute('stroke-dasharray')).not.toBe(
    lines[1].getAttribute('stroke-dasharray'),
  );
  expect(get('[data-testid="swap-roofline-legend"]').textContent).toContain('64 GB/s');
  const rooflines = $$('.roofline-path');
  expect(rooflines).toHaveLength(1);
  expect(rooflines[0].getAttribute('d')).toMatch(/^M[\d.]+,(?<y>[\d.]+)L[\d.]+,\k<y>$/);
  click(contains('[data-testid="swap-metric"] *', 'Latency'));
  await eventually(() => expect($('[data-testid="swap-roofline-legend"]')).toBeNull());
  click(contains('[data-testid="swap-metric"] *', 'Bandwidth'));
  const target = legendBoxes()[1].id;
  click(legendBoxes()[1]);
  await eventually(() => expect(points()).toHaveLength(2));
  const selected = () => legendBoxes().find((box) => box.checked)!;
  expect(selected().id).toBe(target);
  expect($('[data-legend-remove]')).toBeNull();
  expect(window.location.search).toContain('cx_swap_hidden');
  click(selected());
  await eventually(() => expect(points()).toHaveLength(4));
  expect(window.location.search).not.toContain('cx_swap_hidden');
  const removed = legendBoxes()[0].id;
  click(get('[data-legend-remove]'));
  await eventually(() => expect(points()).toHaveLength(2));
  expect(selected().id).not.toBe(removed);
  expect($('[data-legend-remove]')).toBeNull();
});
