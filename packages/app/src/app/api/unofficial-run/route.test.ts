import { describe, expect, it, vi, beforeEach, mock } from 'bun:test';
import { stubGlobal } from '@/test/helpers';
import { NextRequest } from 'next/server';

import type { BenchmarkRow, EvalRow } from '@/lib/api/api';

const mockGetEntries = vi.fn();
mock.module('adm-zip', () => ({
  default: class MockAdmZip {
    getEntries() {
      return mockGetEntries();
    }
  },
}));

const mockFetch = vi.fn();
stubGlobal('fetch', mockFetch);

const mockGetCachedBenchmarks = vi.fn();
mock.module('@/lib/benchmarks/benchmark-query-cache.server', () => ({
  getCachedBenchmarks: (...args: unknown[]) => mockGetCachedBenchmarks(...args),
}));

// Imported after mock.module so the route and github-artifacts bind the mocked adm-zip.
const {
  GET,
  githubRateLimitRetryAfter,
  mergeAggregateRows,
  missingResultsCode,
  normalizeArtifactRows,
  normalizeEvalArtifactRows,
  unofficialRunCacheControl,
  withRunSpeculation,
} = await import('./route');
const { resetGithubRunRepositories } = await import('@/lib/github/github-artifacts');

function makeRequest(params: string) {
  return new NextRequest(`http://localhost/api/unofficial-run?${params}`);
}

function rawRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    hw: 'h200-nv',
    model: 'deepseek-ai/DeepSeek-R1-0528',
    infmax_model_prefix: 'dsr1',
    framework: 'sglang',
    precision: 'fp8',
    isl: 1024,
    osl: 1024,
    conc: 128,
    tp: 8,
    ep: 1,
    dp_attention: false,
    disagg: false,
    is_multinode: false,
    spec_decoding: '',
    tput_per_gpu: 100.5,
    mean_ttft: 0.5,
    median_ttft: 0.4,
    p99_ttft: 1.2,
    std_ttft: 0.1,
    mean_tpot: 0.01,
    median_tpot: 0.009,
    p99_tpot: 0.02,
    std_tpot: 0.003,
    mean_e2el: 1.5,
    median_e2el: 1.4,
    p99_e2el: 2,
    std_e2el: 0.2,
    mean_intvty: 50,
    median_intvty: 48,
    p99_intvty: 80,
    std_intvty: 5,
    mean_itl: 0.008,
    median_itl: 0.007,
    p99_itl: 0.01,
    std_itl: 0.001,
    output_tput_per_gpu: 80,
    input_tput_per_gpu: 120,
    ...overrides,
  };
}

function rawAgenticRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    infmax_model_prefix: 'dsv4',
    hw: 'mi355x-amds',
    framework: 'vllm',
    precision: 'fp4',
    scenario_type: 'agentic-coding',
    users: 72,
    tput_per_gpu: 20000,
    ...overrides,
  };
}

function rawEvalRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    hw: 'gb300-nv',
    model: 'deepseek-ai/DeepSeek-R1-0528',
    model_prefix: 'dsr1',
    framework: 'dynamo-sglang',
    precision: 'fp8',
    task: 'gsm8k',
    tp: 8,
    ep: 1,
    dp_attention: false,
    disagg: true,
    spec_decoding: 'none',
    source:
      'eval_dsr1_8k1k_dsr1_8k1k_fp8_dynamo-sglang_prefill-tp8-ep1-dpfalse-nw1_decode-tp8-ep1-dpfalse-nw1_disagg-true_spec-none_conc16_gb300-nv_0/results_0.json',
    conc: 16,
    em_strict: 0.91,
    em_strict_se: 0.02,
    score: 0.91,
    score_se: 0.02,
    ...overrides,
  };
}

const overlayRows = (...raw: Record<string, unknown>[]) => normalizeArtifactRows(raw, '2026-03-01');

describe('mergeAggregateRows', () => {
  it('returns a legacy aggregate unchanged when the run has no per-job rows', () => {
    const aggregate = overlayRows(rawRow(), rawRow());
    expect(mergeAggregateRows([], [], aggregate)).toEqual(aggregate);
  });

  it('keeps the per-job copy of a point and adds aggregate points no per-job row holds', () => {
    const perJob = overlayRows(rawRow({ tput_per_gpu: 7 }));
    const aggregate = overlayRows(
      rawRow({ tput_per_gpu: 1 }),
      rawRow({ conc: 256 }),
      rawRow({ recipe_fingerprint: 'other-recipe' }),
      rawAgenticRow({ users: 128 }),
    );
    const merged = mergeAggregateRows(perJob, [], aggregate);
    expect(merged.map((row) => [row.benchmark_type, row.conc, row.metrics.tput_per_gpu])).toEqual([
      ['single_turn', 128, 7],
      ['single_turn', 256, 100.5],
      ['single_turn', 128, 100.5],
      ['agentic_traces', 128, 20000],
    ]);
  });

  it('lets a withheld per-job point hold its point against the aggregate', () => {
    const withheld: BenchmarkRow[] = [];
    const perJob = normalizeArtifactRows(
      [rawRow({ require_power: true }), rawRow({ conc: 64 })],
      '2026-03-01',
      null,
      withheld,
    );
    expect(perJob.map((row) => row.conc)).toEqual([64]);
    expect(withheld.map((row) => row.conc)).toEqual([128]);
    expect(
      mergeAggregateRows(perJob, withheld, overlayRows(rawRow())).map((row) => row.conc),
    ).toEqual([64]);
  });
});

