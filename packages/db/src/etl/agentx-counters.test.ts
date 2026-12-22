import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'bun:test';

import { deriveAgentxCounters } from './agentx-counters';

function derive(text: string, input: Partial<Parameters<typeof deriveAgentxCounters>[0]> = {}) {
  return deriveAgentxCounters({
    csv: Buffer.from(text),
    framework: 'vllm',
    disagg: false,
    ...input,
  });
}

const mirrored = `Endpoint,Type,Metric,total,engine
a:6100,counter,vllm:prompt_tokens,600,0
a:6100,counter,vllm:prompt_tokens,400,1
a:6100,counter,vllm:generation_tokens,70,0
a:6100,counter,vllm:generation_tokens,60,1
b:8000,counter,vllm:generation_tokens,60,1
b:8000,counter,vllm:generation_tokens,70,0
b:8000,counter,vllm:prompt_tokens,400,1
b:8000,counter,vllm:prompt_tokens,600,0`;

const pd = `Endpoint,Type,Metric,total,source
p:1,counter,vllm:prompt_tokens,500
p:1,counter,vllm:prompt_tokens_by_source,400,local_cache_hit
p:1,counter,vllm:prompt_tokens_by_source,25,external_kv_transfer
p:1,counter,vllm:prompt_tokens_by_source,75,local_compute
p:1,counter,vllm:generation_tokens,1
d:1,counter,vllm:prompt_tokens,1000
d:1,counter,vllm:prompt_tokens_by_source,800,external_kv_transfer
d:1,counter,vllm:prompt_tokens_by_source,200,local_cache_hit
d:1,counter,vllm:generation_tokens,150
Endpoint,Type,Metric,count,sum
p:1,histogram,vllm:request_decode_time_seconds,10,0
d:1,histogram,vllm:request_decode_time_seconds,20,70`;

