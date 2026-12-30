import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'bun:test';
import {
  applyAgentxScrape,
  endpointRoles,
  processAgentxProfile,
  recoverAgentxProfile,
} from './agentx-ingest';
import { mapBenchmarkRow } from './benchmark-mapper';
import { createSkipTracker } from './skip-tracker';

function makePoint() {
  return mapBenchmarkRow(
    {
      infmax_model_prefix: 'dsv41flash',
      hw: 'cluster:mi355x-amds',
      framework: 'vllm',
      precision: 'fp4',
      scenario_type: 'agentic-coding',
      conc: 512,
      tp: 8,
      num_requests_successful: 10,
      request_metrics: { tokens: { input: { total: 1000 }, output_actual: { total: 100 } } },
    },
    createSkipTracker(),
  )!;
}

function profileWindow(successes: number, cancelled: number) {
  return Array.from({ length: successes + cancelled }, (_, i) =>
    JSON.stringify({
      metadata: {
        benchmark_phase: 'profiling',
        x_request_id: String(i),
        was_cancelled: i >= successes,
      },
    }),
  );
}

function rejectedResponse(id: string, isl: number) {
  return JSON.stringify({
    metadata: { x_request_id: id, benchmark_phase: 'profiling' },
    error: { type: 'InvalidInferenceResultError', message: 'No content' },
    metrics: { error_isl: { unit: 'tokens', value: isl } },
  });
}

it('counts validated response errors only when normal finishes, sent and prompt tokens close', async () => {
  const csv = Buffer.from(`Endpoint,Type,Metric,total,finished_reason
w,counter,vllm:prompt_tokens,1020,
w,counter,vllm:generation_tokens,102,
w,counter,vllm:request_success,12,length
Endpoint,Type,Metric,count,sum
w,histogram,vllm:request_prompt_tokens,12,1020
w,histogram,vllm:request_generation_tokens,12,102`);
  const lines = Array.from({ length: 12 }, (_, i) =>
    JSON.stringify({
      metadata: { x_request_id: String(i), benchmark_phase: 'profiling' },
      ...(i < 10
        ? { metrics: { usage_prompt_tokens: 100, usage_completion_tokens: 10 } }
        : {
            error: { type: 'InvalidInferenceResultError', message: 'No content' },
            metrics: { error_isl: { unit: 'tokens', value: 10 } },
          }),
    }),
  );
  const proof = { sent: 12, completed: 12, cancelled: 0, errors: 2 };
  for (const variant of [
    'bound',
    'no_log',
    'short',
    'wrong_input',
    'wrong_finish',
    'no_finish',
    'duplicate',
  ]) {
    const point = makePoint();
    Object.assign(point.metrics, { mean_input_tokens: 100, mean_output_tokens_actual: 10 });
    const input =
      variant === 'wrong_finish'
        ? Buffer.from(csv.toString().replace('12,length', '12,abort'))
        : variant === 'no_finish'
          ? Buffer.from(csv.toString().replace('w,counter,vllm:request_success,12,length\n', ''))
          : csv;
    const candidate = applyAgentxScrape(point, {}, input);
    const profile = [...lines];
    if (variant === 'duplicate') profile[11] = profile[10]!;
    if (variant === 'wrong_input') profile[11] = profile[11]!.replace('"value":10', '"value":11');
    const logged =
      variant === 'no_log' ? undefined : variant === 'short' ? { ...proof, sent: 11 } : proof;
    await processAgentxProfile(point.metrics, candidate, profile, { csv: input, logged });
    if (variant === 'bound') {
      expect(point.metrics).toMatchObject({
        server_counter_pair_verified: 1,
        server_phase_response_errors: 2,
        server_phase_cancellations: 0,
        total_prompt_tokens: 1020,
        total_generation_tokens: 102,
      });
      const second = applyAgentxScrape(point, {}, input);
      await processAgentxProfile(point.metrics, second, profile, { csv: input, replay: true });
      expect(point.metrics.server_counter_pair_verified).toBe(1);
    } else expect(point.metrics.server_mixed_window).toBe(1);
  }
});

it('binds rejected responses by exact prompt closure when the export has no finish reasons', async () => {
  const completed = 10;
  const success = Array.from({ length: completed }, (_, i) =>
    JSON.stringify({
      metadata: { x_request_id: String(i), benchmark_phase: 'profiling' },
      metrics: { usage_prompt_tokens: 10000, usage_completion_tokens: 100 },
    }),
  );
  const errorsOnly = { sent: 12, completed: 12, cancelled: 0, errors: 2 };
  const withCancel = { sent: 12, completed: 11, cancelled: 1, errors: 1 };
  const cases: [string, number, number, string[], typeof errorsOnly | undefined, boolean][] = [
    [
      'two rejected',
      100200,
      12,
      [...success, rejectedResponse('a', 100), rejectedResponse('b', 100)],
      errorsOnly,
      true,
    ],
    [
      'rejected input off',
      100200,
      12,
      [...success, rejectedResponse('a', 100), rejectedResponse('b', 101)],
      errorsOnly,
      false,
    ],
    [
      'no phase log',
      100200,
      12,
      [...success, rejectedResponse('a', 100), rejectedResponse('b', 100)],
      undefined,
      false,
    ],
    [
      'rejected and served cancel',
      100600,
      12,
      [...success, rejectedResponse('a', 100)],
      withCancel,
      true,
    ],
    [
      'served cancel without prompt',
      100100,
      12,
      [...success, rejectedResponse('a', 100)],
      withCancel,
      false,
    ],
    [
      'unserved cancel with extra prompt',
      100600,
      11,
      [...success, rejectedResponse('a', 100)],
      withCancel,
      false,
    ],
    [
      'more served than cancelled',
      100600,
      13,
      [...success, rejectedResponse('a', 100)],
      withCancel,
      false,
    ],
  ];
  for (const [name, prompt, count, lines, logged, verified] of cases) {
    const point = makePoint();
    point.config.framework = 'dynamo-sglang';
    Object.assign(point.metrics, { mean_input_tokens: 10000, mean_output_tokens_actual: 100 });
    const csv = Buffer.from(`Endpoint,Type,Metric,total,cache_source
f,counter,dynamo_frontend_output_tokens,1002,
w,counter,sglang:prompt_tokens,${prompt},
w,counter,sglang:generation_tokens,1002,
w,counter,sglang:cached_tokens,60000,device
w,counter,sglang:cached_tokens,30000,host
Endpoint,Type,Metric,count,sum
f,histogram,dynamo_frontend_input_sequence_tokens,${count},${prompt}
f,histogram,dynamo_frontend_output_sequence_tokens,${count},1002`);
    const candidate = applyAgentxScrape(point, {}, csv);
    expect(candidate?.pendingWindow?.finishReasons, name).toBe(false);
    await processAgentxProfile(point.metrics, candidate, lines, { csv, logged });
    if (verified && logged) {
      expect(point.metrics, name).toMatchObject({
        server_counter_pair_verified: 1,
        server_phase_response_errors: logged.errors,
        server_phase_cancellations: logged.cancelled,
        total_prompt_tokens: prompt,
        server_gpu_cache_hit_rate: 60000 / prompt,
        server_cpu_cache_hit_rate: 30000 / prompt,
      });
      expect(point.metrics.server_cache_incomplete, name).toBeUndefined();
    } else {
      expect(point.metrics.server_mixed_window, name).toBe(1);
      expect(point.metrics.server_gpu_cache_hit_rate, name).toBeUndefined();
    }
  }
});

function ingestDynamo(
  framework: string,
  completed: number,
  prompt: number,
  generation: number,
  csv: string,
) {
  const point = makePoint();
  Object.assign(point.config, { framework, disagg: true });
  Object.assign(point.metrics, {
    total_requests_completed: completed,
    mean_input_tokens: prompt / completed,
    mean_output_tokens_actual: generation / completed,
    server_gpu_cache_hit_rate: 0.4448,
    server_external_cache_hit_rate: 0.541,
  });
  applyAgentxScrape(point, {}, Buffer.from(csv));
  return point.metrics;
}

