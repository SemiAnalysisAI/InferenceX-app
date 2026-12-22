import { expect, it } from 'bun:test';

import { getDashboardRoute } from '@/lib/routing/dashboard-routes';

import { collectiveXKnownSupport, type CollectiveXKnownLibrary } from './known-support';
import { changeEpControl, dashboardEpControls, pinEpControls } from './selection';
import {
  buildDataset,
  makeCollectiveXDataset,
  makeCollectiveXSeries,
  makeMixedWorkloadDataset,
  makeRawShard,
} from './test-fixture';

it.each(
  [...getDashboardRoute('collectivex').shareLiveParams].filter((key) => !key.endsWith('_hidden')),
)('rejects an explicitly empty %s and preserves the link for correction', (key) => {
  const datasets = [makeMixedWorkloadDataset()];
  const query = new URLSearchParams('cx_workload=kimi-k3.1-pro');
  expect(dashboardEpControls(datasets, query).selected).toHaveLength(2);
  for (const blank of ['', '  ']) {
    query.set(key, blank);
    const controls = dashboardEpControls(datasets, query);
    expect(controls.invalidFilters).toEqual([key]);
    expect(controls.selected).toEqual([]);
    expect(pinEpControls(datasets, query, controls).toString()).toBe(query.toString());
  }
});

it('keeps an explicit BF16 choice through a model where BF16 is the only precision', () => {
  const datasets = [
    buildDataset({
      shards: [
        makeRawShard(),
        makeRawShard({ precision: 'fp8' }),
        makeRawShard({ workload: 'kimi-k3.1-pro' }),
      ],
    }),
  ];
  const start = new URLSearchParams('cx_workload=deepseek-v4-pro');
  expect(dashboardEpControls(datasets, start).precision).toBe('fp8');
  const chosen = changeEpControl(datasets, start, 'cx_precision', 'bf16');
  const kimi = changeEpControl(datasets, chosen, 'cx_workload', 'kimi-k3.1-pro');
  const back = changeEpControl(
    datasets,
    new URLSearchParams(kimi.toString()),
    'cx_workload',
    'deepseek-v4-pro',
  );
  expect(dashboardEpControls(datasets, back).precision).toBe('bf16');
  expect(kimi.get('cx_precision')).toBe('bf16');
});

it('migrates an explicit BF16 constraint before an FP8 measurement arrives', () => {
  const before = [buildDataset()];
  const legacy = new URLSearchParams('cx_precision=bf16');
  const share = pinEpControls(before, legacy, dashboardEpControls(before, legacy));
  const after = [buildDataset({ shards: [makeRawShard(), makeRawShard({ precision: 'fp8' })] })];
  const reopened = dashboardEpControls(after, new URLSearchParams(share.toString()));
  expect(reopened.selected.map((s) => s.precision)).toEqual(['bf16']);
  expect(share.get('cx_precision')).toBe('bf16');
});

it('keeps BF16 on a model where it requires EP16, even if a later backend is stale', () => {
  const datasets = [
    buildDataset({
      shards: [
        makeRawShard({ precision: 'fp8' }),
        makeRawShard({ ep: 16 }),
        makeRawShard({ workload: 'kimi-k3.1-pro', backend: 'deepep-v26' }),
      ],
    }),
  ];
  const start = new URLSearchParams(
    'cx_workload=kimi-k3.1-pro&cx_precision=bf16&cx_backend=deepep-v26',
  );
  const switched = changeEpControl(datasets, start, 'cx_workload', 'deepseek-v4-pro');
  expect(switched.get('cx_precision')).toBe('bf16');
  expect(switched.has('cx_backend')).toBe(false);
  expect(dashboardEpControls(datasets, switched)).toMatchObject({ epSize: 16, precision: 'bf16' });
});