describe('normalizeArtifactRows', () => {
  it('converts raw artifact row to BenchmarkRow shape', () => {
    const rows = normalizeArtifactRows([rawRow()], '2026-03-01');
    expect(rows).toHaveLength(1);
    const row = rows[0];
    expect(row.hardware).toBe('h200');
    expect(row.framework).toBe('sglang');
    expect(row.model).toBe('dsr1');
    expect(row.precision).toBe('fp8');
    expect(row.date).toBe('2026-03-01');
  });

  it('normalizes hardware key (strips suffix)', () => {
    const rows = normalizeArtifactRows([rawRow({ hw: 'mi355x-amds' })], '2026-03-01');
    expect(rows[0].hardware).toBe('mi355x');
  });

  it('resolves model from infmax_model_prefix', () => {
    const rows = normalizeArtifactRows(
      [rawRow({ infmax_model_prefix: 'gptoss', model: 'openai/gpt-oss-120b' })],
      '2026-03-01',
    );
    expect(rows[0].model).toBe('gptoss120b');
  });

  it('falls back to model path when prefix is absent', () => {
    const rows = normalizeArtifactRows(
      [
        rawRow({
          infmax_model_prefix: undefined,
          model: 'deepseek-ai/DeepSeek-R1-0528',
        }),
      ],
      '2026-03-01',
    );
    expect(rows[0].model).toBe('dsr1');
  });

  it('nests metrics into a metrics object', () => {
    const rows = normalizeArtifactRows([rawRow()], '2026-03-01');
    const m = rows[0].metrics;
    expect(m.tput_per_gpu).toBe(100.5);
    expect(m.mean_ttft).toBe(0.5);
    expect(m.mean_e2el).toBe(1.5);
  });

  it.each([
    {
      name: 'boolean verdict and junk-suffixed schema',
      input: { power_valid: true, power_metric_schema_version: '2garbage' },
      expectedVerdict: 0,
      expectedSchema: undefined,
    },
    {
      name: 'garbage verdict and valid numeric schema',
      input: { power_valid: 'garbage', power_metric_schema_version: 2 },
      expectedVerdict: 0,
      expectedSchema: 2,
    },
    {
      name: 'canonical numeric strings',
      input: { power_valid: '1', power_metric_schema_version: '2' },
      expectedVerdict: 1,
      expectedSchema: 2,
    },
    {
      name: 'explicit invalid verdict',
      input: { power_valid: 0, power_metric_schema_version: 2 },
      expectedVerdict: 0,
      expectedSchema: 2,
    },
    {
      name: 'legacy row without power contract fields',
      input: {},
      expectedVerdict: undefined,
      expectedSchema: undefined,
    },
  ])(
    'normalizes overlay power contract discriminators: $name',
    ({ input, expectedVerdict, expectedSchema }) => {
      const [row] = normalizeArtifactRows([rawRow(input)], '2026-03-01');

      if (expectedVerdict === undefined) {
        expect(row.metrics).not.toHaveProperty('power_valid');
      } else {
        expect(row.metrics.power_valid).toBe(expectedVerdict);
      }
      if (expectedSchema === undefined) {
        expect(row.metrics).not.toHaveProperty('power_metric_schema_version');
      } else {
        expect(row.metrics.power_metric_schema_version).toBe(expectedSchema);
      }
    },
  );

  it('carries power audit provenance on overlay rows', () => {
    const audit = {
      window_start_unix: 1756174800,
      window_end_unix: 1756175400,
      expected_gpu_count: 8,
      observed_gpu_count: 8,
      sample_count: 4800,
      max_sample_gap_s: 1.013,
      producer_sha: null,
      exporter_image_sha256: null,
    };
    const [row] = normalizeArtifactRows(
      [
        rawRow({
          power_valid: 0,
          power_invalid_reasons: ['sampling_gap_exceeded'],
          power_audit: audit,
        }),
      ],
      '2026-03-01',
    );

    expect(row.power_invalid_reasons).toEqual(['sampling_gap_exceeded']);
    expect(row.power_audit).toEqual(audit);
    expect(row.metrics).not.toHaveProperty('power_invalid_reasons');
    expect(row.metrics).not.toHaveProperty('power_audit');
  });

  it('leaves provenance keys undefined for rows without the contract fields', () => {
    const [row] = normalizeArtifactRows([rawRow()], '2026-03-01');
    expect(row.power_invalid_reasons).toBeUndefined();
    expect(row.power_audit).toBeUndefined();
  });

  it('drops required-power points without valid power, as ingest does', () => {
    const rows = normalizeArtifactRows(
      [
        rawRow({ conc: 4, require_power: true, power_valid: 0 }),
        rawRow({ conc: 8, power_valid: 0 }),
      ],
      '2026-03-01',
    );
    expect(rows.map((row) => row.conc)).toEqual([8]);
  });

  it('preserves recipe identity for unofficial overlays', () => {
    const rows = normalizeArtifactRows(
      [
        rawRow({
          recipe_fingerprint: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
        }),
      ],
      '2026-03-01',
    );

    expect(rows[0].recipe_fingerprint).toBe(
      'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    );
  });

  it('surfaces pipeline-parallelism fields in metrics (auto-capture)', () => {
    const rows = normalizeArtifactRows(
      [
        rawRow({
          prefill_tp: 8,
          prefill_ep: 1,
          prefill_pp: 2,
          prefill_dp_attention: 'false',
          prefill_num_workers: 1,
          num_prefill_gpu: 16,
          decode_tp: 8,
          decode_ep: 1,
          decode_pp: 2,
          decode_dp_attention: 'false',
          decode_num_workers: 1,
          num_decode_gpu: 16,
        }),
      ],
      '2026-03-01',
    );
    expect(rows[0].metrics.prefill_pp).toBe(2);
    expect(rows[0].metrics.decode_pp).toBe(2);
  });

  it('normalizes spec_method from spec_decoding', () => {
    const rows = normalizeArtifactRows([rawRow({ spec_decoding: 'eagle' })], '2026-03-01');
    expect(rows[0].spec_method).toBe('eagle');
  });

  it('normalizes empty spec_decoding to "none"', () => {
    const rows = normalizeArtifactRows([rawRow({ spec_decoding: '' })], '2026-03-01');
    expect(rows[0].spec_method).toBe('none');
  });

  it('handles v1 schema (single tp/ep)', () => {
    const rows = normalizeArtifactRows([rawRow({ tp: 4, ep: 2 })], '2026-03-01');
    const row = rows[0];
    expect(row.prefill_tp).toBe(4);
    expect(row.decode_tp).toBe(4);
    expect(row.prefill_ep).toBe(2);
    expect(row.decode_ep).toBe(2);
  });

  it('handles v2 schema (separate prefill/decode)', () => {
    const rows = normalizeArtifactRows(
      [
        rawRow({
          disagg: true,
          prefill_tp: 8,
          prefill_ep: 1,
          decode_tp: 4,
          decode_ep: 2,
        }),
      ],
      '2026-03-01',
    );
    const row = rows[0];
    expect(row.prefill_tp).toBe(8);
    expect(row.decode_tp).toBe(4);
    expect(row.prefill_ep).toBe(1);
    expect(row.decode_ep).toBe(2);
  });

  it('normalizes sglang-disagg framework to mori-sglang', () => {
    const rows = normalizeArtifactRows([rawRow({ framework: 'sglang-disagg' })], '2026-03-01');
    expect(rows[0].framework).toBe('mori-sglang');
    expect(rows[0].disagg).toBe(true);
  });

  it('keeps a row with an unregistered model under its raw model identity', () => {
    const rows = normalizeArtifactRows(
      [rawRow({ infmax_model_prefix: undefined, model: 'unknown/model' })],
      '2026-03-01',
    );
    expect(rows.map((row) => row.model)).toEqual(['unknown/model']);
  });

  it('keeps a row with unregistered hardware under its raw runner base', () => {
    const rows = normalizeArtifactRows([rawRow({ hw: 'cluster:unknowngpu-lab' })], '2026-03-01');
    expect(rows.map((row) => row.hardware)).toEqual(['unknowngpu']);
  });

  it('skips rows missing ISL/OSL', () => {
    const rows = normalizeArtifactRows([rawRow({ isl: undefined, osl: undefined })], '2026-03-01');
    expect(rows).toHaveLength(0);
  });

  it('processes multiple rows, keeping registered keys canonical', () => {
    const rows = normalizeArtifactRows(
      [
        rawRow({ infmax_model_prefix: 'dsr1' }),
        rawRow({ infmax_model_prefix: undefined, model: 'unknown/bad' }),
        rawRow({ infmax_model_prefix: 'gptoss', model: 'openai/gpt-oss-120b' }),
      ],
      '2026-03-01',
    );
    expect(rows.map((row) => row.model)).toEqual(['dsr1', 'unknown/bad', 'gptoss120b']);
  });

  it('sets the provided date on all rows', () => {
    const rows = normalizeArtifactRows(
      [rawRow(), rawRow({ infmax_model_prefix: 'gptoss', model: 'openai/gpt-oss-120b' })],
      '2026-03-11',
    );
    expect(rows.every((r) => r.date === '2026-03-11')).toBe(true);
  });

  it('surfaces the per-worker measured-power array on the BenchmarkRow', () => {
    const workers = [
      {
        role: 'prefill',
        worker_idx: 0,
        hosts: ['pn0'],
        num_gpus: 4,
        avg_power_w: 612.3,
        avg_temp_c: 71.2,
      },
      {
        role: 'decode',
        worker_idx: 0,
        hosts: ['dn0', 'dn1'],
        num_gpus: 8,
        avg_power_w: 712.1,
      },
    ];
    const rows = normalizeArtifactRows([rawRow({ workers })], '2026-03-01');
    expect(rows[0].workers).toHaveLength(2);
    expect(rows[0].workers![0].hosts).toEqual(['pn0']);
    expect(rows[0].workers![0].avg_temp_c).toBe(71.2);
    expect(rows[0].workers![1].role).toBe('decode');
  });

  it('leaves workers undefined when the artifact omits the field', () => {
    const rows = normalizeArtifactRows([rawRow()], '2026-03-01');
    expect(rows[0].workers).toBeUndefined();
  });
});

describe('normalizeEvalArtifactRows', () => {
  it('retains uppercase A100 cluster identities in unofficial evaluations', () => {
    const { rows } = normalizeEvalArtifactRows(
      [
        rawEvalRow({
          hw: 'CLUSTER:A100-CW',
          model: 'deepseek-ai/DeepSeek-V4.1-Flash',
          model_prefix: 'dsv41flash',
          framework: 'vllm',
          precision: 'fp4',
          spec_decoding: 'mtp',
          disagg: false,
          conc: 28,
          em_strict: 0.9727065959059894,
          score: 0.9727065959059894,
        }),
      ],
      '2026-11-11',
      '2026-11-11T06:50:22Z',
      'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/42940055863',
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      hardware: 'a100',
      model: 'dsv41flash',
      framework: 'vllm',
      precision: 'fp4',
      conc: 28,
      task: 'gsm8k',
      metrics: { em_strict: 0.9727065959059894 },
    });
  });

  it('converts aggregate eval rows to EvalRow shape with synthetic config ids', () => {
    const { rows, maxConfigId } = normalizeEvalArtifactRows(
      [rawEvalRow({ task: 'gsm8k', conc: 16 }), rawEvalRow({ task: 'mmlu', conc: 32 })],
      '2026-03-01',
      '2026-03-01T12:34:56Z',
      'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/123',
    );

    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      config_id: 1,
      hardware: 'gb300',
      framework: 'dynamo-sglang',
      model: 'dsr1',
      precision: 'fp8',
      spec_method: 'none',
      task: 'gsm8k',
      date: '2026-03-01',
      conc: 16,
      timestamp: '2026-03-01T12:34:56Z',
      run_url: 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/123',
    });
    expect(rows[1].config_id).toBe(1);
    expect(rows[1].metrics.em_strict).toBe(0.91);
    expect(maxConfigId).toBe(1);
  });

  it('offsets config ids when configIdOffset is provided', () => {
    const { rows, maxConfigId } = normalizeEvalArtifactRows(
      [rawEvalRow({ task: 'gsm8k', conc: 16 }), rawEvalRow({ task: 'mmlu', hw: 'h200-nv' })],
      '2026-03-01',
      '2026-03-01T12:34:56Z',
      'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/123',
      10,
    );

    expect(rows).toHaveLength(2);
    expect(rows.map((r) => r.config_id).toSorted()).toEqual([11, 12]);
    expect(maxConfigId).toBe(12);
  });

  it('skips eval rows with unmapped hardware/model/task', () => {
    const { rows } = normalizeEvalArtifactRows(
      [
        rawEvalRow({ hw: 'unknown-gpu' }),
        rawEvalRow({ model_prefix: 'unknown', model: 'unknown/model' }),
        rawEvalRow({ task: '' }),
      ],
      '2026-03-01',
      '2026-03-01T00:00:00Z',
      'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/123',
    );

    expect(rows).toEqual([]);
  });
});