it.each([
  ['publishes the rates beside one extra request', 3842, 638531365, true],
  ['withholds them once the extra requests pass 1%', 3804, 638531365, false],
  ['withholds them once the extra prompt passes 1%', 3842, 632000000, false],
])('%s', (_, completed, clientPrompt, published) => {
  const metrics = ingestDynamo(
    'dynamo-vllm',
    completed,
    clientPrompt,
    3867504,
    `Endpoint,Type,Metric,total,dynamo_component,source
f,counter,dynamo_frontend_output_tokens,3867505,,
p,counter,vllm:prompt_tokens,638911622,prefill,
p,counter,vllm:generation_tokens,3843,prefill,
p,counter,vllm:prompt_tokens_by_source,557691008,prefill,local_cache_hit
p,counter,vllm:prompt_tokens_by_source,63077888,prefill,external_kv_transfer
p,counter,vllm:prompt_tokens_by_source,18142726,prefill,local_compute
d,counter,vllm:prompt_tokens,638915465,backend,
d,counter,vllm:generation_tokens,3867505,backend,
d,counter,vllm:prompt_tokens_by_source,10690560,backend,local_cache_hit
d,counter,vllm:prompt_tokens_by_source,628221062,backend,external_kv_transfer
d,counter,vllm:prompt_tokens_by_source,3843,backend,local_compute
Endpoint,Type,Metric,count,sum
f,histogram,dynamo_frontend_input_sequence_tokens,3843,638915465
f,histogram,dynamo_frontend_output_sequence_tokens,3843,3867505`,
  );
  expect(metrics.server_mixed_window).toBe(published ? undefined : 1);
  expect(metrics.server_cache_worker_excess_requests).toBe(published ? 1 : undefined);
  expect(metrics.server_gpu_cache_hit_rate).toBe(published ? 557691008 / 638911622 : undefined);
  expect(metrics.server_external_cache_hit_rate).toBe(published ? 63077888 / 638911622 : undefined);
});

it('withholds the rates when the prefill workers also served the warmup', () => {
  const metrics = ingestDynamo(
    'dynamo-sglang',
    3250,
    355622603,
    3061231,
    `Endpoint,Type,Metric,total,engine_type,cache_source
f,counter,dynamo_frontend_output_tokens,3061232,,
p,counter,sglang:prompt_tokens,372485255,prefill,
p,counter,sglang:generation_tokens,3426,prefill,
p,counter,sglang:cached_tokens,339311680,prefill,device
p,counter,sglang:cached_tokens,2073216,prefill,host
d,counter,sglang:prompt_tokens,355761531,decode,
d,counter,sglang:generation_tokens,3061232,decode,
Endpoint,Type,Metric,count,sum,engine_type
f,histogram,dynamo_frontend_input_sequence_tokens,3251,355761531,
f,histogram,dynamo_frontend_output_sequence_tokens,3251,3061232,
p,histogram,sglang:prompt_tokens_histogram,3426,372485255,prefill
d,histogram,sglang:generation_tokens_histogram,3251,3061232,decode`,
  );
  expect(metrics).toMatchObject({ server_mixed_window: 1, server_cache_incomplete: 1 });
  expect(metrics.server_gpu_cache_hit_rate).toBeUndefined();
});

it('requires the trace to account for the extra Dynamo frontend requests', async () => {
  const completed = 907;
  function ingest(count: number, sum: number) {
    const point = makePoint();
    point.config.framework = 'dynamo-sglang';
    Object.assign(point.metrics, {
      total_requests_completed: completed,
      mean_input_tokens: 926332058 / completed,
      mean_output_tokens_actual: 10044011 / completed,
    });
    const csv = Buffer.from(`Endpoint,Type,Metric,total,cache_source
f,counter,dynamo_frontend_output_tokens,10106748,
w,counter,sglang:prompt_tokens,928608950,
w,counter,sglang:generation_tokens,10107357,
w,counter,sglang:cached_tokens,510921600,device
w,counter,sglang:cached_tokens,364188480,host
Endpoint,Type,Metric,count,sum
f,histogram,dynamo_frontend_input_sequence_tokens,920,928608950
f,histogram,dynamo_frontend_output_sequence_tokens,${count},${sum}`);
    const candidate = applyAgentxScrape(point, {}, csv);
    return { metrics: point.metrics, candidate, csv };
  }
  const { metrics, candidate } = ingest(920, 10106748);
  expect(candidate?.histogram?.histogramCount).toBe(920);
  expect(metrics).toMatchObject({ server_mixed_window: 1, server_cache_incomplete: 1 });
  expect(metrics.server_counter_pair_verified).toBeUndefined();
  expect(metrics.server_gpu_cache_hit_rate).toBeUndefined();
  expect(metrics.server_external_cache_hit_rate).toBeUndefined();
  expect(ingest(907, 10106748).metrics.server_counter_pair_verified).toBe(1);
  expect(ingest(920, 10106749).metrics.server_counter_pair_verified).toBe(1);
  for (const n of [12, 13]) {
    const sample = ingest(920, 10106748);
    await processAgentxProfile(sample.metrics, sample.candidate, profileWindow(completed, n));
    expect(sample.metrics.server_counter_pair_verified).toBe(n === 13 ? 1 : undefined);
    expect(sample.metrics.server_mixed_window).toBe(n === 13 ? undefined : 1);
    expect(sample.metrics.total_prompt_tokens).toBe(928608950);
    if (n === 13) expect(sample.metrics.server_gpu_cache_hit_rate).toBeGreaterThan(0);
  }
  const profile = profileWindow(completed, 0);
  const fresh = ingest(920, 10106748);
  await processAgentxProfile(fresh.metrics, fresh.candidate, profile, {
    csv: fresh.csv,
    logged: 13,
  });
  expect(fresh.metrics.server_counter_pair_verified).toBe(1);
  expect(fresh.metrics.server_phase_cancellations).toBe(13);
  const proof = {
    server_phase_cancellations: 13,
    server_phase_fingerprint: fresh.metrics.server_phase_fingerprint,
  };
  for (const change of ['none', 'profile', 'csv', 'count']) {
    const replay = ingest(920, 10106748);
    Object.assign(replay.metrics, proof);
    if (change === 'count') replay.metrics.server_phase_cancellations = 14;
    const csv = change === 'csv' ? Buffer.concat([fresh.csv, Buffer.from('\n')]) : fresh.csv;
    const lines = change === 'profile' ? profile.toReversed() : profile;
    await processAgentxProfile(replay.metrics, replay.candidate, lines, { csv, replay: true });
    expect(replay.metrics.server_counter_pair_verified).toBe(change === 'none' ? 1 : undefined);
  }
  for (const logged of [null, 0, 12, 14]) {
    const conflict = ingest(920, 10106748);
    await processAgentxProfile(conflict.metrics, conflict.candidate, profileWindow(completed, 13), {
      csv: conflict.csv,
      logged,
    });
    expect(conflict.metrics.server_mixed_window).toBe(1);
  }
});

it('uses a matched frontend start count or independent TRT prefill finishes to reject extra input', () => {
  const header = 'Endpoint,Type,Metric,total,engine_type';
  const checkWindow = (frontend: boolean, n: number) => {
    const point = makePoint();
    Object.assign(point.config, {
      framework: frontend ? 'dynamo-sglang' : 'dynamo-trt',
      disagg: true,
    });
    Object.assign(point.metrics, { mean_input_tokens: 100, mean_output_tokens_actual: 10 });
    const workers = frontend
      ? [`f,counter,dynamo_frontend_requests_started,${n},`]
      : [
          'p,counter,trtllm_prompt_tokens,1005,prefill',
          'p,counter,trtllm_generation_tokens,11,prefill',
          `p,counter,trtllm_request_success,${n},prefill`,
          'd,counter,trtllm_generation_tokens,90,decode',
        ];
    const csv = Buffer.from(
      [
        header,
        ...workers,
        `f,counter,dynamo_frontend_output_tokens,${frontend ? 101 : 70},`,
        'Endpoint,Type,Metric,count,sum',
        'f,histogram,dynamo_frontend_input_sequence_tokens,11,1005',
        'f,histogram,dynamo_frontend_output_sequence_tokens,9,94',
      ].join('\n'),
    );
    applyAgentxScrape(point, {}, csv);
    return point.metrics;
  };
  for (const frontend of [true, false]) {
    expect(checkWindow(frontend, 11)).toMatchObject({
      server_mixed_window: 1,
      server_cache_incomplete: 1,
      total_prompt_tokens: 1005,
    });
    expect(checkWindow(frontend, 10).server_counter_pair_verified).toBe(1);
  }
});

