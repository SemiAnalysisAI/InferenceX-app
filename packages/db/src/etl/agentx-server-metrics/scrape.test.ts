import { describe, expect, it } from 'bun:test';

import {
  fraction,
  gaugeStat,
  hostPort,
  parseScrapeCsv,
  sumByLabel,
  sumStat,
  totalsByEngine,
  trtEndpointRoles,
} from './scrape';

const CSV = `# AIPerf Server Metrics Export (CSV)
#
Endpoint,Type,Metric,Unit,avg,min,max,std,p50,engine,model_name,Description
localhost:8000,gauge,vllm:kv_cache_usage_perc,ratio,0.0559,0.0000,0.1697,0.04,0.05,0,Kimi,"KV-cache usage, 1 means 100 percent"

Endpoint,Type,Metric,Unit,total,rate,rate_avg,engine,model_name,source,Description
localhost:8000,counter,vllm:prompt_tokens,tokens,1000.0000,1.0,1.0,0,Kimi,,Prefill tokens.
localhost:8001,counter,vllm:prompt_tokens,tokens,500.0000,1.0,1.0,1,Kimi,,Prefill tokens.
localhost:8000,counter,vllm:prompt_tokens_by_source,,700.0000,1.0,1.0,0,Kimi,local_compute,"By source, ""quoted"""
localhost:8001,counter,vllm:prompt_tokens_by_source,,300.0000,1.0,1.0,1,Kimi,local_compute,By source.

Endpoint,Metric,Key,Value,Description
localhost:8000,vllm:cache_config_info,block_size,64,Info.
`;

describe('parseScrapeCsv', () => {
  const scrape = parseScrapeCsv(CSV);

  it('matches role hints by host and port without changing raw scrape identities', () => {
    for (const name of [' W2:6100 ', 'w2. : 6100', ' HTTPS://W2.:6100/metrics '])
      expect(hostPort(name)).toBe('w2:6100');
    expect(hostPort('https://[2001:DB8::1]:6101/metrics')).toBe('[2001:db8::1]:6101');
    expect(hostPort('W2.:6200')).toBe('w2:6200');
  });

  it('matches tier totals to DP workers after averaging shards and preserves measured zeros', () => {
    const rows = parseScrapeCsv(`Endpoint,Type,Metric,total,dp_rank,tp_rank,cache_source
p,counter,sglang:prompt_tokens,100,0,0
p,counter,sglang:prompt_tokens,200,1,0
p,counter,sglang:cached_tokens_total,40,0,0,device
p,counter,sglang:cached_tokens_total,60,0,1,device
p,counter,sglang:cached_tokens_total,0,1,0,device
p,counter,sglang:cached_tokens_total,20,1,0,host`);
    const prompts = totalsByEngine(rows, 'sglang:prompt_tokens');
    const device = totalsByEngine(rows, 'sglang:cached_tokens', 'device');
    const host = totalsByEngine(rows, 'sglang:cached_tokens', 'host');
    expect([...prompts].map(([key, n]) => [n, device.get(key), host.get(key)])).toEqual([
      [100, 50, undefined],
      [200, 0, 20],
    ]);
  });

  it('reads each section with its own stat and label columns', () => {
    expect(scrape.get('vllm:kv_cache_usage_perc')).toEqual([
      {
        endpoint: 'localhost:8000',
        labels: { engine: '0', model_name: 'Kimi' },
        stats: { avg: 0.0559, min: 0, max: 0.1697, std: 0.04, p50: 0.05 },
      },
    ]);
    expect(scrape.get('vllm:prompt_tokens')?.[1]?.labels).toEqual({
      engine: '1',
      model_name: 'Kimi',
    });
  });

  it('skips info sections, which have no numeric series', () => {
    expect(scrape.has('vllm:cache_config_info')).toBe(false);
  });

  it('sums counter totals across endpoints and groups them by label', () => {
    expect(sumStat(scrape, 'vllm:prompt_tokens')).toBe(1500);
    expect(sumStat(scrape, 'missing')).toBeNull();
    expect(sumByLabel(scrape, 'vllm:prompt_tokens_by_source', 'source')).toEqual(
      new Map([['local_compute', 1000]]),
    );
  });

  it('takes the gauge maximum and normalizes percentages', () => {
    expect(gaugeStat(scrape, 'vllm:kv_cache_usage_perc')).toBe(0.1697);
    expect(fraction(42)).toBe(0.42);
    expect(fraction(0.42)).toBe(0.42);
  });

  it('averages shard copies without merging distinct engines, workers, endpoints or metrics', () => {
    const ranks =
      parseScrapeCsv(`Endpoint,Type,Metric,total,source,tp_rank,pp_rank,ep_rank,moe_ep_rank,dp_rank,worker_id,engine
a,counter,x,30,cached,0,0,0,0,0,0,0
a,counter,x,34,cached,1,1,1,1,0,0,0
a,counter,x,7,cached,0,0,0,0,1,0,0
a,counter,x,11,cached,0,0,0,0,0,1,0
a,counter,x,13,cached,0,0,0,0,0,0,1
b,counter,x,17,cached,0,0,0,0,0,0,0
a,counter,y,19,cached,0,0,0,0,0,0,0`);
    expect(sumStat(ranks, ['x', 'y'])).toBe(99);
    expect(sumByLabel(ranks, 'x', 'source').get('cached')).toBe(80);
    expect(sumStat(ranks, 'x', (s) => s.labels.tp_rank === '1')).toBe(34);
  });

  it('rejects a redacted label collision but still averages identifiable shards', () => {
    const rows = `Endpoint,Type,Metric,total,tp_rank,cache_source
***REDACTED***:1,counter,sglang:cached_tokens,20,0,device
***REDACTED***:1,counter,sglang:cached_tokens,30,0,device`;
    const ambiguous = parseScrapeCsv(rows);
    expect(sumStat(ambiguous, 'sglang:cached_tokens')).toBeNull();
    expect(sumByLabel(ambiguous, 'sglang:cached_tokens', 'cache_source').size).toBe(0);
    const shards = parseScrapeCsv(rows.replace('30,0', '30,1'));
    expect(sumStat(shards, 'sglang:cached_tokens')).toBe(25);
  });

  it('infers roles from OpenEngine phases only when no explicit role is available', () => {
    const phases = parseScrapeCsv(`Endpoint,Type,Metric,dynamo_component,phase
a,gauge,trtllm_openengine_requests,,ctx
b,gauge,trtllm_openengine_requests,,gen
b,gauge,trtllm_openengine_requests,,ctx
c,gauge,trtllm_openengine_requests,,ctx
c,gauge,dynamo_component_requests,backend,`);
    expect(Object.fromEntries(trtEndpointRoles(phases))).toEqual({
      a: 'prefill',
      b: 'combined',
      c: 'decode',
    });
  });
});