it('keeps a named mode through a single-mode run and a downstream edit', () => {
  const before = [buildDataset()];
  const legacy = new URLSearchParams('cx_ep=8&cx_phase=decode&cx_mode=normal');
  const share = pinEpControls(before, legacy, dashboardEpControls(before, legacy));
  const edited = changeEpControl(before, share, 'cx_sku', 'h200');
  const after = [buildDataset({ shards: [makeRawShard(), makeRawShard({ mode: 'low-latency' })] })];
  expect(dashboardEpControls(after, edited).modes).toEqual(['normal']);
  expect(Object.fromEntries(edited)).toMatchObject(Object.fromEntries(legacy));
});

it.each([
  'cx_ep=16',
  'cx_phase=prefill',
  'cx_mode=normal,low-latency',
  'cx_precision=fp8',
  'cx_sku=b200',
  'cx_backend=new-lib',
])('treats a value unique to a pending non-DeepSeek case as a strict constraint (%s)', (filter) => {
  const dataset = buildDataset();
  const pending = buildDataset({
    shards: [
      makeRawShard({
        sku: 'b200-nscale',
        ep: 16,
        mode: 'low-latency',
        phase: 'prefill',
        precision: 'fp8',
        backend: 'new-lib',
        workload: 'kimi-k3.1-pro',
      }),
    ],
  }).coverage[0];
  dataset.coverage.push({ ...pending, outcome: 'pending', points: [] });
  const params = new URLSearchParams(filter);
  const controls = dashboardEpControls([dataset], params);
  expect(controls.workload).toBe('kimi-k3.1-pro');
  expect(controls.dropped.size).toBe(0);
  expect(controls.selected).toEqual([]);
  const pinned = pinEpControls([dataset], params, controls);
  expect(pinned.get('cx_workload')).toBe('kimi-k3.1-pro');
  expect(pinned.has(filter.split('=')[0])).toBe(true);
});

it('keeps the curated backend strict when Kimi is present but its backend is missing', () => {
  const run = buildDataset({
    shards: [makeRawShard(), makeRawShard({ workload: 'kimi-k3.1-pro' })],
  });
  const url = new URLSearchParams('cx_backend=deepep-v26&cx_precision=fp8');
  const ui = dashboardEpControls([run], url);
  expect(ui).toMatchObject({
    workload: 'kimi-k3.1-pro',
    backend: 'deepep-v26',
    precision: 'fp8',
    selected: [],
  });
  expect(Object.fromEntries(pinEpControls([run], url, ui))).toEqual({
    cx_backend: 'deepep-v26',
    cx_precision: 'fp8',
    cx_workload: 'kimi-k3.1-pro',
  });
});

it('respects a DeepSeek case when a newer run extends curated backend support', () => {
  const run = buildDataset({
    shards: [makeRawShard({ backend: 'deepep-v26' }), makeRawShard({ workload: 'kimi-k3.1-pro' })],
  });
  const ui = dashboardEpControls([run], new URLSearchParams('cx_backend=deepep-v26'));
  expect(ui.workload).toBe('deepseek-v4-pro');
  expect(ui.selected.map((row) => row.backend)).toEqual(['deepep-v26']);
});

it('keeps the default model even when only a third model has the requested backend', () => {
  const run = buildDataset({
    shards: [
      makeRawShard(),
      makeRawShard({ workload: 'kimi-k3.1-pro' }),
      makeRawShard({ workload: 'another-model', backend: 'other-library' }),
    ],
  });
  const ui = dashboardEpControls([run], new URLSearchParams('cx_backend=other-library'));
  expect(ui).toMatchObject({ workload: 'kimi-k3.1-pro', backend: 'other-library', selected: [] });
});

it('still recovers a stale value absent from every model', () => {
  const ui = dashboardEpControls(
    [makeMixedWorkloadDataset()],
    new URLSearchParams('cx_backend=retired'),
  );
  expect(ui).toMatchObject({ workload: 'deepseek-v4-pro', backend: 'all' });
  expect(ui.dropped.has('cx_backend')).toBe(true);
});

