// @test-environment jsdom
import { afterEach, expect, it, mock } from 'bun:test';
import { buildDatasetFromNeutral } from '@semianalysisai/inferencex-db/collectivex/reader';
import {
  makeSwapDoc,
  swapMatrix,
  swapMeta,
} from '@semianalysisai/inferencex-db/collectivex/swap-test-fixture';

import {
  $,
  $$,
  click,
  hover,
  focus,
  press,
  contains,
  eventually,
  fakeLayout,
  get,
  render,
} from '@/test/dom';
import { buildShareUrl } from '@/lib/routing/url-state';

import {
  buildDataset,
  makeCollectiveXDataset,
  makeMixedWorkloadDataset,
  makeMixedWithFailedEp,
  makeCollectiveXSeries,
  makeRawShard,
  makeSwapWithPendingEp,
} from './test-fixture';

let dataset = makeMixedWorkloadDataset();
let entries: unknown[] = [];
let listState = {};
let runState = {};
let historyState = {};
mock.module('@/lib/i18n/use-locale', () => ({
  useLocale: () => (window.location.pathname.startsWith('/zh/') ? 'zh' : 'en'),
}));
mock.module('@/hooks/api/use-collectivex', () => ({
  useCollectiveXRuns: () => ({ data: { runs: [dataset.run] }, ...listState }),
  useCollectiveXRunDatasets: () => [{ isSuccess: true, data: dataset, ...runState }],
  useCollectiveXChangelog: () => ({ data: { entries }, ...historyState }),
  useCollectiveXChangelogFetching: () => false,
  useInvalidateCollectiveXChangelog: () => () => {},
}));

const { default: CollectiveXDisplay } = await import('./CollectiveXDisplay');

const model = () => get('[data-testid="collectivex-model-select"]');
const chart = () => get('[data-testid="collectivex-main-chart"]');
const visibleLineIds = () =>
  $$('.line-path', chart())
    .map((line) => line.dataset.lineKey)
    .toSorted();
const deepSeekBand = (sku: string, width = 7168) =>
  `160:nvidia_${sku}_ep8_deepseek-v4-pro_uniform_${width}_6_384_range`;
const versions = () =>
  $$('[data-testid="collectivex-known-version"]').map((item) => item.textContent);

function expectCoverage(measured: string, terminal: string, zh = false) {
  expect(
    contains('dl dt', zh ? '实测用例' : 'Measured cases').nextElementSibling?.textContent,
  ).toBe(measured);
  expect(
    contains('dl dt', zh ? '终态用例' : 'Terminal cases').nextElementSibling?.textContent,
  ).toBe(terminal);
}

afterEach(() => {
  entries = [];
  listState = {};
  runState = {};
  historyState = {};
  dataset = makeMixedWorkloadDataset();
  window.history.replaceState(null, '', '/');
});

const change = (case_id: string, workload?: string | null) => ({
  case_id,
  workload,
  sku: 'b200',
  before: { status: 'success', pair_period_p50_us: [[1, 600]] },
  after: { status: 'success', pair_period_p50_us: [[1, 300]] },
});
const changelog = () => get('[data-testid="collectivex-changelog"]').textContent;

it.each([
  ['/colx', 'all models', 'this model'],
  ['/zh/colx', '所有模型', '当前模型'],
])('describes version-wide history for a swap-only run on %s', (path, scope, scopedCopy) => {
  dataset = buildDatasetFromNeutral(swapMatrix, [makeSwapDoc()], swapMeta);
  entries = [
    {
      run_id: '160',
      date: '2026-10-29',
      pools: ['b200'],
      pr_number: 1,
      entry_index: 0,
      changes: [
        change('deep-only', 'deepseek-v4-pro'),
        change('kimi-only', 'kimi-k3.1-pro'),
        change('older'),
      ],
    },
  ];
  window.history.replaceState(null, '', path);
  fakeLayout(1280);
  render(<CollectiveXDisplay />);
  expect($('[data-testid="collectivex-model-select"]')).toBeNull();
  expect(changelog()).toContain(scope);
  expect(changelog()).not.toContain(scopedCopy);
  for (const id of ['deep-only', 'kimi-only', 'older']) expect(changelog()).toContain(id);
});

it('reopens the mixed-case FP8 share with the same EP16 chart and controls', () => {
  window.history.replaceState(
    null,
    '',
    '/colx?cx_workload=deepseek-v4-pro&cx_precision=FP8&cx_phase=DECODE&cx_mode=Normal&cx_operation=ROUNDTRIP&cx_percentile=P90&cx_axis=PAYLOAD-RATE',
  );
  fakeLayout(1280);
  for (let visit = 0; visit < 2; visit++) {
    const mounted = render(<CollectiveXDisplay />);
    expect(get('[data-testid="collectivex-ep-select"]').textContent).toBe('EP16');
    expect(
      get('[data-testid="collectivex-precision-toggle"] [aria-pressed="true"]').textContent,
    ).toBe('FP8');
    expect(
      get('[data-testid="collectivex-percentile-toggle"] [aria-pressed="true"]').textContent,
    ).toBe('p90');
    expect(chart().textContent).toContain('Round trip (fresh entry)');
    expect(chart().textContent).toContain('Payload bandwidth');
    expect($('[data-testid="collectivex-empty-state"]')).toBeNull();
    const share = buildShareUrl();
    mounted.unmount();
    window.history.replaceState(null, '', share);
  }
});

it('shows rounded changelog decreases without negative zero', () => {
  const row = change('tiny', 'kimi-k3.1-pro');
  row.after.pair_period_p50_us = [[1, 599]];
  entries = [
    {
      run_id: '160',
      date: '2026-10-29',
      pools: ['b200'],
      pr_number: 1,
      entry_index: 0,
      changes: [row],
    },
  ];
  window.history.replaceState(null, '', '/colx');
  fakeLayout(1280);
  render(<CollectiveXDisplay />);
  expect(changelog()).toContain('599 µs (0%)');
});

it('filters changes before the six-case limit and keeps unscoped history for either model', async () => {
  const deepseek = Array.from({ length: 7 }, (_, i) => change(`deep-${i}`, 'deepseek-v4-pro'));
  const entry = { run_id: '160', date: '2026-10-29', pools: ['b200'], pr_number: 1 };
  entries = [
    { ...entry, entry_index: 0, changes: [...deepseek, change('kimi-only', 'kimi-k3.1-pro')] },
    { ...entry, entry_index: 1, description: 'DeepSeek only', changes: deepseek.slice(0, 1) },
    { ...entry, entry_index: 2, changes: [change('older'), change('unidentified', null)] },
  ];
  window.history.replaceState(null, '', '/colx');
  fakeLayout(1280);
  render(<CollectiveXDisplay />);
  expect(changelog()).toContain('this model');
  expect(changelog()).toContain('kimi-only · T=1: 600 → 300 µs (-50%)');
  expect(changelog()).not.toContain('deep-');
  expect(changelog()).not.toContain('DeepSeek only');
  expect(changelog()).not.toContain('more');
  expect(changelog()).toContain('older');
  expect(changelog()).toContain('unidentified');
  click(model());
  click(await eventually(() => contains('[role="option"]', 'DeepSeek V4 Pro')));
  expect(changelog()).not.toContain('kimi-only');
  expect(changelog()).toContain('deep-5');
  expect(changelog()).toContain('and 1 more');
  expect(changelog()).toContain('DeepSeek only');
  expect(changelog()).toContain('older');
  expect(changelog()).toContain('unidentified');
});

it.each([
  ['/colx', 'cx_workload=deepseek-v4-pro&cx_precision=FP16', 'Invalid'],
  ['/zh/colx', 'cx_phase=typo', '无效'],
  ['/colx', 'cx_workload=deepseek-v4-pro&cx_mode=invalid', 'Invalid'],
  ['/zh/colx', 'cx_ep=-1', '无效'],
  ['/colx', 'cx_operation=unknown', 'Invalid'],
  ['/colx', 'cx_workload=deepseek-v4-pro&cx_ep=', 'Invalid'],
  ['/zh/colx', 'cx_phase=', '无效'],
  ['/colx', 'cx_precision=', 'Invalid'],
])(
  'identifies a malformed value on %s?%s and lets the reader remove it',
  (path, query, message) => {
    window.history.replaceState(null, '', `${path}?${query}`);
    fakeLayout(390);
    render(<CollectiveXDisplay />);
    const alert = get('[role="alert"]');
    expect(alert.textContent).toContain(message);
    expect(alert.textContent).toContain(query.split('&').at(-1)!);
    expect($('[data-testid="collectivex-main-chart"]')).toBeNull();
    expect(window.location.search).toBe(`?${query}`);
    expect(new URL(buildShareUrl()).search).toBe(`?${query}`);
    click(get('button', alert));
    expect($('[role="alert"]')).toBeNull();
    expect(model().textContent).toBe('DeepSeek V4 Pro');
    expect(chart()).toBeDefined();
  },
);

it.each(['cx_backend=deepep-v2', 'cx_view=series', 'cx_percentile=p95'])(
  'migrates a compatible legacy link and shares its resolved DeepSeek model (%s)',
  (query) => {
    window.history.replaceState(null, '', `/colx?${query}`);
    fakeLayout(1280);
    render(<CollectiveXDisplay />);
    expect(model().textContent).toBe('DeepSeek V4 Pro');
    expect(new URL(buildShareUrl()).searchParams.get('cx_workload')).toBe('deepseek-v4-pro');
  },
);

it.each([
  ['/colx', 'Kimi K3.1 Pro is unavailable in this run.'],
  ['/zh/colx', '本次运行中没有 Kimi K3.1 Pro 的数据。'],
])(
  'preserves a Kimi-only link across a cached DeepSeek run and the next upload on %s',
  (path, message) => {
    dataset = buildDataset({ meta: { run_id: '159' } });
    window.history.replaceState(null, '', `${path}?cx_backend=deepep-v26`);
    const original = window.location.href;
    fakeLayout(1280);
    const mounted = render(<CollectiveXDisplay />);
    expect(window.location.href).toBe(original);
    expect(new URL(buildShareUrl()).search).toBe('?cx_backend=deepep-v26');
    expect(get('[role="alert"]').textContent).toBe(message);
    expect($('[data-testid="collectivex-main-chart"]')).toBeNull();

    dataset = makeMixedWorkloadDataset({ run_id: '160' });
    mounted.rerender(<CollectiveXDisplay />);
    expect($('[role="alert"]')).toBeNull();
    expect(model().textContent).toBe('Kimi K3.1 Pro');
    expect(chart().textContent).toContain('DeepEP V2.6');
    expect(visibleLineIds()).toHaveLength(1);
    expect(Object.fromEntries(new URLSearchParams(window.location.search))).toEqual({
      cx_workload: 'kimi-k3.1-pro',
      cx_backend: 'deepep-v26',
    });
  },
);