describe('AgentX worker identity and P/D coverage', () => {
  it('reads TileRT decode counters as the decode leg of a vLLM prefill', () => {
    const csv = `Endpoint,Type,Metric,total
p:1,counter,vllm:prompt_tokens,500
p:1,counter,vllm:generation_tokens,10
d:1,counter,tilert:prompt_tokens_total,500
d:1,counter,tilert:generation_tokens_total,150`;
    expect(
      derive(csv, {
        framework: 'tilert',
        disagg: true,
        clientPromptTokens: 500,
        clientGenerationTokens: 150,
      }),
    ).toMatchObject({ total_prompt_tokens: 500, total_generation_tokens: 150 });
  });

  const fixture = readFileSync(new URL('fixtures/agentx-5603/449600.csv', import.meta.url), 'utf8');
  const split = {
    disagg: true,
    clientPromptTokens: 11_851_238_885,
    clientGenerationTokens: 85_562_645,
  };

  it('deduplicates a corroborated decode mirror despite incomplete prefill in 449600', () => {
    const copy = fixture.replaceAll(
      /^node1\.example:6100,.*$/gmu,
      (line) => `${line}\n${line.replace('node1.example', 'mirror.example')}`,
    );
    expect(
      derive(copy, { ...split, clientGenerationTokens: 171_260_696 }).total_generation_tokens,
    ).toBe(171_260_696);
    expect(derive(copy, split)).toMatchObject({
      total_prompt_tokens: 11_852_098_345,
      total_generation_tokens: 85_630_348,
      server_gpu_cache_hit_rate: null,
    });
  });

  it('deduplicates a prefill mirror independently of the decode worker', () => {
    const csv = pd
      .replace('prompt_tokens,1000', 'prompt_tokens,500')
      .replaceAll(/^p:1,.*$/gmu, (line) => `${line}\n${line.replace('p:1', 'mirror:1')}`);
    const context = { disagg: true, clientPromptTokens: 500, clientGenerationTokens: 150 };
    expect(derive(csv, context)).toMatchObject({
      total_prompt_tokens: 500,
      total_generation_tokens: 150,
      server_gpu_cache_hit_rate: 0.8,
    });
    const drift = csv.replace('400,local_cache_hit', '399,local_cache_hit');
    expect(derive(drift, context).server_gpu_cache_hit_rate).toBeNull();
  });

  it('checks cache coverage against the reference even without prefill prompt counters', () => {
    const csv = fixture.replaceAll(/^node2\.example:.*?,counter,vllm:prompt_tokens,.*$/gmu, '');
    expect(csv).not.toMatch(/^node2\.example:.*?,counter,vllm:prompt_tokens,/mu);
    expect(derive(csv, split)).toMatchObject({
      total_prompt_tokens: 11_852_098_345,
      server_gpu_cache_hit_rate: null,
      server_cpu_cache_hit_rate: null,
      server_external_cache_hit_rate: null,
    });
  });

  it('withholds a redacted SGLang decode total while keeping identified prefill prompts', () => {
    const csv = `Endpoint,Type,Metric,total,engine_type,dp_rank
p,counter,sglang:prompt_tokens,1000,prefill,0
***REDACTED***:6100,counter,sglang:generation_tokens,20,decode,0
***REDACTED***:6100,counter,sglang:generation_tokens,30,decode,0`;
    expect(derive(csv, { framework: 'sglang', disagg: true })).toMatchObject({
      total_prompt_tokens: 1000,
      total_generation_tokens: null,
      server_gpu_cache_hit_rate: null,
    });
  });

  it.each([
    'p1,counter,vllm:prompt_tokens_by_source,400,local_cache_hit\np1,counter,vllm:prompt_tokens_by_source,100,local_compute',
    'p1,counter,vllm:prefix_cache_queries,500\np1,counter,vllm:prefix_cache_hits,400',
    'p1,counter,vllm:prefix_cache_queries,500\np2,counter,vllm:prefix_cache_queries,500\np1,counter,vllm:prefix_cache_hits,400',
    'p1,counter,vllm:prefix_cache_hits,400',
    'p1,counter,vllm:prompt_tokens_by_source,1000,local_compute\np1,counter,vllm:prefix_cache_queries,500\np1,counter,vllm:prefix_cache_hits,400',
  ])('withholds incomplete cache counters despite complete prompt totals (%s)', (cache) => {
    const csv = `Endpoint,Type,Metric,total,source
p1,counter,vllm:prompt_tokens,500
p2,counter,vllm:prompt_tokens,500
${cache}`;
    expect(derive(csv, { disagg: true, endpointRoles: { p1: 'prefill', p2: 'prefill' } })).toEqual({
      total_prompt_tokens: 1000,
      server_gpu_cache_hit_rate: null,
      server_cpu_cache_hit_rate: null,
      server_external_cache_hit_rate: null,
    });
  });

  it('withholds indistinguishable redacted workers instead of averaging them as shards', () => {
    const csv = `Endpoint,Type,Metric,total,dp_rank,tp_rank
***REDACTED***:6100,counter,tokenspeed:prompt_tokens,600,0,0
***REDACTED***:6100,counter,tokenspeed:prompt_tokens,400,0,0
***REDACTED***:6100,counter,tokenspeed:generation_tokens,70,0,0
***REDACTED***:6100,counter,tokenspeed:generation_tokens,60,0,0`;
    expect(derive(csv, { framework: 'tokenspeed', clientPromptTokens: 1000 })).toEqual({
      total_prompt_tokens: null,
      total_generation_tokens: null,
      server_gpu_cache_hit_rate: null,
      server_cpu_cache_hit_rate: null,
      server_external_cache_hit_rate: null,
    });
  });

  it('requires both frontend counters to match before preferring them to workers', () => {
    const csv = `Endpoint,Type,Metric,total,engine_type
p,counter,sglang:prompt_tokens,1002,prefill
d,counter,sglang:prompt_tokens,125,decode
d,counter,sglang:generation_tokens,25,decode
f,counter,dynamo_frontend_output_tokens,201,frontend
Endpoint,Type,Metric,sum,count
f,histogram,dynamo_frontend_input_sequence_tokens,1003,20`;
    const context = {
      framework: 'dynamo-sglang',
      disagg: true,
      clientPromptTokens: 1000,
      clientGenerationTokens: 200,
    };
    expect(derive(csv, context)).toMatchObject({
      total_prompt_tokens: 1003,
      total_generation_tokens: 201,
    });
    const short = csv.replace('1003,20', '251,5').replace('25,decode\nf,', '199,decode\nf,');
    expect(derive(short, context)).toMatchObject({
      total_prompt_tokens: 1002,
      total_generation_tokens: 199,
    });
  });

  it('resolves one loopback TRT alias only with independent generation coverage', () => {
    const csv = `Endpoint,Type,Metric,total
localhost:8000/prometheus,counter,trtllm_generation_tokens,571112
worker:8000/prometheus,counter,trtllm_generation_tokens,571112`;
    expect(derive(csv, { clientGenerationTokens: 571112 }).total_generation_tokens).toBe(571112);
    expect(derive(csv, { clientGenerationTokens: 1142224 }).total_generation_tokens).toBe(1142224);
  });

  it('recognizes the union of two separate ranks only when both axes and individual ranks close', () => {
    const csv = mirrored
      .replaceAll('a:6100,counter,vllm:prompt_tokens,400', 'c:6100,counter,vllm:prompt_tokens,400')
      .replaceAll(
        'a:6100,counter,vllm:generation_tokens,60',
        'c:6100,counter,vllm:generation_tokens,60',
      )
      .replace('b:8000,counter,vllm:prompt_tokens,600', 'b:8000,counter,vllm:prompt_tokens,610');
    expect(
      derive(csv, { clientPromptTokens: 1000, clientGenerationTokens: 130 }).total_prompt_tokens,
    ).toBe(1000);
    expect(
      derive(csv, { clientPromptTokens: 1000, clientGenerationTokens: 65 }).total_prompt_tokens,
    ).toBe(2010);
  });

  it('does not turn two positive ATOM histograms into a pooled prefill estimate', () => {
    const csv = `Endpoint,Type,Metric,total
p,counter,atom:prompt_tokens,1000
d,counter,atom:prompt_tokens,1000
p,counter,atom:generation_tokens,1
d,counter,atom:generation_tokens,199
p,counter,atom:prefix_cache_full_tokens,1000
p,counter,atom:prefix_cache_cached_tokens,700
p,counter,atom:prefix_cache_offload_tokens,200
d,counter,atom:prefix_cache_cached_tokens,900
d,counter,atom:prefix_cache_full_tokens,1000
Endpoint,Type,Metric,count
p,histogram,atom:prefill_batch_tokens,100
d,histogram,atom:prefill_batch_tokens,1`;
    const context = {
      framework: 'mooncake-atom',
      disagg: true,
      clientPromptTokens: 1000,
      clientGenerationTokens: 200,
    };
    expect(derive(csv, context)).toMatchObject({
      total_prompt_tokens: 1000,
      total_generation_tokens: 199,
      server_gpu_cache_hit_rate: 0.7,
      server_external_cache_hit_rate: 0.2,
    });
    expect(derive(csv.replace('199', '100'), context).server_gpu_cache_hit_rate).toBeNull();
  });
  it('drops a matching forwarding endpoint only with corroborating client coverage', () => {
    expect(derive(mirrored, { clientPromptTokens: 999, clientGenerationTokens: 130 })).toEqual({
      total_prompt_tokens: 1000,
      total_generation_tokens: 130,
    });
    expect(derive(mirrored, { clientPromptTokens: 2000 }).total_prompt_tokens).toBe(2000);
    expect(derive(mirrored).total_prompt_tokens).toBe(2000);
    expect(
      derive(mirrored.replace('70,0', '71,0'), { clientPromptTokens: 1000 }).total_prompt_tokens,
    ).toBe(2000);
  });
  it('requires an identical diverse generation vector for single-rank prompt drift', () => {
    const skew = mirrored.replace('600,0', '601,0');
    const context = { clientPromptTokens: 1000, clientGenerationTokens: 130 };
    expect(derive(skew, context).total_prompt_tokens).toBe(1001);
    expect(derive(skew.replace('70,0', '71,0'), context).total_prompt_tokens).toBe(2001);
    expect(derive(skew.replace('400,1', '401,1'), context).total_prompt_tokens).toBe(2002);
    expect(derive(skew.replace('601,0', '620,0'), context).total_prompt_tokens).toBe(2020);
    expect(
      derive(skew.replaceAll('70,0', '60,0'), { ...context, clientGenerationTokens: 120 })
        .total_prompt_tokens,
    ).toBe(2001);
  });

  it('prefers workers to router copies even with skew but allows a router-only scrape', () => {
    const endpointRoles = { 'b:8000': 'router' };
    expect(derive(mirrored.replace('600,0', '590,0'), { endpointRoles }).total_prompt_tokens).toBe(
      990,
    );
    expect(
      derive(`Endpoint,Type,Metric,total,dynamo_component
b:8000,counter,vllm:prompt_tokens,40,frontend`).total_prompt_tokens,
    ).toBe(40);
  });

  it('uses decode tokens once and explicitly clears every partial prefill hit rate', () => {
    expect(derive(pd, { disagg: true, clientPromptTokens: 998 })).toEqual({
      total_prompt_tokens: 1000,
      total_generation_tokens: 150,
      server_gpu_cache_hit_rate: null,
      server_cpu_cache_hit_rate: null,
      server_external_cache_hit_rate: null,
    });
    expect(derive(pd, { disagg: true, clientPromptTokens: 2000 }).total_prompt_tokens).toBeNull();
  });

  it('uses all complete prefill workers, excluding both decode local hits and transferred KV', () => {
    const csv = `${pd.split('Endpoint,Type,Metric,count')[0]}p:2,counter,vllm:prompt_tokens,501
p:2,counter,vllm:prompt_tokens_by_source,401,local_cache_hit
p:2,counter,vllm:prompt_tokens_by_source,100,local_compute`;
    const result = derive(csv, {
      disagg: true,
      endpointRoles: { 'p:1': 'prefill', 'http://p:2/metrics': 'prefill', 'd:1': 'decode' },
      clientPromptTokens: 1000,
    });
    expect(result.total_prompt_tokens).toBe(1001);
    expect(result.total_generation_tokens).toBe(150);
    expect(result.server_gpu_cache_hit_rate).toBeCloseTo(801 / 1001);
    expect(result.server_external_cache_hit_rate).toBeCloseTo(25 / 1001);
    expect(result.server_cpu_cache_hit_rate).toBeUndefined();
  });

  it('does not pick roles from port numbers or publish unknown P/D cache rates', () => {
    const csv = pd.split('Endpoint,Type,Metric,count')[0]!;
    const result = derive(csv, { disagg: true, clientPromptTokens: 998 });
    expect(result.total_prompt_tokens).toBeUndefined();
    expect(result.total_generation_tokens).toBeUndefined();
    expect(result.server_token_coverage_mismatch).toBe(1);
    expect(result.server_gpu_cache_hit_rate).toBeNull();
  });

  it('does not infer a shared role from a redacted host or empty decode histogram', () => {
    const result = derive(
      `Endpoint,Type,Metric,total
***REDACTED***:1,counter,vllm:prompt_tokens,800
***REDACTED***:1,counter,vllm:prefix_cache_queries,800
***REDACTED***:1,counter,vllm:prefix_cache_hits,400
Endpoint,Type,Metric,count,sum
***REDACTED***:1,histogram,vllm:request_decode_time_seconds,0,0`,
      {
        disagg: true,
        endpointRoles: { '***REDACTED***:1': 'prefill' },
      },
    );
    expect(result.server_gpu_cache_hit_rate).toBeNull();
  });

  it('does not claim a partial decode counter over complete prefill without a client reference', () => {
    const result = derive(pd.replace('prompt_tokens,1000', 'prompt_tokens,250'), { disagg: true });
    expect(result.total_prompt_tokens).toBe(500);
    expect(result.server_gpu_cache_hit_rate).toBe(0.8);
  });

  it('keeps independent worker IDs and DP ranks but averages shard copies for hits and prompts', () => {
    const result = derive(
      `Endpoint,Type,Metric,total,dp_rank,tp_rank,worker_id,cache_source
a,counter,sglang:prompt_tokens,90,0,0,x
a,counter,sglang:prompt_tokens,110,0,1,x
a,counter,sglang:prompt_tokens,100,1,0,x
a,counter,sglang:prompt_tokens,100,0,0,y
a,counter,sglang:cached_tokens,44,0,0,x,device
a,counter,sglang:cached_tokens,46,0,1,x,device
a,counter,sglang:cached_tokens,0,0,0,x,host
a,counter,sglang:cached_tokens,0,1,0,x,device
a,counter,sglang:cached_tokens,30,1,0,x,host
a,counter,sglang:cached_tokens,0,0,0,y,device
a,counter,sglang:cached_tokens,0,0,0,y,host
a,counter,sglang:generation_tokens,17,0,0,x
f,counter,dynamo_frontend_input_sequence_tokens,400
Endpoint,Type,Metric,max
a,gauge,sglang:token_usage,87`,
      { framework: 'dynamo-sglang' },
    );
    expect(result).toEqual({
      total_prompt_tokens: 300,
      total_generation_tokens: 17,
      server_gpu_cache_hit_rate: 0.15,
      server_cpu_cache_hit_rate: 0.1,
      server_external_cache_hit_rate: 0.1,
      gpu_kv_cache_usage_pct: 0.87,
    });
  });
});