it('resolves EP16 before a stale H200 filter even after adding Kimi on H200', () => {
  const dataset = makeCollectiveXDataset();
  dataset.series.push(makeCollectiveXSeries({ workload: 'kimi-k3.1-pro' }));
  const controls = dashboardEpControls([dataset], new URLSearchParams('cx_sku=h200&cx_ep=16'));
  expect(controls).toMatchObject({ workload: 'deepseek-v4-pro', epSize: 16, sku: 'all' });
  expect(controls.selected.map((item) => item.system.sku)).toEqual(['mi355x']);
});

it.each([
  ['kimi-k3.1-pro', 'cx_ep=16'],
  ['deepseek-v4-pro', 'cx_backend=deepep-v26'],
  ['deepseek-v4-pro', 'cx_phase=prefill'],
  ['deepseek-v4-pro', 'cx_mode=low-latency'],
  ['deepseek-v4-pro', 'cx_ep=8&cx_precision=fp8'],
  ['deepseek-v4-pro', 'cx_sku=h200'],
  ['deepseek-v4-pro', 'cx_precision=fp16'],
  ['deepseek-v4-pro', 'cx_ep=0'],
  ['deepseek-v4-pro', 'cx_mode=unknown'],
  ['deepseek-v4-pro', 'cx_phase=unknown'],
])('never substitutes other measurements for %s with %s', (workload, filters) => {
  const url = new URLSearchParams(`cx_workload=${workload}&${filters}`);
  expect(dashboardEpControls([makeMixedWorkloadDataset()], url).selected).toEqual([]);
});

it('preserves unmatched earlier constraints when editing a downstream filter', () => {
  const datasets = [makeMixedWorkloadDataset()];
  const url = new URLSearchParams('cx_workload=kimi-k3.1-pro&cx_ep=16&cx_sku=b200');
  const edited = changeEpControl(datasets, url, 'cx_sku', 'all');
  expect(edited.get('cx_ep')).toBe('16');
  expect(dashboardEpControls(datasets, edited).selected).toEqual([]);
});

it('applies FP8 on the current EP8 and clears the conflicting SKU instead of reverting to BF16', () => {
  const datasets = [
    buildDataset({
      shards: [
        makeRawShard({ sku: 'b200-nscale' }),
        makeRawShard({ sku: 'h200-dgxc', precision: 'fp8' }),
        makeRawShard({ sku: 'b200-nscale', precision: 'fp8', ep: 16 }),
      ],
    }),
  ];
  const url = new URLSearchParams('cx_workload=deepseek-v4-pro&cx_sku=b200');
  expect(dashboardEpControls(datasets, url)).toMatchObject({
    epSize: 8,
    precision: 'bf16',
    precisions: ['bf16', 'fp8'],
  });
  const edited = changeEpControl(datasets, url, 'cx_precision', 'fp8');
  expect(edited.has('cx_sku')).toBe(false);
  const result = dashboardEpControls(datasets, edited);
  expect(result).toMatchObject({ epSize: 8, precision: 'fp8', sku: 'all' });
  expect(result.selected.map((s) => s.system.sku)).toEqual(['h200-dgxc']);
});

it('pins inferred EP16 alongside an explicit switch to the default FP8', () => {
  const datasets = [
    buildDataset({
      shards: [
        makeRawShard({ precision: 'fp8' }),
        makeRawShard({ ep: 16, precision: 'bf16' }),
        makeRawShard({ ep: 16, precision: 'fp8' }),
      ],
    }),
  ];
  const url = new URLSearchParams('cx_workload=deepseek-v4-pro&cx_precision=bf16');
  expect(dashboardEpControls(datasets, url).epSize).toBe(16);
  const edited = changeEpControl(datasets, url, 'cx_precision', 'fp8');
  expect(edited.get('cx_precision')).toBe('fp8');
  expect(edited.get('cx_ep')).toBe('16');
  expect(dashboardEpControls(datasets, edited)).toMatchObject({
    workload: 'deepseek-v4-pro',
    epSize: 16,
    precision: 'fp8',
  });
});

