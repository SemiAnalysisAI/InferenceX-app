import type { AgenticCatalogEntry } from '@semianalysisai/inferencex-db/queries/agentic-catalog';
import { describe, expect, it, mock, vi } from 'bun:test';
import { NextRequest } from 'next/server';

import * as catalog from '@/lib/agentx/agentic-catalog';

const groups = vi.fn();
const { groupAgenticCatalog } = catalog;
mock.module('@/lib/agentx/agentic-catalog', () => ({
  ...catalog,
  getAgenticCatalogGroups: groups,
}));
mock.module('@/lib/cache/api-cache', () => ({
  cachedJson: (_request: Request, data: unknown) => Response.json(data),
  cachedQuery: (fn: unknown) => fn,
}));
const { GET } = await import('./route');
const get = (query = '') =>
  GET(new NextRequest(`http://localhost/api/v1/views/agentx-catalog${query}`));

const entry = (model: string, id: number, points: number): AgenticCatalogEntry => ({
  id,
  model,
  hardware: 'gb300',
  framework: 'vllm',
  precision: 'fp4',
  points,
  minConc: 1,
  maxConc: 128,
  latestDate: '2026-12-10',
});

describe('GET /api/v1/views/agentx-catalog', () => {
  it('returns the groups of the index page and their totals', async () => {
    const expected = groupAgenticCatalog([
      entry('dsv41flash', 1, 4),
      { ...entry('dsv41flash', 2, 5), hardware: 'b200' },
      entry('minimaxm4', 3, 6),
    ]);
    groups.mockResolvedValue(expected);
    const response = await get();
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toEqual({
      view: 'agentx-catalog',
      apiVersion: 'v1',
      params: {},
      groups: expected,
      configCount: 3,
      pointCount: 15,
    });
    // Preview models are listed with the same fields, none of which describes a layout.
    const preview = body.groups.find(({ key }: { key: string }) => key === 'minimaxm4');
    expect(Object.keys(preview.cards[0]).toSorted()).toEqual([
      'arch',
      'frameworkLabel',
      'hardwareKey',
      'hardwareLabel',
      'id',
      'label',
      'latestDate',
      'maxConc',
      'minConc',
      'points',
      'precisionLabel',
      'vendor',
    ]);
  });

  it('rejects any parameter', async () => {
    const response = await get('?model=x');
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ param: 'model' });
  });
});
