import { describe, expect, it } from 'bun:test';
import { planPool, poolLedger, verifyPools } from './review-agentx-pools';

const csv = Buffer.from(`Endpoint,Type,Metric,max,dynamo_component
private-host-p,gauge,dynamo_component_requests,5,prefill
private-host-p,gauge,trtllm_kv_cache_max_blocks,10,
private-host-p,gauge,trtllm_kv_cache_tokens_per_block,128,
private-host-d,gauge,dynamo_component_requests,5,backend
private-host-d,gauge,trtllm_kv_cache_max_blocks,20,
private-host-d,gauge,trtllm_kv_cache_tokens_per_block,32,`);
const config = {
  framework: 'dynamo-trt',
  disagg: true,
  prefillTp: 4,
  decodeTp: 8,
  prefillDpAttn: false,
  decodeDpAttn: false,
  prefillNumWorkers: 1,
  decodeNumWorkers: 1,
};
const point = {
  id: 42,
  revision: '123',
  trace: '456',
  trace_revision: '789',
  config_revision: '987',
  config,
  prior: 1920,
  csv,
  scoped: false,
  blocked: false,
};

describe('isolated disaggregated TRT KV capacity review', () => {
  it('replaces the unscoped total with decode, retaining prefill separately and no raw data', () => {
    const plan = planPool(point);
    expect(plan.change).toEqual({
      id: 42,
      revision: '123',
      trace: '456',
      trace_revision: '789',
      config_revision: '987',
      decode: 640,
      prefill: 1280,
    });
    expect(poolLedger([plan]).split('\n')[1]).toBe('42,dynamo-trt,0,1920,decode,640,1280,1');
    expect(JSON.stringify(plan)).not.toContain('private-host');
    expect(point.prior).toBe(1920);
  });

  it('never promotes prefill or partial rank data to the headline', () => {
    for (const topology of [{ decodeDpAttn: true }, { decodeNumWorkers: 2 }]) {
      const plan = planPool({ ...point, config: { ...config, ...topology } });
      expect(plan.action).toBe('no_decode');
      expect(plan.change?.prefill).toBe(1280);
      expect(plan.change?.decode).toBeUndefined();
    }
    const incomplete = {
      ...point,
      config: { ...config, prefillNumWorkers: 2, decodeNumWorkers: 2 },
    };
    expect(planPool(incomplete).change).toBeDefined();
    expect(planPool({ ...incomplete, prior: null }).change).toBeUndefined();
  });

  it('retains the old scalar without a change for absent and empty CSVs', () => {
    for (const data of [null, Buffer.alloc(0)]) {
      const plan = planPool({ ...point, csv: data, config: { ...config, framework: 'trt' } });
      expect(plan.change).toBeUndefined();
      expect(poolLedger([plan]).split('\n')[1]).toBe('42,trt,0,1920,no_csv,,,0');
    }
  });

  it('rejects private points, wrong configurations, broken identity and already-scoped rows', () => {
    for (const id of [445233, 445241, 447345, 447349]) {
      expect(() => planPool({ ...point, id })).toThrow();
    }
    for (const input of [{ disagg: false }, { framework: 'vllm' }, { decodeNumWorkers: 0 }]) {
      expect(() => planPool({ ...point, config: { ...config, ...input } })).toThrow();
    }
    for (const input of [{ blocked: true }, { scoped: true }, { trace: null }]) {
      expect(() => planPool({ ...point, ...input })).toThrow();
    }
  });

  it('requires the exact child populations before permitting an apply', () => {
    const plans = Array.from({ length: 137 }, (_, i) =>
      planPool({
        ...point,
        id: i + 1,
        csv: i < 125 ? csv : null,
        prior: (i >= 6 && i < 125) || i >= 131 ? 1920 : null,
        config: {
          ...config,
          framework: i < 125 ? 'dynamo-trt' : 'trt',
          decodeDpAttn: i < 42,
          decodeNumWorkers: i === 42 || i === 43 ? 2 : 1,
          prefillNumWorkers: i < 4 || (i >= 44 && i < 96) ? 1 : 2,
        },
      }),
    );
    expect(() => verifyPools(plans)).not.toThrow();
    expect(() => verifyPools(plans.slice(1))).toThrow();
    expect(() => verifyPools([...plans.slice(1), plans[1]])).toThrow();
    const mismatch = [...plans];
    mismatch[44] = planPool({ ...point, id: 45, prior: 2000 });
    expect(() => verifyPools(mismatch)).toThrow();
    mismatch[44] = planPool({ ...point, id: 45, prior: 640 });
    expect(() => verifyPools(mismatch)).toThrow();
    plans[42] = planPool({ ...point, id: 43 });
    expect(() => verifyPools(plans)).toThrow();
  });
});