describe('withRunSpeculation', () => {
  const runUrl = 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/123';
  const config = {
    hardware: 'b300',
    framework: 'sglang',
    model: 'kimik3.1',
    precision: 'fp4',
    spec_method: 'draft_model',
    disagg: false,
    prefill_tp: 8,
    prefill_ep: 1,
    prefill_dp_attention: false,
    prefill_num_workers: 0,
    decode_tp: 8,
    decode_ep: 1,
    decode_dp_attention: false,
    decode_num_workers: 0,
    num_prefill_gpu: 8,
    num_decode_gpu: 8,
  };
  const evaluation = {
    ...config,
    id: -1,
    config_id: 1,
    spec_algorithm: null,
    spec_draft_model: null,
  } as unknown as EvalRow;
  const benchmark = (url: string, overrides: Partial<typeof config> = {}) =>
    ({
      ...config,
      ...overrides,
      run_url: url,
      metrics: { spec_algorithm: 'dflash', spec_draft_model: 'RadixArk/Kimi-K3.1-Dflash2-Preview' },
    }) as unknown as BenchmarkRow;

  it('copies the speculative algorithm and draft model from the same run and config', () => {
    expect(withRunSpeculation([evaluation], [benchmark(runUrl)], runUrl)[0]).toMatchObject({
      spec_algorithm: 'dflash',
      spec_draft_model: 'RadixArk/Kimi-K3.1-Dflash2-Preview',
    });
  });

  it('ignores other runs and other configs', () => {
    const [row] = withRunSpeculation(
      [evaluation],
      [benchmark('https://example.test/runs/9'), benchmark(runUrl, { decode_tp: 4 })],
      runUrl,
    );
    expect(row).toMatchObject({ spec_algorithm: null, spec_draft_model: null });
  });
});

