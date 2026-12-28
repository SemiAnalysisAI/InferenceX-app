import { describe, expect, it } from 'bun:test';

import type { OperatorXRawBundle } from './bundle';
import { buildRunComparison, mergeRunComparisons } from './comparison-cache';
import { normalizeBundle } from './normalize';

const shape = {
  type: 'gemm',
  args: { m: 1, n: 64, k: 128, a: { dtype: 'bf16' }, b: { dtype: 'bf16' } },
  sources: ['openai/gpt-oss-120b/k_proj'],
};

function bundle(): OperatorXRawBundle {
  return {
    run: {
      run_id: '123',
      run_attempt: 1,
      source_sha: 'a'.repeat(40),
      source_branch: 'main',
      generated_at: '2026-09-26T00:00:00Z',
      conclusion: 'failure',
    },
    manifest: {
      include: [
        {
          id: 's1',
          runner: 'cluster:h200-dgxc',
          mode: 'timing',
          backends: ['vllm', 'torch'],
          cases: [{ testlist: 'gemm', shape }],
        },
      ],
    },
    shards: [
      {
        id: 's1',
        attempt: 1,
        docs: [
          {
            run: { cluster: 'h200', container_image: 'operatorx:test' },
            rows: [
              {
                testlist: 'gemm',
                op: { ...shape, backend: 'vllm' },
                status: 'ok',
                metrics: {
                  latency_us: 10,
                  profile: { timeline: [{ name: 'gemm', start_us: 0, dur_us: 10 }] },
                },
              },
            ],
          },
        ],
      },
    ],
  };
}

interface V41Layer {
  run?: string;
  vllm: string;
  indexer?: string;
  groups?: readonly { count: number; q: number; ctx: number }[];
  row: Record<string, unknown>;
}

/** One DeepSeek-V4.1-Flash attention layer at compression ratio 1, timed on a B200. */
function v41Layer(layer: V41Layer): OperatorXRawBundle {
  const indexer = layer.indexer ?? 'reuse';
  const op = {
    type: 'dsv4_attn',
    args: {
      hidden: 5120,
      heads: 64,
      head_dim: 512,
      rope_dim: 64,
      q_lora_rank: 1280,
      window: 128,
      o_groups: 8,
      o_lora_rank: 1024,
      compress_ratio: 1,
      ...(indexer === 'own' ? {} : { source: false }),
      indexer,
      topk: 512,
      index_heads: 32,
      index_dim: 128,
      batch: { groups: layer.groups ?? [{ count: 1, q: 16_384, ctx: 0 }] },
    },
    sources: ['deepseek-ai/DeepSeek-V4.1-Flash/attn'],
  };
  const testlist = 'attn_deepseek_v4';
  return {
    run: { ...bundle().run, run_id: layer.run ?? '1' },
    manifest: {
      include: [
        {
          id: 's1',
          runner: 'b200',
          mode: 'timing',
          backends: ['vllm'],
          cases: [{ testlist, shape: op }],
        },
      ],
    },
    shards: [
      {
        id: 's1',
        attempt: 1,
        docs: [
          {
            run: { software: { vllm: layer.vllm } },
            rows: [{ testlist, op: { ...op, backend: 'vllm' }, ...layer.row }],
          },
        ],
      },
    ],
  };
}

const timed = (latencyUs: number, calls?: Record<string, number>) => ({
  status: 'ok',
  metrics: {
    latency_us: latencyUs,
    backend_meta: calls && {
      module_calls: Object.entries(calls).map(([call, rows]) => ({
        call,
        arg0: [rows],
        arg1: [rows, 5120],
      })),
    },
  },
});

const B200_FP8_TFLOPS = 5000;