describe('AgentX endpoint identities', () => {
  const csv = Buffer.from(`Endpoint,Type,Metric,total,cache_source
w1:6100,counter,sglang:prompt_tokens,960
w1:6100,counter,sglang:generation_tokens,96
w1:6100,counter,sglang:cached_tokens,480,device
http://w2:6100/metrics,counter,sglang:prompt_tokens,40
http://w2:6100/metrics,counter,sglang:generation_tokens,4
http://w2:6100/metrics,counter,sglang:cached_tokens,0,device`);
  function ingest(roles: Record<string, unknown>) {
    const point = makePoint();
    point.config.framework = 'sglang';
    applyAgentxScrape(
      point,
      {
        server_metrics_metadata: { version: 1, endpoint_roles: roles },
        request_metrics: { tokens: { input: { total: 1000 }, output_actual: { total: 100 } } },
      },
      csv,
    );
    return point.metrics;
  }
  it('keeps an aggregate worker also named as the frontend under a different spelling', () => {
    for (const roles of [
      { ' W2.:6100 ': 'router', 'w2:6100': 'agg' },
      { 'w2:6100': 'combined', ' HTTPS://W2.:6100/metrics ': 'frontend' },
    ]) {
      expect(
        endpointRoles({ server_metrics_metadata: { version: 1, endpoint_roles: roles } }),
      ).toEqual({
        'w2:6100': 'combined',
      });
      expect(ingest(roles)).toMatchObject({
        total_prompt_tokens: 1000,
        total_generation_tokens: 100,
        server_counter_pair_verified: 1,
        server_gpu_cache_hit_rate: 0.48,
      });
    }
  });
  it('does not verify a short pair when only a conflicting router hint survived aliasing', () => {
    const held = ingest({ 'w2:6100': 'router' });
    expect(held.server_counter_pair_verified).toBeUndefined();
    expect(held.server_gpu_cache_hit_rate).toBeUndefined();
    expect(held.server_cache_incomplete).toBe(1);
  });
  it('normalizes legacy hosts before resolving conflicts, without merging ports or redacted hosts', () => {
    expect(
      endpointRoles({
        server_metrics: {
          sources: [
            { id: 'engine| HTTP://W2.:6100/metrics', role: 'prefill' },
            { id: 'engine|w2:6100 ', role: 'decode' },
            { id: 'engine|W2.:6200', role: 'decode' },
            { id: 'engine|***REDACTED***:6200', role: 'prefill' },
          ],
        },
      }),
    ).toEqual({ 'w2:6100': 'unknown', 'w2:6200': 'decode' });
  });
});

function run(legacy: Record<string, number>, generation: number, extra = '', disagg = false) {
  const point = makePoint();
  point.config.disagg = disagg;
  Object.assign(point.metrics, legacy);
  applyAgentxScrape(
    point,
    { request_metrics: { tokens: { input: { total: 1000 }, output_actual: { total: 100 } } } },
    Buffer.from(`Endpoint,Type,Metric,total,source
w,counter,vllm:prompt_tokens,1002
w,counter,vllm:generation_tokens,${generation}
${extra}`),
  );
  return point.metrics;
}
const warmHistogram = `Endpoint,Type,Metric,total
w,counter,vllm:prompt_tokens,2000
w,counter,vllm:generation_tokens,100
Endpoint,Type,Metric,count,sum
w,histogram,vllm:request_prompt_tokens,11,1017
w,histogram,vllm:request_generation_tokens,11,101`;

const trace = [
  JSON.stringify({
    metadata: { benchmark_phase: 'warmup' },
    metrics: { usage_prompt_tokens: 17, usage_completion_tokens: 1 },
  }),
  ...Array.from({ length: 10 }, () =>
    JSON.stringify({
      metadata: { benchmark_phase: 'profiling' },
      metrics: { usage_prompt_tokens: 100, usage_completion_tokens: 10 },
    }),
  ),
];

async function recover(csv: string, lines = trace, disagg = false, framework = 'vllm') {
  const point = makePoint();
  point.config.disagg = disagg;
  point.config.framework = framework;
  Object.assign(point.metrics, { server_gpu_cache_hit_rate: 0.75, server_cache_tiers_verified: 1 });
  const candidate = applyAgentxScrape(
    point,
    {
      request_metrics: { tokens: { input: { total: 1000 }, output_actual: { total: 100 } } },
    },
    Buffer.from(csv),
  );
  if (candidate) await recoverAgentxProfile(point.metrics, candidate, lines);
  return point.metrics;
}

describe('completed usage shares the strict profile stream', () => {
  const base = {
    total_requests_completed: 10,
    mean_input_tokens: 100,
    mean_output_tokens_actual: 10,
  };
  const physical = {
    ...base,
    total_prompt_tokens: 2000,
    total_generation_tokens: 170,
    server_metrics_ingest_version: 1,
  };
  const response = {
    server_response_prompt_tokens: 1000,
    server_response_generation_tokens: 100,
    server_response_requests: 10,
  };
  const candidate = {
    completed: 10,
    csvPromptTokens: 1017,
    csvGenerationTokens: 101,
    clientPromptTokens: 1000,
    clientGenerationTokens: 100,
  };
  const cancelled = JSON.stringify({
    metadata: { benchmark_phase: 'profiling', was_cancelled: true },
  });

  it('drains a one-shot iterator after strict rejection without replacing the physical pair', async () => {
    const metrics = { ...physical };
    await processAgentxProfile(metrics, candidate, [cancelled, ...trace].values());
    expect(metrics).toEqual({ ...physical, ...response });
    const raw = { ...base };
    await processAgentxProfile(raw, undefined, trace);
    expect(raw).toEqual({ ...base, ...response });
  });

  it('does not accept a valid prefix before trailing invalid data or a stream failure', async () => {
    const metrics = { ...physical };
    await processAgentxProfile(metrics, candidate, [cancelled, ...trace, '{']);
    expect(metrics).toEqual(physical);
    async function* broken() {
      yield cancelled;
      yield* trace;
      throw new Error('truncated trace');
    }
    await expect(processAgentxProfile(metrics, candidate, broken())).rejects.toThrow(
      'truncated trace',
    );
    expect(metrics).toEqual(physical);
  });

  it('omits response usage when strict validation verifies the physical pair', async () => {
    const metrics = { ...physical };
    await processAgentxProfile(metrics, candidate, trace);
    expect(metrics).toEqual({
      ...physical,
      total_prompt_tokens: 1000,
      total_generation_tokens: 100,
      server_counter_pair_verified: 1,
      server_warmup_requests_excluded: 1,
      server_cache_incomplete: 1,
    });
  });
});