describe('unofficialRunCacheControl', () => {
  it('caches long only when every run has completed', () => {
    expect(unofficialRunCacheControl([{ status: 'completed' }, { status: 'completed' }])).toContain(
      's-maxage=3600',
    );
    expect(unofficialRunCacheControl([{ status: 'completed' }, { status: 'in_progress' }])).toBe(
      'public, max-age=0, s-maxage=30',
    );
    expect(unofficialRunCacheControl([])).toBe('public, max-age=0, s-maxage=30');
  });
});

function response(status: number, headers: Record<string, string>) {
  return new Response(null, { status, headers });
}

function mockRunWithBenchmarks(status: string | null) {
  mockFetch.mockResolvedValueOnce({
    ok: true,
    json: () =>
      Promise.resolve({
        id: 123,
        head_branch: 'feature',
        created_at: '2026-01-01T00:00:00Z',
        html_url: 'http://github.com/run/123',
        status,
      }),
  });
  mockFetch.mockResolvedValueOnce({
    ok: true,
    json: () =>
      Promise.resolve({
        artifacts: [{ name: 'results_bmk', id: 10, archive_download_url: 'http://dl' }],
      }),
  });
  mockFetch.mockResolvedValueOnce({
    ok: true,
    arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)),
  });
  mockGetEntries.mockReturnValue([
    { entryName: 'results.json', getData: () => Buffer.from(JSON.stringify([rawRow()])) },
  ]);
}

/** Mocks run 888 with the listed artifacts; each download answers with the next zip's entries. */
function mockRunArtifacts(
  artifacts: { name: string; id: number; archive_download_url: string }[],
  zips: Record<string, string>[],
  status = 'completed',
) {
  mockFetch.mockResolvedValueOnce({
    ok: true,
    json: () =>
      Promise.resolve({
        id: 888,
        status,
        head_branch: 'main',
        html_url: 'http://github.com/run/888',
        created_at: '2026-07-07T00:00:00Z',
      }),
  });
  mockFetch.mockResolvedValueOnce({ ok: true, json: () => Promise.resolve({ artifacts }) });
  for (const zip of zips) {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)),
    });
    mockGetEntries.mockReturnValueOnce(
      Object.entries(zip).map(([entryName, contents]) => ({
        entryName,
        getData: () => Buffer.from(contents),
      })),
    );
  }
}

describe('githubRateLimitRetryAfter', () => {
  it('ignores failures that are not rate limits', () => {
    expect(githubRateLimitRetryAfter(response(404, {}))).toBeNull();
    expect(githubRateLimitRetryAfter(response(403, { 'x-ratelimit-remaining': '10' }))).toBeNull();
  });

  it('derives the wait from the primary rate-limit reset time', () => {
    vi.spyOn(Date, 'now').mockReturnValue(1_000_000_000);
    expect(
      githubRateLimitRetryAfter(
        response(403, { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '1000090' }),
      ),
    ).toBe('90');
    vi.restoreAllMocks();
  });

  it('falls back to a minute for a secondary limit without timing headers', () => {
    expect(githubRateLimitRetryAfter(response(429, {}))).toBe('60');
  });
});

describe('missingResultsCode', () => {
  const now = Date.parse('2026-11-22T00:00:00Z');
  const expiredArtifact = {
    id: 1,
    name: 'results_bmk',
    archive_download_url: 'http://dl',
    expired: true,
  };

  it('reports expiry when GitHub still lists the expired artifacts', () => {
    const run = { created_at: '2026-11-01T00:00:00Z', status: 'completed' };
    expect(missingResultsCode(run, [expiredArtifact], now)).toBe('ARTIFACTS_EXPIRED');
  });

  it('reports expiry for a run past artifact retention that lists nothing', () => {
    const run = { created_at: '2026-06-22T16:44:01Z', status: 'completed' };
    expect(missingResultsCode(run, [], now)).toBe('ARTIFACTS_EXPIRED');
  });

  it('separates a finished run without results from one still running', () => {
    const finished = { created_at: '2026-11-16T10:34:30Z', status: 'completed' };
    const running = { created_at: '2026-11-21T00:00:00Z', status: 'in_progress' };
    expect(missingResultsCode(finished, [], now)).toBe('NO_RESULTS');
    expect(missingResultsCode(running, [], now)).toBe('RUN_IN_PROGRESS');
  });
});