it('keeps the resolved phase when a SKU click invalidates a backend in that phase', () => {
  const datasets = [
    buildDataset({
      shards: [
        makeRawShard({ backend: 'deepep-v2', phase: 'prefill' }),
        makeRawShard({ sku: 'b200-nscale', backend: 'uccl-ep', phase: 'prefill' }),
        makeRawShard({ sku: 'b200-nscale', backend: 'deepep-v2' }),
      ],
    }),
  ];
  const url = new URLSearchParams('cx_workload=deepseek-v4-pro&cx_sku=h200&cx_backend=deepep-v2');
  expect(dashboardEpControls(datasets, url).phase).toBe('prefill');
  const edited = changeEpControl(datasets, url, 'cx_sku', 'b200');
  const result = dashboardEpControls(datasets, edited);
  expect(result).toMatchObject({
    phase: 'prefill',
    sku: 'b200',
    backend: 'all',
  });
  const [series] = result.selected;
  const support = collectiveXKnownSupport(series.workload);
  expect(support?.normal.b200[series.backend as CollectiveXKnownLibrary].ep8.status).toBe('works');
});

it('offers pair period only where the selected series measure it', () => {
  const dataset = makeMixedWorkloadDataset();
  for (const point of dataset.series[0].points) point.components.pair_period = null;
  const url = new URLSearchParams('cx_workload=deepseek-v4-pro&cx_ep=16&cx_operation=pair_period');
  expect(dashboardEpControls([dataset], url).hasPairPeriod).toBe(true);
  const edited = changeEpControl([dataset], url, 'cx_ep', '8');
  expect(dashboardEpControls([dataset], edited).hasPairPeriod).toBe(false);
  expect(edited.has('cx_operation')).toBe(false);
});

it('never serializes an unrecorded model on a bare visit or filter edit', () => {
  const run = buildDataset();
  run.series[0].workload = null;
  run.coverage[0].workload = null;
  const url = new URLSearchParams();
  const pinned = pinEpControls([run], url, dashboardEpControls([run], url));
  expect(pinned.toString()).toBe('');
  const edited = changeEpControl([run], url, 'cx_sku', 'h200');
  expect(edited.toString()).toBe('cx_sku=h200');
  const stale = new URLSearchParams('cx_workload=unknown&cx_ep=8');
  expect(changeEpControl([run], stale, 'cx_ep', '8').toString()).toBe('cx_ep=8');
});

it('drops stale legacy filters before pinning a pending model', () => {
  const later = buildDataset({ shards: [makeRawShard({ ep: 8 })] });
  const pending = structuredClone(later);
  pending.series = [];
  pending.coverage[0] = { ...pending.coverage[0], outcome: 'pending', points: [] };
  const query = new URLSearchParams('cx_ep=999');
  const pinned = pinEpControls([pending], query, dashboardEpControls([pending], query));
  expect(pinned.get('cx_workload')).toBe('deepseek-v4-pro');
  expect(pinned.has('cx_ep')).toBe(false);
  expect(dashboardEpControls([later], pinned).selected).toHaveLength(1);
});

