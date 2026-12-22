import { gzipSync } from 'node:zlib';

import { describe, expect, it } from 'bun:test';

import { computeAggregateStats } from './compute-aggregate-stats.js';
import { computeChartSeries } from './compute-chart-series.js';
import { computeRequestTimeline } from './compute-request-timeline.js';
import { computeTraceDerivedPayloads } from './compute-trace-derived.js';

function makeProfileBlob(): Buffer {
  return gzipSync(
    Buffer.from(
      [
        {
          metadata: {
            conversation_id: 'conv-1',
            turn_index: 0,
            worker_id: 'worker-1',
            agent_depth: 0,
            benchmark_phase: 'profiling',
            credit_issued_ns: 1_000,
            request_start_ns: 2_000,
            request_end_ns: 5_000,
          },
          metrics: {
            input_sequence_length: { value: 128, unit: 'tokens' },
            output_sequence_length: { value: 64, unit: 'tokens' },
            time_to_first_token: { value: 20, unit: 'ms' },
            inter_token_latency: { value: 5, unit: 'ms' },
          },
        },
        {
          metadata: {
            conversation_id: 'conv-1',
            turn_index: 1,
            worker_id: 'worker-1',
            agent_depth: 0,
            benchmark_phase: 'profiling',
            credit_issued_ns: 6_000,
            request_start_ns: 7_000,
            request_end_ns: 10_000,
          },
          metrics: {
            input_sequence_length: { value: 256, unit: 'tokens' },
            output_sequence_length: { value: 32, unit: 'tokens' },
            time_to_first_token: { value: 30, unit: 'ms' },
            inter_token_latency: { value: 6, unit: 'ms' },
          },
        },
      ]
        .map((record) => JSON.stringify(record))
        .join('\n'),
    ),
  );
}

function metric(
  values: { start_ns: number; end_ns: number; avg?: number; rate?: number }[],
  labels: Record<string, string> = {},
) {
  return { series: [{ endpoint_url: 'worker.test:8000', labels, timeslices: values }] };
}

function row(worker_id: string, rate: number, source?: string) {
  return {
    endpoint_url: worker_id,
    labels: { worker_id, dynamo_component: worker_id === 'd' ? 'backend' : 'prefill', source },
    timeslices: [{ start_ns: 0, end_ns: 1e9, rate }],
  };
}

function makeServerBlob(): Buffer {
  return gzipSync(
    Buffer.from(
      JSON.stringify({
        warmup_metrics: {
          'vllm:kv_cache_usage_perc': metric([{ start_ns: 0, end_ns: 1e9, avg: 0.1 }]),
          'vllm:prompt_tokens': metric([{ start_ns: 0, end_ns: 1e9, rate: 100 }]),
        },
        metrics: {
          'vllm:kv_cache_usage_perc': metric([
            { start_ns: 10e9, end_ns: 11e9, avg: 0.4 },
            { start_ns: 11e9, end_ns: 12e9, avg: 0.6 },
          ]),
          'vllm:prefix_cache_hits': metric([{ start_ns: 10e9, end_ns: 11e9, rate: 80 }]),
          'vllm:prefix_cache_queries': metric([{ start_ns: 10e9, end_ns: 11e9, rate: 100 }]),
          'vllm:gpu_prefix_cache_hits': metric([{ start_ns: 10e9, end_ns: 11e9, rate: 80 }]),
          'vllm:gpu_prefix_cache_queries': metric([{ start_ns: 10e9, end_ns: 11e9, rate: 100 }]),
          'vllm:num_requests_running': metric([{ start_ns: 10e9, end_ns: 11e9, avg: 3 }]),
          'vllm:num_requests_waiting': metric([{ start_ns: 10e9, end_ns: 11e9, avg: 2 }]),
          'vllm:prompt_tokens': metric([{ start_ns: 10e9, end_ns: 11e9, rate: 900 }]),
          'vllm:generation_tokens': metric([{ start_ns: 10e9, end_ns: 11e9, rate: 450 }]),
        },
      }),
    ),
  );
}