describe('aborted requests in a measured generation window', () => {
  it('recovers matched MORI request counts without token histograms only on exact phase closure', async () => {
    const csv = `Endpoint,Type,Metric,total,engine_type
p,counter,sglang:prompt_tokens,1017,prefill
d,counter,sglang:generation_tokens,101,decode
p,counter,sglang:num_requests,11,prefill
d,counter,sglang:num_requests,11,decode
Endpoint,Type,Metric,count,sum,engine_type
p,histogram,sglang:e2e_request_latency_seconds,11,1,prefill
d,histogram,sglang:e2e_request_latency_seconds,11,1,decode`;
    expect(await recover(csv, trace, true, 'mori-sglang')).toMatchObject({
      total_prompt_tokens: 1000,
      total_generation_tokens: 100,
      server_warmup_requests_excluded: 1,
      server_counter_pair_verified: 1,
      server_cache_incomplete: 1,
    });
    expect(await recover(csv.replaceAll(',11,', ',12,'), trace, true, 'mori-sglang')).toMatchObject(
      { server_mixed_window: 1 },
    );
    expect(await recover(csv.replace('1017', '1018'), trace, true, 'mori-sglang')).toMatchObject({
      server_mixed_window: 1,
    });
    const frontend = csv.replace(
      'Endpoint,Type,Metric,count,sum,engine_type',
      'f,counter,dynamo_frontend_input_sequence_tokens,1000,\nf,counter,dynamo_frontend_output_tokens,100,\nEndpoint,Type,Metric,count,sum,engine_type',
    );
    const retained = await recover(frontend, trace, true, 'mori-sglang');
    expect(retained).toMatchObject({
      total_prompt_tokens: 1000,
      total_generation_tokens: 100,
      server_counter_pair_verified: 1,
      server_gpu_cache_hit_rate: 0.75,
      server_cache_worker_excess_requests: 1,
    });
    expect(retained.server_cache_incomplete).toBeUndefined();
    expect(retained.server_warmup_requests_excluded).toBeUndefined();
  });
  it('binds mismatched SGLang legs to their own sums or matching MORI event counts', async () => {
    const base = `Endpoint,Type,Metric,total,engine_type
p,counter,sglang:prompt_tokens,1002,prefill
d,counter,sglang:generation_tokens,101,decode
p,counter,sglang:num_requests,12,prefill
d,counter,sglang:num_requests,11,decode
Endpoint,Type,Metric,count,sum,engine_type
p,histogram,sglang:e2e_request_latency_seconds,12,1,prefill
d,histogram,sglang:e2e_request_latency_seconds,11,1,decode
p,histogram,sglang:prompt_tokens_histogram,12,1002,prefill
d,histogram,sglang:generation_tokens_histogram,11,101,decode`;
    const measureLegs = (framework: string, csv = base) => {
      const point = makePoint();
      Object.assign(point.config, { framework, disagg: true });
      Object.assign(point.metrics, { mean_input_tokens: 100, mean_output_tokens_actual: 10 });
      return applyAgentxScrape(point, {}, Buffer.from(csv));
    };
    expect(measureLegs('sglang')?.splitPopulation).toBe(true);
    for (const n of [1, 2]) {
      const point = makePoint();
      Object.assign(point.config, { framework: 'sglang', disagg: true });
      Object.assign(point.metrics, { mean_input_tokens: 100, mean_output_tokens_actual: 10 });
      const candidate = applyAgentxScrape(point, {}, Buffer.from(base));
      await processAgentxProfile(point.metrics, candidate, profileWindow(10, n));
      expect(point.metrics.server_counter_pair_verified).toBe(n === 2 ? 1 : undefined);
    }
    const longer = base.replace('12,1002,prefill', '14,1102,prefill');
    expect(measureLegs('sglang', longer)?.splitPopulation).toBeUndefined();
    expect(measureLegs('mori-sglang', longer)?.splitPopulation).toBe(true);
    expect(
      measureLegs('mori-sglang', longer.replace('12,1,prefill', '11,1,prefill'))?.splitPopulation,
    ).toBeUndefined();
  });
  it('separates additional prefill work from a complete decode window', async () => {
    const split = `Endpoint,Type,Metric,total,engine_type
p,counter,vllm:prompt_tokens,1003,prefill
p,counter,vllm:generation_tokens,11,prefill
p,counter,vllm:prefix_cache_hits,800,prefill
d,counter,vllm:prompt_tokens,1014,decode
d,counter,vllm:generation_tokens,101,decode
Endpoint,Type,Metric,count,sum,engine_type
p,histogram,vllm:request_prompt_tokens,11,1014,prefill
d,histogram,vllm:request_prompt_tokens,10,1000,decode
d,histogram,vllm:request_generation_tokens,10,100,decode`;
    const { metrics, candidate } = check(split);
    expect(candidate?.splitPopulation).toBe(true);
    await processAgentxProfile(metrics, candidate, trace);
    expect(metrics).toMatchObject({
      server_mixed_window: 1,
      server_cache_incomplete: 1,
      server_response_requests: 10,
    });
    expect(metrics.server_counter_pair_verified).toBeUndefined();
    expect(
      check(split.replace('11,1014,prefill', '11,1015,prefill')).candidate?.splitPopulation,
    ).toBeUndefined();
    const independent = check(
      split.replace(
        'Endpoint,Type,Metric,count,sum,engine_type',
        'f,counter,dynamo_frontend_input_sequence_tokens,1000,\nf,counter,dynamo_frontend_output_tokens,100,\nEndpoint,Type,Metric,count,sum,engine_type',
      ),
    );
    expect(independent.metrics).toMatchObject({
      server_counter_pair_verified: 1,
      server_gpu_cache_hit_rate: 800 / 1003,
      server_cache_worker_excess_requests: 1,
    });
    expect(independent.metrics.server_cache_incomplete).toBeUndefined();
  });
  const csv = `Endpoint,Type,Metric,total,engine_type,finished_reason
p,counter,vllm:prompt_tokens,1000,prefill
p,counter,vllm:generation_tokens,13,prefill
p,counter,vllm:prefix_cache_hits,800,prefill
d,counter,vllm:prompt_tokens,1000,decode
d,counter,vllm:generation_tokens,101,decode
d,counter,vllm:request_success,11,decode,length
d,counter,vllm:request_success,1,decode,abort
Endpoint,Type,Metric,count,sum,engine_type
p,histogram,vllm:request_prompt_tokens,13,1013,prefill
d,histogram,vllm:request_generation_tokens,12,101,decode`;
  const combined = csv.replaceAll(/^p,.*\n/gmu, '').replaceAll('decode', 'combined');
  function check(data = csv, disagg = true) {
    const point = makePoint();
    point.config.disagg = disagg;
    Object.assign(point.metrics, {
      mean_input_tokens: 100,
      mean_output_tokens_actual: 10,
      server_gpu_cache_hit_rate: 0.7,
    });
    const candidate = applyAgentxScrape(point, {}, Buffer.from(data));
    return { candidate, metrics: point.metrics };
  }
  it('retains measured totals and completed usage without inferring warmup or requiring excess prompt tokens', async () => {
    for (const data of [csv, combined]) {
      for (const observation of [
        data,
        data.replaceAll(/^d,.*$/gmu, (line) => `${line}\nmirror${line.slice(1)}`),
      ]) {
        const { candidate, metrics } = check(observation, data === csv);
        expect(candidate?.abortWitness).toBe(true);
        await processAgentxProfile(metrics, candidate, trace);
        expect(metrics).toMatchObject({
          total_prompt_tokens: 1000,
          total_generation_tokens: 101,
          server_mixed_window: 1,
          server_cache_incomplete: 1,
          server_response_prompt_tokens: 1000,
          server_response_generation_tokens: 100,
          server_response_requests: 10,
        });
        expect(metrics.server_counter_pair_verified).toBeUndefined();
        expect(metrics.server_gpu_cache_hit_rate).toBeUndefined();
        expect(metrics.server_warmup_requests_excluded).toBeUndefined();
      }
    }
  });
  it('accepts only a complete cancellation budget for measured aborts', async () => {
    for (const lines of [
      profileWindow(10, 1),
      profileWindow(10, 2),
      [...profileWindow(10, 2), '{'],
    ]) {
      const { metrics, candidate } = check(combined, false);
      await processAgentxProfile(metrics, candidate, lines);
      expect(metrics.server_counter_pair_verified).toBe(lines.length === 12 ? 1 : undefined);
    }
    const { metrics, candidate } = check(combined, false);
    async function* brokenWindow() {
      yield* profileWindow(metrics.total_requests_completed, 2);
      throw new Error('truncated');
    }
    await expect(processAgentxProfile(metrics, candidate, brokenWindow())).rejects.toThrow(
      'truncated',
    );
    expect(metrics.server_mixed_window).toBe(1);
  });
  it('keeps the cancellation budget beside a failed request but grants the failure no allowance', async () => {
    const input = Buffer.from(combined);
    const failure = JSON.stringify({
      metadata: { benchmark_phase: 'profiling', x_request_id: 'failed', was_cancelled: false },
      error: { type: 'ClientOSError', message: 'Cannot write to closing transport' },
    });
    const rejected = JSON.stringify({
      metadata: { benchmark_phase: 'profiling', x_request_id: 'rejected' },
      error: { type: 'InvalidInferenceResultError', message: 'No content' },
      metrics: { error_isl: { unit: 'tokens', value: 10 } },
    });
    const proof = { sent: 13, completed: 11, cancelled: 2, errors: 1, requestErrors: 1 };
    const ingest = async (
      lines: string[],
      phase: Parameters<typeof processAgentxProfile>[3],
      stored: Record<string, number> = {},
    ) => {
      const point = makePoint();
      Object.assign(
        point.metrics,
        { mean_input_tokens: 100, mean_output_tokens_actual: 10 },
        stored,
      );
      const candidate = applyAgentxScrape(point, {}, input);
      await processAgentxProfile(point.metrics, candidate, lines, phase);
      return point.metrics;
    };
    const requests = [...profileWindow(10, 0), failure];
    const bound = await ingest(requests, { csv: input, logged: proof });
    expect(bound).toMatchObject({
      server_counter_pair_verified: 1,
      server_phase_cancellations: 2,
      server_phase_request_errors: 1,
    });
    expect(bound).not.toHaveProperty('server_phase_response_errors');
    const cases: [string[], typeof proof][] = [
      [requests, { ...proof, sent: 12, cancelled: 1 }],
      [profileWindow(10, 0), proof],
      [[...requests, rejected], { ...proof, sent: 14, completed: 12, errors: 2 }],
    ];
    for (const [lines, logged] of cases) {
      const withheld = await ingest(lines, { csv: input, logged });
      expect(withheld.server_mixed_window).toBe(1);
    }
    const replay = await ingest(requests, { csv: input, replay: true }, bound);
    expect(replay.server_counter_pair_verified).toBe(1);
    const unbound = { ...bound };
    delete unbound.server_phase_request_errors;
    const stale = await ingest(requests, { csv: input, replay: true }, unbound);
    expect(stale.server_mixed_window).toBe(1);
  });
  it('keeps verified frontend totals and flags reuse from an aborted worker window', () => {
    const frontend = csv.replace(
      'Endpoint,Type,Metric,count,sum,engine_type',
      'f,counter,dynamo_frontend_input_sequence_tokens,1000,\nf,counter,dynamo_frontend_output_tokens,100,\nEndpoint,Type,Metric,count,sum,engine_type',
    );
    const { metrics } = check(frontend);
    expect(metrics).toMatchObject({
      total_prompt_tokens: 1000,
      total_generation_tokens: 100,
      server_counter_pair_verified: 1,
      server_gpu_cache_hit_rate: 0.8,
      server_cache_worker_excess_requests: 2,
    });
    expect(metrics.server_cache_incomplete).toBeUndefined();
    expect(metrics.server_mixed_window).toBeUndefined();
    const clean = check(frontend.replace('decode,abort', 'decode,stop')).metrics;
    expect(clean.server_gpu_cache_hit_rate).toBe(0.8);
    expect(clean.server_cache_worker_excess_requests).toBeUndefined();
    const overlong = check(
      `${frontend.replace(
        'f,counter,dynamo_frontend_input_sequence_tokens,1000,',
        'f,counter,dynamo_frontend_requests_started,11,',
      )}\nf,histogram,dynamo_frontend_input_sequence_tokens,11,1010,`,
    ).metrics;
    expect(overlong).toMatchObject({ server_mixed_window: 1, server_cache_incomplete: 1 });
    expect(overlong.server_cache_worker_excess_requests).toBeUndefined();
  });
  it('does not use a mismatched count, sum, engine, reason or insufficient normal finishes', () => {
    for (const data of [
      csv.replace('12,101', '13,101'),
      csv.replace('12,101', '12,102'),
      csv.replace('decode,abort', 'decode,stop'),
      csv.replace('decode,abort', 'prefill,abort'),
      csv.replace('d,counter,vllm:request_success,1,', 'other,counter,vllm:request_success,1,'),
      csv
        .replace('11,decode,length', '9,decode,length')
        .replace('1,decode,abort', '3,decode,abort'),
    ]) {
      const { candidate, metrics } = check(data);
      expect(candidate?.abortWitness).toBeUndefined();
      expect(metrics.server_counter_pair_verified).toBe(1);
      expect(metrics.server_mixed_window).toBeUndefined();
    }
  });
});