it('keeps compatible explicit choices through pending-only models and pending prefixes', () => {
  const run = buildDataset({ shards: [makeRawShard(), makeRawShard({ precision: 'fp8' })] });
  const pending = buildDataset({ shards: [makeRawShard({ workload: 'kimi-k3.1-pro', ep: 16 })] })
    .coverage[0];
  run.coverage.push({ ...pending, phase: 'prefill', outcome: 'pending', points: [] });
  const start = new URLSearchParams(
    'cx_workload=deepseek-v4-pro&cx_precision=bf16&cx_backend=deepep-v2',
  );
  const next = changeEpControl([run], start, 'cx_workload', 'kimi-k3.1-pro');
  expect(next.has('cx_ep')).toBe(false);
  const partial = new URLSearchParams('cx_workload=kimi-k3.1-pro&cx_sku=b200&cx_backend=deepep-v2');
  const cleared = changeEpControl([run], partial, 'cx_sku', 'all');
  expect(cleared.get('cx_backend')).toBe('deepep-v2');
  for (const key of ['cx_ep', 'cx_phase', 'cx_precision']) expect(cleared.has(key)).toBe(false);
  const later = buildDataset({
    shards: [makeRawShard({ workload: 'kimi-k3.1-pro', ep: 8, precision: 'fp8' })],
  });
  expect(dashboardEpControls([later], cleared).selected).toHaveLength(1);
  const switched = changeEpControl([run], cleared, 'cx_workload', 'deepseek-v4-pro');
  expect(dashboardEpControls([run], switched).precision).toBe('fp8');
  expect(dashboardEpControls([run], next)).toMatchObject({
    epSize: 16,
    phase: 'prefill',
    epSizes: [],
  });
  expect(next.get('cx_precision')).toBe('bf16');
  expect(next.get('cx_backend')).toBe('deepep-v2');
  expect(dashboardEpControls([run], next).selected).toHaveLength(0);
  const back = changeEpControl([run], next, 'cx_workload', 'deepseek-v4-pro');
  expect(dashboardEpControls([run], back).precision).toBe('bf16');
  const url = new URLSearchParams(
    'cx_workload=kimi-k3.1-pro&cx_ep=16&cx_sku=b200&cx_backend=deepep-v2&cx_precision=bf16',
  );
  expect(
    changeEpControl([makeMixedWorkloadDataset()], url, 'cx_sku', 'all').get('cx_backend'),
  ).toBe('deepep-v2');
});

it('preserves inferred EP degree when editing an unrecorded model locally', () => {
  const run = buildDataset({
    shards: [
      makeRawShard({ precision: 'fp8' }),
      makeRawShard({ ep: 16 }),
      makeRawShard({ ep: 16, precision: 'fp8' }),
    ],
  });
  for (const row of [...run.series, ...run.coverage]) row.workload = null;
  const url = new URLSearchParams('cx_workload=unknown&cx_precision=bf16');
  const next = changeEpControl([run], url, 'cx_precision', 'fp8');
  expect(next.has('cx_workload')).toBe(false);
  expect(next.get('cx_ep')).toBe('16');
  expect(dashboardEpControls([run], next).epSize).toBe(16);
});

it.each(['cx_phsae=', 'cx_phsae=decode'])('ignores unrecognized dashboard keys (%s)', (query) => {
  const result = dashboardEpControls([makeMixedWorkloadDataset()], new URLSearchParams(query));
  expect(result.invalidFilters).toEqual([]);
  expect(result.workload).toBe('kimi-k3.1-pro');
});

it.each(['cx_hidden', 'cx_range_hidden', 'cx_swap_hidden'])(
  'flags a blank or repeated %s',
  (key) => {
    for (const query of [`${key}=`, `${key}=%20`, `${key}=a&${key}=garbage`]) {
      expect(
        dashboardEpControls([buildDataset()], new URLSearchParams(query)).invalidFilters,
      ).toEqual([key]);
    }
  },
);

it.each(['cx_hidden', 'cx_range_hidden', 'cx_swap_hidden'])(
  'ignores malformed %s envelopes',
  (key) => {
    for (const raw of [
      'garbage',
      '{}',
      '["/colx","", [42]]',
      '["/colx","",["id"],"no"]',
      '["/other","",[]]',
    ]) {
      expect(
        dashboardEpControls([buildDataset()], new URLSearchParams({ [key]: raw })).invalidFilters,
      ).toEqual([]);
    }
  },
);

it('explains fallback for shared filters even when resolved strictly, excluding Kimi-only links', () => {
  const datasets = [buildDataset({ shards: [makeRawShard({ workload: 'kimi-k3.1-pro' })] })];
  for (const key of ['cx_phase=decode', 'cx_backend=deepep-v2']) {
    expect(
      dashboardEpControls(datasets, new URLSearchParams(key)).legacyWorkloadNotice?.zh,
    ).toContain('DeepSeek');
  }
  expect(
    dashboardEpControls(datasets, new URLSearchParams('cx_backend=deepep-v26'))
      .legacyWorkloadNotice,
  ).toBeNull();
});