describe('computeTraceDerivedPayloads', () => {
  it('is byte-for-byte JSON equivalent to the independent upload computations', async () => {
    const profileBlob = makeProfileBlob();
    const serverBlob = makeServerBlob();
    const context = { framework: 'dynamo-vllm', disagg: true } as const;

    const [aggregateStats, chartSeries, requestTimeline] = await Promise.all([
      computeAggregateStats({ profileBlob, serverBlob, metricsContext: context }),
      computeChartSeries(serverBlob, context),
      computeRequestTimeline(profileBlob),
    ]);
    const optimized = await computeTraceDerivedPayloads(profileBlob, serverBlob, context);

    expect(Buffer.from(JSON.stringify(optimized.aggregateStats))).toEqual(
      Buffer.from(JSON.stringify(aggregateStats)),
    );
    expect(Buffer.from(JSON.stringify(optimized.chartSeries))).toEqual(
      Buffer.from(JSON.stringify(chartSeries)),
    );
    expect(Buffer.from(JSON.stringify(optimized.requestTimeline))).toEqual(
      Buffer.from(JSON.stringify(requestTimeline)),
    );
  });

  it('retains SGLang KV and device reuse, excluding host, total and warmup (449503)', async () => {
    const counter = (rate: number, cache_source: string) =>
      metric([{ start_ns: 1e9, end_ns: 2e9, rate }], { cache_source }).series[0]!;
    const blob = gzipSync(
      JSON.stringify({
        metrics: {
          'sglang:token_usage': metric([{ start_ns: 1e9, end_ns: 2e9, avg: 0.8 }]),
          'sglang:prompt_tokens': metric([{ start_ns: 1e9, end_ns: 2e9, rate: 100 }]),
          'sglang:cached_tokens': {
            series: [counter(56, 'device'), counter(38, 'host'), counter(94, 'total')],
          },
        },
        warmup_metrics: {
          'sglang:token_usage': metric([{ start_ns: 0, end_ns: 1e9, avg: 0.1 }]),
          'sglang:prompt_tokens': metric([{ start_ns: 0, end_ns: 1e9, rate: 100 }]),
          'sglang:cached_tokens': metric([{ start_ns: 0, end_ns: 1e9, rate: 0 }], {
            cache_source: 'device',
          }),
        },
      }),
    );
    const context = { framework: 'dynamo-sglang', clientPromptTokens: 100 };
    const bounded = await computeTraceDerivedPayloads(null, blob, context);
    const streamed = await computeTraceDerivedPayloads(null, blob, context, {
      maxInMemoryBytes: 1,
    });
    expect(streamed).toEqual(bounded);
    expect(streamed.chartSeries?.kvCacheUsage).toHaveLength(2);
    expect(streamed.aggregateStats.kvCacheUtil).toMatchObject({ n: 1, mean: 0.8 });
    expect(streamed.aggregateStats.prefixCacheHitRate).toMatchObject({ n: 1, mean: 0.56 });
  });

  it('weights P workers by prompt volume, excludes D, and withholds partial coverage', async () => {
    const blob = gzipSync(
      JSON.stringify({
        metrics: {
          'vllm:prompt_tokens': { series: [row('p1', 10), row('p2', 90), row('d', 100)] },
          'vllm:generation_tokens': { series: [row('d', 50)] },
          'vllm:prompt_tokens_by_source': {
            series: [
              row('p1', 10, 'local_cache_hit'),
              row('p2', 9, 'local_cache_hit'),
              row('d', 90, 'local_cache_hit'),
            ],
          },
        },
      }),
    );
    const context = {
      framework: 'dynamo-vllm',
      disagg: true,
      clientPromptTokens: 100,
      clientGenerationTokens: 50,
    };
    const full = await computeTraceDerivedPayloads(null, blob, context, { maxInMemoryBytes: 1 });
    expect(full.aggregateStats.prefixCacheHitRate).toMatchObject({ n: 1, mean: 0.19 });
    const partial = await computeTraceDerivedPayloads(null, blob, {
      ...context,
      clientPromptTokens: 200,
    });
    expect(partial.aggregateStats.prefixCacheHitRate).toBeNull();
  });

  it('produces the same payloads through the oversized streaming path', async () => {
    const profileBlob = makeProfileBlob();
    const serverBlob = makeServerBlob();
    const bounded = await computeTraceDerivedPayloads(profileBlob, serverBlob);
    const streamed = await computeTraceDerivedPayloads(
      profileBlob,
      serverBlob,
      {},
      {
        maxInMemoryBytes: 1,
      },
    );

    expect(streamed).toEqual(bounded);
  });

  it('retains TokenSpeed KV and queue metrics through streamed ingest', async () => {
    const serverBlob = gzipSync(
      JSON.stringify({
        metrics: {
          'tokenspeed:kv_cache_usage_perc': metric([
            { start_ns: 10e9, end_ns: 11e9, avg: 0.25 },
            { start_ns: 11e9, end_ns: 12e9, avg: 0.75 },
          ]),
          'tokenspeed:num_requests_running': metric([{ start_ns: 10e9, end_ns: 11e9, avg: 3 }]),
          'tokenspeed:num_requests_waiting': metric([{ start_ns: 10e9, end_ns: 11e9, avg: 2 }]),
        },
      }),
    );
    const bounded = await computeTraceDerivedPayloads(null, serverBlob);
    const streamed = await computeTraceDerivedPayloads(
      null,
      serverBlob,
      {},
      {
        maxInMemoryBytes: 1,
      },
    );

    expect(streamed).toEqual(bounded);
    expect(streamed.aggregateStats.kvCacheUtil).toMatchObject({ mean: 0.5, n: 2 });
    expect(streamed.aggregateStats.prefixCacheHitRate).toBeNull();
    expect(streamed.chartSeries?.queueDepth[0]).toMatchObject({ running: 3, waiting: 2, total: 5 });
  });

  it('preserves independent malformed-input fallbacks', async () => {
    const profileBlob = makeProfileBlob();
    const malformedServer = Buffer.from('not-gzip');
    const optimized = await computeTraceDerivedPayloads(profileBlob, malformedServer);

    expect(optimized.aggregateStats).toEqual(
      await computeAggregateStats({ profileBlob, serverBlob: malformedServer }),
    );
    expect(optimized.chartSeries).toBeNull();
    expect(optimized.requestTimeline).toEqual(await computeRequestTimeline(profileBlob));
    expect(optimized.warnings).toEqual([
      expect.stringMatching(
        /^server metrics unreadable \(.+\), so the chart series and KV cache and prefix cache stats are empty$/u,
      ),
    ]);
  });

  it('reports an unreadable profile alongside readable server metrics', async () => {
    const derived = await computeTraceDerivedPayloads(Buffer.from('not-gzip'), makeServerBlob());
    expect(derived.aggregateStats.isl).toBeNull();
    expect(derived.chartSeries).not.toBeNull();
    expect(derived.warnings).toEqual([expect.stringMatching(/^profile export unreadable \(/u)]);
  });

  it('has no warnings when every input is readable or absent', async () => {
    const readable = await computeTraceDerivedPayloads(makeProfileBlob(), makeServerBlob());
    const absent = await computeTraceDerivedPayloads(null, null);
    expect(readable.warnings).toEqual([]);
    expect(absent.warnings).toEqual([]);
  });
});
