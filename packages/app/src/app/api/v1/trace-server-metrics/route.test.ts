import { beforeEach, describe, expect, it, mock, vi } from 'bun:test';
import { NextRequest } from 'next/server';

const { readMetrics, readSource } = { readMetrics: vi.fn(), readSource: vi.fn() };
let model: string | null = 'dsr1';

mock.module('@semianalysisai/inferencex-db/connection', () => ({ getDb: () => 'mock-sql' }));
mock.module('@semianalysisai/inferencex-db/queries/benchmark-model', () => ({
  getBenchmarkModel: () => Promise.resolve(model),
}));
mock.module('@semianalysisai/inferencex-db/queries/trace-server-metrics', () => ({
  getTraceServerMetrics: readMetrics,
  getTraceServerMetricSource: readSource,
  TRACE_SERVER_METRICS_VERSION: 1,
}));
mock.module('@/lib/cache/api-cache', () => ({
  cachedQuery: (fn: unknown) => fn,
  cachedJson: (_request: Request, data: unknown) => Response.json(data),
}));
const { GET: metricsGET } = await import('./route');
const { GET: sourceGET } = await import('../trace-server-metric-source/route');

const line = [{ t: 0, value: 98_765 }];
const stored = (key: string) => ({
  scope: 'service',
  meta: {
    id: 7,
    hardware: 'gb300',
    framework: 'dynamo-vllm',
    model: key,
    precision: 'fp4',
    spec_method: 'mtp',
    disagg: true,
    is_multinode: true,
    prefill_tp: 4,
    prefill_num_workers: 3,
    decode_ep: 16,
    decode_num_workers: 2,
    num_prefill_gpu: 12,
    num_decode_gpu: 32,
    recipe_fingerprint: 'fingerprint-1',
    conc: 128,
    offload_mode: 'on',
    kv_offloading: 'dram',
    kv_offload_backend: 'lmcache',
    kv_offload_backend_version: '1.2.3',
    kv_p2p_transfer: 'nixl',
    router_name: 'dynamo-router',
    router_version: '0.9.0',
    isl: null,
    osl: null,
    benchmark_type: 'agentic_traces',
    date: '2026-12-20',
    run_url: null,
    server_gpu_cache_hit_rate: 0.98765,
    server_counter_status: 'verified',
    server_cache_available: true,
    server_response_requests: 40,
    layout_field_added_later: 'secret',
  },
  startNs: 1_790_000_000_000_000_000,
  endNs: 1_790_000_300_000_000_000,
  durationS: 300,
  timeslicesCount: 300,
  kvCacheUsage: line,
  prefixCacheHitRate: line,
  queueDepth: [{ t: 0, running: 98_765, waiting: 0, total: 98_765 }],
  promptTokensBySource: { local_cache_hit: line },
  prefillTps: line,
  decodeTps: line,
  prefixCacheHitsTps: line,
  hostKvCacheUsage: line,
  kvCacheUsageByEngine: [{ engineLabel: 'worker-0', points: line }],
  kvCachePoolTokens: 98_765,
  metricSources: [
    { source: { id: 'role:prefill', role: 'prefill', endpointUrl: 'http://10.1.2.3' } },
  ],
});

const getMetrics = () =>
  metricsGET(new NextRequest('http://localhost/api/v1/trace-server-metrics?id=7'));
const getSource = () =>
  sourceGET(
    new NextRequest('http://localhost/api/v1/trace-server-metric-source?id=7&source=role:prefill'),
  );

beforeEach(() => {
  vi.resetAllMocks();
  model = 'dsr1';
});

describe('server metrics of a preview model', () => {
  it.each(['dsr1', 'minimaxm3'])('returns the stored payload of %s byte for byte', async (key) => {
    readMetrics.mockResolvedValue(stored(key));
    const response = await getMetrics();
    expect(await response.text()).toBe(JSON.stringify(stored(key)));
  });

  it('keeps identity, time bounds and response usage, and nothing else', async () => {
    readMetrics.mockResolvedValue(stored('minimaxm4'));
    const response = await getMetrics();
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toEqual({
      scope: null,
      meta: {
        id: 7,
        hardware: 'gb300',
        framework: 'dynamo-vllm',
        model: 'minimaxm4',
        precision: 'fp4',
        spec_method: 'mtp',
        conc: 128,
        isl: null,
        osl: null,
        benchmark_type: 'agentic_traces',
        date: '2026-12-20',
        run_url: null,
        server_counter_status: 'verified',
        server_response_requests: 40,
      },
      startNs: 1_790_000_000_000_000_000,
      endNs: 1_790_000_300_000_000_000,
      durationS: 300,
      timeslicesCount: 300,
      kvCacheUsage: [],
      prefixCacheHitRate: [],
      queueDepth: [],
      promptTokensBySource: {},
      prefillTps: [],
      decodeTps: [],
      prefixCacheHitsTps: [],
      hostKvCacheUsage: [],
      kvCacheUsageByEngine: [],
      kvCachePoolTokens: null,
      metricSources: [],
    });
  });

  it('still returns 404 for a point without a trace', async () => {
    readMetrics.mockResolvedValue(null);
    const response = await getMetrics();
    expect(response.status).toBe(404);
  });

  it('returns 404 for its worker and role sources without reading them', async () => {
    const series = { source: { id: 'role:prefill' }, prefillTps: line };
    readSource.mockResolvedValue(series);
    const visible = await getSource();
    expect(await visible.text()).toBe(JSON.stringify(series));
    readSource.mockClear();
    model = 'minimaxm4';
    const response = await getSource();
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'Not found' });
    expect(readSource).not.toHaveBeenCalled();
  });
});