const copies = `Endpoint,Type,Metric,total,engine
a:8888,counter,vllm:prompt_tokens,600,0
a:8888,counter,vllm:prompt_tokens,400,1
a:8888,counter,vllm:generation_tokens,70,0
a:8888,counter,vllm:generation_tokens,60,1
a:8888,counter,vllm:prefix_cache_hits,300,0
a:8888,counter,vllm:prefix_cache_hits,100,1
a:8888,counter,vllm:prefix_cache_queries,600,0
a:8888,counter,vllm:prefix_cache_queries,400,1
b:8889,counter,vllm:prompt_tokens,630,0
b:8889,counter,vllm:prompt_tokens,400,1
b:8889,counter,vllm:generation_tokens,70,0
b:8889,counter,vllm:generation_tokens,60,1
b:8889,counter,vllm:prefix_cache_hits,300,0
b:8889,counter,vllm:prefix_cache_hits,100,1
b:8889,counter,vllm:prefix_cache_queries,630,0
b:8889,counter,vllm:prefix_cache_queries,400,1`;

const ported = `Endpoint,Type,Metric,total,engine
d0:6100,counter,vllm:prompt_tokens,600,0
d0:6100,counter,vllm:generation_tokens,70,0
d0:6100,counter,vllm:prefix_cache_hits,300,0
d0:6100,counter,vllm:prefix_cache_queries,600,0
d1:6100,counter,vllm:prompt_tokens,400,1
d1:6100,counter,vllm:generation_tokens,60,1
d1:6100,counter,vllm:prefix_cache_hits,100,1
d1:6100,counter,vllm:prefix_cache_queries,400,1
p:8000,counter,vllm:prompt_tokens,520,0
p:8000,counter,vllm:prompt_tokens,360,1
p:8000,counter,vllm:generation_tokens,65,0
p:8000,counter,vllm:generation_tokens,50,1
p:8000,counter,vllm:prefix_cache_hits,250,0
p:8000,counter,vllm:prefix_cache_hits,90,1
p:8000,counter,vllm:prefix_cache_queries,520,0
p:8000,counter,vllm:prefix_cache_queries,360,1`;