it('pins Kimi and preserves the model-exclusive backend in the shared URL', () => {
  window.history.replaceState(null, '', '/colx?cx_backend=deepep-v26');
  fakeLayout(1280);
  render(<CollectiveXDisplay />);
  expect(model().textContent).toBe('Kimi K3.1 Pro');
  expect(chart().textContent).toContain('DeepEP V2.6');
  expect(visibleLineIds()).toHaveLength(1);
  expect(Object.fromEntries(new URL(buildShareUrl()).searchParams)).toEqual({
    cx_workload: 'kimi-k3.1-pro',
    cx_backend: 'deepep-v26',
  });
});

it('draws distinct legend labels and colors for matching B200 configurations in two pools', () => {
  const pools = ['b200-dgxc', 'b200-nscale'];
  dataset = buildDataset({ shards: pools.map((sku) => makeRawShard({ sku })) });
  window.history.replaceState(null, '', '/colx?cx_view=series');
  fakeLayout(1280);
  render(<CollectiveXDisplay />);
  for (const pool of pools) expect(chart().textContent).toContain(pool);
  const strokes = $$('.line-path', chart()).map((line) => line.getAttribute('stroke'));
  expect(strokes).toHaveLength(2);
  expect(new Set(strokes).size).toBe(2);
});

it('pins DeepSeek in shares even before Kimi is uploaded', () => {
  dataset = buildDataset();
  window.history.replaceState(null, '', '/colx?cx_backend=deepep-v2');
  fakeLayout(1280);
  render(<CollectiveXDisplay />);
  expect(new URL(buildShareUrl()).searchParams.get('cx_workload')).toBe('deepseek-v4-pro');
});

it('migrates a stale SKU and pins DeepSeek EP16 in one shareable URL', () => {
  dataset = makeCollectiveXDataset();
  dataset.series.push(makeCollectiveXSeries({ workload: 'kimi-k3.1-pro' }));
  window.history.replaceState(null, '', '/colx?cx_sku=h200&cx_ep=16&cx_view=series');
  fakeLayout(1280);
  render(<CollectiveXDisplay />);
  expect(model().textContent).toBe('DeepSeek V4 Pro');
  expect(chart().textContent).toContain('MI355X');
  expect(Object.fromEntries(new URL(buildShareUrl()).searchParams)).toEqual({
    cx_workload: 'deepseek-v4-pro',
    cx_ep: '16',
    cx_view: 'series',
  });
});

it.each([
  ['/colx', 'unavailable'],
  ['/zh/colx', '没有'],
])('explains the legacy fallback after the page pins Kimi on %s', (path, message) => {
  dataset = buildDataset({ shards: [makeRawShard({ workload: 'kimi-k3.1-pro' })] });
  window.history.replaceState(null, '', `${path}?cx_view=series`);
  fakeLayout(1280);
  render(<CollectiveXDisplay />);
  expect(model().textContent).toBe('Kimi K3.1 Pro');
  expect(window.location.search).toContain('cx_workload=kimi-k3.1-pro');
  const notice = get('[data-testid="collectivex-legacy-notice"]').textContent;
  expect(notice).toContain(message);
  expect(notice).toContain('DeepSeek V4 Pro');
  expect(notice).toContain('Kimi K3.1 Pro');
});

it.each([
  ['cx_workload=kimi-k3.1-pro&cx_ep=16', 'ep', 'EP16', 'EP8'],
  ['cx_workload=kimi-k3.1-pro&cx_sku=h200', 'sku', 'H200 (unavailable)', 'B200'],
  [
    'cx_workload=deepseek-v4-pro&cx_backend=deepep-v26',
    'backend',
    'DeepEP V2.6 (unavailable)',
    'All',
  ],
])(
  'keeps unmatched explicit filters and shows no other chart measurements for %s',
  async (query, control, label, replacement) => {
    window.history.replaceState(null, '', `/colx?${query}`);
    fakeLayout(1280);
    render(<CollectiveXDisplay />);
    expect(get('[data-testid="collectivex-empty-state"]').textContent).toContain('No measured');
    const select = get(`[data-testid="collectivex-${control}-select"]`);
    expect(select.textContent).toBe(label);
    expect($$('.line-path, .point, [data-testid="collectivex-range-band"]', chart())).toHaveLength(
      0,
    );
    expect(window.location.search).toBe(`?${query}`);
    click(select);
    click(await eventually(() => contains('[role="option"]', replacement)));
    expect($('[data-testid="collectivex-empty-state"]')).toBeNull();
    await eventually(() => expect($$('[data-testid="collectivex-range-band"]')).toHaveLength(1));
  },
);

it('keeps pending models accessible from a measured swap run', async () => {
  dataset = makeSwapWithPendingEp();
  window.history.replaceState(null, '', '/colx?cx_suite=SWAP&cx_swap_metric=LATENCY');
  fakeLayout(1280);
  render(<CollectiveXDisplay />);
  expect($('[data-testid="collectivex-swap-section"]')).not.toBeNull();
  expect(get('[data-testid="swap-metric"] [aria-pressed="true"]').textContent).toBe('Latency');
  click(contains('[data-testid="collectivex-suite-filter"] button', 'EP'));
  expect(model().textContent).toBe('DeepSeek V4 Pro');
  expectCoverage('0/1', '0/1');
  expect($('[data-testid="collectivex-empty-state"]')).not.toBeNull();
  click(model());
  click(await eventually(() => contains('[role="option"]', 'Kimi K3.1 Pro')));
  expect(model().textContent).toBe('Kimi K3.1 Pro');
  expectCoverage('0/1', '0/1');
  expect($('[data-testid="collectivex-empty-state"]')).not.toBeNull();
});

it('keeps Kimi when a bare page gains its first view parameter', async () => {
  window.history.replaceState(null, '', '/colx?ref=home');
  fakeLayout(1280);
  render(<CollectiveXDisplay />);
  expect(model().textContent).toBe('Kimi K3.1 Pro');
  click(get('[data-testid="collectivex-view-select"]'));
  click(await eventually(() => contains('[role="option"]', 'Series')));
  expect(model().textContent).toBe('Kimi K3.1 Pro');
  expect(new URL(buildShareUrl()).searchParams.get('cx_workload')).toBe('kimi-k3.1-pro');
});

it.each([
  ['/colx', 'unavailable'],
  ['/zh/colx', '没有'],
])(
  'warns when the explicit model is absent and lets the reader choose an available model on %s',
  async (path, message) => {
    dataset = buildDataset({ shards: [makeRawShard({ workload: 'kimi-k3.1-pro' })] });
    window.history.replaceState(null, '', `${path}?cx_workload=deepseek-v4-pro`);
    fakeLayout(1280);
    render(<CollectiveXDisplay />);
    expect(get('[role="alert"]').textContent).toContain('DeepSeek V4 Pro');
    expect(get('[role="alert"]').textContent).toContain(message);
    expect($('[data-testid="collectivex-main-chart"]')).toBeNull();
    expect(window.location.search).toContain('cx_workload=deepseek-v4-pro');
    click(model());
    click(await eventually(() => contains('[role="option"]', 'Kimi K3.1 Pro')));
    await eventually(() => expect($('[role="alert"]')).toBeNull());
    expect(model().textContent).toBe('Kimi K3.1 Pro');
  },
);

it.each(['/colx', '/zh/colx'])('counts a failed EP case as terminal only on %s', (path) => {
  dataset = makeMixedWithFailedEp();
  window.history.replaceState(null, '', path);
  fakeLayout(1280);
  render(<CollectiveXDisplay />);
  expect(model().textContent).toBe('Kimi K3.1 Pro');
  expectCoverage('1/2', '2/2', path.startsWith('/zh'));
});

it.each(['/colx', '/zh/colx'])(
  'labels named variants in both chart legends on %s',
  async (path) => {
    dataset.series[2].experts = null;
    window.history.replaceState(null, '', path);
    const zh = path.startsWith('/zh');
    fakeLayout(zh ? 390 : 1280);
    render(<CollectiveXDisplay />);
    expect($('[data-testid="collectivex-workload-description"]')).toBeNull();
    for (const view of ['range', 'series']) {
      if (view === 'series') {
        click(get('[data-testid="collectivex-view-select"]'));
        click(await eventually(() => contains('[role="option"]', zh ? '序列' : 'Series')));
      }
      const labels = $$('[data-testid="chart-legend"] label', chart()).map(
        (label) => label.textContent,
      );
      expect(labels).toHaveLength(2);
      expect(labels.join(' ')).toContain(zh ? '专家数 —' : '— experts');
      expect(labels.join(' ')).toContain(zh ? '专家数 896' : '896 experts');
    }
  },
);

it('switches models without leaking series, measured versions, or coverage and preserves the model in filtered shares', async () => {
  window.history.replaceState(null, '', '/colx?cx_view=series&cx_workload=kimi-k3.1-pro');
  fakeLayout(1280);
  render(<CollectiveXDisplay />);
  expect(model().textContent).toBe('Kimi K3.1 Pro');
  expect($('[data-testid="collectivex-routing-select"]')).toBeNull();
  expectCoverage('2/3', '2/3');
  expect(versions()).toEqual(['kimi-build', '2.6']);
  expect(chart().textContent).toContain('DeepEP V2.6');
  await eventually(() => expect($$('.line-path', chart())).toHaveLength(2));

  click(model());
  click(await eventually(() => contains('[role="option"]', 'DeepSeek V4 Pro')));
  await eventually(() => expect(model().textContent).toBe('DeepSeek V4 Pro'));
  expect(window.location.search).toContain('cx_workload=deepseek-v4-pro');
  expectCoverage('2/2', '2/2');
  expect(versions()).toEqual(['deepseek-build']);
  expect(chart().textContent).not.toContain('Kimi K3.1 Pro');
  await eventually(() => expect($$('.line-path', chart())).toHaveLength(1));

  click(model());
  click(await eventually(() => contains('[role="option"]', 'Kimi K3.1 Pro')));
  await eventually(() => expect(model().textContent).toBe('Kimi K3.1 Pro'));
  expect(new URL(buildShareUrl()).searchParams.get('cx_workload')).toBe('kimi-k3.1-pro');
});

