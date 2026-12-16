// @test-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { expect, it, vi } from 'bun:test';

import { historical } from '@semianalysisai/inferencex-db/collectivex/legacy-changelog-fixture';
import CollectiveXDisplay from '@/components/collectivex/CollectiveXDisplay';
import { buildDataset, makeRawShard } from '@/components/collectivex/test-fixture';
import { collectiveXChangelogForWorkload } from '@/components/collectivex/data';
import { dashboardEpControls, pinEpControls } from '@/components/collectivex/selection';
import previous from '@/lib/api/collectivex-pre-selector.json';
import { click, contains, eventually, fakeLayout, render } from '@/test/dom';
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
