// @test-environment jsdom
import { buildDatasetFromNeutral } from '@semianalysisai/inferencex-db/collectivex/reader';
import {
  makeSwapDoc,
  makeSwapRequestedCase,
  swapMatrix,
  swapMeta,
} from '@semianalysisai/inferencex-db/collectivex/swap-test-fixture';
import { afterEach, expect, it, mock } from 'bun:test';

import { buildShareUrl } from '@/lib/routing/url-state';
import { $, $$, click, press, contains, eventually, fakeLayout, get, render } from '@/test/dom';

mock.module('@/lib/i18n/use-locale', () => ({
  useLocale: () => (window.location.pathname.startsWith('/zh/') ? 'zh' : 'en'),
}));
const { CollectiveXSwapSection } = await import('./CollectiveXSwapSection');

const points = () => $$('[data-testid="collectivex-swap-chart"] .point');
const labels = () => $$<HTMLLabelElement>('[data-testid="chart-legend"] label');
const legendBoxes = () =>
  $$<HTMLInputElement>('[data-testid="chart-legend"] input[type="checkbox"]');
const selectedOption = (name: string) =>
  get(`[data-testid="swap-${name}"] [aria-pressed="true"]`).textContent;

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

it.each(['/colx', '/zh/colx'])(
  'disambiguates swap pools before hiding series, with localized bandwidth and units on %s',
  async (path) => {
    const zh = path.startsWith('/zh');
    const pools = ['mi300x', 'mi300x-tw'];
    const dataset = buildDatasetFromNeutral(
      { ...swapMatrix, requested_cases: pools.map((sku) => makeSwapRequestedCase(sku)) },
      pools.map((sku) => makeSwapDoc(sku)),
      swapMeta,
    );
    window.history.replaceState(null, '', `${path}?cx_suite=swap&cx_swap_percentile=p99`);
    fakeLayout(1280);
    render(<CollectiveXSwapSection datasets={[dataset]} runIndexById={new Map([['170', 0]])} />);
    const controls = ['view', 'metric', 'direction', 'layout', 'percentile'];
    expect(
      controls.map((key) => get(`[data-testid=swap-${key}]`).getAttribute('aria-label')),
    ).toEqual(
      zh
        ? ['视图', '指标', '方向', '布局', '延迟分位点']
        : ['View', 'Metric', 'Direction', 'Layout', 'Latency percentile'],
    );
    const names = zh
      ? ['MI300X（mi300x）', 'MI300X（mi300x-tw）']
      : ['MI300X (mi300x)', 'MI300X (mi300x-tw)'];
    expect(labels().map((l) => l.textContent)).toEqual(names);
    expect(get('[data-testid="swap-roofline-legend"]').textContent).toContain(
      zh ? '标称硬件带宽参考线：' : 'Nominal hardware roofline: ',
    );
    const chart = get('[data-testid="collectivex-swap-chart"]');
    await eventually(() =>
      expect(chart.textContent).toContain(zh ? '按 p99 延迟计算（GB/s）' : 'at p99 latency (GB/s)'),
    );
    view(zh ? '按 SKU 显示范围' : 'Range by SKU');
    expect(labels().map((l) => l.textContent)).toEqual(names);
    click(points()[0]);
    await eventually(() =>
      expect(document.body.textContent).toContain(
        zh ? '可见序列的取值范围' : 'Range Across Visible Series',
      ),
    );
    expect(document.body.textContent).toContain('0.064 GB/s – 0.064 GB/s');
    view(zh ? '序列' : 'Series');
    const block = zh ? '1 个块' : '1 block';
    const caption = get(
      'figcaption [data-testid=collectivex-swap-legend-caption]',
      chart,
    ).textContent;
    expect(caption.split(block)).toHaveLength(2);
    for (const name of names) expect(caption).toContain(name);
    expect(labels().map((l) => l.title)).toEqual(names.map((name) => `${name} · ${block}`));
    click(get('[data-legend-remove]'));
    await eventually(() => expect(points()).toHaveLength(2));
    expect(labels().map((l) => l.textContent)).toEqual(names);
    expect(legendBoxes()[1].checked).toBe(true);
    click(points()[0]);
    await eventually(() =>
      expect(document.body.textContent).toContain(
        zh ? '复制的有效载荷：1 KiB' : 'Copied payload: 1 KiB',
      ),
    );
    expect(document.body.textContent).toContain(`${names[1]} · ${block}`);
    click(contains('[data-testid="swap-metric"] *', zh ? '延迟' : 'Latency'));
    await eventually(() =>
      expect(chart.textContent).toContain(
        zh ? '延迟 · p99（µs，对数）' : 'Latency · p99 (µs, log)',
      ),
    );
  },
);