describe('warmup inside the coverage tolerance', () => {
  const split = `Endpoint,Type,Metric,total,engine_type
p,counter,vllm:prompt_tokens,1006,prefill
p,counter,vllm:generation_tokens,11,prefill
p,counter,vllm:prefix_cache_queries,1006,prefill
p,counter,vllm:prefix_cache_hits,900,prefill
d,counter,vllm:prompt_tokens,1017,decode
d,counter,vllm:generation_tokens,101,decode
Endpoint,Type,Metric,count,sum,engine_type
p,histogram,vllm:request_prompt_tokens,11,1017,prefill
d,histogram,vllm:request_prompt_tokens,11,1017,decode
p,histogram,vllm:request_generation_tokens,11,11,prefill
d,histogram,vllm:request_generation_tokens,11,101,decode`;

  it.each([
    [10, 11],
    [20, 17],
  ])(
    'checks the longer window when bootstrap debits hide the prompt excess (%i requests, %i warmup tokens)',
    async (completed, warmup) => {
      const input = completed * 100;
      const output = completed * 10;
      const count = completed + 1;
      const measured = input + warmup - count;
      const csv = split
        .replaceAll('1006,prefill', `${measured},prefill`)
        .replaceAll('11,prefill', `${count},prefill`)
        .replaceAll(',11,', `,${count},`)
        .replaceAll('1017', String(input + warmup))
        .replaceAll('101,decode', `${output + 1},decode`);
      const point = makePoint();
      point.config.disagg = true;
      Object.assign(point.metrics, {
        total_requests_completed: completed,
        mean_input_tokens: 100,
        mean_output_tokens_actual: 10,
      });
      const candidate = applyAgentxScrape(point, {}, Buffer.from(csv));
      expect(point.metrics).toMatchObject({
        total_prompt_tokens: measured,
        total_generation_tokens: output + 1,
        server_mixed_window: 1,
        server_cache_incomplete: 1,
      });
      expect(point.metrics.server_counter_pair_verified).toBeUndefined();
      expect(point.metrics.server_gpu_cache_hit_rate).toBeUndefined();
      await processAgentxProfile(point.metrics, candidate, [
        trace[0]!.replace('17', String(warmup)),
        ...Array.from({ length: completed }, () => trace[1]!),
      ]);
      expect(point.metrics).toMatchObject({
        total_prompt_tokens: input,
        total_generation_tokens: output,
        server_request_histogram_verified: 1,
        server_warmup_requests_excluded: 1,
        server_counter_pair_verified: 1,
        server_cache_incomplete: 1,
      });
      expect(point.metrics.server_gpu_cache_hit_rate).toBeUndefined();
    },
  );

  it.each([
    [1017, 100, 1000, 99],
    [1000, 101, 983, 100],
    [1100, 100, 1000, 99],
  ])(
    'checks exact response usage when only one axis runs high (%i/%i)',
    async (prompt, output, expectedIn, expectedOut) => {
      const csv = `Endpoint,Type,Metric,total
w,counter,vllm:prompt_tokens,${prompt}
w,counter,vllm:generation_tokens,${output}`;
      const lines = [...trace];
      lines[0] = trace[0]!.replace('17', String(prompt - expectedIn));
      lines[1] = JSON.stringify({
        metadata: { benchmark_phase: 'profiling' },
        metrics: {
          usage_prompt_tokens: expectedIn - 900,
          usage_completion_tokens: expectedOut - 90,
        },
      });
      expect(await recover(csv, lines)).toMatchObject({
        total_prompt_tokens: expectedIn,
        total_generation_tokens: expectedOut,
        server_counter_pair_verified: 1,
        server_warmup_requests_excluded: 1,
        server_cache_incomplete: 1,
      });
    },
  );

  it('keeps measured counters but withholds verification and cache until both phases close', async () => {
    for (const lines of [
      [],
      [...trace, '{'],
      trace.slice(1),
      [trace[0]!.replace('17', '16'), ...trace.slice(1)],
    ]) {
      const held = await recover(split, lines, true);
      expect(held).toMatchObject({
        total_prompt_tokens: 1006,
        total_generation_tokens: 101,
        server_mixed_window: 1,
        server_cache_incomplete: 1,
      });
      expect(held.server_counter_pair_verified).toBeUndefined();
      expect(held.server_gpu_cache_hit_rate).toBeUndefined();
      expect(held.server_cache_hit_rate_source).toBeUndefined();
    }
    const result = await recover(split, trace, true);
    expect(result).toMatchObject({
      total_prompt_tokens: 1000,
      total_generation_tokens: 100,
      server_counter_pair_verified: 1,
      server_warmup_requests_excluded: 1,
      server_request_histogram_verified: 1,
      server_cache_incomplete: 1,
    });
    expect(result.server_mixed_window).toBeUndefined();
    expect(result.server_gpu_cache_hit_rate).toBeUndefined();
  });

  for (const endpoint of ['p', 'd']) {
    const mirrored = split.replaceAll(
      new RegExp(`^${endpoint},.*$`, 'gmu'),
      (line) => `${line}\nmirror${line.slice(1)}`,
    );
    it(`counts a mirrored ${endpoint} leg only once for warmup and cache`, async () => {
      const held = await recover(mirrored, [], true);
      expect(held.server_mixed_window).toBe(1);
      expect(held.server_counter_pair_verified).toBeUndefined();
      expect(held.server_gpu_cache_hit_rate).toBeUndefined();
      const result = await recover(mirrored, trace, true);
      expect(result).toMatchObject({
        total_prompt_tokens: 1000,
        total_generation_tokens: 100,
        server_counter_pair_verified: 1,
        server_request_histogram_verified: 1,
        server_warmup_requests_excluded: 1,
        server_cache_incomplete: 1,
      });
      expect(result.server_gpu_cache_hit_rate).toBeUndefined();
    });

    it(`withholds conflicting ${endpoint} histogram copies regardless of order`, async () => {
      const axis = endpoint === 'p' ? 'prompt' : 'generation';
      for (const source of [endpoint, 'mirror']) {
        const prefix = `${source},histogram,vllm:request_${axis}_tokens,11,`;
        for (const replacement of [prefix.replace(',11,', ',12,'), `${prefix}2`]) {
          const result = await recover(mirrored.replace(prefix, replacement), trace, true);
          expect(result.server_counter_pair_verified).toBeUndefined();
          expect(result.server_request_histogram_verified).toBeUndefined();
          expect(result.server_mixed_window).toBeUndefined();
          expect(result.server_token_coverage_mismatch).toBe(1);
          expect(result.server_cache_incomplete).toBe(1);
          expect(result.server_gpu_cache_hit_rate).toBeUndefined();
        }
      }
    });

    it(`uses the only reported ${endpoint} histogram regardless of mirror order`, async () => {
      for (const source of [endpoint, 'mirror']) {
        const one = mirrored.replaceAll(new RegExp(`^${source},histogram,.*$`, 'gmu'), '');
        const held = await recover(one, [], true);
        expect(held.server_mixed_window).toBe(1);
        const verified = await recover(one, trace, true);
        expect(verified.server_counter_pair_verified).toBe(1);
        expect(verified.server_warmup_requests_excluded).toBe(1);
        const ordinary = await recover(one.replaceAll('11,101,decode', '10,101,decode'), [], true);
        expect(ordinary.server_counter_pair_verified).toBe(1);
        expect(ordinary.server_token_coverage_mismatch).toBeUndefined();
      }
    });

    it(`keeps independent frontend totals but not cache from conflicting ${endpoint} copies`, async () => {
      const csv = mirrored.replace(
        /^mirror,histogram,(?<metric>[^,]+),11,/mu,
        'mirror,histogram,$<metric>,12,',
      );
      const result = await recover(
        `${csv}
Endpoint,Type,Metric,total
f,counter,dynamo_frontend_input_sequence_tokens,1000
f,counter,dynamo_frontend_output_tokens,100`,
        [],
        true,
        'dynamo-vllm',
      );
      expect(result).toMatchObject({
        total_prompt_tokens: 1000,
        total_generation_tokens: 100,
        server_counter_pair_verified: 1,
        server_cache_incomplete: 1,
      });
      expect(result.server_gpu_cache_hit_rate).toBeUndefined();
    });
  }

  it('does not infer a mixed window from ordinary drift, mismatched counts or unrelated worker histograms', async () => {
    for (const csv of [
      split.replace('11,101,decode', '12,101,decode'),
      split.replace('11,101,decode', '11,101,prefill'),
      split.replace('1017,decode', '1030,decode'),
      split.replace('1006,prefill', '1000,prefill'),
    ]) {
      const result = await recover(csv, [], true);
      expect(result.server_mixed_window).toBeUndefined();
      expect(result.server_counter_pair_verified).toBe(1);
    }
  });

  it('checks a direct overrun by exact trace usage even when both counters appear close', async () => {
    const csv = `Endpoint,Type,Metric,total
w,counter,vllm:prompt_tokens,1017
w,counter,vllm:generation_tokens,101`;
    const result = await recover(csv);
    expect(result).toMatchObject({
      total_prompt_tokens: 1000,
      total_generation_tokens: 100,
      server_counter_pair_verified: 1,
      server_warmup_requests_excluded: 1,
      server_cache_incomplete: 1,
    });
    expect(result.server_gpu_cache_hit_rate).toBeUndefined();
    expect(result.server_request_histogram_verified).toBeUndefined();
    const counted = await recover(
      `${csv}
Endpoint,Type,Metric,count,sum
w,histogram,vllm:request_prompt_tokens,12,1017
w,histogram,vllm:request_generation_tokens,12,101`,
      trace,
    );
    expect(counted.server_mixed_window).toBe(1);
    expect(counted.server_counter_pair_verified).toBeUndefined();
  });
});

