import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi, mock } from 'bun:test';

const mockAvailability = vi.fn();
const mockCachedJson = vi.fn(
  (_request: Request, data: unknown, _options?: { cacheControl?: string }) => Response.json(data),
);
mock.module('@/lib/cache/api-cache', () => ({
  cachedQuery: (fn: unknown) => fn,
  cachedJson: mockCachedJson,
}));
mock.module('@/lib/compare/compare-availability', () => ({
  getCachedAvailability: mockAvailability,
}));

import { LIFECYCLE_DEFAULTS } from '@/components/calculator/lifecycle';
import { VENDOR_ORDER } from '@/components/inference/utils/quickFilters';
import type { AvailabilityRow } from '@/lib/api/api';
import { indexAvailability } from '@/lib/benchmarks/availability-index';
import { compactAvailability } from '@/lib/benchmarks/compact-availability';
import { summarizeModelHistory } from '@/lib/benchmarks/model-history-summary';
import { GET } from './route';

function request(path: string): NextRequest {
  return new NextRequest(new URL(path, 'http://localhost'));
}

beforeEach(() => {
  vi.clearAllMocks();
  mockAvailability.mockResolvedValue([]);
});

const availabilityRow = (model: string, hardware: string, date: string): AvailabilityRow => ({
  model,
  hardware,
  date,
  isl: 1024,
  osl: 1024,
  precision: 'fp4',
  framework: 'sglang',
  spec_method: 'none',
  disagg: false,
  benchmark_type: 'single_turn',
});