describe('OperatorX normalization', () => {
  it('retains measured rows and marks only the absent backend missing', () => {
    const normalized = normalizeBundle(bundle());

    expect(normalized.run).toMatchObject({
      runId: '123',
      conclusion: 'failure',
      counts: { requested: 2, ok: 1, missing: 1, error: 0 },
      environment: { container_image: 'operatorx:test' },
    });
    expect(normalized.results).toMatchObject([
      { index: 0, backend: 'vllm', status: 'ok', latencyUs: 10 },
      {
        index: 1,
        backend: 'torch',
        status: 'missing',
        message: 'No result row for this case',
        latencyUs: null,
      },
    ]);
    expect(normalized.metrics[0]).toHaveProperty('profile.timeline');
    expect(normalized.metrics[1]).toBeNull();
  });

  it('keeps an explicit failure and its diagnostic without manufacturing latency', () => {
    const raw = bundle();
    const doc = raw.shards[0].docs[0] as { rows: Record<string, unknown>[] };
    doc.rows[0].status = 'error';
    doc.rows[0].message = 'CUDA out of memory';

    const normalized = normalizeBundle(raw);

    expect(normalized.results[0]).toMatchObject({
      status: 'error',
      message: 'CUDA out of memory',
      latencyUs: null,
      tflops: null,
    });
    expect(normalized.run.counts).toMatchObject({ ok: 0, error: 1, missing: 1 });
  });

  it.each([
    {
      label: 'V4 attention ÷1 · 1×q128 ctx16256',
      row: timed(89.12, { forward: 128 }),
    },
    {
      label: 'V4 attention ÷1 · 1×q128 ctx16256 kv16384',
      indexer: 'own',
      row: timed(495.62, { forward_kv: 16_384, forward: 128 }),
    },
    {
      label: 'V4 attention ÷1 · 1×q128 ctx16256 + 64×q1 ctx8192',
      groups: [
        { count: 1, q: 8192, ctx: 8192 },
        { count: 64, q: 1, ctx: 8192 },
      ],
      row: timed(121.86, { forward: 192 }),
    },
    {
      label: 'V4 attention ÷1 · 1×q4096 ctx0',
      groups: [{ count: 1, q: 4096, ctx: 0 }],
      row: timed(2582.68, { forward: 4096 }),
    },
  ])('credits a DeepSeek-V4.1 layer with the tokens it computed: $label', ({ label, ...layer }) => {
    const { results } = normalizeBundle(v41Layer({ vllm: '0.33.0', ...layer }));

    expect(results).toMatchObject([
      { status: 'ok', shape: label, latencyUs: layer.row.metrics.latency_us },
    ]);
    expect(results[0].tflops).toBeLessThan(B200_FP8_TFLOPS);
  });

  it.each([
    {
      name: 'a timing as missing',
      row: timed(91),
      expected: { status: 'missing', message: expect.stringContaining('only part of this batch') },
    },
    {
      name: 'a crash as missing',
      row: { status: 'error', error: 'TypeError: unexpected keyword argument' },
      expected: { status: 'missing', message: 'TypeError: unexpected keyword argument' },
    },
    {
      name: 'a rejected batch as unsupported',
      row: { status: 'unsupported', message: 'the batch schedules too many tokens' },
      expected: { status: 'unsupported', message: 'the batch schedules too many tokens' },
    },
  ])('reads $name when the run did not record the tokens', (layer) => {
    const { results } = normalizeBundle(v41Layer({ vllm: '0.32.1', row: layer.row }));

    expect(results).toMatchObject([
      {
        shape: 'V4 attention ÷1 · 1×q16384 ctx0',
        latencyUs: null,
        tflops: null,
        ...layer.expected,
      },
    ]);
  });

  it('compares the last whole batch next to a newer partial one', () => {
    const newestFirst = [
      v41Layer({ run: '3', vllm: '0.33.0', row: timed(89.12, { forward: 128 }) }),
      v41Layer({ run: '2', vllm: '0.32.1', row: timed(91) }),
      v41Layer({ run: '1', vllm: '0.29.1', row: timed(4256.86) }),
    ];

    const { rows } = mergeRunComparisons(
      'attention',
      newestFirst.map((raw) =>
        buildRunComparison('attention', { runner: 'b200', dataset: normalizeBundle(raw) }),
      ),
    );

    expect(rows.map((r) => [r.shape, r.status, r.latencyUs, r.runId])).toEqual([
      ['V4 attention ÷1 · 1×q128 ctx16256', 'ok', 89.12, '3'],
      ['V4 attention ÷1 · 1×q16384 ctx0', 'ok', 4256.86, '1'],
    ]);
  });
});
