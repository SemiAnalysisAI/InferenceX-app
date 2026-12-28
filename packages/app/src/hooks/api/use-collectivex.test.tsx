// @test-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, expect, it, vi } from 'bun:test';

import { compactDataset } from '@semianalysisai/inferencex-db/collectivex/compact';
import { historical } from '@semianalysisai/inferencex-db/collectivex/legacy-changelog-fixture';
import CollectiveXDisplay from '@/components/collectivex/CollectiveXDisplay';
import { buildDataset, makeRawShard } from '@/components/collectivex/test-fixture';
import { collectiveXChangelogForWorkload } from '@/components/collectivex/data';
import type { CollectiveXDataset } from '@/components/collectivex/types';
import { $, get, click, contains, eventually, fakeLayout, render } from '@/test/dom';
import { stubGlobal } from '@/test/helpers';

import { useCollectiveXChangelog } from './use-collectivex';

const LATEST = '/api/v1/collectivex/latest?version=1&v=2&format=compact';
const CHANGELOG = '/api/v1/collectivex/changelog?version=1&v=2';
const oldHistory = { version: 1, entries: [historical] };
const history = {
  version: 1,
  entries: [
    { ...historical, changes: [{ ...historical.changes[0], workload: 'deepseek-v4-pro' }] },
  ],
};

const client = new QueryClient({
  defaultOptions: { queries: { staleTime: Infinity, retry: false } },
});
let mounted: ReturnType<typeof render> | undefined;
afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
  client.clear();
});

const run = (dataset: CollectiveXDataset) => () => Response.json(compactDataset(dataset));
const status = (code: number) => () => new Response(null, { status: code });

/** Serves `latest` and the changelog; a test swaps `latest` to change what a refresh gets. */
function serve(latest: () => Response | Promise<Response>) {
  const server = { latest, changelog: (): Response | Promise<Response> => Response.json(history) };
  const requests = vi.fn((url: string) => {
    if (url === LATEST) return Promise.resolve(server.latest());
    if (url === CHANGELOG) return Promise.resolve(server.changelog());
    throw new Error(`Unexpected request: ${url}`);
  });
  stubGlobal('fetch', requests);
  return Object.assign(server, { requests });
}

function open() {
  window.history.replaceState(null, '', '/colx');
  fakeLayout(1280);
  mounted = render(
    <QueryClientProvider client={client}>
      <CollectiveXDisplay />
    </QueryClientProvider>,
  );
}

const source = () => get('[data-testid=collectivex-source-link]').getAttribute('href');
const count = () => contains('dl dt', 'Measured cases').nextElementSibling!.textContent;
const refresh = () => click(contains('button', 'Refresh'));
const card = '[data-testid=collectivex-changelog]';

it('shows the latest run after one request for it', async () => {
  const dataset = buildDataset();
  const { requests } = serve(run(dataset));
  open();
  await eventually(() => expect(source()).toContain(dataset.run.source_sha));
  await eventually(() => contains(card, historical.description));
  expect(requests.mock.calls.map(([url]) => url)).toEqual([LATEST, CHANGELOG]);
});

it('refreshes the version-wide changelog even when the latest run stays the same', async () => {
  const server = serve(run(buildDataset()));
  open();
  await eventually(() => contains(card, historical.description));
  server.changelog = () =>
    Response.json({ version: 1, entries: [{ ...history.entries[0], description: 'Updated' }] });
  refresh();
  await eventually(() => contains(card, 'Updated'));
});

it('never exposes a changelog of the pre-selector reader', async () => {
  client.setQueryData(['collectivex-changelog', 1], oldHistory);
  const server = serve(run(buildDataset()));
  let answers = 0;
  server.changelog = () => Response.json(++answers === 1 ? oldHistory : history);
  const leaks = new Set<string>();
  function Probe() {
    const changelog = useCollectiveXChangelog(1).data;
    if (changelog) {
      for (const entry of collectiveXChangelogForWorkload(changelog.entries, 'kimi-k3.1-pro'))
        leaks.add(entry.run_id);
    }
    return null;
  }
  mounted = render(
    <QueryClientProvider client={client}>
      <Probe />
    </QueryClientProvider>,
  );
  await eventually(() =>
    expect(client.getQueryData(['collectivex-changelog', 2, 1])).toEqual(history),
  );
  expect(leaks.size).toBe(0);
});

it('keeps the last complete run while its replacement loads or fails', async () => {
  const original = buildDataset();
  const replacement = buildDataset({
    meta: { run_id: '161', source_sha: 'b'.repeat(40) },
    shards: [makeRawShard(), makeRawShard({ backend: 'nccl-ep' })],
  });
  const server = serve(run(original));
  open();
  await eventually(() => expect(source()).toContain(original.run.source_sha));
  const svg = get('svg[data-testid=d3-chart-svg]');
  const control = get('[data-testid=collectivex-model-select]');
  const before = count();
  const pending = Promise.withResolvers<Response>();
  server.latest = () => pending.promise;
  refresh();
  await eventually(() => expect(contains('button', 'Refresh').hasAttribute('disabled')).toBe(true));
  expect(source()).toContain(original.run.source_sha);
  expect(count()).toBe(before);
  expect($('[data-testid=collectivex-loading]')).toBeNull();
  expect(get('[data-testid=collectivex-model-select]')).toBe(control);
  pending.resolve(status(503)());
  await eventually(() => contains('[role=status]', 'Refresh failed'));
  expect(source()).toContain(original.run.source_sha);
  server.latest = run(replacement);
  refresh();
  await eventually(() => expect(source()).toContain(replacement.run.source_sha));
  expect(get('svg[data-testid=d3-chart-svg]')).toBe(svg);
  expect(count()).not.toBe(before);
  expect($('[role=status]')?.textContent).not.toContain('Refresh failed');
});

it('never restores a retracted last run after a failed retry', async () => {
  const dataset = buildDataset();
  const server = serve(run(dataset));
  open();
  await eventually(() => expect(source()).toContain(dataset.run.source_sha));
  server.latest = status(404);
  refresh();
  await eventually(() => get('[data-testid=collectivex-no-runs-selected]'));
  expect($('[data-testid=collectivex-source-link]')).toBeNull();
  server.latest = status(503);
  refresh();
  const retry = await eventually(() =>
    contains('[data-testid=collectivex-error] button:enabled', 'Retry'),
  );
  expect($('[data-testid=collectivex-source-link]')).toBeNull();
  expect($('[data-testid=collectivex-main-chart]')).toBeNull();
  server.latest = run(dataset);
  click(retry);
  await eventually(() => expect(source()).toContain(dataset.run.source_sha));
});

it('keeps Refresh busy until history resolves and warns when cached history is stale', async () => {
  const server = serve(run(buildDataset()));
  open();
  await eventually(() => contains(card, historical.description));
  const pending = Promise.withResolvers<Response>();
  let histories = 0;
  server.changelog = () => {
    histories++;
    return pending.promise;
  };
  refresh();
  await eventually(() => expect(histories).toBe(1));
  await eventually(() => expect(client.isFetching()).toBe(1));
  await new Promise<void>((resolve) => {
    requestAnimationFrame(() => resolve());
  });
  expect(contains('button', 'Refresh').hasAttribute('disabled')).toBe(true);
  pending.resolve(status(503)());
  await eventually(() => contains(card, 'last loaded changes'));
  expect(contains(card, historical.description)).toBeDefined();
  expect(contains('button', 'Refresh').hasAttribute('disabled')).toBe(false);
});