describe('GET /api/v1/views/options', () => {
  it('exposes A100 ownership and leaves its unpublished rental rate null', async () => {
    const res = await GET(request('/api/v1/views/options'));
    const body = await res.json();
    expect(body.hardware.find((hw: { key: string }) => hw.key === 'a100')).toMatchObject({
      label: 'A100',
      vendor: 'NVIDIA',
      arch: 'Ampere',
      tdpW: 400,
      costPerHour: { h: 0.78, r: null },
    });
  });

  it('returns a null tdpW for a chip whose TDP is unverified', async () => {
    const res = await GET(request('/api/v1/views/options'));
    const body = await res.json();
    expect(body.hardware.find((hw: { key: string }) => hw.key === 'trn3')).toMatchObject({
      vendor: 'AWS',
      tdpW: null,
      costPerHour: { h: 1.05, r: 1.05 },
    });
  });

  it('summarizes the benchmark history of each model as the Historical menu does', async () => {
    const rows = [
      availabilityRow('dsv4', 'b300', '2026-06-01'),
      availabilityRow('dsv4', 'mi355x', '2026-06-10'),
      availabilityRow('dsv4', 'b300', '2026-06-10'),
    ];
    mockAvailability.mockResolvedValue(rows);
    const res = await GET(request('/api/v1/views/options'));
    const body = await res.json();
    const names = body.models.map((model: { name: string }) => model.name);
    const expected = summarizeModelHistory(indexAvailability(compactAvailability(rows)), names);
    for (const model of body.models) expect(model.history).toEqual(expected.get(model.name));
    expect(
      body.models.find((model: { name: string }) => model.name === 'DeepSeek-V4-Pro').history,
    ).toEqual({
      snapshotDays: 2,
      spanDays: 10,
      firstDate: '2026-06-01',
      lastDate: '2026-06-10',
      vendors: ['NVIDIA', 'AMD'],
    });
    expect(mockCachedJson.mock.calls[0][2]).toBeUndefined();
  });

  it('keeps serving the options, uncached and with null history, when the read fails', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    mockAvailability.mockRejectedValue(new Error('database down'));
    const res = await GET(request('/api/v1/views/options'));
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.models.length).toBeGreaterThan(0);
    for (const model of body.models) expect(model.history).toBeNull();
    expect(mockCachedJson.mock.calls[0][2]).toEqual({ cacheControl: 'no-store' });
    warn.mockRestore();
  });

  it('returns every option domain with the envelope', async () => {
    const res = await GET(request('/api/v1/views/options'));
    expect(res.status).toBe(200);
    const body = await res.json();

    expect(body.view).toBe('options');
    expect(body.apiVersion).toBe('v1');
    expect(body.params).toEqual({ format: 'json' });

    for (const domain of [
      'models',
      'sequences',
      'precisions',
      'hardware',
      'frameworks',
      'specMethods',
      'percentiles',
      'xAxisModes',
      'scaleModes',
      'metrics',
      'quickFilters',
      'reliabilityRanges',
      'overview',
      'calculator',
      'fleet',
      'defaults',
    ]) {
      expect(body[domain], domain).toBeDefined();
    }
  });

  it('describes models with db keys, category and release date', async () => {
    const bodyRes = await GET(request('/api/v1/views/options'));
    const body = await bodyRes.json();
    const dsv4 = body.models.find((m: { name: string }) => m.name === 'DeepSeek-V4-Pro');
    expect(dsv4).toBeDefined();
    const interchangeable = (name: string) =>
      body.models.find((m: { name: string }) => m.name === name).interchangeableReleases;
    expect(interchangeable('GLM-5.2')).toBe(true);
    expect(interchangeable('Kimi-K2.5')).toBe(false);
    expect(dsv4.dbKeys).toContain('dsv4');
    expect(dsv4.category).toBe('deprecated');
    expect(body.models.find((m: { name: string }) => m.name === 'Kimi-K3')).toMatchObject({
      dbKeys: ['kimik3'],
      category: 'deprecated',
      compareSlug: 'kimi-k3',
    });
    expect(body.models.find((m: { name: string }) => m.name === 'GLM-5.3-Flash')).toMatchObject({
      dbKeys: ['glm5.3flash'],
      releaseDate: null,
    });
    expect(body.models.every((m: { dbKeys: string[] }) => m.dbKeys.length > 0)).toBe(true);
    expect(body.models.find((m: { name: string }) => m.name === 'MiniMax-M3')).toMatchObject({
      dbKeys: ['minimaxm3'],
      category: 'deprecated',
    });
    expect(
      body.models.find((m: { name: string }) => m.name === 'MiniMax-M3.1-Flash'),
    ).toMatchObject({
      category: 'default',
    });
  });

  it('describes scenarios with isl/osl and deprecation flags', async () => {
    const bodyRes = await GET(request('/api/v1/views/options'));
    const body = await bodyRes.json();
    const eightOne = body.scenarios.find((s: { key: string }) => s.key === '8k/1k');
    expect(eightOne).toMatchObject({ isl: 8192, osl: 1024, deprecated: false });
    const agentic = body.scenarios.find((s: { key: string }) => s.key === 'agentic-traces');
    expect(agentic).toBeDefined();
    expect(agentic.isl).toBeNull();
  });

  it('keeps the older sequence names beside the scenario ones', async () => {
    const response = await GET(request('/api/v1/views/options'));
    const body = await response.json();
    expect(body.sequences).toEqual(body.scenarios);
    expect(body.defaults.sequence).toBe(body.defaults.scenario);
    for (const model of body.models) {
      expect(model.deprecatedSequences, model.name).toEqual(model.deprecatedScenarios);
    }
  });

  it('keeps 8K/1K active for both GLM-5.3-Flash and GLM-5.2', async () => {
    const res = await GET(request('/api/v1/views/options'));
    const body = await res.json();
    const flash = body.models.find((model: { name: string }) => model.name === 'GLM-5.3-Flash');
    const nonFlash = body.models.find((model: { name: string }) => model.name === 'GLM-5.2');
    expect(flash.deprecatedSequences).not.toContain('8k/1k');
    expect(flash.deprecatedSequences).not.toContain('agentic-traces');
    expect(flash.deprecatedSequences).toContain('1k/1k');
    expect(nonFlash.deprecatedSequences).not.toContain('8k/1k');
  });

  it('lists the drafter graphs of a model plotted once per drafter, default first', async () => {
    const res = await GET(request('/api/v1/views/options'));
    const body = await res.json();
    const engines = (name: string) =>
      body.models
        .find((model: { name: string }) => model.name === name)
        .engines.map((engine: { id: string }) => engine.id);
    expect(engines('Kimi-K3.1-Pro')).toEqual(['sglang', 'vllm', 'csplash']);
    expect(engines('DeepSeek-V4-Pro')).toEqual([]);
    const csplash = body.models
      .find((model: { name: string }) => model.name === 'Kimi-K3.1-Pro')
      .engines.at(-1);
    expect(csplash).toEqual({
      id: 'csplash',
      label: expect.stringContaining('CSplash'),
      labelZh: expect.stringContaining('CSplash'),
      nonStandardized: true,
    });
    const kimiEngines = body.models.find(
      (model: { name: string }) => model.name === 'Kimi-K3.1-Pro',
    ).engines;
    expect(kimiEngines.map((e: { nonStandardized: boolean }) => e.nonStandardized)).toEqual([
      false,
      false,
      true,
    ]);
  });

  it('returns default models in selector order without changing the selected default', async () => {
    const res = await GET(request('/api/v1/views/options'));
    const body = await res.json();
    expect(
      body.models
        .filter((model: { category: string }) => model.category === 'default')
        .map((model: { name: string }) => model.name),
    ).toEqual([
      'Ergo',
      'DeepSeek-V4.1-Flash',
      'Kimi-K3.1-Pro',
      'GLM-5.2',
      'GLM-5.3-Flash',
      'GLM-5.4',
      'MiniMax-M3.1-Flash',
      'MiniMax-M4',
      'Muse-Spark-Open',
      'Qwen3.8-Flash-Next',
    ]);
    expect(body.defaults.model).toBe('DeepSeek-V4-Pro');
    expect(body.models.some((model: { category: string }) => model.category === 'hidden')).toBe(
      false,
    );
  });

  it('exposes Qwen3.5 as deprecated without retiring global 8K/1K', async () => {
    const res = await GET(request('/api/v1/views/options'));
    const body = await res.json();
    const qwen = body.models.find((model: { name: string }) => model.name === 'Qwen-3.5-397B-A17B');
    expect(qwen.category).toBe('deprecated');
    expect(qwen.deprecatedSequences).toContain('8k/1k');
    expect(qwen.deprecatedSequences).toContain('1k/1k');
    expect(qwen.deprecatedSequences).not.toContain('agentic-traces');
    expect(
      body.sequences.find((sequence: { key: string }) => sequence.key === '8k/1k'),
    ).toMatchObject({
      deprecated: false,
    });
    const dsr1 = body.models.find((model: { name: string }) => model.name === 'DeepSeek-R1-0528');
    expect(dsr1.deprecatedSequences).not.toContain('8k/1k');
  });

  it('describes hardware and metrics from the registries', async () => {
    const bodyRes = await GET(request('/api/v1/views/options'));
    const body = await bodyRes.json();
    const h200 = body.hardware.find((h: { key: string }) => h.key === 'h200');
    expect(h200.vendor).toBe('NVIDIA');
    expect(h200.costPerHour.h).toBeGreaterThan(0);
    expect(body.hardware.find((h: { key: string }) => h.key === 'b300')).toMatchObject({
      tdpW: 1100,
    });

    const metric = body.metrics.find((m: { configKey: string }) => m.configKey === 'y_tpPerGpu');
    expect(metric).toBeDefined();
    expect(metric.label.length).toBeGreaterThan(0);
    expect(metric.labelZh.length).toBeGreaterThan(0);
    expect(metric.polarity).toBe('higher');
  });

  it('lists the news and dashboard Y-axis choices in order alongside the full catalog', async () => {
    const res = await GET(request('/api/v1/views/options'));
    const body = await res.json();
    expect(body.primaryYAxisMetrics).toEqual([
      'y_tokensPerDollarH',
      'y_tpPerGpu',
      'y_tpPerMw',
      'y_outputTokensPerDollarH',
      'y_outputTputPerGpu',
    ]);
    const keys = body.metrics.map((metric: { configKey: string }) => metric.configKey);
    expect(keys).toEqual(
      expect.arrayContaining([
        ...body.primaryYAxisMetrics,
        'y_tokensPerDollarR',
        'y_inputTputPerGpu',
      ]),
    );
  });

  it('exposes dashboard-parity defaults', async () => {
    const bodyRes = await GET(request('/api/v1/views/options'));
    const body = await bodyRes.json();
    expect(body.defaults).toMatchObject({
      model: 'DeepSeek-V4-Pro',
      scenario: '8k/1k',
      metric: 'y_tokensPerDollarH',
      percentile: 'p90',
      xmode: 'interactivity',
    });
    expect(body.quickFilters.vendors).toEqual(VENDOR_ORDER);
    expect(body.quickFilters.deployments).toEqual(['single-node', 'multi-node', 'disagg']);
    expect(body.quickFilters.deploymentAliases).toEqual({ agg: ['single-node', 'multi-node'] });
    expect(body.quickFilters.powerTiers).toEqual(['certified', 'legacy']);
    expect(body.quickFilters.topologies).toEqual({
      dynamic: true,
      source: '/api/v1/views/inference',
      field: 'availableTopologies',
    });
    expect(body.tokenBases).toEqual(['total', 'uncached']);
    expect(body.memoryBases).toEqual(['provisioned', 'by-use']);
    expect(body.defaults).toMatchObject({ tokenBasis: 'total', memoryBasis: 'provisioned' });
    expect(body.fleet.defaults).toEqual({
      rampMonths: LIFECYCLE_DEFAULTS.rampMonths,
      cachedInputPricePercent: LIFECYCLE_DEFAULTS.cachedInputPct,
      mtbiDays: LIFECYCLE_DEFAULTS.mtbiDays,
      recoveryHours: LIFECYCLE_DEFAULTS.recoveryHours,
    });
    expect(body.overview.tiers).toEqual([30, 50, 75, 100, 150, 200]);
    expect(body.overview.windows).toEqual(['hardware', '7d', '30d', '60d', '90d']);
  });

  it('rejects format=csv (JSON-only endpoint)', async () => {
    const res = await GET(request('/api/v1/views/options?format=csv'));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.param).toBe('format');
    expect(body.allowed).toEqual(['json']);
  });
});