describe('AgentX copied engine scrapes', () => {
  const context = { clientPromptTokens: 1000, clientGenerationTokens: 130 };
  it('keeps the aggregate token pair but withholds conflicting mirror rates in either order', () => {
    const a = `a,counter,vllm:prompt_tokens,1000
a,counter,vllm:generation_tokens,130
a,counter,vllm:prefix_cache_hits,200`;
    const b = a.replaceAll('a,counter', 'b,counter').replace('200', '800');
    for (const rows of [
      [a, b],
      [b, a],
      [a, b.replaceAll('b,counter', 'http://A./metrics,counter')],
    ]) {
      expect(derive(['Endpoint,Type,Metric,total', ...rows].join('\n'), context)).toEqual({
        total_prompt_tokens: 1000,
        total_generation_tokens: 130,
        server_gpu_cache_hit_rate: null,
        server_cpu_cache_hit_rate: null,
        server_external_cache_hit_rate: null,
      });
    }
  });

  it('checks source partitions on both aggregate copies of #5603 row 449610', () => {
    const csv = readFileSync(new URL('fixtures/agentx-5603/449610.csv', import.meta.url), 'utf8');
    const input = { clientPromptTokens: 6022772661, clientGenerationTokens: 41572898 };
    for (const port of [6100, 8000]) {
      const missing = csv.replace(
        new RegExp(
          `^node1\\.example:${port},counter,vllm:prompt_tokens_by_source,.*local_compute.*$`,
          'mu',
        ),
        '',
      );
      expect(derive(missing, input)).toMatchObject({
        total_prompt_tokens: 6023029878,
        total_generation_tokens: 41585571,
        server_gpu_cache_hit_rate: null,
      });
    }
  });
  const tokens = (text: string, input = context) => {
    const { total_prompt_tokens, total_generation_tokens } = derive(text, input);
    return [total_prompt_tokens, total_generation_tokens];
  };

  it('keeps one whole endpoint when an exact reuse counter ties each engine to its copy', () => {
    // Engine 0 drifts 5% on prompt between the scrapes; its hits do not.
    const kept = derive(copies, context);
    expect(kept).toMatchObject({ total_prompt_tokens: 1030, total_generation_tokens: 130 });
    // 400/1000 against 400/1030: the copies disagree, so neither is published.
    expect(kept.server_gpu_cache_hit_rate).toBeNull();
    // The later copy wins on generation before prompt, and is never spliced.
    const later = copies.replace(
      'a:8888,counter,vllm:generation_tokens,70,0',
      'a:8888,counter,vllm:generation_tokens,71,0',
    );
    expect(tokens(later)).toEqual([1000, 131]);
  });

  it('also compares reuse when a single rank drifts or a proxy covers several direct endpoints', () => {
    const drift = copies.replaceAll('630,0', '601,0');
    const proxy = ported
      .replaceAll('520,0', '600,0')
      .replaceAll('360,1', '400,1')
      .replace('65,0', '70,0')
      .replace('50,1', '60,1');
    for (const csv of [drift, proxy]) {
      expect(derive(csv, context)).toMatchObject({
        total_generation_tokens: 130,
        server_gpu_cache_hit_rate: null,
      });
    }
  });

  it('publishes reuse only when both copies report the same rate', () => {
    const same = copies.replace('prefix_cache_queries,630,0', 'prefix_cache_queries,600,0');
    expect(derive(same, context)).toMatchObject({
      total_prompt_tokens: 1030,
      total_generation_tokens: 130,
      server_gpu_cache_hit_rate: 0.4,
    });
  });

  it('keeps both endpoints unless each alone covers the client on both axes', () => {
    expect(tokens(copies.replace('630,0', '700,0'))).toEqual([2100, 260]);
    expect(tokens(copies, { clientPromptTokens: 1000, clientGenerationTokens: 140 })).toEqual([
      2030, 260,
    ]);
    expect(tokens(copies, { clientPromptTokens: 2030, clientGenerationTokens: 260 })).toEqual([
      2030, 260,
    ]);
    expect(derive(copies, { clientPromptTokens: 1000 }).total_prompt_tokens).toBe(2030);
    expect(derive(copies).total_prompt_tokens).toBe(2030);
  });

  it('keeps both endpoints without engine labels or an exact counter per engine', () => {
    expect(tokens(copies.replace('total,engine', 'total,worker'))).toEqual([2030, 260]);
    const drifted = copies.replace(
      'b:8889,counter,vllm:prefix_cache_hits,300,0',
      'b:8889,counter,vllm:prefix_cache_hits,301,0',
    );
    expect(tokens(drifted)).toEqual([2030, 260]);
    // The other engine still matches exactly; one engine's evidence is not shared.
    expect(
      tokens(drifted.replace('prefix_cache_queries,630,0', 'prefix_cache_queries,600,0')),
    ).toEqual([1030, 130]);
    const relabelled = copies.replaceAll(/(?<=^b:8889,.*),1$/gmu, ',2');
    expect(tokens(relabelled)).toEqual([2030, 260]);
    // A port with one more engine is a different set, however small the extra.
    const extra = `${copies}\nb:8889,counter,vllm:prompt_tokens,5,2\nb:8889,counter,vllm:generation_tokens,1,2`;
    expect(tokens(extra)).toEqual([2035, 261]);
  });

  it('does not treat one equal number as an engine identity', () => {
    const single = `Endpoint,Type,Metric,total,engine
a:8888,counter,vllm:prompt_tokens,1000,0
a:8888,counter,vllm:generation_tokens,130,0
a:8888,counter,vllm:prefix_cache_hits,130,0
b:8889,counter,vllm:prompt_tokens,1030,0
b:8889,counter,vllm:generation_tokens,131,0
b:8889,counter,vllm:prefix_cache_hits,130,0`;
    expect(tokens(single)).toEqual([2030, 261]);
    const queried = `${single}
a:8888,counter,vllm:prefix_cache_queries,900,0
b:8889,counter,vllm:prefix_cache_queries,900,0`;
    expect(tokens(queried)).toEqual([1030, 131]);
  });

  it('drops an aggregate port whose engines are exactly those of the direct endpoints', () => {
    // The port undercounts to 0.88x; only the direct endpoints must cover the client.
    const direct = derive(ported, context);
    expect(direct).toMatchObject({ total_prompt_tokens: 1000, total_generation_tokens: 130 });
    expect(direct.server_gpu_cache_hit_rate).toBeNull();
    const agreeing = ported
      .replace('prefix_cache_hits,250,0', 'prefix_cache_hits,208,0')
      .replace('prefix_cache_hits,90,1', 'prefix_cache_hits,144,1');
    expect(derive(agreeing, context)).toMatchObject({
      total_prompt_tokens: 1000,
      total_generation_tokens: 130,
      server_gpu_cache_hit_rate: 0.4,
    });
  });

  it('keeps an aggregate port unless labels and both client axes establish the relation', () => {
    const all = [1880, 245];
    expect(tokens(ported, { clientPromptTokens: 1000, clientGenerationTokens: 150 })).toEqual(all);
    expect(tokens(ported, { clientPromptTokens: 1100, clientGenerationTokens: 130 })).toEqual(all);
    expect(derive(ported, { clientPromptTokens: 1000 }).total_prompt_tokens).toBe(1880);
    // Direct endpoints that repeat a label are not distinct engines.
    expect(tokens(ported.replaceAll(/(?<=^d1:6100,.*),1$/gmu, ',0'))).toEqual(all);
    // The port must list exactly the direct engines, with both counters each.
    expect(tokens(ported.replaceAll(/(?<=^p:8000,.*),1$/gmu, ',2'))).toEqual(all);
    expect(
      tokens(
        `${ported}\np:8000,counter,vllm:prompt_tokens,0,2\np:8000,counter,vllm:generation_tokens,0,2`,
      ),
    ).toEqual(all);
    expect(tokens(ported.replace('p:8000,counter,vllm:generation_tokens,50,1\n', ''))).toEqual([
      1880, 195,
    ]);
    expect(tokens(ported.replace('total,engine', 'total,worker'))).toEqual(all);
  });
});

