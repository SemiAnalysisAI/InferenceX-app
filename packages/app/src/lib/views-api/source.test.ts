import { cachedJson } from '@/lib/cache/api-cache';
import { NextRequest } from 'next/server';
import { describe, expect, it } from 'bun:test';
import { readResponse, selection, sourceRequest } from './source';
import { Model, Scenario } from '@/lib/catalog/data-mappings';
import { ViewsUpstreamError } from './upstream-error';

describe('Kimi K3 TCO selection', () => {
  it.each(['8k/1k', 'agentic'])('preserves both pricing bases for %s', (sequence) => {
    const search = new URLSearchParams({ model: Model.Kimi_K3, sequence });
    const defaults = selection(search);
    expect(defaults.model).toBe(Model.Kimi_K3);
    expect(defaults.sequence).toBe(
      sequence === 'agentic' ? Scenario.AgenticTraces : Scenario.EightK_OneK,
    );
    expect(defaults.tcoBasis).toBe('internal');
    for (const basis of ['external', 'internal']) {
      search.set('tcoBasis', basis);
      expect(selection(search)).toEqual({ ...defaults, tcoBasis: basis });
    }
  });
});

describe('AgentX-only TCO selection', () => {
  it.each([Model.Muse_Spark_Open, Model.GLM_5_2, Model.GLM_5_3_Flash])(
    'preserves both pricing bases for %s on agentic',
    (model) => {
      const search = new URLSearchParams({ model, sequence: 'agentic' });
      const defaults = selection(search);
      expect(defaults.model).toBe(model);
      expect(defaults.sequence).toBe(Scenario.AgenticTraces);
      expect(defaults.tcoBasis).toBe('internal');
      for (const basis of ['external', 'internal']) {
        search.set('tcoBasis', basis);
        expect(selection(search)).toEqual({ ...defaults, tcoBasis: basis });
      }
    },
  );
});

describe('internal published GET response decoding', () => {
  it('reads real cachedJson output for a source request from a br caller', async () => {
    const evidence = { benchmarks: [{ id: 123, value: null }], label: '基准测试' };
    const caller = new NextRequest('https://example.test/api/v1/views/inference', {
      headers: { 'Accept-Encoding': 'br, gzip' },
    });
    const response = cachedJson(sourceRequest(caller, '/api/v1/benchmarks'), evidence);
    expect(response.headers.get('Content-Encoding')).toBeNull();
    expect(await readResponse(response)).toEqual(evidence);
  });

  it('also accepts uncompressed live evidence', async () => {
    expect(await readResponse(Response.json({ value: 1 }))).toEqual({ value: 1 });
  });

  it('rejects failed source responses without exposing their body', () => {
    expect(() => readResponse(Response.json({ secret: 'private' }, { status: 503 }))).toThrow(
      ViewsUpstreamError,
    );
  });
});

const kimiSelection = (drafter?: string) =>
  selection(
    new URLSearchParams({
      model: Model.Kimi_K3_1_Pro,
      sequence: 'agentic',
      ...(drafter ? { drafter } : {}),
    }),
  );

describe('drafter selection', () => {
  it('defaults Kimi K3.1 Pro to the dashboard’s DSpark graph and echoes the choice', () => {
    expect(kimiSelection().drafter).toBe('dspark');
    expect(kimiSelection('dflash').drafter).toBe('dflash');
  });

  it('rejects an unknown drafter, and any drafter for a single-drafter model', () => {
    expect(() => kimiSelection('eagle3')).toThrow('Unknown drafter: eagle3');
    expect(() =>
      selection(new URLSearchParams({ model: Model.Kimi_K3, drafter: 'dspark' })),
    ).toThrow('Unknown drafter: dspark');
    expect(selection(new URLSearchParams({ model: Model.Kimi_K3 })).drafter).toBeNull();
  });
});