it('uses singular sample and skipped combination labels', async () => {
  const dataset = buildDatasetFromNeutral(swapMatrix, [makeSwapDoc()], swapMeta);
  dataset.swap_blocks![0].points[0].sample_count = 1;
  window.history.replaceState(null, '', '/colx?cx_suite=swap&cx_swap_view=series');
  fakeLayout(1280);
  render(<CollectiveXSwapSection datasets={[dataset]} runIndexById={new Map([['170', 0]])} />);
  expect(document.body.textContent).toContain('1 combination excluded');
  click(await eventually(() => get('[data-testid="collectivex-swap-chart"] .point')));
  await eventually(() =>
    expect(document.body.textContent).toContain('1 sample · Correctness verified'),
  );
});

it.each(['series', 'range'])(
  'keeps swap %s swatches stable when a pool drops out and clears pinned focus',
  async (mode) => {
    const pools = ['b200-nscale', 'h200-dgxc'];
    const dataset = buildDatasetFromNeutral(
      { ...swapMatrix, requested_cases: pools.map((s) => makeSwapRequestedCase(s)) },
      pools.map((s) => makeSwapDoc(s)),
      swapMeta,
    );
    const h200 = dataset.swap_blocks!.find((result) => result.sku === 'h200-dgxc')!;
    h200.points.push({ ...h200.points[0], direction: 'd2h' });
    window.history.replaceState(null, '', `/colx?cx_suite=swap&cx_swap_view=${mode}`);
    fakeLayout(360);
    render(<CollectiveXSwapSection datasets={[dataset]} runIndexById={new Map([['170', 0]])} />);
    const svg = get('[data-testid=collectivex-swap-chart] svg[data-testid=d3-chart-svg]');
    const h200Line = () => $$('.line-path', svg).find((l) => l.dataset.lineKey?.includes('h200'))!;
    await eventually(() => expect(h200Line()).toBeDefined());
    const before = h200Line().getAttribute('stroke');
    const dash = h200Line().getAttribute('stroke-dasharray');
    expect(new Set($$('.line-path', svg).map((l) => l.getAttribute('stroke'))).size).toBe(2);
    press('Enter', points()[0]);
    await eventually(() => expect($('[data-testid=point-details-panel]')).not.toBeNull());
    expect(points().some((p) => p.style.opacity === '0.15')).toBe(true);
    press('Escape', points()[0]);
    await eventually(() => expect(points().every((p) => p.style.opacity === '')).toBe(true));
    expect(points()[0].getAttribute('r')).toBe('3.5');
    const direction = get('[data-testid=swap-direction]');
    expect(direction.getAttribute('role')).toBe('group');
    expect(direction.closest('fieldset')?.querySelector('legend')?.textContent).toBe('Direction');
    click(contains('[data-testid=swap-direction] button', 'GPU → CPU'));
    await eventually(() => expect(points()).toHaveLength(1));
    expect(h200Line().getAttribute('stroke')).toBe(before);
    expect(h200Line().getAttribute('stroke-dasharray')).toBe(dash);
    click(contains('[data-testid=swap-direction] button', 'GPU → GPU'));
    expect($$('.x-axis, .y-axis, .point', svg)).toHaveLength(0);
    expect(get('[role=status]').textContent).toContain('No measured');
    click(contains('[data-testid=swap-layout] button', 'Random'));
    click(contains('[data-testid=swap-metric] button', 'Latency'));
    click(contains('[data-testid=swap-percentile] button', 'p99'));
    await eventually(() => expect($$('.y-axis .tick', svg).length).toBeGreaterThan(1));
    expect(get('[data-testid=collectivex-swap-chart] svg[data-testid=d3-chart-svg]')).toBe(svg);
    expect($('[data-testid=swap-roofline-legend]')).toBeNull();
    click(points()[0]);
    await eventually(() =>
      expect(get('[data-testid=point-details-panel]').textContent).toContain('8.000'),
    );
  },
);