describe('AgentX counter families', () => {
  it('counts ATOM token aliases once while keeping distinct ranks, shards and workers', () => {
    const csv = `Endpoint,Type,Metric,total,dp_rank,tp_rank,worker_id
a,counter,atom:prompt_tokens,100,0,0,x
a,counter,atom_prompt_tokens_total,100,0,0,x
a,counter,atom:prompt_tokens_total,100,0,0,x
a,counter,atom_prompt_tokens,100,0,0,x
a,counter,atom_prompt_tokens,120,0,1,x
a,counter,atom_prompt_tokens_total,50,1,0,x
a,counter,atom:prompt_tokens_total,40,0,0,y
a,counter,atom:generation_tokens,17,0,0,x
a,counter,atom_generation_tokens_total,17,0,0,x`;
    expect(derive(csv, { framework: 'atom' })).toEqual({
      total_prompt_tokens: 200,
      total_generation_tokens: 17,
    });
  });

  it.each(['vllm:', 'sglang:', 'tokenspeed:', 'trtllm_', 'atom:'])(
    'unions %s token spellings across workers but holds conflicting aliases on one worker',
    (engine) => {
      const csv = `Endpoint,Type,Metric,total,engine
a,counter,${engine}prompt_tokens,100,0
b,counter,${engine}prompt_tokens_total,200,0
a,counter,${engine}generation_tokens_total,10,0
b,counter,${engine}generation_tokens,20,0`;
      expect(derive(csv)).toMatchObject({ total_prompt_tokens: 300, total_generation_tokens: 30 });
      for (const rows of [
        `${csv}\na,counter,${engine}prompt_tokens_total,111,0`,
        `Endpoint,Type,Metric,total,engine\na,counter,${engine}prompt_tokens_total,111,0\n${csv}`,
      ]) {
        expect(derive(rows)).toMatchObject({
          total_prompt_tokens: null,
          total_generation_tokens: 30,
          server_token_coverage_mismatch: 1,
          server_gpu_cache_hit_rate: null,
        });
      }
      expect(derive(`${csv}\nb,counter,${engine}generation_tokens_total,21,0`)).toMatchObject({
        total_prompt_tokens: 300,
        total_generation_tokens: null,
        server_token_coverage_mismatch: 1,
      });
    },
  );

  it('does not guess which alias belongs to a redacted, missing or duplicated worker', () => {
    for (const endpoint of ['***REDACTED***:6100', '', 'a']) {
      const row = `${endpoint},counter,vllm:prompt_tokens,100,0`;
      const csv = `Endpoint,Type,Metric,total,engine
${row}
${endpoint},counter,vllm:prompt_tokens_total,100,0${endpoint === 'a' ? `\n${row}` : ''}`;
      expect(derive(csv).total_prompt_tokens).toBeNull();
    }
  });

  it('keeps zero counters and verified frontend totals independent of worker conflicts', () => {
    const csv = `Endpoint,Type,Metric,total,engine
a,counter,vllm:prompt_tokens,100,0
a,counter,vllm:prompt_tokens_total,110,0
a,counter,vllm:generation_tokens,0,0
a,counter,vllm:generation_tokens_total,0,0`;
    expect(derive(csv).total_generation_tokens).toBe(0);
    const result = derive(
      `${csv}
f,counter,dynamo_frontend_input_sequence_tokens,100
f,counter,dynamo_frontend_output_tokens,12`,
      { framework: 'dynamo-vllm', clientPromptTokens: 100, clientGenerationTokens: 12 },
    );
    expect(result).toMatchObject({
      total_prompt_tokens: 100,
      total_generation_tokens: 12,
      server_gpu_cache_hit_rate: null,
    });
    expect(result.server_token_coverage_mismatch).toBeUndefined();
  });

  it('checks each vLLM engine before accepting a nearly complete source partition', () => {
    const csv = `Endpoint,Type,Metric,total,engine,source
w,counter,vllm:prompt_tokens,995,0
w,counter,vllm:prompt_tokens,5,1
w,counter,vllm:prompt_tokens_by_source,495,0,local_cache_hit
w,counter,vllm:prompt_tokens_by_source,500,0,local_compute
w,counter,vllm:prompt_tokens_by_source,5,1,local_cache_hit
w,counter,vllm:prompt_tokens_by_source,0,1,local_compute`;
    const result = derive(csv);
    expect(result.server_gpu_cache_hit_rate).toBe(0.5);
    expect(result.server_external_cache_hit_rate).toBeUndefined();
    expect(derive(csv.replace('by_source,0,1', 'other,0,1'))).toEqual(result);
    const partial = csv.replace('by_source,5,1', 'other,5,1');
    expect(derive(partial)).toMatchObject({
      total_prompt_tokens: 1000,
      server_gpu_cache_hit_rate: null,
      server_external_cache_hit_rate: null,
    });
    expect(derive(partial.replaceAll('by_source,', 'by_source_total,'))).toMatchObject({
      server_gpu_cache_hit_rate: null,
    });
  });

  it('replaces a partial vLLM source partition with both independent hit counters', () => {
    const csv = `Endpoint,Type,Metric,total,source
w,counter,vllm:prompt_tokens,1000
w,counter,vllm:prompt_tokens_by_source,900,local_cache_hit
w,counter,vllm:prefix_cache_queries,1000
w,counter,vllm:prefix_cache_hits,900
w,counter,vllm:external_prefix_cache_queries,100
w,counter,vllm:external_prefix_cache_hits,50`;
    expect(derive(csv)).toEqual({
      total_prompt_tokens: 1000,
      server_gpu_cache_hit_rate: 0.9,
      server_external_cache_hit_rate: 0.05,
    });
    for (const bad of [
      csv.replace('queries,1000', 'queries,960'),
      csv.replace('queries,100\n', 'queries,40\n'),
      csv.replace('external_prefix_cache_queries', 'other'),
      csv.replace('external_prefix_cache_hits', 'other'),
      `${csv.replaceAll(/^w,counter,vllm:external_.*$/gmu, '')}\nw,counter,vllm:prompt_tokens_by_source,20,external_kv_transfer`,
    ]) {
      expect(derive(bad)).toMatchObject({
        server_gpu_cache_hit_rate: null,
        server_external_cache_hit_rate: null,
      });
    }
  });

  it('requires vLLM hits and queries on the same engines, even inside the 5% tolerance', () => {
    const csv = `Endpoint,Type,Metric,total,engine,source
p,counter,vllm:prompt_tokens,960,0
p,counter,vllm:prompt_tokens,40,1
p,counter,vllm:prefix_cache_queries,960,0
p,counter,vllm:prefix_cache_queries,40,1
p,counter,vllm:prefix_cache_hits,480,0
p,counter,vllm:prefix_cache_hits,40,1
p,counter,vllm:external_prefix_cache_queries,100,0
p,counter,vllm:external_prefix_cache_hits,50,0`;
    const context = { disagg: true, endpointRoles: { p: 'prefill' }, clientPromptTokens: 1000 };
    for (const rows of [
      csv,
      `${csv}\np,counter,vllm:prompt_tokens_by_source,520,0,local_cache_hit`,
    ]) {
      expect(derive(rows, context)).toMatchObject({
        server_gpu_cache_hit_rate: 0.52,
        server_external_cache_hit_rate: 0.05,
      });
      for (const bad of [
        rows.replace('queries,40,1', 'other,40,1'),
        rows.replace('hits,40,1', 'other,40,1'),
        rows.replaceAll(/\np,counter,vllm:prefix_cache_.*?,40,1/gu, ''),
        rows.replace('queries,100,0', 'queries,100,1'),
        `${rows}\np,counter,vllm:external_prefix_cache_hits,1,1`,
      ]) {
        expect(derive(bad, context)).toMatchObject({
          total_prompt_tokens: 1000,
          server_gpu_cache_hit_rate: null,
          server_external_cache_hit_rate: null,
        });
      }
    }
  });

  it('sums SGLang prompt streaming buckets per worker after averaging shard copies', () => {
    const csv = `Endpoint,Type,Metric,total,engine_type,dp_rank,tp_rank,is_streaming,cache_source
p,counter,sglang:prompt_tokens,300,prefill,0,0,true,
p,counter,sglang:prompt_tokens,300,prefill,0,1,true,
p,counter,sglang:prompt_tokens,200,prefill,0,0,false,
p,counter,sglang:prompt_tokens,500,prefill,1,0,true,
p,counter,sglang:prompt_tokens,0,prefill,1,0,false,
p,counter,sglang:cached_tokens,400,prefill,0,0,,device
p,counter,sglang:cached_tokens,300,prefill,1,0,,device
p,counter,sglang:cached_tokens,50,prefill,0,0,,host
p,counter,sglang:cached_tokens,100,prefill,1,0,,host`;
    const options = { framework: 'dynamo-sglang', disagg: true };
    for (const input of [csv, csv.replaceAll('_tokens,', '_tokens_total,')]) {
      expect(derive(input, options)).toMatchObject({
        total_prompt_tokens: 1000,
        server_gpu_cache_hit_rate: 0.7,
        server_cpu_cache_hit_rate: 0.15,
        server_external_cache_hit_rate: 0.15,
      });
    }
    for (const bad of [
      csv.replace('100,prefill,1,0,,host', '100,prefill,2,0,,host'),
      csv.replace('400,prefill,0,0,,device', '480,prefill,0,0,,device'),
    ]) {
      expect(derive(bad, options)).toMatchObject({
        total_prompt_tokens: 1000,
        server_gpu_cache_hit_rate: null,
        server_external_cache_hit_rate: null,
      });
    }
  });

  it('requires each SGLang prefill rank to report every measured tier and match its own total', () => {
    const csv = `Endpoint,Type,Metric,total,engine_type,dp_rank,cache_source
p,counter,sglang:prompt_tokens,500,prefill,0
p,counter,sglang:prompt_tokens,500,prefill,1
p,counter,sglang:cached_tokens,250,prefill,0,device
p,counter,sglang:cached_tokens,250,prefill,1,device
p,counter,sglang:cached_tokens,100,prefill,0,host
p,counter,sglang:cached_tokens,100,prefill,1,host
p,counter,sglang:cached_tokens,100,prefill,0,storage
p,counter,sglang:cached_tokens,100,prefill,1,storage
p,counter,sglang:cached_tokens,450,prefill,0,total
p,counter,sglang:cached_tokens,450,prefill,1,total`;
    const options = { framework: 'sglang', disagg: true };
    expect(derive(csv, options)).toMatchObject({
      server_gpu_cache_hit_rate: 0.5,
      server_cpu_cache_hit_rate: 0.2,
      server_external_cache_hit_rate: 0.4,
    });
    for (const bad of [
      ...['device', 'host', 'storage'].flatMap((tier) => {
        const partial = csv.replace(new RegExp(`^.*prefill,1,${tier}$`, 'mu'), '');
        return [partial, partial.replaceAll(/^.*?,total$/gmu, '')];
      }),
      csv.replace('450,prefill,0', '400,prefill,0').replace('450,prefill,1', '500,prefill,1'),
      csv.replace('1,storage', '2,storage'),
    ]) {
      expect(derive(bad, options)).toMatchObject({
        total_prompt_tokens: 1000,
        server_gpu_cache_hit_rate: null,
        server_cpu_cache_hit_rate: null,
        server_external_cache_hit_rate: null,
      });
    }
  });

  it('rejects a stale TRT process zero even for positive tier hits within the 1% tolerance', () => {
    const csv = `Endpoint,Type,Metric,total,cache_tier
w,counter,trtllm_prompt_tokens,1000
w,counter,trtllm_generation_tokens,100
w,counter,trtllm_prompt_cached_tokens,0
w,counter,trtllm_prompt_cache_hit_tokens,0,gpu`;
    expect(derive(csv).server_gpu_cache_hit_rate).toBe(0);
    for (const bad of [
      csv.replace('0,gpu', '1,gpu'),
      csv.replace('0,gpu', '650,'),
      `${csv.replace('0,gpu', '650,gpu')}\nw,counter,trtllm_prompt_cache_hit_tokens,200,host`,
    ]) {
      const result = derive(bad);
      expect(result).toMatchObject({
        total_prompt_tokens: 1000,
        total_generation_tokens: 100,
        server_gpu_cache_hit_rate: null,
        server_cpu_cache_hit_rate: null,
        server_external_cache_hit_rate: null,
      });
      expect(result.server_cache_tiers_verified).toBeUndefined();
    }
  });

  it('divides vLLM external hits by all prompts even when only GPU misses query the connector', () => {
    const csv = `Endpoint,Type,Metric,total
w,counter,vllm:prefix_cache_queries,1000
w,counter,vllm:prefix_cache_hits,900
w,counter,vllm:external_prefix_cache_queries,100
w,counter,vllm:external_prefix_cache_hits,50`;
    expect(derive(csv)).toEqual({
      server_gpu_cache_hit_rate: 0.9,
      server_external_cache_hit_rate: 0.05,
    });
    const externalOnly = csv.replaceAll(/\nw,counter,vllm:prefix_.*$/gmu, '');
    expect(derive(externalOnly).server_external_cache_hit_rate).toBeNull();
    expect(
      derive(`${externalOnly}\nw,counter,vllm:prompt_tokens,1000`).server_external_cache_hit_rate,
    ).toBe(0.05);
  });

  it('counts SGLang Mooncake storage hits as external but not CPU', () => {
    const csv = `Endpoint,Type,Metric,total,engine_type,cache_source
p,counter,sglang:prompt_tokens,1000,prefill
d,counter,sglang:prompt_tokens,1000,decode
p,counter,sglang:generation_tokens,10,prefill
p,counter,sglang:cached_tokens,500,prefill,device
p,counter,sglang:cached_tokens,100,prefill,host
p,counter,sglang:cached_tokens,200,prefill,storage
d,counter,sglang:cached_tokens,900,decode,storage`;
    const result = derive(csv, { framework: 'dynamo-sglang', disagg: true });
    expect(result.server_gpu_cache_hit_rate).toBe(0.5);
    expect(result.server_cpu_cache_hit_rate).toBe(0.1);
    expect(result.server_external_cache_hit_rate).toBeCloseTo(0.3);
    const storageOnly = derive(csv.replaceAll(/\n.*,(?:host|device)$/gmu, ''), {
      framework: 'dynamo-sglang',
      disagg: true,
    });
    expect(storageOnly.server_gpu_cache_hit_rate).toBeUndefined();
    expect(storageOnly.server_cpu_cache_hit_rate).toBeUndefined();
    expect(storageOnly.server_external_cache_hit_rate).toBe(0.2);
    expect(
      derive(csv.replaceAll(',storage', ',storage_HiCacheNixl'), {
        framework: 'dynamo-sglang',
        disagg: true,
      }).server_external_cache_hit_rate,
    ).toBeCloseTo(0.3);
  });
  for (const [label, decode] of [
    ['engine_type', 'decode'],
    ['dynamo_component', 'backend'],
    ['component', 'decode'],
  ]) {
    it(`scopes SGLang P/D by ${label} and distinguishes zero host hits from no host pool`, () => {
      const options = { framework: 'dynamo-sglang', disagg: true };
      const csv = `Endpoint,Type,Metric,total,${label},cache_source
p,counter,sglang:prompt_tokens,1000,prefill
d1,counter,sglang:prompt_tokens,500,${decode}
d2,counter,sglang:prompt_tokens,500,${decode}
p,counter,sglang:generation_tokens,10,prefill
d1,counter,sglang:generation_tokens,100,${decode}
d2,counter,sglang:generation_tokens,90,${decode}
p,counter,sglang:cached_tokens,800,prefill,device
d1,counter,sglang:cached_tokens,480,${decode},device
d2,counter,sglang:cached_tokens,480,${decode},device
d2,counter,sglang:cached_tokens,20,${decode},host`;
      expect(derive(csv, options)).toEqual({
        total_prompt_tokens: 1000,
        total_generation_tokens: 190,
        server_gpu_cache_hit_rate: 0.8,
      });
      const pool = `Endpoint,Type,Metric,max,${label}
p,gauge,sglang:hicache_host_total_tokens,5000,prefill`;
      const noHit = derive(`${csv}\n${pool}`, options);
      expect(noHit.server_cpu_cache_hit_rate).toBe(0);
      expect(noHit.server_external_cache_hit_rate).toBe(0);
      expect(
        derive(
          `${csv}
p,counter,sglang:cached_tokens,100,prefill,host
${pool}`,
          options,
        ).server_cpu_cache_hit_rate,
      ).toBe(0.1);
    });
  }

  it('uses request-level Dynamo token counts, preserving prefill cache scope', () => {
    expect(
      derive(
        `Endpoint,Type,Metric,total,dynamo_component
f,counter,dynamo_frontend_input_sequence_tokens,1005,frontend
f,counter,dynamo_frontend_output_tokens,201,frontend
p,counter,vllm:prompt_tokens,1000,prefill
p,counter,vllm:prefix_cache_queries,1000,prefill
p,counter,vllm:prefix_cache_hits,920,prefill
d,counter,vllm:prefix_cache_queries,1000,backend
d,counter,vllm:prefix_cache_hits,10,backend
d,counter,vllm:generation_tokens,200,backend
Endpoint,Type,Metric,max
d,gauge,dynamo_component_gpu_cache_usage_percent,61`,
        {
          framework: 'dynamo-vllm',
          clientPromptTokens: 1000,
          clientGenerationTokens: 200,
          disagg: true,
        },
      ),
    ).toEqual({
      total_prompt_tokens: 1005,
      total_generation_tokens: 201,
      server_gpu_cache_hit_rate: 0.92,
      gpu_kv_cache_usage_pct: 0.61,
    });
  });

  it('does not mistake an aggregated Dynamo backend for decode-only', () => {
    const rates = derive(
      `Endpoint,Type,Metric,total,dynamo_component,source
w,counter,vllm:prompt_tokens_by_source,700,backend,local_cache_hit
w,counter,vllm:prompt_tokens_by_source,200,backend,external_kv_transfer
w,counter,vllm:prompt_tokens_by_source,100,backend,local_compute`,
      { framework: 'dynamo-vllm' },
    );
    expect(rates.server_gpu_cache_hit_rate).toBe(0.7);
    expect(rates.server_external_cache_hit_rate).toBe(0.2);
    expect(rates.server_cpu_cache_hit_rate).toBeUndefined();
  });

  describe('vLLM cache tiers (vllm-project/vllm#56318)', () => {
    // Token counts from InferenceX run 50498949033, Kimi-K3.1-Pro on B200 at 48 users.
    const offload = `Endpoint,Type,Metric,total,engine,source
w,counter,vllm:prompt_tokens,470228474,0
w,counter,vllm:prompt_tokens_by_source,22926464,0,local_cache_hit
w,counter,vllm:prompt_tokens_by_source,412284928,0,external_kv_transfer
w,counter,vllm:prompt_tokens_by_source,35017082,0,local_compute
w,counter,vllm:external_prefix_cache_queries,447302010,0
w,counter,vllm:external_prefix_cache_hits,412284928,0
w,counter,vllm:prompt_tokens_cached_by_source,22926464,0,device
w,counter,vllm:prompt_tokens_cached_by_source,412284928,0,host
w,counter,vllm:prompt_tokens_cached_by_source,0,0,disk
w,counter,vllm:prompt_tokens_cached_by_source,0,0,p2p
w,counter,vllm:prompt_tokens_cached_by_source,0,0,external_unspecified`;
    const untiered = offload.replaceAll(/\n.*cached_by_source.*/gu, '');
    /** Move `tokens` host hits to another tier, keeping the external total. */
    const moveHost = (source: string, tokens: number) =>
      offload
        .replace('412284928,0,host', `${412_284_928 - tokens},0,host`)
        .replace(`cached_by_source,0,0,${source}`, `cached_by_source,${tokens},0,${source}`);

    it('publishes host hits as CPU without moving the GPU or external rate', () => {
      const before = derive(untiered);
      expect(before.server_cpu_cache_hit_rate).toBeUndefined();
      expect(before.server_cache_tiers_verified).toBeUndefined();
      for (const csv of [
        offload,
        offload.replaceAll('cached_by_source', 'cached_by_source_total'),
      ]) {
        const after = derive(csv);
        // The dashboard names the tier only when the two rates are identical.
        expect(after.server_cpu_cache_hit_rate).toBe(before.server_external_cache_hit_rate);
        expect(after).toEqual({
          ...before,
          server_cpu_cache_hit_rate: 412_284_928 / 470_228_474,
          server_cache_tiers_verified: 1,
        });
      }
    });

    it('counts disk and p2p hits as external but not CPU', () => {
      for (const source of ['disk', 'p2p']) {
        const mixed = derive(moveHost(source, 100_000_000));
        expect(mixed.server_cpu_cache_hit_rate).toBe(312_284_928 / 470_228_474);
        expect(mixed.server_external_cache_hit_rate).toBe(412_284_928 / 470_228_474);
      }
      expect(derive(moveHost('disk', 412_284_928)).server_cpu_cache_hit_rate).toBe(0);
    });

    it('keeps the untiered rates when any hit has an unspecified tier', () => {
      // Mooncake Store does not report its tier, so the host tier would be a lower bound.
      for (const tokens of [1, 100_000_000, 412_284_928]) {
        expect(derive(moveHost('external_unspecified', tokens))).toEqual(derive(untiered));
      }
    });

    it('distinguishes zero host hits from no offload connector', () => {
      const noHit = offload.replaceAll('412284928', '0').replace('35017082', '447302010');
      expect(derive(noHit)).toMatchObject({
        server_cpu_cache_hit_rate: 0,
        server_external_cache_hit_rate: 0,
      });
      const noConnector = derive(noHit.replace('queries,447302010', 'queries,0'));
      expect(noConnector.server_cpu_cache_hit_rate).toBeUndefined();
      expect(noConnector.server_external_cache_hit_rate).toBe(0);
    });

    it('takes both rates from the tiers when admission and completion differ slightly', () => {
      const skewed = derive(
        offload
          .replace('412284928,0,external_kv_transfer', '412000000,0,external_kv_transfer')
          .replace('35017082', '35302010'),
      );
      expect(skewed.server_cpu_cache_hit_rate).toBe(412_284_928 / 470_228_474);
      expect(skewed.server_external_cache_hit_rate).toBe(skewed.server_cpu_cache_hit_rate!);
    });

    it('keeps the untiered rates when the tiers do not reproduce the external hits', () => {
      const expected = derive(untiered);
      for (const bad of [
        offload.replace('412284928,0,host', '300000000,0,host'),
        offload.replace('412284928,0,host', '-1,0,host'),
        offload.replace(/\n.*,host/u, ''),
        offload.replace(/\n.*external_prefix_cache_hits.*/u, ''),
      ]) {
        expect(derive(bad)).toEqual(expected);
      }
    });

    it('requires the tiers on every engine', () => {
      const second = offload
        .split('\n')
        .slice(1)
        .map((line) => line.replace(/^(?<row>w,counter,[^,]+,\d+),0/u, '$<row>,1'));
      const both = `${offload}\n${second.join('\n')}`;
      expect(derive(both).server_cpu_cache_hit_rate).toBe(412_284_928 / 470_228_474);
      const partial = `${offload}\n${second.filter((line) => !line.includes('cached_by_source')).join('\n')}`;
      const result = derive(partial);
      expect(result.server_cpu_cache_hit_rate).toBeUndefined();
      expect(result.server_external_cache_hit_rate).toBe(412_284_928 / 470_228_474);
    });

    it('attributes only prefill reuse in P/D', () => {
      const prefill = offload.replaceAll(/^w,/gmu, 'p,');
      const decode = `d,counter,vllm:prompt_tokens,470228474,0
d,counter,vllm:generation_tokens,1000,0
d,counter,vllm:prompt_tokens_by_source,470228474,0,external_kv_transfer
d,counter,vllm:external_prefix_cache_queries,470228474,0
d,counter,vllm:external_prefix_cache_hits,470228474,0
d,counter,vllm:prompt_tokens_cached_by_source,0,0,host
d,counter,vllm:prompt_tokens_cached_by_source,470228474,0,p2p`;
      expect(
        derive(`${prefill}\n${decode}`, {
          framework: 'dynamo-vllm',
          disagg: true,
          endpointRoles: { p: 'prefill', d: 'decode' },
        }),
      ).toMatchObject({
        server_gpu_cache_hit_rate: 22_926_464 / 470_228_474,
        server_cpu_cache_hit_rate: 412_284_928 / 470_228_474,
        server_external_cache_hit_rate: 412_284_928 / 470_228_474,
      });
    });
  });

  it('uses native and Atomesh names and a measured LMCache zero', () => {
    const result = derive(
      `Endpoint,Type,Metric,total
w,counter,atom_prompt_tokens_total,400
w,counter,atom_generation_tokens,50
w,counter,atom:prefix_cache_cached_tokens,100
w,counter,atom:prefix_cache_full_tokens_total,500
w,counter,atom_lmcache_loaded_tokens_total,0`,
      { framework: 'atom' },
    );
    expect(result.total_prompt_tokens).toBe(400);
    expect(result.total_generation_tokens).toBe(50);
    expect(result.server_gpu_cache_hit_rate).toBe(0.2);
    expect(result.server_external_cache_hit_rate).toBe(0);
  });

  it.each([
    ['atom:', 'prefix_cache_full_tokens', 'prefix_cache_cached_tokens'],
    ['tokenspeed:', 'prefix_prompt_tokens', 'prefix_device_hit_tokens'],
  ])('withholds %s reuse when admissions cover only half the prompts', (engine, full, hits) => {
    const csv = `Endpoint,Type,Metric,total
w,counter,${engine}prompt_tokens,1000
w,counter,${engine}${full},500
w,counter,${engine}${hits},400`;
    expect(derive(csv).server_gpu_cache_hit_rate).toBeNull();
  });

  it('selects ATOM prefill by batch histogram, using explicit offload counters', () => {
    const result = derive(
      `Endpoint,Type,Metric,total
p,counter,atom:prompt_tokens,100
d,counter,atom:prompt_tokens,100
p,counter,atom:prefix_cache_full_tokens,100
p,counter,atom:prefix_cache_cached_tokens,75
p,counter,atom:prefix_cache_offload_tokens,15
d,counter,atom:prefix_cache_full_tokens,100
d,counter,atom:prefix_cache_cached_tokens,100
Endpoint,Type,Metric,count
p,histogram,atom:prefill_batch_tokens,12
d,histogram,atom:prefill_batch_tokens,0`,
      { framework: 'mooncake-atom', disagg: true },
    );
    expect(result.total_prompt_tokens).toBe(100);
    expect(result.server_gpu_cache_hit_rate).toBe(0.75);
    expect(result.server_external_cache_hit_rate).toBe(0.15);
    expect(result.server_cpu_cache_hit_rate).toBeUndefined();
  });

  it('uses TRT OpenEngine roles, preferring window tokens to blocks and a lifetime gauge', () => {
    const result = derive(
      `Endpoint,Type,Metric,total,phase
p,counter,trtllm_openengine_requests,100,ctx
d,counter,trtllm_openengine_requests,100,gen
p,counter,trtllm_prompt_tokens_total,1000
p,counter,trtllm_prompt_cached_tokens,740
d,counter,trtllm_prompt_tokens_total,1000
d,counter,trtllm_prompt_cached_tokens,1000
d,counter,trtllm_generation_tokens_total,150
p,counter,trtllm_kv_cache_reused_blocks,4
p,counter,trtllm_kv_cache_missed_blocks,1
Endpoint,Type,Metric,avg
p,gauge,trtllm_kv_cache_hit_rate,0.99`,
      { framework: 'dynamo-trt', disagg: true },
    );
    expect(result.total_prompt_tokens).toBe(1000);
    expect(result.total_generation_tokens).toBe(150);
    expect(result.server_gpu_cache_hit_rate).toBe(0.74);
  });

  it('reconciles TRT levels against the verified frontend, without reusing decode transfers', () => {
    const csv = `Endpoint,Type,Metric,total,dynamo_component,cache_tier,cache_level
p,counter,trtllm_prompt_cached_tokens,0,prefill
p,counter,trtllm_prompt_cache_hit_tokens,600,prefill,gpu,0
p,counter,trtllm_prompt_cache_hit_tokens,50,prefill,gpu,1
p,counter,trtllm_prompt_cache_hit_tokens,200,prefill,host,2
p,counter,trtllm_prompt_cache_hit_tokens,100,prefill,remote,3
d,counter,trtllm_prompt_cache_hit_tokens,1000,backend,gpu,0
f,counter,dynamo_frontend_output_tokens,100,frontend
Endpoint,Type,Metric,sum
f,histogram,dynamo_frontend_input_sequence_tokens,1000
f,histogram,dynamo_frontend_output_sequence_tokens,100
f,histogram,dynamo_frontend_cached_tokens,948`;
    const context = {
      framework: 'dynamo-trt',
      disagg: true,
      clientPromptTokens: 1000,
      clientGenerationTokens: 100,
    };
    expect(derive(csv, context)).toMatchObject({
      server_cache_tiers_verified: 1,
      server_gpu_cache_hit_rate: 0.65,
      server_cpu_cache_hit_rate: 0.2,
      server_external_cache_hit_rate: 0.3,
    });
    expect(derive(csv.replace('948', '720'), context).server_gpu_cache_hit_rate).toBeNull();
  });

  it('does not substitute TRT blocks or an average lifetime gauge for token reuse', () => {
    const gauge = `Endpoint,Type,Metric,avg,max
p,gauge,trtllm_kv_cache_hit_rate,50,95`;
    expect(derive(gauge).server_gpu_cache_hit_rate).toBeUndefined();
    expect(
      derive(`${gauge}
Endpoint,Type,Metric,total
p,counter,trtllm_kv_cache_reused_blocks_total,3
p,counter,trtllm_kv_cache_missed_blocks,1`).server_gpu_cache_hit_rate,
    ).toBeUndefined();
  });

  it('requires each reporting TokenSpeed tier on every active prefill worker and DP rank', () => {
    const csv = `Endpoint,Type,Metric,total,dp_rank
p,counter,tokenspeed:prompt_tokens,900,0
p,counter,tokenspeed:prompt_tokens,90,1
q,counter,tokenspeed:prompt_tokens,10,0
p,counter,tokenspeed:prefix_prompt_tokens_total,900,0
p,counter,tokenspeed:prefix_prompt_tokens_total,90,1
q,counter,tokenspeed:prefix_prompt_tokens_total,10,0
q,counter,tokenspeed:prefix_prompt_tokens_total,0,1
p,counter,tokenspeed:prefix_device_hit_tokens,600,0
p,counter,tokenspeed:prefix_device_hit_tokens,40,1
q,counter,tokenspeed:prefix_device_hit_tokens,10,0
d,counter,tokenspeed:decode_prefix_prompt_tokens,1000,0
d,counter,tokenspeed:prefix_prompt_tokens,1000,0
d,counter,tokenspeed:generation_tokens,20,0`;
    const options = { framework: 'tokenspeed', disagg: true };
    const deviceOnly = derive(csv, options);
    expect(deviceOnly.server_gpu_cache_hit_rate).toBe(0.65);
    expect(deviceOnly.server_cpu_cache_hit_rate).toBeUndefined();
    const both = `${csv}
p,counter,tokenspeed:prefix_host_hit_tokens,90,0
p,counter,tokenspeed:prefix_host_hit_tokens,10,1
q,counter,tokenspeed:prefix_host_hit_tokens,0,0`;
    const histogram = `${csv}
Endpoint,Type,Metric,max,state
p,gauge,tokenspeed:host_cache_blocks,120,total
Endpoint,Type,Metric,sum,dp_rank
p,histogram,tokenspeed:prefix_host_hit_ratio,90,0
p,histogram,tokenspeed:prefix_host_hit_ratio,10,1
q,histogram,tokenspeed:prefix_host_hit_ratio,0,0`;
    for (const good of [both, histogram]) {
      expect(derive(good, options)).toMatchObject({
        server_gpu_cache_hit_rate: 0.65,
        server_cpu_cache_hit_rate: 0.1,
        server_external_cache_hit_rate: 0.1,
      });
    }
    for (const bad of [
      both.replace('device_hit_tokens,10,0', 'other,10,0'),
      both.replace('host_hit_tokens,0,0', 'other,0,0'),
      both.replace('device_hit_tokens,40,1', 'device_hit_tokens,40,2'),
      both.replace('prefix_prompt_tokens_total,10,0', 'other,10,0'),
      histogram.replace('host_hit_ratio,0,0', 'other,0,0'),
    ]) {
      expect(derive(bad, options)).toMatchObject({
        total_prompt_tokens: 1000,
        total_generation_tokens: 20,
        server_gpu_cache_hit_rate: null,
        server_cpu_cache_hit_rate: null,
        server_external_cache_hit_rate: null,
      });
    }
  });

  it('excludes TokenSpeed decode admissions and uses the Host histogram only when configured', () => {
    const csv = `Endpoint,Type,Metric,total
p,counter,tokenspeed:prompt_tokens,900
d,counter,tokenspeed:prompt_tokens,900
d,counter,tokenspeed:decode_prefix_prompt_tokens_total,1000
p,counter,tokenspeed:prefix_prompt_tokens_total,1000
p,counter,tokenspeed:prefix_device_hit_tokens,650
d,counter,tokenspeed:prefix_prompt_tokens,1000
d,counter,tokenspeed:generation_tokens_total,20
Endpoint,Type,Metric,sum
p,histogram,tokenspeed:prefix_host_hit_ratio,100`;
    const options = { framework: 'tokenspeed', disagg: true };
    const result = derive(csv, options);
    expect(result.total_prompt_tokens).toBe(900);
    expect(result.total_generation_tokens).toBe(20);
    expect(result.server_gpu_cache_hit_rate).toBe(0.65);
    expect(result.server_cpu_cache_hit_rate).toBeUndefined();
    expect(
      derive(
        `${csv}
Endpoint,Type,Metric,max,state
p,gauge,tokenspeed:host_cache_blocks,120,total`,
        options,
      ).server_cpu_cache_hit_rate,
    ).toBe(0.1);
  });

  it('never invents counts or rates from missing or malformed scrapes', () => {
    expect(derive('', { csv: null, clientPromptTokens: 100 })).toEqual({});
    expect(derive('not a CSV')).toEqual({});
    expect(
      derive(`Endpoint,Type,Metric,total
w,counter,vllm:prompt_tokens,NaN
w,counter,vllm:prefix_cache_hits,80
w,counter,vllm:prefix_cache_queries,0`),
    ).toEqual({});
  });
});