describe('split warmup evidence', () => {
  it('checks complete frontend histograms when prompt is withheld but decode agrees', async () => {
    const csv = `Endpoint,Type,Metric,total,engine_type
p,counter,vllm:prompt_tokens,500,prefill
d,counter,vllm:generation_tokens,101,decode
Endpoint,Type,Metric,count,sum
f,histogram,dynamo_frontend_input_sequence_tokens,10,1000
f,histogram,dynamo_frontend_output_sequence_tokens,10,100`;
    const recovered = await recover(csv, [], true, 'dynamo-vllm');
    expect(recovered).toMatchObject({
      total_prompt_tokens: 1000,
      total_generation_tokens: 100,
      server_counter_pair_verified: 1,
      server_request_histogram_verified: 1,
      server_cache_incomplete: 1,
    });
    expect(recovered.server_gpu_cache_hit_rate).toBeUndefined();
    expect(recovered.server_cache_tiers_verified).toBeUndefined();
    expect(recovered.server_token_coverage_mismatch).toBeUndefined();
    for (const invalid of [csv.replace('10,1000', '9,1000'), csv.replace(/10,100$/u, '10,101')]) {
      const held = await recover(invalid, [], true, 'dynamo-vllm');
      expect(held.total_prompt_tokens).toBeUndefined();
      expect(held.total_generation_tokens).toBe(101);
      expect(held.server_counter_pair_verified).toBeUndefined();
      expect(held.server_request_histogram_verified).toBeUndefined();
    }
  });
  it('requires the labelled Mori prefill and decode legs to agree with their own histograms', async () => {
    const csv = `Endpoint,Type,Metric,total,engine_type
p,counter,sglang:prompt_tokens,1117,prefill
d,counter,sglang:prompt_tokens,1117,decode
p,counter,sglang:generation_tokens,11,prefill
d,counter,sglang:generation_tokens,101,decode
Endpoint,Type,Metric,count,sum,engine_type
p,histogram,sglang:prompt_tokens_histogram,11,1117,prefill
d,histogram,sglang:generation_tokens_histogram,11,101,decode`;
    const lines = [trace[0]!.replace('17', '117'), ...trace.slice(1)];
    const result = await recover(csv, lines, true, 'mori-sglang');
    expect(result).toMatchObject({
      total_prompt_tokens: 1000,
      total_generation_tokens: 100,
      server_warmup_requests_excluded: 1,
      server_request_histogram_verified: 1,
      server_cache_incomplete: 1,
    });
    expect(result.server_cache_tiers_verified).toBeUndefined();
    for (const bad of [
      csv.replace('11,101,decode', '12,101,decode'),
      csv.replace('11,1117,prefill', '11,1117,decode'),
      csv.replace('tokens,1117,prefill', 'tokens,1118,prefill'),
    ]) {
      const held = await recover(bad, lines, true, 'mori-sglang');
      expect(held.total_prompt_tokens).toBeUndefined();
      expect(held.server_warmup_requests_excluded).toBeUndefined();
    }
  });

  it('checks the Dynamo global output against all usage and the output histogram against profiling only', async () => {
    const csv = `Endpoint,Type,Metric,total
f,counter,dynamo_frontend_output_tokens,103
Endpoint,Type,Metric,count,sum
f,histogram,dynamo_frontend_input_sequence_tokens,11,1117
f,histogram,dynamo_frontend_output_sequence_tokens,10,100`;
    const lines = [
      JSON.stringify({
        metadata: { benchmark_phase: 'warmup' },
        metrics: { usage_prompt_tokens: 117, usage_completion_tokens: 3 },
      }),
      ...trace.slice(1),
    ];
    expect(await recover(csv, lines, true, 'dynamo-vllm')).toMatchObject({
      total_prompt_tokens: 1000,
      total_generation_tokens: 100,
      server_warmup_requests_excluded: 1,
      server_request_histogram_verified: 1,
      server_cache_incomplete: 1,
    });
    for (const bad of [
      csv.replace('103', '101'),
      csv.replace('10,100', '10,101'),
      csv.replace('10,100', '11,100'),
      csv.replace('11,1117', '12,1117'),
    ]) {
      const held = await recover(bad, lines, true, 'dynamo-vllm');
      expect(held.server_warmup_requests_excluded).toBeUndefined();
      expect(held.server_token_coverage_mismatch).toBe(1);
    }
  });
});