describe('GET /api/unofficial-run', () => {
  beforeEach(() => {
    // The remembered run owners are the only state a route request leaves behind.
    resetGithubRunRepositories();
    mockFetch.mockReset();
    mockGetEntries.mockReset();
    mockGetCachedBenchmarks.mockReset();
    process.env.GITHUB_TOKEN = 'test-token';
  });

  it('returns 400 for missing runId', async () => {
    const res = await GET(makeRequest(''));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain('runId');
  });

  it('returns 400 for non-numeric runId', async () => {
    const res = await GET(makeRequest('runId=abc'));
    expect(res.status).toBe(400);
  });

  it('returns 400 when comma-separated list contains a non-numeric id', async () => {
    const res = await GET(makeRequest('runId=123,abc,456'));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain('comma-separated');
  });

  it('returns 500 when GITHUB_TOKEN is not set', async () => {
    delete process.env.GITHUB_TOKEN;
    const res = await GET(makeRequest('runId=123'));
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.error).toContain('token');
  });

  it('reports a run GitHub does not have as not found', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 404,
      statusText: 'Not Found',
    });
    const res = await GET(makeRequest('runId=999'));
    expect(res.status).toBe(404);
    expect(await res.json()).toMatchObject({ code: 'RUN_NOT_FOUND', runId: '999' });
  });

  it('reports a finished run without result artifacts as having no results', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: () =>
        Promise.resolve({ id: 123, created_at: '2026-11-16T00:00:00Z', status: 'completed' }),
    });
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve({ artifacts: [{ name: 'job_events', id: 1 }] }),
    });
    const res = await GET(makeRequest('runId=123'));
    expect(res.status).toBe(404);
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=0, s-maxage=300');
    expect(await res.json()).toMatchObject({ code: 'NO_RESULTS', runId: '123' });
  });

  it('reports a listed but expired results artifact as expired', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: () =>
        Promise.resolve({ id: 123, created_at: '2026-08-01T00:00:00Z', status: 'completed' }),
    });
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: () =>
        Promise.resolve({
          artifacts: [{ name: 'results_bmk', id: 10, archive_download_url: '', expired: true }],
        }),
    });
    const res = await GET(makeRequest('runId=123'));
    expect(res.status).toBe(410);
    expect(await res.json()).toMatchObject({ code: 'ARTIFACTS_EXPIRED' });
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it('returns error when artifact download fails', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve({ id: 123, created_at: '2026-01-01T00:00:00Z' }),
    });
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: () =>
        Promise.resolve({
          artifacts: [{ name: 'results_bmk', id: 10, archive_download_url: 'http://dl' }],
        }),
    });
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 410,
      statusText: 'Gone',
    });
    const res = await GET(makeRequest('runId=123'));
    expect(res.status).toBe(410);
    expect(await res.json()).toMatchObject({ code: 'ARTIFACTS_EXPIRED', runId: '123' });
  });

  it('returns benchmarks on success', async () => {
    const bmkData = [rawRow()];

    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: () =>
        Promise.resolve({
          id: 123,
          name: 'test-run',
          head_branch: 'main',
          head_sha: 'abc123',
          created_at: '2026-01-01T00:00:00Z',
          html_url: 'http://github.com/run/123',
          conclusion: 'success',
          status: 'completed',
        }),
    });
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: () =>
        Promise.resolve({
          artifacts: [{ name: 'results_bmk', id: 10, archive_download_url: 'http://dl' }],
        }),
    });
    const fakeBuffer = new ArrayBuffer(8);
    mockFetch.mockResolvedValueOnce({
      ok: true,
      arrayBuffer: () => Promise.resolve(fakeBuffer),
    });

    const bmkJson = JSON.stringify(bmkData);
    mockGetEntries.mockReturnValue([
      { entryName: 'results.json', getData: () => Buffer.from(bmkJson) },
    ]);

    const res = await GET(makeRequest('runId=123'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.runInfos).toHaveLength(1);
    expect(body.runInfos[0].id).toBe(123);
    expect(body.runInfos[0].isNonMainBranch).toBe(false);
    expect(body.benchmarks).toHaveLength(1);
    expect(body.benchmarks[0].hardware).toBe('h200');
    expect(body.benchmarks[0].run_url).toBe('http://github.com/run/123');
    expect(body.evaluations).toEqual([]);
  });

  it.each([
    [true, 2],
    [false, 1],
  ])(
    'stitches the published curve only when the changelog is append-only (%p)',
    async (appendOnly, expectedRows) => {
      const image = 'lmsysorg/sglang:v0.5.0';
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            id: 123,
            head_branch: 'feature',
            created_at: '2026-01-02T00:00:00Z',
            html_url: 'http://github.com/run/123',
          }),
      });
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            artifacts: [
              {
                name: 'results_bmk',
                id: 10,
                archive_download_url: 'http://dl/bmk',
              },
              {
                name: 'changelog-metadata',
                id: 11,
                archive_download_url: 'http://dl/cl',
              },
            ],
          }),
      });
      mockFetch.mockResolvedValue({
        ok: true,
        arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)),
      });
      const changelog = {
        base_ref: 'origin/main',
        head_ref: 'abc',
        entries: [
          {
            'config-keys': ['dsr1-fp8-h200-sglang'],
            'append-only': appendOnly,
          },
        ],
      };
      mockGetEntries
        .mockReturnValueOnce([
          {
            entryName: 'results.json',
            getData: () => Buffer.from(JSON.stringify([rawRow({ image })])),
          },
        ])
        .mockReturnValueOnce([
          {
            entryName: 'changelog_metadata.json',
            getData: () => Buffer.from(JSON.stringify(changelog)),
          },
        ]);
      const run = normalizeArtifactRows([rawRow({ image })], '2026-01-01')[0];
      mockGetCachedBenchmarks.mockResolvedValue([
        {
          ...run,
          id: 55,
          conc: 64,
          date: '2026-01-01',
          run_url: 'http://github.com/run/100',
        },
      ]);

      const res = await GET(makeRequest('runId=123'));
      const body = await res.json();

      expect(res.status).toBe(200);
      expect(body.benchmarks).toHaveLength(expectedRows);
      expect(mockGetCachedBenchmarks).toHaveBeenCalledTimes(appendOnly ? 1 : 0);
      if (appendOnly) {
        expect(body.benchmarks[1]).toMatchObject({
          id: 55,
          date: '2026-01-01',
          run_url: 'http://github.com/run/123',
          curve_date: '2026-01-02',
        });
      }
    },
  );

  it('reads per-config bmk_* artifacts when results_bmk is missing (agentic-only sweeps)', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: () =>
        Promise.resolve({
          id: 777,
          name: 'agentic-run',
          head_branch: 'amd/agentx',
          head_sha: 'ccc',
          created_at: '2026-07-07T00:00:00Z',
          html_url: 'http://github.com/run/777',
          conclusion: 'success',
          status: 'completed',
        }),
    });
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: () =>
        Promise.resolve({
          artifacts: [
            {
              name: 'bmk_agentic_dsv4_conc72',
              id: 30,
              archive_download_url: 'http://dl-a',
            },
            {
              name: 'bmk_agentic_dsv4_conc56',
              id: 31,
              archive_download_url: 'http://dl-b',
            },
            {
              name: 'agentic_dsv4_conc72',
              id: 32,
              archive_download_url: 'http://dl-blob',
            },
            {
              name: 'server_logs_dsv4_conc72',
              id: 33,
              archive_download_url: 'http://dl-log',
            },
          ],
        }),
    });
    mockFetch.mockResolvedValueOnce({
      ok: true,
      arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)),
    });
    mockFetch.mockResolvedValueOnce({
      ok: true,
      arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)),
    });
    mockGetEntries
      .mockReturnValueOnce([
        {
          entryName: 'dsv4_conc72.json',
          getData: () => Buffer.from(JSON.stringify(rawAgenticRow())),
        },
      ])
      .mockReturnValueOnce([
        {
          entryName: 'dsv4_conc56.json',
          getData: () => Buffer.from(JSON.stringify(rawAgenticRow({ users: 56 }))),
        },
      ]);

    const res = await GET(makeRequest('runId=777'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.benchmarks).toHaveLength(2);
    expect(
      body.benchmarks
        .map((b: { conc: number }) => b.conc)
        .toSorted((a: number, b: number) => a - b),
    ).toEqual([56, 72]);
    expect(body.benchmarks[0].benchmark_type).toBe('agentic_traces');
    expect(body.benchmarks[0].hardware).toBe('mi355x');
    expect(body.benchmarks[0].run_url).toBe('http://github.com/run/777');
    expect(mockFetch).toHaveBeenCalledTimes(4);
  });

  it('downloads a single raw bundle for a completed run, preserving both eval jobs', async () => {
    mockRunArtifacts(
      [
        { name: 'bmk_point', id: 1, archive_download_url: 'http://bmk' },
        { name: 'eval_first', id: 2, archive_download_url: 'http://eval' },
        { name: 'eval_second', id: 3, archive_download_url: 'http://eval2' },
        { name: 'benchmark-points-v1', id: 4, archive_download_url: 'http://bulk' },
      ],
      [
        {
          'bmk_point/point.json': JSON.stringify(rawRow()),
          'eval_first/meta_env.json': JSON.stringify(rawEvalRow({ conc: 8 })),
          'eval_first/results_0.json': JSON.stringify({
            lm_eval_version: '0.4',
            results: { gsm8k: { exact_match: 0.81 } },
          }),
          'eval_second/meta_env.json': JSON.stringify(rawEvalRow({ conc: 16 })),
          'eval_second/results_0.json': JSON.stringify({
            lm_eval_version: '0.4',
            results: { gsm8k: { exact_match: 0.82 } },
          }),
        },
      ],
    );
    const res = await GET(makeRequest('runId=888'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.benchmarks).toHaveLength(1);
    expect(body.evaluations.map((row: EvalRow) => [row.conc, row.metrics.score])).toEqual([
      [8, 0.81],
      [16, 0.82],
    ]);
    expect(mockFetch).toHaveBeenCalledTimes(3);
    expect(mockFetch.mock.calls[2][0]).toBe('http://bulk');
  });

  it('does not use an earlier bundle during a live rerun', async () => {
    mockRunArtifacts(
      [
        { name: 'benchmark-points-v1', id: 1, archive_download_url: 'http://old' },
        { name: 'bmk_point', id: 2, archive_download_url: 'http://live' },
      ],
      [{ 'point.json': JSON.stringify(rawRow()) }],
      'in_progress',
    );
    const res = await GET(makeRequest('runId=888'));
    expect(res.status).toBe(200);
    expect(mockFetch.mock.calls[2][0]).toBe('http://live');
  });

  it('does not cache or serve incomplete completed bundles', async () => {
    mockRunArtifacts(
      [
        { name: 'bmk_missing', id: 1, archive_download_url: 'http://bmk' },
        { name: 'benchmark-points-v1', id: 2, archive_download_url: 'http://bulk' },
      ],
      [{ 'bmk_other/point.json': JSON.stringify(rawRow()) }],
    );
    const res = await GET(makeRequest('runId=888'));
    expect(res.status).toBe(503);
    expect(res.headers.get('cache-control')).toContain('no-store');
  });

  it('reads a fixed-sequence run from per-job bmk_* artifacts with no results_bmk', async () => {
    mockRunArtifacts(
      [
        { name: 'bmk_dsr1_conc128_h200-nv_0', id: 40, archive_download_url: 'http://dl-a' },
        { name: 'bmk_dsr1_conc256_h200-nv_1', id: 41, archive_download_url: 'http://dl-b' },
        { name: 'server_logs_dsr1_conc128_h200-nv_0', id: 42, archive_download_url: 'http://log' },
      ],
      [
        { 'dsr1_conc128.json': JSON.stringify(rawRow()) },
        { 'dsr1_conc256.json': JSON.stringify(rawRow({ conc: 256 })) },
      ],
    );

    const res = await GET(makeRequest('runId=888'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(
      body.benchmarks.map((b: BenchmarkRow) => b.conc).toSorted((a: number, b: number) => a - b),
    ).toEqual([128, 256]);
    expect(mockFetch).toHaveBeenCalledTimes(4);
  });

  it('reads per-job bmk_* artifacts first and results_bmk only for points they lack', async () => {
    mockRunArtifacts(
      [
        { name: 'results_bmk', id: 40, archive_download_url: 'http://dl-merged' },
        { name: 'bmk_agentic_dsv4_conc72', id: 41, archive_download_url: 'http://dl-a' },
      ],
      [
        { 'dsv4_conc72.json': JSON.stringify(rawAgenticRow()) },
        { 'agg_bmk.json': JSON.stringify([rawRow(), rawAgenticRow({ tput_per_gpu: 1 })]) },
      ],
    );

    const res = await GET(makeRequest('runId=888'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(
      body.benchmarks.map((b: BenchmarkRow) => [b.benchmark_type, b.metrics.tput_per_gpu]),
    ).toEqual([
      ['agentic_traces', 20000],
      ['single_turn', 100.5],
    ]);
    expect(mockFetch.mock.calls.slice(2).map(([url]) => url)).toEqual([
      'http://dl-a',
      'http://dl-merged',
    ]);
  });

  it('does not restore from results_bmk a point whose per-job copy failed required power', async () => {
    mockRunArtifacts(
      [
        { name: 'results_bmk', id: 40, archive_download_url: 'http://dl-merged' },
        { name: 'bmk_dsr1_conc128_h200-nv_0', id: 41, archive_download_url: 'http://dl-a' },
      ],
      [
        { 'dsr1_conc128.json': JSON.stringify(rawRow({ require_power: true })) },
        { 'agg_bmk.json': JSON.stringify([rawRow(), rawRow({ conc: 256 })]) },
      ],
    );

    const res = await GET(makeRequest('runId=888'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.benchmarks.map((b: BenchmarkRow) => b.conc)).toEqual([256]);
  });

  it('skips malformed per-job files and rows that are not objects', async () => {
    mockRunArtifacts(
      [
        { name: 'bmk_dsr1_conc128_h200-nv_0', id: 40, archive_download_url: 'http://dl-a' },
        { name: 'bmk_dsr1_conc256_h200-nv_1', id: 41, archive_download_url: 'http://dl-b' },
      ],
      [
        { 'truncated.json': '{"hw":', 'null.json': 'null', 'dsr1_conc128.json': '[1, null, []]' },
        { 'dsr1_conc256.json': JSON.stringify([rawRow({ conc: 256 }), 'text']) },
      ],
    );

    const res = await GET(makeRequest('runId=888'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.benchmarks.map((b: BenchmarkRow) => b.conc)).toEqual([256]);
  });

  it('keeps only the newest per-config artifact when names repeat', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: () =>
        Promise.resolve({
          id: 999,
          head_branch: 'feature/agentic',
          html_url: 'http://github.com/run/999',
          created_at: '2026-07-07T00:00:00Z',
        }),
    });
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: () =>
        Promise.resolve({
          artifacts: [
            {
              name: 'bmk_agentic_dsv4_conc72',
              id: 50,
              archive_download_url: 'http://dl-old',
            },
            {
              name: 'bmk_agentic_dsv4_conc72',
              id: 51,
              archive_download_url: 'http://dl-new',
            },
          ],
        }),
    });
    mockFetch.mockResolvedValueOnce({
      ok: true,
      arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)),
    });
    mockGetEntries.mockReturnValueOnce([
      {
        entryName: 'dsv4_conc72.json',
        getData: () => Buffer.from(JSON.stringify(rawAgenticRow())),
      },
    ]);

    const res = await GET(makeRequest('runId=999'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.benchmarks).toHaveLength(1);
    expect(mockFetch).toHaveBeenCalledTimes(3);
    expect(mockFetch.mock.calls[2][0]).toBe('http://dl-new');
  });

  it('reads per-job evals without an aggregate, skips logs and selects the latest result', async () => {
    const metadata = JSON.stringify(rawEvalRow());
    const job = (score: number, day: string) => ({
      'meta_env.json': metadata,
      [`results_2026-07-${day}T01-02-03.json`]: JSON.stringify({
        lm_eval_version: '0.4',
        results: { gsm8k: { 'exact_match,strict-match': score } },
        'n-samples': { gsm8k: { effective: 100 } },
      }),
    });
    mockRunArtifacts(
      [
        { name: 'eval_server_logs_x', id: 33, archive_download_url: 'http://logs' },
        { name: 'eval_test_2', id: 32, archive_download_url: 'http://second' },
        { name: 'eval_test_1', id: 31, archive_download_url: 'http://first' },
      ],
      [job(0.5, '01'), job(0.92, '02')],
    );
    const res = await GET(makeRequest('runId=888'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.evaluations).toHaveLength(1);
    expect(body.evaluations[0]).toMatchObject({
      task: 'gsm8k',
      metrics: { score: 0.92, n_eff: 100 },
    });
    expect(mockFetch).toHaveBeenCalledTimes(4);
  });

  it('returns evaluations for eval-only runs', async () => {
    const evalData = [rawEvalRow()];

    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: () =>
        Promise.resolve({
          id: 321,
          name: 'eval-only',
          head_branch: 'feature/evals',
          head_sha: 'abc123',
          created_at: '2026-03-01T12:34:56Z',
          html_url: 'http://github.com/run/321',
          conclusion: 'success',
          status: 'completed',
        }),
    });
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: () =>
        Promise.resolve({
          artifacts: [
            {
              name: 'eval_results_all',
              id: 20,
              archive_download_url: 'http://dl-eval',
            },
          ],
        }),
    });
    mockFetch.mockResolvedValueOnce({
      ok: true,
      arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)),
    });

    const evalJson = JSON.stringify(evalData);
    mockGetEntries.mockReturnValue([
      { entryName: 'agg_eval_all.json', getData: () => Buffer.from(evalJson) },
    ]);

    const res = await GET(makeRequest('runId=321'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.benchmarks).toEqual([]);
    expect(body.evaluations).toHaveLength(1);
    expect(body.evaluations[0]).toMatchObject({
      hardware: 'gb300',
      framework: 'dynamo-sglang',
      model: 'dsr1',
      precision: 'fp8',
      task: 'gsm8k',
    });
    expect(body.evaluations[0].run_url).toBe('http://github.com/run/321');
  });

  it('caches a completed run at the CDN for an hour under the dashboard tag', async () => {
    mockRunWithBenchmarks('completed');
    const res = await GET(makeRequest('runId=123'));
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe(
      'public, max-age=60, s-maxage=3600, stale-while-revalidate=86400',
    );
    expect(res.headers.get('Vercel-Cache-Tag')).toBe('db-cdn');
    const body = await res.json();
    expect(body.benchmarks).toHaveLength(1);
  });

  it('sends plain JSON without Vary so the CDN keeps one entry per run', async () => {
    mockRunWithBenchmarks('completed');
    const res = await GET(
      new NextRequest('http://localhost/api/unofficial-run?runId=123', {
        headers: { 'Accept-Encoding': 'gzip, deflate, br, zstd' },
      }),
    );
    expect(res.headers.get('Content-Encoding')).toBeNull();
    expect(res.headers.get('Vary')).toBeNull();
    const body = await res.json();
    expect(body.benchmarks).toHaveLength(1);
  });

  it.each(['in_progress', 'queued', null])(
    'caches a %p run for 30 seconds only',
    async (status) => {
      mockRunWithBenchmarks(status);
      const res = await GET(makeRequest('runId=123'));
      expect(res.status).toBe(200);
      expect(res.headers.get('Cache-Control')).toBe('public, max-age=0, s-maxage=30');
    },
  );

  it('caches a missing run briefly so repeated polling stays off GitHub', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 404,
      statusText: 'Not Found',
      headers: new Headers(),
    });
    const res = await GET(makeRequest('runId=999'));
    expect(res.status).toBe(404);
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=0, s-maxage=300');
  });

  it('reports a finished run whose listing succeeded empty as having no results', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve({ id: 123, status: 'completed' }),
    });
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve({ artifacts: [] }),
    });
    const res = await GET(makeRequest('runId=123'));
    expect(res.status).toBe(404);
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=0, s-maxage=300');
    expect(await res.json()).toMatchObject({ code: 'NO_RESULTS' });
  });

  it.each([
    ['an old run', '2026-06-22T16:44:01Z'],
    ['a recent run', new Date().toISOString()],
  ])('asks for a retry when the artifact list of %s cannot be read', async (_, createdAt) => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve({ id: 123, status: 'completed', created_at: createdAt }),
    });
    mockFetch.mockResolvedValue({ ok: false, status: 502, statusText: 'Bad Gateway' });
    const res = await GET(makeRequest('runId=123'));
    expect(res.status).toBe(503);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(await res.json()).toMatchObject({ code: 'GITHUB_UNAVAILABLE', runId: '123' });
  });

  it('reports an old run whose listing marks the results expired as expired', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: () =>
        Promise.resolve({ id: 123, status: 'completed', created_at: '2026-06-22T16:44:01Z' }),
    });
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: () =>
        Promise.resolve({
          artifacts: [{ name: 'results_bmk', id: 10, archive_download_url: '', expired: true }],
        }),
    });
    const res = await GET(makeRequest('runId=123'));
    expect(res.status).toBe(410);
    expect(await res.json()).toMatchObject({ code: 'ARTIFACTS_EXPIRED' });
  });

  it('turns a GitHub rate limit into an uncached 503 with Retry-After', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 403,
      statusText: 'Forbidden',
      headers: new Headers({ 'x-ratelimit-remaining': '0', 'retry-after': '120' }),
    });
    const res = await GET(makeRequest('runId=123'));
    expect(res.status).toBe(503);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(res.headers.get('Retry-After')).toBe('120');
    const body = await res.json();
    expect(body.error).toContain('rate limit');
  });

  it('passes a non-rate-limit GitHub 403 through uncached, naming the status', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 403,
      // GitHub answers over HTTP/2, which has no status text.
      statusText: '',
      headers: new Headers({ 'x-ratelimit-remaining': '4000' }),
    });
    const res = await GET(makeRequest('runId=123'));
    expect(res.status).toBe(403);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    const body = await res.json();
    expect(body.error).toBe('GitHub API returned 403 for workflow run 123');
  });

  it('returns 500 on unexpected error', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    mockFetch.mockRejectedValueOnce(new Error('Network failure'));
    const res = await GET(makeRequest('runId=123'));
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.error).toContain('unofficial run');
    expect(logged).toHaveBeenCalledWith(
      'Error processing unofficial run:',
      expect.objectContaining({ message: 'Network failure' }),
    );
    logged.mockRestore();
  });

  it('uses today date when created_at is missing', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve({ id: 456, head_branch: 'feature' }),
    });
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: () =>
        Promise.resolve({
          artifacts: [{ name: 'results_bmk', id: 20, archive_download_url: 'http://dl' }],
        }),
    });
    const fakeBuffer = new ArrayBuffer(8);
    mockFetch.mockResolvedValueOnce({
      ok: true,
      arrayBuffer: () => Promise.resolve(fakeBuffer),
    });

    mockGetEntries.mockReturnValue([]);

    const res = await GET(makeRequest('runId=456'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.runInfos).toHaveLength(1);
    expect(body.runInfos[0].isNonMainBranch).toBe(true);
    expect(body.benchmarks).toHaveLength(0);
  });

  it('merges data from multiple comma-separated runIds', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: () =>
        Promise.resolve({
          id: 111,
          name: 'run-1',
          head_branch: 'feature/a',
          head_sha: 'aaa',
          created_at: '2026-01-01T00:00:00Z',
          html_url: 'http://github.com/run/111',
          conclusion: 'success',
          status: 'completed',
        }),
    });
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: () =>
        Promise.resolve({
          artifacts: [
            {
              name: 'results_bmk',
              id: 10,
              archive_download_url: 'http://dl-1',
            },
          ],
        }),
    });
    mockFetch.mockResolvedValueOnce({
      ok: true,
      arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)),
    });
    mockGetEntries.mockReturnValueOnce([
      {
        entryName: 'r1.json',
        getData: () => Buffer.from(JSON.stringify([rawRow()])),
      },
    ]);

    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: () =>
        Promise.resolve({
          id: 222,
          name: 'run-2',
          head_branch: 'feature/b',
          head_sha: 'bbb',
          created_at: '2026-01-02T00:00:00Z',
          html_url: 'http://github.com/run/222',
          conclusion: 'success',
          status: 'completed',
        }),
    });
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: () =>
        Promise.resolve({
          artifacts: [
            {
              name: 'results_bmk',
              id: 20,
              archive_download_url: 'http://dl-2',
            },
          ],
        }),
    });
    mockFetch.mockResolvedValueOnce({
      ok: true,
      arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)),
    });
    mockGetEntries.mockReturnValueOnce([
      {
        entryName: 'r2.json',
        getData: () => Buffer.from(JSON.stringify([rawRow({ hw: 'mi355x-amds' })])),
      },
    ]);

    const res = await GET(makeRequest('runId=111,222'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.runInfos).toHaveLength(2);
    expect(body.runInfos.map((r: { id: number }) => r.id)).toEqual([111, 222]);
    expect(body.benchmarks).toHaveLength(2);
    expect(body.benchmarks[0].run_url).toBe('http://github.com/run/111');
    expect(body.benchmarks[1].run_url).toBe('http://github.com/run/222');
  });

  it('dedupes repeated runIds in the comma-separated list', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: () =>
        Promise.resolve({
          id: 123,
          head_branch: 'main',
          html_url: 'http://github.com/run/123',
          created_at: '2026-01-01T00:00:00Z',
        }),
    });
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: () =>
        Promise.resolve({
          artifacts: [{ name: 'results_bmk', id: 10, archive_download_url: 'http://dl' }],
        }),
    });
    mockFetch.mockResolvedValueOnce({
      ok: true,
      arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)),
    });
    mockGetEntries.mockReturnValueOnce([]);

    const res = await GET(makeRequest('runId=123,123'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.runInfos).toHaveLength(1);
    expect(mockFetch).toHaveBeenCalledTimes(3);
  });

  it('fails with the upstream status when any runId in the list errors', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: () =>
        Promise.resolve({
          id: 111,
          head_branch: 'main',
          html_url: 'http://github.com/run/111',
          created_at: '2026-01-01T00:00:00Z',
        }),
    });
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: () =>
        Promise.resolve({
          artifacts: [{ name: 'results_bmk', id: 10, archive_download_url: 'http://dl' }],
        }),
    });
    mockFetch.mockResolvedValueOnce({
      ok: true,
      arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)),
    });
    mockGetEntries.mockReturnValueOnce([]);

    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 404,
      statusText: 'Not Found',
    });

    const res = await GET(makeRequest('runId=111,999'));
    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body.error).toContain('999');
  });
});

