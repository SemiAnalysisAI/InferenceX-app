import { afterAll, expect, it } from 'bun:test';
import { NextRequest } from 'next/server';

import { stubEnv, unstubAllEnvs } from '@/test/helpers';
import { buildRunSummary } from '@semianalysisai/inferencex-db/collectivex/reader';
import type { CollectiveXDataset } from '@semianalysisai/inferencex-db/collectivex/types';

stubEnv('E2E_FIXTURES', '1');
afterAll(unstubAllEnvs);
const { FIXTURES_MODE } = await import('@semianalysisai/inferencex-db/connection');
const { GET: latest } = await import('@/app/api/v1/collectivex/latest/route');
const { GET: runs } = await import('@/app/api/v1/collectivex/runs/route');
const { GET: run } = await import('@/app/api/v1/collectivex/runs/[runId]/route');
const { GET: view } = await import('./route');
const request = (path: string) => new NextRequest(`http://localhost/api/v1/${path}`);

it('serves both committed workloads through the fixture handlers and default projection', async () => {
  expect(FIXTURES_MODE).toBe(true);
  const response = await latest(request('collectivex/latest?version=1'));
  expect(response.status).toBe(200);
  const newest = await response.json();
  const runList = await runs(request('collectivex/runs?version=1'));
  const list = await runList.json();
  for (const runId of ['160', '159']) {
    const raw = await run(request(`collectivex/runs/${runId}?version=1`), {
      params: Promise.resolve({ runId }),
    });
    expect(raw.status).toBe(200);
    const dataset: CollectiveXDataset = await raw.json();
    if (runId === '160') expect(dataset).toEqual(newest);
    expect(dataset.run.run_id).toBe(runId);
    const { source_repository: _optionalRepository, ...summary } = buildRunSummary(dataset);
    expect(list.runs).toContainEqual(summary);
    for (const item of [...dataset.series, ...dataset.coverage]) {
      expect(item).toMatchObject({
        workload: expect.any(String),
        routing: expect.any(String),
        hidden: expect.any(Number),
        topk: expect.any(Number),
        experts: expect.any(Number),
      });
    }
    const projected = await view(
      request(runId === '160' ? 'views/collectivex' : 'views/collectivex?runs=159'),
    );
    expect(projected.status).toBe(200);
    const body = await projected.json();
    expect(body.options.workloads).toEqual(['kimi-k3.1-pro', 'deepseek-v4-pro']);
    expect(body.params).toMatchObject({
      runs: [runId],
      workload: 'kimi-k3.1-pro',
      operation: 'pair_period',
    });
    expect(body.ep.ranges[0].points[0].mid).toBe(350.75);
    const deepseek = await view(
      request(`views/collectivex?runs=${runId}&workload=deepseek-v4-pro`),
    );
    const other = await deepseek.json();
    expect(other.ep.ranges[0].points[0].mid).toBe(802);
  }
});