describe('aggregate vLLM warmup histograms', () => {
  it('requires full server usage and withholds all mixed-window cache evidence', async () => {
    for (const csv of [
      warmHistogram,
      warmHistogram.replace('generation_tokens,100', 'generation_tokens,170'),
    ]) {
      const result = await recover(csv);
      expect(result).toMatchObject({
        total_prompt_tokens: 1000,
        total_generation_tokens: 100,
        server_warmup_requests_excluded: 1,
        server_request_histogram_verified: 1,
        server_cache_incomplete: 1,
      });
      expect(result.server_gpu_cache_hit_rate).toBeUndefined();
      expect(result.server_cache_tiers_verified).toBeUndefined();
      expect(result.server_token_coverage_mismatch).toBeUndefined();
    }
  });

  it('rejects different counts, wrong sums, mixed families, P/D and incomplete or extra trace records', async () => {
    const extra = JSON.stringify({
      metadata: { benchmark_phase: 'warmup' },
      metrics: { usage_prompt_tokens: 0, usage_completion_tokens: 0 },
    });
    for (const result of await Promise.all([
      recover(warmHistogram.replace('11,1017', '12,1017')),
      recover(warmHistogram.replaceAll(',11,', ',12,')),
      recover(warmHistogram.replace('11,1017', '11,1018')),
      recover(warmHistogram.replace(/11,101$/u, '11,102')),
      recover(
        warmHistogram.replace(
          'vllm:request_generation_tokens',
          'dynamo_frontend_output_sequence_tokens',
        ),
      ),
      recover(warmHistogram, trace, true),
      recover(warmHistogram, trace.slice(1)),
      recover(warmHistogram, [...trace, extra]),
      recover(warmHistogram, [...trace, '{']),
    ])) {
      expect(result.server_token_coverage_mismatch).toBe(1);
      expect(result.server_warmup_requests_excluded).toBeUndefined();
      expect(result.server_request_histogram_verified).toBeUndefined();
    }
  });
});

describe('profiling window guard', () => {
  it('marks only a complete applied scrape, never a retained or single-axis producer pair', () => {
    const producer = { total_prompt_tokens: 1000, total_generation_tokens: 100 };
    expect(run(producer, 100).server_counter_pair_verified).toBe(1);
    expect(run(producer, 75).server_counter_pair_verified).toBeUndefined();
    expect(run({}, 75).server_counter_pair_verified).toBeUndefined();
    for (const rows of [
      'vllm:prompt_tokens,1001',
      'vllm:generation_tokens,101',
      'vllm:prefix_cache_hits,30',
    ]) {
      const point = makePoint();
      Object.assign(point.metrics, producer, { server_counter_pair_verified: 1 });
      applyAgentxScrape(
        point,
        {
          request_metrics: { tokens: { input: { total: 1000 }, output_actual: { total: 100 } } },
        },
        Buffer.from(`Endpoint,Type,Metric,total\nw,counter,${rows}`),
      );
      expect(point.metrics.server_counter_pair_verified).toBeUndefined();
    }
  });
  it('checks the Dynamo sequence histogram, not the output token counter', () => {
    const csv = `Endpoint,Type,Metric,total
f,counter,dynamo_frontend_output_tokens,170
Endpoint,Type,Metric,count,sum
f,histogram,dynamo_frontend_input_sequence_tokens,10,1000
f,histogram,dynamo_frontend_output_sequence_tokens,10,100`;
    const old = { total_prompt_tokens: 2000, total_generation_tokens: 170 };
    expect(run(old, 170, csv)).toMatchObject({
      total_prompt_tokens: 1000,
      total_generation_tokens: 100,
      server_counter_pair_verified: 1,
      server_request_histogram_verified: 1,
    });
    expect(run(old, 170, csv.replace(/10,100$/u, '9,100'))).toMatchObject(old);

    // No worker has an assigned P/D role. Only the complete frontend
    // histogram pair can recover the missing or rejected headline.
    const cases: Record<string, number>[] = [{}, old];
    for (const legacy of cases) {
      const recovered = run(legacy, 170, csv, true);
      expect(recovered).toMatchObject({
        total_prompt_tokens: 1000,
        total_generation_tokens: 100,
        server_request_histogram_verified: 1,
        server_cache_incomplete: 1,
      });
      expect(recovered.server_token_coverage_mismatch).toBeUndefined();
      for (const invalid of [
        '',
        csv.replace(/10,100$/u, '9,100'),
        csv.replace('10,1000', '10,1001'),
      ]) {
        const held = run(legacy, 170, invalid, true);
        expect(held.total_prompt_tokens).toBe(legacy.total_prompt_tokens);
        expect(held.total_generation_tokens).toBe(legacy.total_generation_tokens);
        expect(held.server_request_histogram_verified).toBeUndefined();
        expect(held.server_token_coverage_mismatch).toBe(1);
      }
    }
    const corroborated = { total_prompt_tokens: 1001, total_generation_tokens: 99 };
    expect(run(corroborated, 170, csv, true)).toMatchObject(corroborated);
  });
  it.each(['atom:', 'tokenspeed:', 'trtllm_'])(
    'does not pool %s generation across unidentified P/D workers',
    (engine) => {
      const old = { total_prompt_tokens: 1000, total_generation_tokens: 100 };
      const generation = `a,counter,${engine}generation_tokens,10
b,counter,${engine}generation_tokens,100`;
      for (const rows of [generation, `a,counter,${engine}prompt_tokens,500\n${generation}`]) {
        const point = makePoint();
        point.config.disagg = true;
        Object.assign(point.metrics, old);
        applyAgentxScrape(point, {}, Buffer.from(`Endpoint,Type,Metric,total\n${rows}`));
        expect(point.metrics).toMatchObject({
          ...old,
          server_token_coverage_mismatch: 1,
          server_cache_incomplete: 1,
        });
      }
    },
  );
  it('keeps legacy totals for unidentified P/D workers but clears a known short prefill', () => {
    const old = { total_prompt_tokens: 1000, total_generation_tokens: 100 };
    const replay = (roles: Record<string, string>, legacy: Record<string, number> = old) => {
      const point = makePoint();
      point.config.disagg = true;
      Object.assign(point.metrics, legacy, { server_gpu_cache_hit_rate: 0.8 });
      applyAgentxScrape(
        point,
        {
          server_metrics_metadata: { version: 1, endpoint_roles: roles },
          request_metrics: { tokens: { input: { total: 1200 } } },
        },
        Buffer.from(`Endpoint,Type,Metric,total
p:1,counter,vllm:prompt_tokens,500
d:1,counter,vllm:generation_tokens,100`),
      );
      return point.metrics;
    };
    const unknown = replay({});
    expect(unknown).toMatchObject({
      ...old,
      server_cache_incomplete: 1,
      server_token_coverage_mismatch: 1,
    });
    expect(unknown.server_gpu_cache_hit_rate).toBeUndefined();
    const raw = replay({}, {});
    expect(raw.total_prompt_tokens).toBeUndefined();
    expect(raw.total_generation_tokens).toBeUndefined();
    expect(replay({ 'p:1': 'prefill', 'd:1': 'decode' }).total_prompt_tokens).toBeUndefined();
  });
  it('recovers only complete request histograms and keeps rejected cache evidence unavailable', () => {
    const header = 'Endpoint,Type,Metric,count,sum\n';
    const hist =
      'w,histogram,vllm:request_prompt_tokens,10,1000\nw,histogram,vllm:request_generation_tokens,10,100';
    const old = { total_prompt_tokens: 2000, total_generation_tokens: 170 };
    expect(run(old, 170, header + hist)).toMatchObject({
      total_prompt_tokens: 1000,
      total_generation_tokens: 100,
      server_request_histogram_verified: 1,
      server_cache_incomplete: 1,
    });
    expect(run(old, 170, header + hist.replace('10,1000', '9,1000'))).toMatchObject(old);
    expect(run(old, 170, header + hist.replace('10,1000', '10,1001'))).toMatchObject(old);
  });
  it('preserves both axes when a shorter scrape would regress a corroborated pair', () => {
    const old = { total_prompt_tokens: 1001, total_generation_tokens: 99 };
    const result = run(old, 75);
    expect(result).toMatchObject(old);
    expect(result.server_token_coverage_mismatch).toBe(1);
    expect(result.server_cache_incomplete).toBe(1);
  });
  it('flags unresolved pairs without silently repairing one axis', () => {
    const old = { total_prompt_tokens: 2000, total_generation_tokens: 99 };
    expect(run(old, 75)).toMatchObject({ ...old, server_token_coverage_mismatch: 1 });
    expect(run({}, 75)).toMatchObject({
      total_prompt_tokens: 1002,
      total_generation_tokens: 75,
      server_token_coverage_mismatch: 1,
    });
  });
  it('never pairs a new external-only measurement with stale producer GPU or CPU hits', () => {
    const result = run(
      { server_gpu_cache_hit_rate: 0.7, server_cpu_cache_hit_rate: 0.3 },
      100,
      'w,counter,vllm:prompt_tokens_by_source,100,external_kv_transfer\nw,counter,vllm:prompt_tokens_by_source,900,local_compute',
    );
    expect(result.server_external_cache_hit_rate).toBe(0.1);
    expect(result.server_gpu_cache_hit_rate).toBeUndefined();
    expect(result.server_cpu_cache_hit_rate).toBeUndefined();
  });
});

