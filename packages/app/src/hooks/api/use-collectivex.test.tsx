// @test-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { expect, it, vi } from 'bun:test';

import { historical } from '@semianalysisai/inferencex-db/collectivex/legacy-changelog-fixture';
import CollectiveXDisplay from '@/components/collectivex/CollectiveXDisplay';
import { buildDataset, makeRawShard } from '@/components/collectivex/test-fixture';
import { collectiveXChangelogForWorkload } from '@/components/collectivex/data';
import { dashboardEpControls, pinEpControls } from '@/components/collectivex/selection';
import previous from '@/lib/api/collectivex-pre-selector.json';
import { $, get, click, contains, eventually, fakeLayout, render } from '@/test/dom';
import { stubGlobal } from '@/test/helpers';

import { useCollectiveXChangelog, useCollectiveXRunDatasets } from './use-collectivex';

// Captured buildDatasetFromNeutral output from origin/main (30bbf0a4f)
// for this same fully identified shard, matrix and makeRunMeta().
const current = buildDataset({
  shards: [makeRawShard({ ladder: '1', workload: 'kimi-k3.1-pro' })],
});
const oldHistory = { version: 1, entries: [historical] };
const history = {
  version: 1,
  entries: [
    { ...historical, changes: [{ ...historical.changes[0], workload: 'deepseek-v4-pro' }] },
  ],
};

it('refreshes the version-wide changelog even when the latest run stays the same', async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  const dataset = buildDataset();
  const changelog = '/api/v1/collectivex/changelog?version=1&v=2';
  const responses = new Map<string, unknown>([
    ['/api/v1/collectivex/runs?version=1', { runs: [dataset.run] }],
    ['/api/v1/collectivex/runs/160?version=1&v=2', dataset],
    [changelog, history],
  ]);
  stubGlobal('fetch', (url: string) => Promise.resolve(Response.json(responses.get(url))));
  fakeLayout(1280);
  const mounted = render(
    <QueryClientProvider client={client}>
      <CollectiveXDisplay />
    </QueryClientProvider>,
  );
  const card = '[data-testid="collectivex-changelog"]';
  await eventually(() => contains(card, historical.description));
  responses.set(changelog, {
    version: 1,
    entries: [{ ...history.entries[0], description: 'Updated' }],
  });
  click(contains('button', 'Refresh'));
  await eventually(() => contains(card, 'Updated'));
  mounted.unmount();
  client.clear();
});

it('ignores pre-selector queries and HTTP responses on migration and reopens the resolved share', async () => {
  expect(previous.series[0].series_id).toBe(current.series[0].series_id);
  expect(previous.series[0]).not.toHaveProperty('workload');
  expect(previous.coverage[0]).not.toHaveProperty('workload');
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  client.setQueryData(['collectivex-run', 1, '160'], previous);
  client.setQueryData(['collectivex-changelog', 1], oldHistory);
  const responses = new Map<string, unknown>([
    ['/api/v1/collectivex/runs/160?version=1', previous],
    ['/api/v1/collectivex/changelog?version=1', oldHistory],
    ['/api/v1/collectivex/runs/160?version=1&v=2', current],
    ['/api/v1/collectivex/changelog?version=1&v=2', history],
  ]);
  const fetch = vi.fn((url: string) => Promise.resolve(Response.json(responses.get(url))));
  stubGlobal('fetch', fetch);
  const shares = new Set<string>();
  const leaks = new Set<string>();
  function Probe() {
    const run = useCollectiveXRunDatasets(1, ['160'])[0].data;
    const changelog = useCollectiveXChangelog(1).data;
    if (run) {
      const url = new URLSearchParams();
      shares.add(pinEpControls([run], url, dashboardEpControls([run], url)).toString());
    }
    if (changelog) {
      for (const entry of collectiveXChangelogForWorkload(changelog.entries, 'kimi-k3.1-pro'))
        leaks.add(entry.run_id);
    }
    return null;
  }
  const mounted = render(
    <QueryClientProvider client={client}>
      <Probe />
    </QueryClientProvider>,
  );
  expect(leaks.size).toBe(0);
  await eventually(() => expect([...shares]).toEqual(['cx_workload=kimi-k3.1-pro']));
  await eventually(() =>
    expect(client.getQueryData(['collectivex-changelog', 2, 1])).toEqual(history),
  );
  expect(leaks.size).toBe(0);
  expect(client.getQueryData(['collectivex-run', 2, 1, '160'])).toEqual(current);
  expect(fetch).toHaveBeenCalledTimes(2);
  const reopened = dashboardEpControls([current], new URLSearchParams([...shares][0]));
  expect(reopened.selected.map((s) => s.series_id)).toEqual([
    `160:${previous.series[0].series_id}`,
  ]);
  mounted.unmount();
  client.clear();
});