it.each(['/colx', '/zh/colx'])(
  'distinguishes seeds and partially visible SKUs in swap details on %s',
  (path) => {
    const zh = path.startsWith('/zh');
    const doc = makeSwapDoc();
    doc.cases.unshift({ ...doc.cases[0], seed: 7 });
    const dataset = buildDatasetFromNeutral(swapMatrix, [doc], swapMeta);
    window.history.replaceState(null, '', `${path}?cx_suite=swap&cx_swap_view=series`);
    fakeLayout(1280);
    render(<CollectiveXSwapSection datasets={[dataset]} runIndexById={new Map([['170', 0]])} />);
    const count = zh ? '1 个块' : '1 block';
    expect(get('[data-testid=collectivex-swap-legend-caption]').textContent).toBe(
      `H200 · ${count} · #1 = seed 0 · #2 = seed 7`,
    );
    expect(labels().map((l) => l.textContent)).toEqual(['seed 0', 'seed 7']);
    expect(labels().map((l) => l.title)).toEqual(
      [0, 7].map((n) => `H200 · ${zh ? '1 个块' : '1 block'} · seed ${n}`),
    );
    expect(new Set($$('.line-path').map((l) => l.getAttribute('stroke'))).size).toBe(2);
    view(zh ? '按 SKU 显示范围' : 'Range by SKU');
    expect(get('[data-testid=collectivex-swap-legend-caption]').textContent).toBe(count);
    click(points()[0]);
    const panel = get('[data-testid=point-details-panel]');
    expect(panel.textContent).toContain('seed 0');
    expect(panel.textContent).toContain('seed 7');
    expect(panel.textContent).toContain(zh ? '可见序列的取值范围' : 'Range Across Visible Series');
    press('Escape', points()[0]);
    view(zh ? '按 SKU 显示最佳' : 'Best by SKU');
    expect(get('[data-testid=collectivex-swap-legend-caption]').textContent).toBe(count);
    click(points()[0]);
    expect(get('[data-testid=point-details-panel]').textContent).toContain(
      zh ? '最佳 · 1 个块 · seed 0、1 个块 · seed 7' : 'Best · 1 block · seed 0, 1 block · seed 7',
    );
    press('Escape', points()[0]);
    view(zh ? '序列' : 'Series');
    click(get('[data-legend-remove]'));
    view(zh ? '按 SKU 显示最佳' : 'Best by SKU');
    expect(labels()[0].textContent).toContain('1/2');
    expect(document.body.textContent).toContain(zh ? '可见序列' : 'visible series');
  },
);

it('applies a legacy swap legend entry to all successor seeds', () => {
  const doc = makeSwapDoc();
  doc.cases.push(
    { ...doc.cases[0], seed: 7 },
    { ...doc.cases[0], num_blocks: 4, payload_bytes: 4096 },
  );
  const dataset = buildDatasetFromNeutral(swapMatrix, [doc], swapMeta);
  const params = new URLSearchParams({
    cx_suite: 'swap',
    cx_swap_view: 'series',
    cx_swap_hidden: JSON.stringify(['/colx', '', ['170__swap-h200-dgxc-contiguous-0__1']]),
  });
  window.history.replaceState(null, '', `/colx?${params}`);
  fakeLayout(1280);
  render(<CollectiveXSwapSection datasets={[dataset]} runIndexById={new Map([['170', 0]])} />);
  expect(active()).toHaveLength(1);
  expect(points()).toHaveLength(1);
  expect(points()[0].getAttribute('aria-label')).toContain('4 blocks');
});

it('moves the pin radius to the newly clicked marker and clears both on dismissal', async () => {
  const dataset = buildDatasetFromNeutral(swapMatrix, [makeSwapDoc()], swapMeta);
  window.history.replaceState(null, '', '/colx?cx_suite=swap');
  fakeLayout(1280);
  render(<CollectiveXSwapSection datasets={[dataset]} runIndexById={new Map([['170', 0]])} />);
  const radii = () => points().map((p) => p.getAttribute('r'));
  click(points()[0]);
  expect(radii()).toEqual(['6', '3.5']);
  click(points()[1]);
  expect(radii()).toEqual(['3.5', '6']);
  press('Escape', points()[1]);
  await eventually(() => expect(radii()).toEqual(['3.5', '3.5']));
});

it('keeps tiny bandwidth positive and consistent in median, range and member text', () => {
  const dataset = buildDatasetFromNeutral(swapMatrix, [makeSwapDoc()], swapMeta);
  dataset.swap_blocks![0].points[0].payload_gbps_at_latency_percentile.p50 = 0.000249;
  window.history.replaceState(null, '', '/colx?cx_suite=swap&cx_swap_view=range');
  fakeLayout(1280);
  render(<CollectiveXSwapSection datasets={[dataset]} runIndexById={new Map([['170', 0]])} />);
  click(points()[0]);
  expect(get('[data-testid=point-details-panel]').textContent?.match(/0\.000249/g)).toHaveLength(4);
});

it('resets swap zoom when changing the transfer domain through an empty selection', async () => {
  const dataset = buildDatasetFromNeutral(swapMatrix, [makeSwapDoc()], swapMeta);
  window.history.replaceState(null, '', '/colx?cx_suite=swap');
  fakeLayout(1280);
  render(<CollectiveXSwapSection datasets={[dataset]} runIndexById={new Map([['170', 0]])} />);
  const svg = get('svg[data-testid=d3-chart-svg]');
  const zoom = () => Reflect.get(svg, '__zoom').k;
  svg.dispatchEvent(
    new WheelEvent('wheel', {
      deltaY: -240,
      shiftKey: true,
      clientX: 800,
      clientY: 180,
      bubbles: true,
    }),
  );
  await eventually(() => expect(zoom()).toBeGreaterThan(1));
  click(contains('[data-testid=swap-direction] button', 'GPU → GPU'));
  expect(points()).toHaveLength(0);
  click(contains('[data-testid=swap-layout] button', 'Random'));
  await eventually(() => expect(zoom()).toBe(1));
  expect(points()).toHaveLength(1);
});