import validProcessorPower from '../../../../../db/src/etl/fixtures/power-processor/valid-power.json';
import missingProcessorPower from '../../../../../db/src/etl/fixtures/power-processor/missing-power.json';
import { transformBenchmarkRows } from '@/lib/benchmarks/benchmark-transform';

it('carries the actual processor audit and power through API mapping into measured chart fields', () => {
  const rows = normalizeArtifactRows([validProcessorPower, missingProcessorPower], '2026-09-11');
  expect(rows[0].power_audit).toMatchObject({
    source: 'power_validation_benchmark_result.json',
    observed_gpu_ids: ['0', '1'],
    sample_count: 34,
  });
  expect(rows[1].power_invalid_reasons).toEqual(['telemetry_file_missing']);
  expect(rows[1].metrics).not.toHaveProperty('avg_power_w');
  const points = transformBenchmarkRows(rows).chartData[0];
  expect(points[0].measuredAvgPower?.y).toBe(500);
  expect(points[0].measuredP75Power?.y).toBe(500);
  expect(points[0].measuredP90Power?.y).toBe(500);
  expect(points[0].measuredWhPerSuccessfulQuery?.y).toBeCloseTo(100 / 3600);
  expect(points[0].measuredPrefillAvgPower).toBeUndefined();
  expect(points[1].measuredAvgPower).toBeUndefined();
  expect(points[1].power_audit?.observed_gpu_count).toBe(0);
});