const source = () => get('[data-testid=collectivex-source-link]').getAttribute('href');
const count = () => contains('dl dt', 'Measured cases').nextElementSibling!.textContent;
const refresh = () => click(contains('button', 'Refresh'));

it('keeps the last complete run during a replacement, skips the old request and recovers from background errors', async () => {
  window.history.replaceState(null, '', '/colx');
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  const original = buildDataset();
  const replacement = buildDataset({
    meta: { run_id: '161', source_sha: 'b'.repeat(40) },
    shards: [makeRawShard(), makeRawShard({ backend: 'nccl-ep' })],
  });
  const list = '/api/v1/collectivex/runs?version=1';
  const first = '/api/v1/collectivex/runs/160?version=1&v=2';
  const next = '/api/v1/collectivex/runs/161?version=1&v=2';
  const pending = Promise.withResolvers<Response>();
  const responses = new Map<string, unknown>([
    [list, { runs: [original.run] }],
    [first, original],
    ['/api/v1/collectivex/changelog?version=1&v=2', history],
  ]);
  const requests = vi.fn((url: string) => {
    if (url === next && !responses.has(next)) return pending.promise;
    const data = responses.get(url);
    return Promise.resolve(data ? Response.json(data) : new Response(null, { status: 503 }));
  });
  stubGlobal('fetch', requests);
  fakeLayout(1280);
  const mounted = render(
    <QueryClientProvider client={client}>
      <CollectiveXDisplay />
    </QueryClientProvider>,
  );
  await eventually(() => expect(source()).toContain(original.run.source_sha));
  const svg = get('svg[data-testid=d3-chart-svg]');
  const control = get('[data-testid=collectivex-model-select]');
  const before = count();
  responses.set(list, { runs: [replacement.run, original.run] });
  refresh();
  await eventually(() => expect(requests.mock.calls.some(([url]) => url === next)).toBe(true));
  expect(requests.mock.calls.filter(([url]) => url === first)).toHaveLength(1);
  expect(source()).toContain(original.run.source_sha);
  expect(count()).toBe(before);
  expect($('[data-testid=collectivex-selected-runs-loading]')).toBeNull();
  expect(get('[data-testid=collectivex-model-select]')).toBe(control);
  pending.resolve(new Response(null, { status: 503 }));
  await eventually(() => contains('[role=status]', 'Refresh failed'));
  expect(source()).toContain(original.run.source_sha);
  responses.set(next, replacement);
  refresh();
  await eventually(() => expect(source()).toContain(replacement.run.source_sha));
  expect(get('svg[data-testid=d3-chart-svg]')).toBe(svg);
  expect(count()).not.toBe(before);
  responses.delete(list);
  refresh();
  await eventually(() => contains('[role=status]', 'Refresh failed'));
  expect(source()).toContain(replacement.run.source_sha);
  expect(get('svg[data-testid=d3-chart-svg]')).toBe(svg);
  mounted.unmount();
  client.clear();
});

it('removes retracted results on 404 and rediscovers the latest available run once', async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  const dataset = buildDataset();
  let removed = false;
  let lists = 0;
  stubGlobal('fetch', (url: string) => {
    if (url.includes('/runs?')) {
      lists++;
      return Promise.resolve(Response.json({ runs: lists > 2 ? [] : [dataset.run] }));
    }
    if (url.includes('/changelog')) return Promise.resolve(Response.json(history));
    return Promise.resolve(removed ? new Response(null, { status: 404 }) : Response.json(dataset));
  });
  fakeLayout(1280);
  const mounted = render(
    <QueryClientProvider client={client}>
      <CollectiveXDisplay />
    </QueryClientProvider>,
  );
  await eventually(() => expect(source()).toContain(dataset.run.source_sha));
  removed = true;
  refresh();
  await eventually(() => expect($('[data-testid=collectivex-source-link]')).toBeNull());
  await eventually(() => get('[data-testid=collectivex-no-runs-selected]'));
  expect(lists).toBe(3);
  mounted.unmount();
  client.clear();
});

