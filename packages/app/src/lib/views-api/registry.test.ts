import { apiOperations, buildOpenApiDocument } from '@/lib/api/api-documentation';
import { DASHBOARD_ROUTE_KEYS } from '@/lib/routing/dashboard-routes';
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'bun:test';
import { parseDateParam, parseNumberMap, parseNumberParam, validateParams } from './params';
import { DASHBOARD_API_COVERAGE, VIEW_QUERY_PARAMS } from './registry';
import { comparisonSelections } from './source';

describe('public view contract coverage', () => {
  it.each(['profit-estimator', 'profit-estimator-per-gigawatt'])(
    '%s exposes the cache pricing policy only in its response',
    (view) => {
      const operation = apiOperations.find((op) => op.path === `/api/v1/views/${view}`)!;
      expect(operation.parameters.map((p) => p.name)).not.toContain('cacheHitMode');
      const response = operation.responses.find((entry) => entry.status === '200');
      expect(response?.schema?.properties?.params?.properties?.cacheHitMode?.enum).toEqual([
        'theoretical',
      ]);
    },
  );

  it('offers the same optional throughput mode on both profit views', () => {
    for (const view of ['profit-estimator', 'profit-estimator-per-gigawatt']) {
      const operation = apiOperations.find((op) => op.path === `/api/v1/views/${view}`);
      expect(operation?.parameters.find((param) => param.name === 'throughputMode')).toMatchObject({
        required: false,
        schema: { type: 'string', enum: ['interpolated', 'measured'], default: 'measured' },
      });
    }
  });
  it('documents nullable run-wide GPU telemetry coverage', () => {
    const operation = apiOperations.find((op) => op.path === '/api/v1/views/gpu-metrics');
    const schema = operation?.responses.find((response) => response.status === '200')?.schema;
    expect(schema?.properties?.coverage).toEqual({
      type: ['object', 'null'],
      properties: {
        status: { type: 'string', enum: ['complete', 'partial', 'unknown'] },
        missingArtifacts: { type: 'array', items: { type: 'string' } },
      },
      required: ['status', 'missingArtifacts'],
      additionalProperties: false,
    });
  });
  it('documents the bodyless video response without a content schema', () => {
    const document = buildOpenApiDocument();
    const pathItem = document.paths['/api/v1/views/video'] as {
      get: { responses: Record<string, unknown> };
    };
    const operation = pathItem.get;
    expect(operation.responses['204']).not.toHaveProperty('content');
    expect(operation.responses).toHaveProperty('503');
  });
  it('accounts for every visible, hidden and feature-gated dashboard route', () => {
    expect(Object.keys(DASHBOARD_API_COVERAGE).sort()).toEqual([...DASHBOARD_ROUTE_KEYS].sort());
    for (const coverage of Object.values(DASHBOARD_API_COVERAGE)) {
      if ('view' in coverage) expect(VIEW_QUERY_PARAMS).toHaveProperty(coverage.view);
      else expect(coverage.exclusion.length).toBeGreaterThan(20);
    }
  });
  it('retains the reliability API after retiring its dashboard page', () => {
    expect(DASHBOARD_API_COVERAGE).not.toHaveProperty('reliability');
    expect(VIEW_QUERY_PARAMS.reliability).toEqual(['asOf', 'format', 'gpus', 'range']);
    expect(apiOperations.some((operation) => operation.path === '/api/v1/views/reliability')).toBe(
      true,
    );
  });
  for (const [view, keys] of Object.entries(VIEW_QUERY_PARAMS)) {
    it(`${view}: GET only, documented selectors, rejects unknown and duplicate keys`, () => {
      const operation = apiOperations.find((op) => op.path === `/api/v1/views/${view}`)!;
      expect(operation.method).toBe('GET');
      expect(operation.parameters.map((p) => p.name).sort()).toEqual([...keys].sort());
      expect(new Set(keys).size).toBe(keys.length);
      const file = fs.readFileSync(
        path.resolve(import.meta.dirname, `../../app/api/v1/views/${view}/route.ts`),
        'utf8',
      );
      expect(file).not.toMatch(
        /export\s+(?:async\s+)?(?:function|const)\s+(?:POST|PUT|PATCH|DELETE)\b/,
      );
      expect(() => validateParams(new URLSearchParams('surprise=1'), keys)).toThrow();
      expect(() =>
        validateParams(new URLSearchParams(`${keys[0]}=a&${keys[0]}=b`), keys),
      ).toThrow();
    });
  }
  it('rejects impossible dates, unsafe identifiers and unsafe numeric dictionaries', () => {
    expect(() => parseDateParam('2026-02-30', 'date')).toThrow();
    expect(() =>
      parseNumberParam('9007199254740992', 'runId', 0, { integer: true, min: 1 }),
    ).toThrow();
    expect(() => parseNumberMap('{"__proto__":1}', 'costs')).toThrow();
    expect(() => parseNumberMap('{"h200":-1}', 'costs')).toThrow();
  });
  it('compares exact run entries and rejects partial or reversed ranges', () => {
    expect(
      comparisonSelections(new URLSearchParams('dates=2026-01-02~r123,2026-12-04~r-33')),
    ).toEqual([
      { entry: '2026-01-02~r123', date: '2026-01-02', runId: '123' },
      { entry: '2026-12-04~r-33', date: '2026-12-04', runId: '-33' },
    ]);
    expect(() =>
      comparisonSelections(new URLSearchParams('start=2026-03-01&end=2026-01-01')),
    ).toThrow();
    expect(() => comparisonSelections(new URLSearchParams('start=2026-03-01'))).toThrow();
  });
});