// Run 49214696844, profiling CSV rows only. Hostnames are anonymized; the
// expected counts are independent sums over the original per-engine sources.
const points = [
  // row, conc, completed, client in/out, legacy in/out, direct engine in/out
  [449600, 512, 81935, 11851238885, 85562645, 17587673298, 85670122, 11852098345, 85630348],
  [449601, 768, 113278, 16082380101, 116652035, 23829731650, 116938939, 16084630979, 116881458],
  [449602, 1024, 153622, 21917322393, 157666640, 32629875466, 157964775, 21922109025, 157889271],
  [449603, 1280, 174310, 24323598293, 179030880, 36611773267, 179401085, 24329499681, 179312498],
  [449608, 1024, 119039, 15906235163, 118801421, 31846542380, 239069532, 15923271190, 119534766],
  [449610, 256, 40816, 6022772661, 41572898, 12046059756, 83171142, 6023029878, 41585571],
  [449611, 512, 74215, 10394578832, 76312228, 20799043432, 153203772, 10399521716, 76601886],
] as const;

for (const [id, conc, completed, input, output, oldIn, oldOut, expectedIn, expectedOut] of points) {
  const disagg = id <= 449603;
  const csv = readFileSync(new URL(`fixtures/agentx-5603/${id}.csv`, import.meta.url));
  describe(`AgentX #5603 row ${id}`, () => {
    for (const legacy of [true, false]) {
      it(legacy ? 'repairs producer totals' : 'reads a raw-only run', () => {
        const raw = {
          infmax_model_prefix: 'dsv41flash',
          hw: 'cluster:mi355x-amds',
          framework: 'vllm',
          precision: 'fp4',
          scenario_type: 'agentic-coding',
          disagg,
          conc,
          tp: disagg ? 10 : 8,
          ...(disagg && {
            prefill_tp: 2,
            decode_tp: 8,
            prefill_num_workers: conc >= 1024 ? 3 : 2,
            decode_num_workers: 1,
          }),
          num_requests_successful: completed,
          request_metrics: {
            tokens: { input: { total: input }, output_actual: { total: output } },
            throughput: {
              input: { tokens_per_second: input / 100 },
              output: { tokens_per_second: output / 100 },
            },
          },
          ...(legacy
            ? {
                server_metrics: {
                  tokens: {
                    prompt_total: oldIn,
                    generation_total: oldOut,
                    requests_completed: completed,
                  },
                  cache: { gpu_cache_hit_rate: 0.98, cpu_cache_hit_rate: 0.01 },
                },
              }
            : { server_metrics_metadata: { version: 1, endpoint_roles: {} } }),
        };
        const point = mapBenchmarkRow(raw, createSkipTracker())!;
        const m = point.metrics;
        expect(m.total_requests_completed).toBe(completed);
        expect(m.total_prompt_tokens).toBe(legacy ? oldIn : undefined);
        applyAgentxScrape(point, raw, csv);
        expect(m.total_prompt_tokens).toBe(expectedIn);
        expect(m.total_generation_tokens).toBe(expectedOut);
        expect(m.server_counter_pair_verified).toBe(1);
        expect(Math.abs(expectedIn / input - 1)).toBeLessThan(0.002);
        expect(Math.abs(expectedOut / output - 1)).toBeLessThan(0.007);
        expect(m.input_tput_tps).toBe(input / 100);
        expect(m.output_tput_tps).toBe(output / 100);
        if (disagg) {
          expect(m.server_cache_incomplete).toBe(1);
          expect(m.server_gpu_cache_hit_rate).toBeUndefined();
          expect(m.server_cpu_cache_hit_rate).toBeUndefined();
          expect(m.server_external_cache_hit_rate).toBeUndefined();
        } else {
          expect(m.server_gpu_cache_hit_rate).toBeGreaterThan(0);
          expect(m.server_gpu_cache_hit_rate).toBeLessThanOrEqual(1);
        }
      });
    }
  });
}

describe('AgentX scrape corrections on mapped rows', () => {
  const raw = {
    infmax_model_prefix: 'dsr1',
    hw: 'b200',
    framework: 'dynamo-trt',
    precision: 'fp4',
    scenario_type: 'agentic-coding',
    disagg: true,
    prefill_tp: 4,
    decode_tp: 4,
    prefill_num_workers: 1,
    decode_num_workers: 2,
    conc: 64,
    request_metrics: { tokens: { input: { total: 1000 } } },
  };

  it('removes the legacy summed TRT-LLM pool when only one of two decode workers reports', () => {
    const legacy = { ...raw, kv_cache_pool_tokens: 1920 };
    const point = mapBenchmarkRow(legacy, createSkipTracker())!;
    expect(point.metrics.kv_cache_pool_tokens).toBe(1920);
    applyAgentxScrape(
      point,
      legacy,
      Buffer.from(`Endpoint,Type,Metric,max,dynamo_component
p,gauge,trtllm_kv_cache_max_blocks,10,prefill
p,gauge,trtllm_kv_cache_tokens_per_block,128,prefill
d,gauge,trtllm_kv_cache_max_blocks,20,backend
d,gauge,trtllm_kv_cache_tokens_per_block,32,backend`),
    );
    expect(point.metrics.kv_cache_pool_prefill_tokens).toBe(1280);
    expect(point.metrics.kv_cache_pool_decode_tokens).toBeUndefined();
    expect(point.metrics.kv_cache_pool_tokens).toBeUndefined();
  });

  it('preserves unreported legacy tiers when CSV measures GPU reuse alone', () => {
    const legacy = {
      ...raw,
      server_metrics: {
        cache: { gpu_cache_hit_rate: 0.4, cpu_cache_hit_rate: 0.1, external_cache_hit_rate: 0.2 },
      },
    };
    const point = mapBenchmarkRow(legacy, createSkipTracker())!;
    applyAgentxScrape(
      point,
      legacy,
      Buffer.from(`Endpoint,Type,Metric,total,dynamo_component
p,counter,trtllm_prompt_tokens,1000,prefill
p,counter,trtllm_prompt_cached_tokens,700,prefill`),
    );
    expect(point.metrics).toMatchObject({
      server_gpu_cache_hit_rate: 0.7,
      server_cpu_cache_hit_rate: 0.1,
      server_external_cache_hit_rate: 0.2,
      server_cache_hit_rate_source: 'trace_counters',
    });
  });

  it('distinguishes JSON-only producer fallback from unidentified CSV roles', () => {
    const point = mapBenchmarkRow(raw, createSkipTracker())!;
    applyAgentxScrape(point, raw, null);
    expect(point.metrics.total_prompt_tokens).toBeUndefined();
    expect(point.metrics.total_generation_tokens).toBeUndefined();
    expect(point.metrics.server_cache_incomplete).toBe(1);
    const legacy = { ...raw, server_metrics: { cache: { gpu_cache_hit_rate: 0.6 } } };
    const mapped = mapBenchmarkRow(legacy, createSkipTracker())!;
    applyAgentxScrape(mapped, legacy, null);
    expect(mapped.metrics.server_gpu_cache_hit_rate).toBe(0.6);
    expect(mapped.metrics.server_cache_incomplete).toBeUndefined();
    applyAgentxScrape(
      mapped,
      legacy,
      Buffer.from(`Endpoint,Type,Metric,total
a,counter,trtllm_prompt_tokens,1000
b,counter,trtllm_prompt_tokens,1000`),
    );
    expect(mapped.metrics.server_cache_incomplete).toBe(1);
    expect(mapped.metrics.server_gpu_cache_hit_rate).toBeUndefined();
  });
});