it('restores a shared model before building range bands', async () => {
  window.history.replaceState(null, '', '/colx?cx_workload=deepseek-v4-pro');
  fakeLayout(1280);
  render(<CollectiveXDisplay />);
  expect(model().textContent).toBe('DeepSeek V4 Pro');
  expect(get('[data-testid="collectivex-workload-description"]').textContent).toContain(
    'Uniform random routing',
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
  expect(chart().textContent).toContain('FP8');
  click(model());
  click(await eventually(() => contains('[role="option"]', 'Kimi K3.1 Pro')));
  await eventually(() => expect(model().textContent).toBe('Kimi K3.1 Pro'));
  expect(Object.fromEntries(new URL(buildShareUrl()).searchParams)).toEqual({
    cx_sku: 'b200',
    cx_view: 'series',
    cx_workload: 'kimi-k3.1-pro',
  });
  expect(get('[data-testid="collectivex-ep-select"]').textContent).toBe('EP8');
});

it.each(['/colx', '/zh/colx'])(
  'switches the MI325X UCCL-EP note with the model on %s',
  async (path) => {
    window.history.replaceState(null, '', path);
    fakeLayout(path === '/colx' ? 1280 : 390);
    render(<CollectiveXDisplay />);
    const cell = '[data-mode="low-latency"][data-sku="mi325x"][data-library="uccl-ep"]';
    const kimi = get(`${cell} [data-testid="collectivex-known-na"]`);
    expect(kimi.title).toContain('top-16');
    expect(kimi.title).toContain('HIP');
    expect(kimi.title).toContain(path === '/colx' ? '17 warp groups' : '17 个 warp 组');
    click(model());
    click(await eventually(() => contains('[role="option"]', 'DeepSeek V4 Pro')));
    const deepseek = get(`${cell} [data-degree="16"]`);
    expect(deepseek.title).toContain(path === '/colx' ? '9 successful FP8' : '9 次 FP8');
    expect(deepseek.title).toContain(
      path === '/colx' ? 'first two-node dispatch' : '首次执行双节点分发操作时',
    );
  },
);

it.each(['/colx', '/zh/colx'])('attributes timings in Kimi support tooltips on %s', (path) => {
  window.history.replaceState(null, '', path);
  fakeLayout(path === '/colx' ? 1280 : 390);
  render(<CollectiveXDisplay />);
  expect(model().textContent).toBe('Kimi K3.1 Pro');
  for (const [sku, timing] of [
    ['h100', '2.2 ms'],
    ['b300', '0.86 ms'],
  ]) {
    const cell = get(
      `[data-mode="normal"][data-sku="${sku}"][data-library="deepep-v2"] [data-degree="16"]`,
    );
    expect(cell.title).toContain(timing);
    expect(cell.title).toContain('DeepSeek V4 Pro');
    expect(cell.getAttribute('aria-label')).toContain('DeepSeek V4 Pro');
  }
});

it('allows removing a checked unavailable mode without losing the normal Kimi results', async () => {
  window.history.replaceState(
    null,
    '',
    '/colx?cx_workload=kimi-k3.1-pro&cx_mode=normal,low-latency',
  );
  fakeLayout(1280);
  render(<CollectiveXDisplay />);
  click(get('[data-testid="collectivex-mode-select"]'));
  const unavailable = contains('[role="option"]', 'Low-latency');
  expect(unavailable.getAttribute('aria-selected')).toBe('true');
  expect(unavailable.hasAttribute('disabled')).toBe(false);
  click(unavailable);
  await eventually(() =>
    expect(new URL(buildShareUrl()).searchParams.get('cx_mode')).toBe('normal'),
  );
  expect($('[data-testid="collectivex-empty-state"]')).toBeNull();
  expect(chart().textContent).toContain('Kimi K3.1 Pro');
  await eventually(() =>
    expect(document.activeElement).toBe(
      get('[data-testid="collectivex-precision-toggle"] button:enabled'),
    ),
  );
});

it('recovers from a link with just an unavailable mode by removing it', async () => {
  window.history.replaceState(null, '', '/colx?cx_workload=kimi-k3.1-pro&cx_mode=low-latency');
  fakeLayout(1280);
  render(<CollectiveXDisplay />);
  expect($('[data-testid="collectivex-empty-state"]')).not.toBeNull();
  click(get('[data-testid="collectivex-mode-select"]'));
  const unavailable = contains('[role="option"]', 'Low-latency');
  expect(unavailable.hasAttribute('disabled')).toBe(false);
  click(unavailable);
  await eventually(() => expect($('[data-testid="collectivex-empty-state"]')).toBeNull());
  expect(window.location.search).not.toContain('low-latency');
});

it('can remove the last stale mode even when EP16 has no measurements yet', async () => {
  window.history.replaceState(
    null,
    '',
    '/colx?cx_workload=kimi-k3.1-pro&cx_ep=16&cx_mode=low-latency',
  );
  fakeLayout(1280);
  render(<CollectiveXDisplay />);
  click(get('[data-testid="collectivex-mode-select"]'));
  click(contains('[role="option"]', 'Low-latency'));
  await eventually(() => expect(new URL(buildShareUrl()).searchParams.get('cx_mode')).toBe('all'));
  expect(get('[data-testid="collectivex-ep-select"]').textContent).toBe('EP16');
  expect($('[data-testid="collectivex-empty-state"]')).not.toBeNull();
});

it.each(['/colx', '/colx?cx_phase=typo'])(
  'shows unrecorded EP data without pinning a model on %s',
  (path) => {
    dataset = buildDataset();
    for (const item of [...dataset.series, ...dataset.coverage]) {
      Object.assign(item, {
        workload: null,
        routing: null,
        topk: null,
        hidden: null,
        experts: null,
      });
    }
    window.history.replaceState(null, '', path);
    fakeLayout(1280);
    render(<CollectiveXDisplay />);
    if (path.includes('typo')) click(get('[role="alert"] button'));
    expect(model().textContent).toBe('Unspecified model');
    expect(chart()).toBeDefined();
    expect(window.location.search).toBe('');
    expect(new URL(buildShareUrl()).searchParams.has('cx_workload')).toBe(false);
  },
);

it('repairs a stale unknown model link on reopening a fully identified run', () => {
  window.history.replaceState(null, '', '/colx?cx_workload=unknown&cx_backend=deepep-v26');
  fakeLayout(1280);
  render(<CollectiveXDisplay />);
  expect(model().textContent).toBe('Kimi K3.1 Pro');
  expect(chart().textContent).toContain('DeepEP V2.6');
  expect(new URL(buildShareUrl()).searchParams.get('cx_workload')).toBe('kimi-k3.1-pro');
});

it('keeps an unrecorded model selectable alongside named models without sharing an unknown pin', async () => {
  dataset.series[0].workload = null;
  dataset.coverage[0].workload = null;
  window.history.replaceState(null, '', '/colx');
  fakeLayout(1280);
  render(<CollectiveXDisplay />);
  click(model());
  click(await eventually(() => contains('[role="option"]', 'Unspecified model')));
  expect(model().textContent).toBe('Unspecified model');
  expectCoverage('1/1', '1/1');
  expect(new URL(buildShareUrl()).searchParams.has('cx_workload')).toBe(false);
  click(model());
  click(await eventually(() => contains('[role="option"]', 'Kimi K3.1 Pro')));
  expect(new URL(buildShareUrl()).searchParams.get('cx_workload')).toBe('kimi-k3.1-pro');
});

it('keeps the inferred model when changing EP size removes the last unique filter', async () => {
  const kimi = { workload: 'kimi-k3.1-pro' };
  dataset = buildDataset({
    shards: [
      makeRawShard(),
      makeRawShard(kimi),
      makeRawShard({ ...kimi, ep: 16, nodes: 2, backend: 'deepep-v26' }),
    ],
  });
  window.history.replaceState(null, '', '/colx?cx_backend=deepep-v26');
  fakeLayout(1280);
  const mounted = render(<CollectiveXDisplay />);
  expect(model().textContent).toBe('Kimi K3.1 Pro');
  expect(get('[data-testid="collectivex-ep-select"]').textContent).toBe('EP16');
  click(get('[data-testid="collectivex-ep-select"]'));
  click(await eventually(() => contains('[role="option"]', 'EP8')));
  const share = new URL(buildShareUrl());
  expect(Object.fromEntries(share.searchParams)).toEqual({
    cx_workload: 'kimi-k3.1-pro',
    cx_ep: '8',
  });
  mounted.unmount();
  window.history.replaceState(null, '', share);
  render(<CollectiveXDisplay />);
  expect(model().textContent).toBe('Kimi K3.1 Pro');
  expect(get('[data-testid="collectivex-ep-select"]').textContent).toBe('EP8');
  expect(get('[data-testid="collectivex-backend-select"]').textContent).toBe('All');
});

it('switches to the EP8 FP8 measurement and plots its round trips when only BF16 has pair periods', async () => {
  dataset = makeMixedWorkloadDataset();
  const h200 = makeCollectiveXSeries({ precision: 'fp8' });
  for (const point of h200.points) point.components.pair_period = null;
  dataset.series.push(h200);
  window.history.replaceState(
    null,
    '',
    '/colx?cx_workload=deepseek-v4-pro&cx_sku=b200&cx_view=series',
  );
  fakeLayout(1280);
  render(<CollectiveXDisplay />);
  expect(chart().textContent).toContain('B200');
  expect(chart().textContent).toContain('Pair period (chained)');
  click(contains('[data-testid="collectivex-precision-toggle"] button', 'FP8'));
  await eventually(() => expect(chart().textContent).toContain('H200'));
  expect(chart().textContent).toContain('EP8');
  expect(chart().textContent).toContain('Round trip (fresh entry)');
  expect(get('[data-testid="collectivex-sku-select"]').textContent).toBe('All');
  await eventually(() => expect($$('.point', chart())).toHaveLength(10));
});

it('removes the Kimi-only backend and hidden legend state from a DeepSeek share', async () => {
  window.history.replaceState(
    null,
    '',
    `/colx?${new URLSearchParams({
      cx_workload: 'kimi-k3.1-pro',
      cx_backend: 'deepep-v26',
      cx_hidden: JSON.stringify(['/colx', 'decode:all:all', ['160:stale']]),
      cx_range_hidden: JSON.stringify(['/colx', 'decode:all:all', ['160:stale']]),
    })}`,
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
    await eventually(() => expect(visibleLineIds()).toEqual([deepSeekBand('b200')]));
    click(get('[data-testid="collectivex-view-select"]'));
    click(await eventually(() => contains('[role="option"]', 'Series')));
    const b200 = `160:${dataset.series[0].series_id}`;
    await eventually(() => expect(visibleLineIds()).toEqual([b200]));
    click(get('[data-testid="collectivex-reset-filter"]'));
    await eventually(() => expect(visibleLineIds()).toEqual([b200, `160:${other.series_id}`]));
    expect(model().textContent).toBe('DeepSeek V4 Pro');
    if (!single) expect(window.location.search).toContain('cx_workload=deepseek-v4-pro');
  },
);

it.each([
  ['range', 'only'],
  ['range', 'exclude'],
  ['series', 'only'],
  ['series', 'exclude'],
])('restores all successors of a split legacy %s ID in %s mode', async (view, mode) => {
  dataset = buildDataset({
    shards: [
      makeRawShard({ caseId: 'h200' }),
      makeRawShard({ caseId: 'shared', sku: 'b200-nscale' }),
      makeRawShard({ caseId: 'shared', sku: 'b200-dgxc' }),
      makeRawShard({ caseId: 'gb300', sku: 'gb300' }),
    ],
  });
  dataset.series[2].hidden = 8192;
  const range = view === 'range';
  const old = (sku: string) =>
    range ? `160:nvidia_${sku}_ep8_range` : `160:${sku === 'b200' ? 'shared' : sku}`;
  const ids = mode === 'only' ? [old('h200'), old('b200')] : [old('b200')];
  const params = new URLSearchParams({
    cx_view: view,
    [range ? 'cx_range_hidden' : 'cx_hidden']: JSON.stringify([
      '/colx',
      'decode:all:all',
      ids,
      ...(mode === 'only' ? ['only'] : []),
    ]),
  });
  window.history.replaceState(null, '', `/colx?${params}`);
  fakeLayout(1280);
  render(<CollectiveXDisplay />);
  const h200 = range ? deepSeekBand('h200') : '160:h200';
  const gb300 = range ? deepSeekBand('gb300') : '160:gb300';
  const b200 = range
    ? [deepSeekBand('b200'), deepSeekBand('b200', 8192)]
    : ['160@b200-nscale:shared', '160@b200-dgxc:shared'];
  const expected = mode === 'only' ? [h200, ...b200] : [h200, gb300];
  await eventually(() => expect(visibleLineIds()).toEqual(expected.toSorted()));
});

it('draws two lines for a repeated case ID and can hide just one pool', async () => {
  dataset = buildDataset({
    shards: ['b200-dgxc', 'b200-nscale'].map((sku) => makeRawShard({ sku, caseId: 'shared' })),
  });
  window.history.replaceState(null, '', '/colx?cx_view=series');
  fakeLayout(1280);
  render(<CollectiveXDisplay />);
  await eventually(() => expect($$('.line-path', chart())).toHaveLength(2));
  const labels = '[data-testid="chart-legend"] label';
  expect(contains(labels, 'b200-nscale').textContent).not.toContain('b200-dgxc');
  expect(new Set($$('.line-path', chart()).map((line) => line.getAttribute('stroke'))).size).toBe(
    2,
  );
  click(contains(labels, 'b200-dgxc'));
  await eventually(() => expect($$('.line-path', chart())).toHaveLength(1));
  expect(new URL(buildShareUrl()).searchParams.get('cx_hidden')).toContain('shared');
});

it('keeps unidentified shapes distinct without describing them as one model', async () => {
  for (const item of [...dataset.series, ...dataset.coverage]) item.workload = null;
  window.history.replaceState(null, '', '/colx');
  fakeLayout(1280);
  render(<CollectiveXDisplay />);
  expect(model().textContent).toBe('Unspecified model');
  expect($('[data-testid="collectivex-workload-description"]')).toBeNull();
  expectCoverage('4/5', '4/5');
  expect(chart().textContent).toContain('384 experts');
  expect(chart().textContent).toContain('896 experts');
  await eventually(() => expect($$('[data-testid="collectivex-range-band"]')).toHaveLength(2));
});

const legendRows = () => $$<HTMLLabelElement>('[data-testid="chart-legend"] label', chart());
const details = () => get('[data-testid="point-details-panel"]', chart()).textContent;
const caption = () =>
  get('figcaption [data-testid="collectivex-legend-caption"]', chart()).textContent;

it.each(['/colx', '/zh/colx'])(
  'keeps compact labels stable across hide and reset with full accessible names on %s',
  async (path) => {
    const zh = path.startsWith('/zh');
    window.history.replaceState(null, '', `${path}?cx_view=series&cx_workload=kimi-k3.1-pro`);
    fakeLayout(1280);
    render(<CollectiveXDisplay />);
    const full = `B200 · DeepEP V2.6 † · EP8 · ${zh ? '常规 · 解码' : 'Normal · Decode'} · BF16 · Kimi K3.1 Pro`;
    const expected = `B200 · EP8 · ${zh ? '常规' : 'Normal'} · BF16 · Kimi K3.1 Pro`;
    const check = () => {
      expect(caption()).toBe(expected);
      expect(legendRows().map((l) => l.textContent)).toEqual(['DeepEP V2', 'DeepEP V2.6 †']);
      const label = legendRows()[1];
      expect(label.title).toContain(`${full} · 1×8`);
      expect(label.title).toContain('NVLink');
      expect(label.control?.getAttribute('aria-label')).toContain(full);
      expect(label.querySelector<HTMLElement>('[data-export-label]')?.dataset.exportLabel).toBe(
        full,
      );
    };
    check();
    expect($$('[data-legend-remove]', chart())[1].title).toBe((zh ? '隐藏 ' : 'Hide ') + full);
    click(get('[data-legend-remove]', chart()));
    await eventually(() => expect(visibleLineIds()).toHaveLength(1));
    check();
    click(get('[data-testid="collectivex-reset-filter"]', chart()));
    await eventually(() => expect(visibleLineIds()).toHaveLength(2));
    check();
    const headers = $$('thead th', get('[data-testid="collectivex-support-matrix-normal"]'));
    expect(headers.slice(1).map((h) => h.textContent)).toEqual([
      'DeepEP V2',
      'DeepEP V2.6',
      'MoRI',
      'UCCL-EP',
      'NCCL EP',
      'FlashInfer EP',
    ]);
    expect(get('[data-testid="collectivex-known-version"]').title).toContain(
      zh ? '实测后端版本：' : 'Measured backend version: ',
    );
    expect(get('[data-testid="collectivex-known-na"]').getAttribute('aria-label')).toContain(
      zh ? '：尚不可用' : ': Unavailable',
    );
  },
);

it.each(['/colx', '/zh/colx'])(
  'keeps unmatched selectors explicit and pending controls readable on %s',
  (path) => {
    const zh = path.startsWith('/zh');
    fakeLayout(1280);
    window.history.replaceState(
      null,
      '',
      `${path}?cx_workload=kimi-k3.1-pro&cx_sku=B200&cx_backend=__proto__`,
    );
    render(<CollectiveXDisplay />);
    const unavailable = zh ? '（不可用）' : ' (unavailable)';
    expect(get('[data-testid="collectivex-sku-select"]').textContent).toBe(
      zh ? 'SKU 键无效' : 'Invalid SKU key',
    );
    expect(get('[data-testid="collectivex-backend-select"]').textContent).toBe(
      `__proto__${unavailable}`,
    );
    expect(get('[data-testid="collectivex-view-select"]').hasAttribute('disabled')).toBe(true);
    expect(get('[data-testid="collectivex-view-select"]').textContent).toBe(zh ? '序列' : 'Series');
    expect(get('[data-testid="collectivex-mode-select"]').hasAttribute('disabled')).toBe(true);
    expect($('[data-testid="collectivex-empty-state"]', chart())).not.toBeNull();
    expect($('figure > figcaption', chart())).not.toBeNull();
    dataset = makeSwapWithPendingEp();
    window.history.replaceState(null, '', `${path}?cx_workload=kimi-k3.1-pro`);
    render(<CollectiveXDisplay />);
    for (const control of ['mode-select', 'ep-select']) {
      const el = get(`[data-testid="collectivex-${control}"]`);
      expect(el.textContent).toBe(zh ? '不可用' : 'Unavailable');
      expect(el.matches(':disabled') || Boolean($('button:disabled', el))).toBe(true);
    }
  },
);

it.each(['/colx', '/zh/colx'])(
  'distinguishes pending variants, aggregate rates and selected-percentile point details on %s',
  async (path) => {
    const zh = path.startsWith('/zh');
    dataset.coverage.find((c) => c.outcome === 'pending')!.routing = 'uniform';
    window.history.replaceState(
      null,
      '',
      `${path}?cx_workload=kimi-k3.1-pro&cx_view=series&cx_percentile=p99&cx_axis=activation-rate`,
    );
    fakeLayout(1280);
    render(<CollectiveXDisplay />);
    expect(caption()).toContain(zh ? 'SPEED-Bench 编程题路由' : 'SPEED-Bench coding');
    expect(chart().textContent).toContain(
      zh ? '激活数据总速率按所选延迟分位点计算' : 'Aggregate activation-data rate is derived',
    );
    expect(chart().textContent).not.toContain(
      zh ? '每芯片有效载荷带宽等于' : 'Payload bandwidth per chip equals',
    );
    const point = await eventually(() => get('.point', chart()));
    hover(point);
    await eventually(() =>
      expect(document.body.textContent).toContain(zh ? '每 rank 1 个 token' : '1 token/rank'),
    );
    click(point);
    await eventually(() => expect(details()).toContain('β=53.3 GB/s · α=480.0 µs'));
    expect(details()).toContain(
      zh ? '成对周期（连续） · p99 延迟分位点' : 'Pair period (chained) · at p99 latency',
    );
    expect(details()).toContain(zh ? '激活数据速率（总计）' : 'Activation-data rate (aggregate)');
    expect(details()).toContain('1×8');
    expect(details()).toContain('NVLink');
    expect(details()).toContain(zh ? '往返（单次）' : 'Round trip (fresh entry)');
  },
);

it.each(['/colx', '/zh/colx'])('explains the selected fit and the scope of Best on %s', (path) => {
  const zh = path.startsWith('/zh');
  fakeLayout(1280);
  window.history.replaceState(null, '', `${path}?cx_view=series&cx_axis=payload-rate`);
  const mounted = render(<CollectiveXDisplay />);
  expect(document.body.textContent).toContain(zh ? '分发精度' : 'Dispatch precision');
  expect(chart().textContent).toContain(zh ? '复制和填充' : 'copies and padding');
  expect(chart().textContent).toContain(
    zh ? '含 FP8 缩放因子所占的字节' : 'including FP8 scale bytes',
  );
  expect(chart().textContent).toContain(
    zh
      ? '以所选分位点的延迟为因变量'
      : 'latency at the selected percentile against payload bytes per chip',
  );
  mounted.unmount();
  window.history.replaceState(null, '', `${path}?cx_view=best`);
  render(<CollectiveXDisplay />);
  expect(get('[data-testid=collectivex-range-note]').textContent).toContain(
    zh ? '曲线上的每个点' : 'Each point shows the best value',
  );
});

it.each(['series', 'best'])(
  'flags conflicting trials on hover and identifies replay in %s details',
  async (view) => {
    dataset = buildDataset();
    for (const series of dataset.series) {
      series.cuda_graph_replay = true;
      for (const point of series.points)
        point.components.pair_period!.trials = {
          count: 3,
          multimodal: true,
          level_range_fraction: 0.3,
          tail_excluded_count: 1,
        };
    }
    window.history.replaceState(null, '', `/colx?cx_view=${view}`);
    fakeLayout(1280);
    render(<CollectiveXDisplay />);
    const point = await eventually(() => get('.point', chart()));
    hover(point);
    await eventually(() =>
      expect(get('[data-hover-notice]').textContent).toContain('unstable level: trials disagree'),
    );
    click(point);
    await eventually(() => expect(details()).toContain('CUDA graph replay'));
    expect(details()).toContain('unstable level: trials disagree');
  },
);

it('keeps the trial warning off operations other than the pair period', async () => {
  dataset = buildDataset();
  for (const series of dataset.series) {
    series.cuda_graph_replay = true;
    for (const point of series.points)
      point.components.pair_period!.trials = {
        count: 3,
        multimodal: true,
        level_range_fraction: 0.3,
        tail_excluded_count: 1,
      };
  }
  window.history.replaceState(null, '', '/colx?cx_view=series&cx_operation=dispatch');
  fakeLayout(1280);
  render(<CollectiveXDisplay />);
  const point = await eventually(() => get('.point', chart()));
  click(point);
  await eventually(() => expect(details()).toContain('CUDA graph replay'));
  expect(details()).not.toContain('unstable level: trials disagree');
});

it('names tied winners in deterministic order and shows the actual configuration count', async () => {
  dataset = buildDataset({ shards: [makeRawShard({ mode: 'low-latency' }), makeRawShard()] });
  window.history.replaceState(null, '', '/colx?cx_view=best');
  fakeLayout(1280);
  render(<CollectiveXDisplay />);
  click(await eventually(() => get('.point', chart())));
  await eventually(() =>
    expect(details()).toContain('Tied for best · DeepEP V2 · Low-latency, DeepEP V2 · Normal'),
  );
  expect(details()).toContain('1 library at this point · 2 configurations');
  expect(details()).toContain('Decode · BF16');
});

it('shows only a median for a single contributor and reports unavailable latency tails and fits', async () => {
  dataset = buildDataset();
  const components = dataset.series[0].points[0].components;
  components.dispatch!.latency_us.p99 = null;
  components.stage = null;
  window.history.replaceState(null, '', '/colx');
  fakeLayout(1280);
  render(<CollectiveXDisplay />);
  click(await eventually(() => get('.point', chart())));
  await eventually(() => expect(details()).toContain('Median'));
  expect(details()).not.toContain('Range Across Libraries');
  window.history.replaceState(null, '', '/colx?cx_view=series&cx_axis=payload-rate');
  render(<CollectiveXDisplay />);
  expect(chart().textContent).toContain('Point details show a least-squares fit');
  click(await eventually(() => get('.point', chart())));
  await eventually(() => expect(details()).toContain('No bandwidth fit available at p50 latency.'));
  expect(details()).toContain('— indicates unavailable latency data.');
  expect(details()).toContain('Payload bandwidth / chip');
});

it.each(['/colx', '/zh/colx'])(
  'associates changelog case IDs with their pools and compares the actual token extrema on %s',
  (path) => {
    const zh = path.startsWith('/zh');
    const pools = ['b200-nscale', 'b200-dgxc'];
    entries = [
      {
        run_id: '160',
        entry_index: 0,
        pr_number: 1,
        date: '2026-10-29',
        pools,
        changes: pools.map((sku) => ({
          ...change('raw-nccl-ep'),
          sku,
          after: {
            status: 'success',
            pair_period_p50_us: [
              [2, 401],
              [8, 802],
              [1, 300],
              [4, 700],
            ],
          },
        })),
      },
    ];
    window.history.replaceState(null, '', path);
    fakeLayout(1280);
    render(<CollectiveXDisplay />);
    expect(changelog()).toContain(
      zh ? 'B200（b200-nscale）、B200（b200-dgxc）' : 'B200 (b200-nscale), B200 (b200-dgxc)',
    );
    expect(changelog()).toContain(
      zh
        ? 'B200（b200-dgxc） · raw-nccl-ep · T=1：600 → 300 µs（-50%） · T=8：802 µs（新增）'
        : 'B200 (b200-dgxc) · raw-nccl-ep · T=1: 600 → 300 µs (-50%) · T=8: 802 µs (new)',
    );
    expect(changelog()).not.toContain('T=2');
  },
);

it('reserves qualifications for curated models and localizes the multi-mode selection title', () => {
  dataset = buildDataset({ shards: [makeRawShard({ mode: 'low-latency' }), makeRawShard()] });
  for (const item of [...dataset.series, ...dataset.coverage]) item.workload = null;
  window.history.replaceState(null, '', '/zh/colx');
  fakeLayout(1280);
  render(<CollectiveXDisplay />);
  expect(get('[data-testid="collectivex-support-matrices"]').textContent).toContain(
    '该模型暂无 Kernel 验证结果',
  );
  expect($('[data-testid="collectivex-known-cell"]')).toBeNull();
  expect(get('[data-testid="collectivex-mode-select"] [title]').title).toBe('常规、低延迟');
});

it.each(['/colx', '/zh/colx'])(
  'uses grouped token counts and tokens/s on points and axes on %s',
  async (path) => {
    dataset = buildDataset({ shards: [makeRawShard({ phase: 'prefill' })] });
    window.history.replaceState(
      null,
      '',
      `${path}?cx_view=series&cx_operation=roundtrip&cx_axis=tokens-per-second`,
    );
    fakeLayout(1280);
    render(<CollectiveXDisplay />);
    await eventually(() => expect(chart().textContent).toContain('tokens/s'));
    click($$('.point', chart()).at(-1)!);
    await eventually(() => expect(details()).toContain('tokens/s'));
    expect(details()).toContain(
      path.startsWith('/zh')
        ? '每 rank 2,048 个 token · 全局 16,384 个 token'
        : '2,048 tokens/rank · 16,384 global tokens',
    );
  },
);

it('warns on unreliable fits in hover and details and never prints unreliable coefficients', async () => {
  for (const [i, p] of dataset.series[1].points.entries())
    p.components.pair_period!.latency_us.p99 = 10000 + i;
  window.history.replaceState(
    null,
    '',
    '/colx?cx_workload=kimi-k3.1-pro&cx_view=series&cx_percentile=p99&cx_backend=deepep-v2',
  );
  fakeLayout(1280);
  render(<CollectiveXDisplay />);
  const point = await eventually(() => get('.point', chart()));
  hover(point);
  await eventually(() =>
    expect(get('[data-hover-notice]').textContent).toContain('No reliable p99 bandwidth estimate'),
  );
  click(point);
  await eventually(() => expect(details()).toContain('No reliable p99 bandwidth estimate'));
  expect(details()).not.toMatch(/β=|α=/u);
});

const strokes = () =>
  new Map(
    $$('.line-path', chart()).map((line) => [line.dataset.lineKey, line.getAttribute('stroke')]),
  );

it.each(['series', 'range'])('retains %s colors across mode filters', async (view) => {
  dataset = buildDataset({
    shards: [makeRawShard(), makeRawShard({ mode: 'low-latency' }), makeRawShard({ sku: 'b200' })],
  });
  fakeLayout(1280);
  window.history.replaceState(null, '', `/colx?cx_view=${view}`);
  render(<CollectiveXDisplay />);
  await eventually(() => expect(strokes().size).toBe(view === 'series' ? 3 : 2));
  const before = strokes();
  click(get('[data-testid="collectivex-mode-select"]'));
  click(await eventually(() => contains('[role="option"]', 'Low-latency')));
  await eventually(() => expect(window.location.search).toContain('cx_mode=normal'));
  await eventually(() => expect(strokes().size).toBe(2));
  for (const [key, stroke] of strokes()) {
    expect(stroke).toBeTruthy();
    expect(stroke).toBe(before.get(key));
  }
});

it('does not blame unmatched filters for a missing percentile in an aggregate view', () => {
  dataset = buildDataset();
  for (const point of dataset.series[0].points) point.components.pair_period!.latency_us.p99 = null;
  window.history.replaceState(null, '', '/colx?cx_percentile=p99');
  fakeLayout(1280);
  render(<CollectiveXDisplay />);
  expect($('[data-testid="collectivex-empty-state"]')).toBeNull();
  expect(chart().textContent).toContain('No matching series reports p99 latency.');
});

it.each(['/colx', '/zh/colx'])(
  'keeps the filter and plot slots through loading, failure and recovery on %s',
  (path) => {
    const zh = path.startsWith('/zh');
    fakeLayout(360);
    window.history.replaceState(null, '', path);
    listState = { data: undefined, isLoading: true };
    runState = { data: undefined };
    const mounted = render(<CollectiveXDisplay />);
    const heading = get('h1');
    const placeholder = () =>
      get('[data-testid="collectivex-chart-placeholder"]', mounted.container);
    const slot = placeholder();
    const filters = () => get('[data-slot="control-panel"] > fieldset', mounted.container);
    expect(filters().children).toHaveLength(10);
    expect(get('[data-testid="collectivex-loading"]').getAttribute('role')).toBe('status');
    expect($('[data-testid="collectivex-support-matrices"]')).toBeNull();
    listState = { data: undefined, error: new Error('private') };
    mounted.rerender(<CollectiveXDisplay />);
    expect(get('[role="alert"]').textContent).not.toContain('private');
    expect(placeholder()).toBe(slot);
    listState = {};
    mounted.rerender(<CollectiveXDisplay />);
    expect(get('[data-testid="collectivex-selected-runs-loading"]').getAttribute('role')).toBe(
      'status',
    );
    runState = { data: undefined, error: new Error('private') };
    mounted.rerender(<CollectiveXDisplay />);
    expect(get('[role="alert"] button').textContent).toBe(zh ? '重试' : 'Retry');
    expect(placeholder()).toBe(slot);
    runState = {};
    historyState = { data: undefined, isLoading: true };
    mounted.rerender(<CollectiveXDisplay />);
    expect(get('h1')).toBe(heading);
    expect(filters().children).toHaveLength(10);
    const history = get('[data-testid="collectivex-changelog"] [role="region"]');
    expect(get('[role="status"]', history).textContent).toContain(zh ? '正在加载' : 'Loading');
    historyState = { error: new Error('private') };
    mounted.rerender(<CollectiveXDisplay />);
    expect(get('[role="alert"]', history).textContent).toContain(zh ? '刷新' : 'Refresh');
    historyState = {};
    mounted.rerender(<CollectiveXDisplay />);
    expect(get('[role="status"]', history).textContent).toContain(zh ? '没有' : 'No changes');
    listState = { data: { runs: [] } };
    runState = { data: undefined };
    mounted.rerender(<CollectiveXDisplay />);
    expect(get('[data-testid="collectivex-no-runs-selected"]').getAttribute('role')).toBe('status');
    listState = { ...listState, error: new Error('503') };
    mounted.rerender(<CollectiveXDisplay />);
    expect($('[data-testid=collectivex-no-runs-selected]')).toBeNull();
    expect(contains('[role=alert] button', zh ? '重试' : 'Retry')).toBeDefined();
    listState = { data: { runs: [] } };
    mounted.rerender(<CollectiveXDisplay />);
    expect($('[data-testid="collectivex-main-chart"]')).toBeNull();
    expect($('[data-testid="collectivex-support-matrices"]')).not.toBeNull();
  },
);

it('keeps fixed choices, marks incompatible options, names popups and updates the caption on model changes', async () => {
  fakeLayout(390);
  window.history.replaceState(null, '', '/colx');
  render(<CollectiveXDisplay />);
  const phase = get('[data-testid="collectivex-phase-toggle"]');
  expect(phase.getAttribute('role')).toBe('group');
  expect(phase.closest('fieldset')?.querySelector('legend')?.textContent).toBe('Phase');
  expect($$('button', phase).map((b) => b.textContent)).toEqual(['Decode', 'Prefill']);
  expect(get('button:disabled', phase).textContent).toBe('Prefill');
  expect(
    $$('[data-testid="collectivex-precision-toggle"] button').map((b) => b.textContent),
  ).toEqual(['BF16', 'FP8']);
  expect($('[role="tablist"]')).toBeNull();
  click(get('[data-testid="collectivex-y-axis-select"]'));
  const list = await eventually(() => get('[role="listbox"]'));
  expect(list.getAttribute('aria-label')).toBe('Y axis');
  expect(Object.hasOwn(contains('[role="option"]', 'Token rate').dataset, 'disabled')).toBe(true);
  press('Escape', list);
  await eventually(() => expect($('[role="listbox"]')).toBeNull());
  click(model());
  click(await eventually(() => contains('[role="option"]', 'DeepSeek V4 Pro')));
  expect(get('figure > figcaption').textContent).not.toContain('Kimi');
});

it('keeps both mode names in canonical order behind the All summary', () => {
  dataset = buildDataset({ shards: [makeRawShard(), makeRawShard({ mode: 'low-latency' })] });
  window.history.replaceState(
    null,
    '',
    '/colx?cx_workload=deepseek-v4-pro&cx_mode=low-latency,normal',
  );
  fakeLayout(390);
  render(<CollectiveXDisplay />);
  const mode = get('[data-testid="collectivex-mode-select"] [title]');
  expect(mode.title).toBe('Normal, Low-latency');
  expect(mode.textContent).toBe('All');
  expect(window.location.search).toContain('low-latency,normal');
});

it('only offers drawable series for isolation without losing measurements when the operation changes', async () => {
  dataset = buildDataset({ shards: [makeRawShard(), makeRawShard({ backend: 'nccl-ep' })] });
  for (const point of dataset.series[1].points) point.components.dispatch = null;
  window.history.replaceState(null, '', '/colx?cx_view=series&cx_operation=dispatch');
  fakeLayout(1280);
  render(<CollectiveXDisplay />);
  expect(legendRows()).toHaveLength(1);
  expect($('[data-legend-remove]')).toBeNull();
  click(legendRows()[0]);
  expect(visibleLineIds()).toHaveLength(1);
  click(get('[data-testid="collectivex-operation-select"]'));
  click(await eventually(() => contains('[role=option]', 'Round trip')));
  expect(legendRows()).toHaveLength(2);
  const dash = $$('.line-path').map((p) => p.getAttribute('stroke-dasharray') ?? 'none');
  // Series in one run share the run's pattern; colour and the legend tell them apart.
  expect(new Set(dash).size).toBe(1);
  expect(
    $$('[data-testid="legend-line-swatch"] line')
      .map((p) => p.getAttribute('stroke-dasharray') ?? 'none')
      .sort(),
  ).toEqual(dash.sort());
});

it('supports keyboard inspection, preserves a pinned band on pointer exit and clears focus on Escape', async () => {
  window.history.replaceState(null, '', '/colx');
  fakeLayout(360);
  render(<CollectiveXDisplay />);
  const points = await eventually(() => {
    const nodes = $$('.point', chart());
    expect(nodes.length).toBeGreaterThan(1);
    return nodes;
  });
  expect(points[0].getAttribute('role')).toBe('button');
  expect(points[0].getAttribute('aria-label')).toContain('µs');
  expect(points.filter((p) => p.tabIndex === 0)).toHaveLength(1);
  focus(points[0]);
  press('ArrowRight');
  expect(document.activeElement).toBe(points[1]);
  press('Enter');
  await eventually(() => expect(details()).toContain('Median'));
  hover(points[0]);
  points[0].dispatchEvent(new MouseEvent('mouseleave'));
  expect($('[data-focused=true]', chart())).not.toBeNull();
  press('Escape', points[1]);
  await eventually(() => expect($('[data-focused=true]', chart())).toBeNull());
  const control = legendRows()[0].control!;
  expect(get(`[id="${control.getAttribute('aria-describedby')}"]`).textContent).toContain(
    'isolate',
  );
  focus(control);
  expect($('[data-focused=true]', chart())).not.toBeNull();
  focus(model());
  expect($('[data-focused=true]', chart())).toBeNull();
});

it.each(['/colx', '/zh/colx'])(
  'names matrix regions and statuses and opens full version information on %s',
  async (path) => {
    fakeLayout(390);
    window.history.replaceState(null, '', path);
    render(<CollectiveXDisplay />);
    expect(get('label[for=collectivex-ep-select]').textContent).toBe(
      path.startsWith('/zh') ? 'EP 并行度' : 'EP size',
    );
    const matrix = get('[data-testid="collectivex-support-matrix-normal"]');
    const region = get('[role=region]', matrix);
    expect(region.tabIndex).toBe(0);
    expect(region.getAttribute('aria-labelledby')).toBe(get('h3', matrix).id);
    const chip = get('[data-status=works]', region);
    expect(chip.getAttribute('aria-label')).toContain(path.startsWith('/zh') ? '可用' : 'Works');
    expect(get('[aria-hidden=true]', chip).textContent).toContain('✓');
    const version = get('button[data-testid="collectivex-known-version"]', region);
    click(version);
    const full = await eventually(() => get('[role=dialog] code'));
    expect(version.title).toContain(full.textContent!);
  },
);

it.each(['/colx', '/zh/colx'])(
  'distinguishes missing operations from zero rates on %s',
  async (path) => {
    const zh = path.startsWith('/zh');
    dataset = buildDataset();
    for (const p of dataset.series[0].points) p.components.stage = null;
    fakeLayout(390);
    window.history.replaceState(null, '', `${path}?cx_operation=stage&cx_view=series`);
    render(<CollectiveXDisplay />);
    expect(get('[role=status]', chart()).textContent).toContain(
      zh ? '均未测量' : 'No matching series measured',
    );
    expect($$('.x-axis, .y-axis, .point', chart())).toHaveLength(0);
    dataset = buildDataset();
    for (const p of dataset.series[0].points)
      p.components.dispatch!.payload_data_rate_gbps_at_latency_percentile!.p50 = 0;
    window.history.replaceState(null, '', `${path}?cx_operation=dispatch&cx_axis=payload-rate`);
    render(<CollectiveXDisplay />);
    expect(get('[role=status]', chart()).textContent).toContain(zh ? '正值' : 'No positive');
    expect($$('.x-axis, .y-axis, .point', chart())).toHaveLength(0);
    click(get('[data-testid=collectivex-y-axis-select]'));
    click(await eventually(() => contains('[role=option]', zh ? '延迟' : 'Latency')));
    expect($$('.point', chart()).length).toBeGreaterThan(0);
  },
);

it('keeps the plot on collapse and suite changes and leaves range fills behind the lines', async () => {
  dataset.swap_blocks = makeSwapWithPendingEp().swap_blocks;
  fakeLayout(390);
  window.history.replaceState(null, '', '/colx?cx_view=best');
  render(<CollectiveXDisplay />);
  const svg = get('svg[data-testid=d3-chart-svg]');
  click(get('[data-testid=collectivex-view-select]'));
  click(await eventually(() => contains('[role=option]', 'Range by SKU')));
  const band = get('.collectivex-range-band', svg);
  const line = get('.line-path', svg);
  expect(band.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  const slot = get('[data-slot=chart-legend-wrapper]');
  click(get('[data-testid=legend-close-button]'));
  expect(get('[data-slot=chart-legend-wrapper]')).toBe(slot);
  const suites = get('[data-testid=collectivex-suite-filter]');
  click(contains('button', 'swap_blocks', suites));
  expect(get('svg[data-testid=d3-chart-svg]').getAttribute('height')).toBe(
    svg.getAttribute('height'),
  );
  click(get('[data-testid=legend-close-button]'));
  click(contains('button', 'EP', suites));
  expect($('[data-testid=legend-open-button]')).not.toBeNull();
  click(contains('button', 'swap_blocks', suites));
  expect($('[data-testid=legend-open-button]')).not.toBeNull();
});

it('accepts a nearby tap, then clears hover text when the percentile changes', async () => {
  fakeLayout(390);
  window.history.replaceState(null, '', '/colx');
  render(<CollectiveXDisplay />);
  const point = await eventually(() => get('.point', chart()));
  const svg = get('svg[data-testid=d3-chart-svg]');
  click(svg, {
    clientX: Number(point.getAttribute('cx')) + 8,
    clientY: Number(point.getAttribute('cy')),
  });
  await eventually(() => expect(details()).toContain('Median'));
  click(get('[data-testid=point-details-close]'));
  hover(point);
  const tooltip = get('[data-chart-tooltip=collectivex-explorer]');
  expect(tooltip.style.display).toBe('block');
  click(contains('[data-testid=collectivex-percentile-toggle] button', 'p99'));
  expect(tooltip.style.display).toBe('none');
});

it.each(['changed', 'unchanged'])('resets empty zoom when the X domain is %s', async (domain) => {
  fakeLayout(1280);
  window.history.replaceState(null, '', '/colx');
  for (const s of dataset.series)
    if (s.workload === 'deepseek-v4-pro')
      s.points = domain === 'changed' ? s.points.slice(0, 1) : [s.points[0], s.points.at(-1)!];
  render(<CollectiveXDisplay />);
  const svg = get('svg[data-testid=d3-chart-svg]');
  await eventually(() => get('.point', chart()));
  svg.dispatchEvent(
    new WheelEvent('wheel', {
      deltaY: -2000,
      shiftKey: true,
      clientX: 80,
      clientY: 100,
      bubbles: true,
    }),
  );
  await eventually(() => expect(Reflect.get(svg, '__zoom').k).toBeGreaterThan(3));
  click(model());
  click(await eventually(() => contains('[role=option]', 'DeepSeek V4 Pro')));
  await eventually(() => expect(Reflect.get(svg, '__zoom').k).toBe(1));
});

it('preserves the zoomed SVG and band focus until the metric changes', async () => {
  fakeLayout(1280);
  window.history.replaceState(null, '', '/colx');
  render(<CollectiveXDisplay />);
  const svg = get('svg[data-testid=d3-chart-svg]');
  const zoom = () => Reflect.get(svg, '__zoom').k;
  click(await eventually(() => get('.point', chart())));
  svg.dispatchEvent(
    new WheelEvent('wheel', {
      deltaY: -240,
      shiftKey: true,
      clientX: 300,
      clientY: 180,
      bubbles: true,
    }),
  );
  await eventually(() => expect(zoom()).toBeGreaterThan(1));
  expect($('[data-focused=true]', svg)).not.toBeNull();
  const scale = zoom();
  click(model());
  click(await eventually(() => contains('[role=option]', 'DeepSeek V4 Pro')));
  expect(get('svg[data-testid=d3-chart-svg]')).toBe(svg);
  expect(zoom()).toBe(scale);
  await eventually(() => expect($('[data-testid=point-details-panel]')).toBeNull());
  click(get('[data-testid=collectivex-y-axis-select]'));
  click(await eventually(() => contains('[role=option]', 'Payload bandwidth')));
  await eventually(() => expect(zoom()).toBe(1));
});

it('keeps details while revalidating an unchanged dataset', async () => {
  window.history.replaceState(null, '', '/colx');
  fakeLayout(1280);
  const mounted = render(<CollectiveXDisplay />);
  const point = await eventually(() => get('.point', chart()));
  click(point);
  const original = details();
  runState = { isFetching: true };
  mounted.rerender(<CollectiveXDisplay />);
  runState = {};
  mounted.rerender(<CollectiveXDisplay />);
  await new Promise<void>((resolve) => {
    requestAnimationFrame(() => resolve());
  });
  expect(details()).toBe(original);
  expect(get('.point', chart())).toBe(point);
});

it.each(['/colx', '/zh/colx'])(
  'keeps a hidden measurement hidden when the selected series lacks a tail on %s',
  async (path) => {
    const zh = path.startsWith('/zh');
    dataset = buildDataset({ shards: [makeRawShard(), makeRawShard({ backend: 'nccl-ep' })] });
    for (const point of dataset.series[1].points)
      point.components.pair_period!.latency_us.p99 = null;
    fakeLayout(414);
    window.history.replaceState(null, '', `${path}?cx_view=series`);
    render(<CollectiveXDisplay />);
    click(contains('[data-testid="chart-legend"] label', 'NCCL EP'));
    const hidden = new URLSearchParams(window.location.search).get('cx_hidden');
    expect(hidden).toBeTruthy();
    click(contains('[data-testid="collectivex-percentile-toggle"] button', 'p99'));
    expect(visibleLineIds()).toHaveLength(0);
    expect(get('[role=status]', chart()).textContent).toContain(zh ? '均已隐藏' : 'are hidden');
    expect(new URLSearchParams(window.location.search).get('cx_hidden')).toBe(hidden);
    click(get('[data-testid="collectivex-reset-filter"]'));
    await eventually(() => expect(visibleLineIds()).toHaveLength(1));
    expect(legendRows()[0].title).toContain('DeepEP V2');
  },
);

it('rejects deselection of the last usable mode when a stale one is checked', () => {
  const search =
    '?cx_workload=kimi-k3.1-pro&cx_mode=normal,low-latency&cx_backend=deepep-v2&cx_precision=bf16';
  window.history.replaceState(null, '', `/colx${search}`);
  fakeLayout(1280);
  render(<CollectiveXDisplay />);
  click(get('[data-testid=collectivex-mode-select]'));
  click(contains('[role=option]', 'Normal'));
  expect(window.location.search).toBe(search);
  expect($('[data-testid=collectivex-empty-state]')).toBeNull();
});

it.each(['deepseek-v4-pro', 'unknown', 'kimi-k3.1-pro'])(
  'rejects duplicate pins starting with %s before resolving the cleaned link',
  (first) => {
    window.history.replaceState(null, '', `/colx?cx_workload=${first}&cx_workload=deepseek-v4-pro`);
    fakeLayout(1280);
    render(<CollectiveXDisplay />);
    expect(new URL(buildShareUrl()).searchParams.getAll('cx_workload')).toEqual([
      first,
      'deepseek-v4-pro',
    ]);
    click(get('[role=alert] button'));
    expect(model().textContent).toBe('Kimi K3.1 Pro');
  },
);

it('explains the legacy switch to an unspecified model without pinning it', () => {
  dataset = buildDataset();
  for (const row of [...dataset.series, ...dataset.coverage]) row.workload = null;
  window.history.replaceState(null, '', '/colx?cx_view=series');
  fakeLayout(1280);
  render(<CollectiveXDisplay />);
  expect(get('[data-testid=collectivex-legacy-notice]').textContent).toContain('Unspecified model');
  expect(window.location.search).toBe('?cx_view=series');
});

it.each(['', 'cx_workload=kimi-k3.1-pro&'])(
  'clears incompatible token rate on %s links',
  (prefix) => {
    window.history.replaceState(null, '', `/colx?${prefix}cx_axis=tokens-per-second`);
    fakeLayout(1280);
    render(<CollectiveXDisplay />);
    expect(new URL(buildShareUrl()).searchParams.has('cx_axis')).toBe(false);
  },
);

it('pins roundtrip with token rate even when roundtrip was inferred', async () => {
  for (const s of dataset.series.filter((item) => item.workload === 'kimi-k3.1-pro')) {
    for (const p of s.points) p.components.pair_period = null;
  }
  window.history.replaceState(null, '', '/colx');
  fakeLayout(1280);
  render(<CollectiveXDisplay />);
  click(get('[data-testid=collectivex-y-axis-select]'));
  click(await eventually(() => contains('[role=option]', 'Token rate')));
  expect(new URL(buildShareUrl()).searchParams.get('cx_operation')).toBe('roundtrip');
  click(model());
  click(await eventually(() => contains('[role=option]', 'DeepSeek V4 Pro')));
  expect(get('[data-testid=collectivex-y-axis-select]').textContent).toBe('Token rate');
});

it('keeps explicit defaults when the current suite or percentile is reselected', () => {
  const search = '?cx_workload=kimi-k3.1-pro&cx_suite=ep&cx_percentile=p50';
  window.history.replaceState(null, '', `/colx${search}`);
  fakeLayout(1280);
  render(<CollectiveXDisplay />);
  click(contains('[data-testid=collectivex-suite-filter] button', 'EP'));
  click(contains('[data-testid=collectivex-percentile-toggle] button', 'p50'));
  expect(window.location.search).toBe(search);
});

it.each(['/colx', '/zh/colx'])(
  'shares the effective swap suite and recovers a stale EP pin on %s',
  (path) => {
    dataset = buildDatasetFromNeutral(swapMatrix, [makeSwapDoc()], swapMeta);
    window.history.replaceState(null, '', `${path}?cx_workload=kimi-k3.1-pro`);
    fakeLayout(1280);
    render(<CollectiveXDisplay />);
    expect(changelog()).toContain(path.startsWith('/zh') ? '所有模型' : 'all models');
    click(get('[role=alert] button'));
    click(
      contains('[data-testid=swap-metric] button', path.startsWith('/zh') ? '延迟' : 'Latency'),
    );
    const params = new URL(buildShareUrl()).searchParams;
    expect(params.has('cx_workload')).toBe(false);
    expect(params.get('cx_suite')).toBe('swap');
    expect(params.get('cx_swap_metric')).toBe('latency');
  },
);

it('does not infer a cleared EP model again from a backend on a swap-only run', () => {
  dataset = buildDatasetFromNeutral(swapMatrix, [makeSwapDoc()], swapMeta);
  window.history.replaceState(null, '', '/colx?cx_workload=kimi-k3.1-pro&cx_backend=deepep-v26');
  fakeLayout(1280);
  render(<CollectiveXDisplay />);
  click(get('[role=alert] button'));
  expect($('[role=alert]')).toBeNull();
  expect(new URL(buildShareUrl()).searchParams.get('cx_backend')).toBe('deepep-v26');
});

it('identifies an unavailable swap suite and shares the effective suite', () => {
  window.history.replaceState(null, '', '/colx?cx_suite=swap');
  fakeLayout(1280);
  render(<CollectiveXDisplay />);
  expect(get('[role=alert]').textContent).toContain('swap_blocks');
  expect(new URL(buildShareUrl()).searchParams.get('cx_suite')).toBe('ep');
});

const historyResult = (status: string, us?: number) => ({
  status,
  pair_period_p50_us: us === undefined ? [] : [[2048, us]],
});

it.each(['/colx', '/zh/colx'])(
  'scopes the history heading, pools and numbers and excludes invalid comparisons on %s',
  (path) => {
    const zh = path.startsWith('/zh');
    entries = [
      {
        run_id: '160',
        entry_index: 0,
        pr_number: 1,
        date: '2026-10-29',
        pools: ['h200', 'b200'],
        changes: [
          { ...change('hidden', 'deepseek-v4-pro'), sku: 'h200' },
          {
            ...change('bad'),
            before: historyResult('success', 871),
            after: historyResult('invalid', 435.5),
          },
          { ...change('fail'), before: null, after: historyResult('failed') },
          {
            ...change('recovered'),
            before: historyResult('invalid', 300),
            after: historyResult('success', 1234.5),
          },
          {
            ...change('zero'),
            before: historyResult('success', 0),
            after: historyResult('success', 10),
          },
          { ...change('empty'), before: null, after: historyResult('success') },
        ],
      },
    ];
    window.history.replaceState(null, '', `${path}?cx_workload=kimi-k3.1-pro`);
    fakeLayout(1280);
    render(<CollectiveXDisplay />);
    const card = get('[data-testid=collectivex-changelog]');
    expect(get('h2', card).textContent).toContain('Kimi K3.1 Pro');
    expect(changelog()).not.toMatch(/435\.5|871|300 →|∞|Infinity|NaN|H200/);
    for (const text of [
      zh ? '成功 → 无效' : 'Success → Invalid',
      zh ? '失败' : 'Failed',
      zh ? '无效 → 成功' : 'Invalid → Success',
      'T=2,048',
      '1,234.5',
      '0 → 10 µs',
      zh ? '暂无成对周期' : 'No pair period',
      zh ? '2026年10月29日' : 'Oct 29, 2026',
    ])
      expect(changelog()).toContain(text);
    expect(get('time', card).getAttribute('datetime')).toBe('2026-10-29');
  },
);

it.each(['series', 'range', 'best'])(
  'breaks %s paths at a withheld interior percentile and reconnects at p50',
  async (view) => {
    dataset = buildDataset({ shards: [makeRawShard({ ladder: '16 32 64 128 256' })] });
    dataset.series[0].points[2].components.pair_period!.latency_us.p99 = null;
    window.history.replaceState(null, '', `/colx?cx_view=${view}&cx_percentile=p99`);
    fakeLayout(1280);
    render(<CollectiveXDisplay />);
    const plot = chart();
    const paths = () =>
      $$('.line-path, .collectivex-range-band', plot).map(
        (path) => path.getAttribute('d')!.split('M').length - 1,
      );
    await eventually(() => expect($$('.point', chart())).toHaveLength(4));
    expect(paths()).toEqual(view === 'range' ? [2, 2] : [2]);
    click(contains('[data-testid=collectivex-percentile-toggle] button', 'p50'));
    await eventually(() => expect($$('.point', chart())).toHaveLength(5));
    expect(paths()).toEqual(view === 'range' ? [1, 1] : [1]);
  },
);

it('keeps a range connected if another member supplies the missing percentile', () => {
  const ladder = '16 32 64 128 256';
  dataset = buildDataset({
    shards: [makeRawShard({ ladder }), makeRawShard({ backend: 'nccl-ep', ladder })],
  });
  dataset.series[0].points[2].components.pair_period!.latency_us.p99 = null;
  window.history.replaceState(null, '', '/colx?cx_view=range&cx_percentile=p99');
  fakeLayout(1280);
  render(<CollectiveXDisplay />);
  expect($$('.point', chart())).toHaveLength(5);
  for (const path of $$('.line-path, .collectivex-range-band', chart()))
    expect(path.getAttribute('d')!.match(/M/g)).toHaveLength(1);
});

it('uses the same precision in the headline and percentile row', async () => {
  dataset = buildDataset();
  dataset.series[0].points[0].components.pair_period!.latency_us.p50 = 300.11;
  window.history.replaceState(null, '', '/colx?cx_view=series');
  fakeLayout(1280);
  render(<CollectiveXDisplay />);
  click(await eventually(() => get('.point', chart())));
  expect(details()).toContain('300.11 µs');
  expect(details()).toContain('300.11 /');
});

const visibilityRun = (run_id: string) =>
  buildDataset({
    meta: { run_id },
    shards: [makeRawShard({ caseId: 'a' }), makeRawShard({ sku: 'b200-nscale', caseId: 'b' })],
  });

it.each(['series', 'range', 'swap'])(
  'retains %s visibility on a new upload with equivalent measurements',
  async (view) => {
    const swap = view === 'swap';
    const doc = makeSwapDoc();
    doc.cases.push({ ...doc.cases[0], num_blocks: 4, payload_bytes: 4096 });
    const makeRun = (run_id: string) =>
      swap
        ? buildDatasetFromNeutral(swapMatrix, [doc], { ...swapMeta, run_id })
        : visibilityRun(run_id);
    dataset = makeRun('160');
    window.history.replaceState(
      null,
      '',
      swap ? '/colx?cx_suite=swap&cx_swap_view=series' : `/colx?cx_view=${view}`,
    );
    fakeLayout(1280);
    const mounted = render(<CollectiveXDisplay />);
    const chartId = swap ? 'collectivex-swap-chart' : 'collectivex-main-chart';
    const lines = () =>
      $$('.line-path', get(`[data-testid=${chartId}]`)).map((p) => p.dataset.lineKey);
    await eventually(() => expect(lines()).toHaveLength(2));
    click(get('[data-legend-remove]'));
    await eventually(() => expect(lines()).toHaveLength(1));
    const kept = lines()[0]!.slice(3);
    const share = buildShareUrl();
    dataset = makeRun('161');
    mounted.rerender(<CollectiveXDisplay />);
    expect(lines()).toEqual([`161${kept}`]);
    mounted.unmount();
    window.history.replaceState(null, '', share);
    render(<CollectiveXDisplay />);
    expect(lines()).toEqual([`161${kept}`]);
    click(
      get(
        swap
          ? '[data-testid=collectivex-swap-reset-filter]'
          : '[data-testid=collectivex-reset-filter]',
      ),
    );
    expect(lines()).toHaveLength(2);
  },
);

it('reads a run-qualified legend link after replacement without hiding a new shape from a current link', () => {
  dataset = visibilityRun('161');
  const params = new URLSearchParams({
    cx_view: 'series',
    cx_hidden: JSON.stringify(['/colx', 'decode:all:all', ['160:b']]),
  });
  window.history.replaceState(null, '', `/colx?${params}`);
  fakeLayout(1280);
  const mounted = render(<CollectiveXDisplay />);
  expect(visibleLineIds()).toEqual(['161:a']);
  click(get('[data-testid=collectivex-reset-filter]'));
  click(get('[data-legend-remove]'));
  const hidden = visibleLineIds()[0] === '161:a' ? 'b' : 'a';
  dataset = visibilityRun('162');
  dataset.series.find((s) => s.series_id === hidden)!.hidden = 8192;
  mounted.rerender(<CollectiveXDisplay />);
  expect(visibleLineIds()).toEqual(['162:a', '162:b']);
});

it.each(['/colx', '/zh/colx'])(
  'names the reference model for a swap-only support matrix on %s',
  (path) => {
    dataset = buildDatasetFromNeutral(swapMatrix, [makeSwapDoc()], swapMeta);
    window.history.replaceState(null, '', path);
    fakeLayout(1280);
    render(<CollectiveXDisplay />);
    const region = get('[data-testid=collectivex-support-matrices]');
    expect(get('h2', region).textContent).toContain('DeepSeek V4 Pro');
    expect(get('p', region).textContent).toContain(path.startsWith('/zh') ? '参考' : 'reference');
    expect(get('p', region).textContent).not.toMatch(/selected EP model|所选 EP 模型/);
  },
);

it.each(['/colx', '/zh/colx'])(
  'distinguishes a pool key from an available SKU and preserves the URL on %s',
  async (path) => {
    const search = '?cx_workload=kimi-k3.1-pro&cx_sku=b200-nscale';
    window.history.replaceState(null, '', path + search);
    fakeLayout(1280);
    render(<CollectiveXDisplay />);
    const sku = get('[data-testid=collectivex-sku-select]');
    expect(sku.textContent).toBe(path === '/colx' ? 'Invalid SKU key' : 'SKU 键无效');
    expect(window.location.search).toBe(search);
    click(sku);
    click(await eventually(() => contains('[role=option]', 'B200')));
    expect(sku.textContent).toBe('B200');
    expect(new URL(buildShareUrl()).searchParams.get('cx_sku')).toBe('b200');
  },
);

it.each(['/colx', '/zh/colx'])(
  'counts pools before truncating changelog comparisons on %s',
  (path) => {
    const zh = path.startsWith('/zh');
    entries = [
      {
        run_id: '160',
        entry_index: 0,
        date: '2026-10-29',
        pr_number: 1,
        pools: ['b200'],
        changes: [
          ...Array.from({ length: 6 }, (_, i) => change(String(i))),
          { ...change('seventh'), sku: 'h200-dgxc' },
        ],
      },
    ];
    window.history.replaceState(null, '', path);
    fakeLayout(1280);
    render(<CollectiveXDisplay />);
    expect(get('[data-testid=collectivex-changelog] time').parentElement!.textContent).toContain(
      zh ? 'B200、H200' : 'B200, H200',
    );
    expect(changelog()).not.toContain('seventh');
    expect(changelog()).toContain(zh ? '另有 1 项变更' : 'and 1 more change');
    expect(changelog()).toContain(zh ? '最小和最大 token 数（T）' : 'tokens per rank (T)');
  },
);

it('can reset a hidden series after it loses its measurement', () => {
  dataset = buildDataset({ shards: [makeRawShard(), makeRawShard({ sku: 'b200-nscale' })] });
  for (const p of dataset.series[1].points) p.components.pair_period!.latency_us.p99 = null;
  window.history.replaceState(null, '', '/colx?cx_view=series');
  fakeLayout(1280);
  render(<CollectiveXDisplay />);
  click(contains('[data-testid=chart-legend] label', 'H200'));
  click(contains('[data-testid=collectivex-percentile-toggle] button', 'p99'));
  expect(window.location.search).toContain('cx_hidden=');
  const reset = get('[data-testid=collectivex-reset-filter]');
  expect(reset.hasAttribute('disabled')).toBe(false);
  click(reset);
  expect(window.location.search).not.toContain('cx_hidden=');
});

it.each(['range', 'best'])(
  'keeps hidden hardware out of %s when the visible band lacks p99',
  (view) => {
    dataset = buildDataset({ shards: [makeRawShard(), makeRawShard({ sku: 'b200-nscale' })] });
    for (const point of dataset.series[1].points)
      point.components.pair_period!.latency_us.p99 = null;
    window.history.replaceState(null, '', `/colx?cx_view=${view}`);
    fakeLayout(1280);
    render(<CollectiveXDisplay />);
    click(contains('[data-testid=chart-legend] label', 'B200'));
    expect(visibleLineIds()).toEqual([deepSeekBand('b200')]);
    click(contains('[data-testid=collectivex-percentile-toggle] button', 'p99'));
    expect(visibleLineIds()).toEqual([]);
    expect(get('[role=status]', chart()).textContent).toContain('are hidden');
    const reset = get('[data-testid=collectivex-reset-filter]');
    expect(reset.hasAttribute('disabled')).toBe(false);
    click(reset);
    expect(visibleLineIds()).toEqual([deepSeekBand('h200')]);
  },
);

it('restores a pool-qualified only link when its case becomes unique in a new upload', () => {
  dataset = buildDataset({
    meta: { run_id: '161' },
    shards: [
      makeRawShard({ caseId: 'other' }),
      makeRawShard({ sku: 'b200-nscale', caseId: 'shared:case' }),
    ],
  });
  const params = new URLSearchParams({
    cx_view: 'series',
    cx_hidden: JSON.stringify(['/colx', 'decode:all:all', ['160@b200-nscale:shared:case'], 'only']),
  });
  window.history.replaceState(null, '', `/colx?${params}`);
  fakeLayout(1280);
  render(<CollectiveXDisplay />);
  expect(visibleLineIds()).toEqual(['161:shared:case']);
});

it.each(['series', 'range', 'best'])(
  'breaks %s at a pending interior rung only when no member covers it',
  (view) => {
    const ladder = '16 32 64 128 256';
    const partial = makeRawShard({
      ladder,
      rows: [16, 32, 128, 256].map((tokensPerRank) => ({ tokensPerRank })),
    });
    dataset = buildDataset({ shards: [partial] });
    expect(dataset.coverage[0].points[2]).toMatchObject({
      tokens_per_rank: 64,
      terminal_status: 'pending',
      reason: 'not-measured',
    });
    window.history.replaceState(null, '', `/colx?cx_view=${view}`);
    fakeLayout(1280);
    const mounted = render(<CollectiveXDisplay />);
    const segments = () =>
      $$('.line-path, .collectivex-range-band', chart())
        .map((path) => path.getAttribute('d')!.match(/M/g)!.length)
        .sort();
    expect($$('.point', chart())).toHaveLength(4);
    expect(segments()).toEqual(view === 'range' ? [2, 2] : [2]);
    dataset = buildDataset({ shards: [partial, makeRawShard({ ladder, backend: 'nccl-ep' })] });
    mounted.rerender(<CollectiveXDisplay />);
    expect(segments()).toEqual(view === 'series' ? [1, 2] : view === 'range' ? [1, 1] : [1]);
  },
);

it('clears the pinned band when switching away from EP', () => {
  dataset = buildDataset({ shards: [makeRawShard(), makeRawShard({ sku: 'b200-nscale' })] });
  dataset.swap_blocks = buildDatasetFromNeutral(swapMatrix, [makeSwapDoc()], swapMeta).swap_blocks;
  window.history.replaceState(null, '', '/colx');
  fakeLayout(1280);
  render(<CollectiveXDisplay />);
  click(get('.point', chart()));
  expect($('[data-focused=true]', chart())).not.toBeNull();
  const suite = '[data-testid=collectivex-suite-filter] button';
  click(contains(suite, 'swap_blocks'));
  expect($('[data-testid=collectivex-main-chart]')).toBeNull();
  click(contains(suite, 'EP'));
  expect(visibleLineIds()).toHaveLength(2);
  expect($('[data-focused=true]', chart())).toBeNull();
});