it.each(['stale list', 'updated list'])(
  'never restores retracted results after a failed retry (%s)',
  async (scenario) => {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: Infinity } },
    });
    const initial = buildDataset({ meta: { run_id: '161' } });
    const older = buildDataset();
    let refreshed = false;
    const retry = Promise.withResolvers<Response>();
    let failures = 0;
    stubGlobal('fetch', (url: string) => {
      if (url.includes('/runs?'))
        return Promise.resolve(
          Response.json({
            runs: refreshed && scenario === 'updated list' ? [older.run] : [initial.run],
          }),
        );
      if (url.includes('/changelog')) return Promise.resolve(Response.json(history));
      if (!refreshed) return Promise.resolve(Response.json(initial));
      failures++;
      if (failures === 2) return retry.promise;
      return Promise.resolve(new Response(null, { status: url.includes('/161?') ? 404 : 503 }));
    });
    fakeLayout(1280);
    const mounted = render(
      <QueryClientProvider client={client}>
        <CollectiveXDisplay />
      </QueryClientProvider>,
    );
    await eventually(() => expect(source()).toContain(initial.run.source_sha));
    refreshed = true;
    refresh();
    // A 404 triggers an additional list refresh. Wait for Retry to be usable
    // and observe its pending state before checking the second failure.
    const retryButton = '[data-testid=collectivex-selected-runs-error] button';
    const button = await eventually(() => contains(`${retryButton}:enabled`, 'Retry'));
    expect($('[data-testid=collectivex-source-link]')).toBeNull();
    click(button);
    await eventually(() => expect(failures).toBe(2));
    // With no cached response for the replacement run, the error panel
    // switches back to loading. A cached 404 keeps the panel and disables Retry.
    await eventually(() => expect($(`${retryButton}:enabled`)).toBeNull());
    expect($('[data-testid=collectivex-source-link]')).toBeNull();
    retry.resolve(new Response(null, { status: 503 }));
    await eventually(() => get(`${retryButton}:enabled`));
    expect($('[data-testid=collectivex-source-link]')).toBeNull();
    expect($('[data-testid=collectivex-main-chart]')).toBeNull();
    mounted.unmount();
    client.clear();
  },
);

it('keeps Refresh busy until history resolves and warns when cached history is stale', async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  const dataset = buildDataset();
  const pending = Promise.withResolvers<Response>();
  let histories = 0;
  stubGlobal('fetch', (url: string) => {
    if (url.includes('/runs?')) return Promise.resolve(Response.json({ runs: [dataset.run] }));
    if (url.includes('/changelog'))
      return ++histories === 1 ? Promise.resolve(Response.json(history)) : pending.promise;
    return Promise.resolve(Response.json(dataset));
  });
  fakeLayout(1280);
  const mounted = render(
    <QueryClientProvider client={client}>
      <CollectiveXDisplay />
    </QueryClientProvider>,
  );
  const card = '[data-testid=collectivex-changelog]';
  await eventually(() => contains(card, historical.description));
  refresh();
  await eventually(() => expect(histories).toBe(2));
  await eventually(() => expect(client.isFetching()).toBe(1));
  await new Promise<void>((resolve) => {
    requestAnimationFrame(() => resolve());
  });
  expect(contains('button', 'Refresh').hasAttribute('disabled')).toBe(true);
  pending.resolve(new Response(null, { status: 503 }));
  await eventually(() => contains(card, 'last loaded changes'));
  expect(contains(card, historical.description)).toBeDefined();
  expect(contains('button', 'Refresh').hasAttribute('disabled')).toBe(false);
  mounted.unmount();
  client.clear();
});
