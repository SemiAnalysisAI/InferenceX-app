import {
  chartPoints,
  collectiveXSeriesForRun,
  seriesMatchesSelection,
} from '@/components/collectivex/data';
import { makeCollectiveXDataset } from '@/components/collectivex/test-fixture';
import { Model } from '@/lib/catalog/data-mappings';
import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi, mock } from 'bun:test';
import { GET as collective } from './collectivex/route';
import { GET as images } from './current-inferencex-image/route';

const mocks = {
  runs: vi.fn(),
  run: vi.fn(),
  images: vi.fn(),
  releases: vi.fn(),
};
mock.module('@/app/api/v1/collectivex/runs/route', () => ({ GET: mocks.runs }));
mock.module('@/app/api/v1/collectivex/runs/[runId]/route', () => ({ GET: mocks.run }));
mock.module('@/app/api/v1/latest-images/route', () => ({ GET: mocks.images }));
mock.module('@/app/api/v1/framework-releases/route', () => ({ GET: mocks.releases }));
mock.module('@/lib/cache/api-cache', () => ({
  cachedJson: (_request: Request, data: unknown) => Response.json(data),
  cachedQuery: (fn: unknown) => fn,
  collectiveXCacheTag: () => 'collectivex',
}));
const request = (view: string, query: string) =>
  new NextRequest(`http://localhost/api/v1/views/${view}?${query}`);
const dataset = makeCollectiveXDataset();
const image = {
  model: 'dsv41flash',
  hardware: 'b200',
  framework: 'sglang',
  precision: 'fp8',
  spec_method: 'none',
  disagg: false,
  isl: null,
  osl: null,
  benchmark_type: 'agentic_traces',
  image: 'example:v1.0.0',
  date: '2026-09-01',
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.runs.mockImplementation(() =>
    Response.json({ runs: [dataset.run], discovery_complete: true }),
  );
  mocks.run.mockImplementation(() => Response.json(dataset));
  mocks.images.mockImplementation(() =>
    Response.json([image, { ...image, disagg: true, hardware: 'h200' }]),
  );
  mocks.releases.mockImplementation(() =>
    Response.json({ sglang: { tag: 'v2.0.0', publishedAt: '2026-01-01T00:00:00Z', commits: {} } }),
  );
});

describe('public evidence projections', () => {
  it('projects a nonempty EP selection with the dashboard percentile and axis calculation', async () => {
    const response = await collective(
      request(
        'collectivex',
        'runs=160&epSize=8&phase=decode&modes=normal&precision=fp8&operation=roundtrip&percentile=p95&yAxis=tokens-per-second',
      ),
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    const series = collectiveXSeriesForRun(dataset.series, '160', 0).filter((item) =>
      seriesMatchesSelection(item, {
        workload: 'deepseek-v4-pro',
        epSize: 8,
        phase: 'decode',
        modes: ['normal'],
        precision: 'fp8',
      }),
    );
    expect(body.params.workload).toBe('deepseek-v4-pro');
    expect(body.ep.points.length).toBeGreaterThan(0);
    expect(body.ep.points).toEqual(chartPoints(series, 'roundtrip', 'p95', 'tokens-per-second'));
    const hidden = await collective(
      request('collectivex', 'runs=160&activeSeries=none&swapSeries=none'),
    );
    const hiddenBody = await hidden.json();
    expect(hiddenBody.ep.points).toEqual([]);
    expect(hiddenBody.swap.points).toEqual([]);
    expect(hiddenBody).not.toHaveProperty('kv');
    for (const query of ['runs=160&suite=kv', 'runs=160&kvX=frontier']) {
      const rejected = await collective(request('collectivex', query));
      expect(rejected.status).toBe(400);
    }
  });

  it('filters image deployment, hardware, framework and date assumptions', async () => {
    const response = await images(
      request(
        'current-inferencex-image',
        `model=${Model.DeepSeek_V4_1_Flash}&hardware=b200&precision=fp8&frameworks=sglang&spec=none&sequence=agentic-traces&asOf=2026-09-19`,
      ),
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.rows).toHaveLength(1);
    expect(body.rows[0]).toMatchObject({
      hardware: 'b200',
      ageDays: 18,
      sequence: 'agentic-traces',
      outdated: true,
      staleAgentx: true,
    });
    const byScenario = await images(
      request(
        'current-inferencex-image',
        `model=${Model.DeepSeek_V4_1_Flash}&hardware=b200&precision=fp8&frameworks=sglang&spec=none&scenario=agentic-traces&asOf=2026-09-19`,
      ),
    );
    const scenarioBody = await byScenario.json();
    expect(scenarioBody.rows).toEqual(body.rows);
    expect(scenarioBody.rows[0].scenario).toBe('agentic-traces');
    expect(scenarioBody.params).toMatchObject({
      scenario: 'agentic-traces',
      sequence: 'agentic-traces',
    });
    expect(scenarioBody.options.sequences).toEqual(scenarioBody.options.scenarios);
    const other = await images(
      request('current-inferencex-image', 'nodeType=disagg&hardware=h200&asOf=2026-09-19'),
    );
    const otherBody = await other.json();
    expect(otherBody.rows).toHaveLength(1);
    expect(otherBody.rows[0].disagg).toBe(true);
  });

  it('rejects malformed evidence selectors', async () => {
    for (const [view, handler, query] of [
      ['collectivex', collective, 'runs=9007199254740992'],
      ['collectivex', collective, 'runs=160&percentile=p10'],
      ['current-inferencex-image', images, 'asOf=2026-02-30'],
      ['current-inferencex-image', images, 'nodeType=private'],
    ] as const) {
      const response = await handler(request(view, query));
      expect(response.status).toBe(400);
    }
  });
});
