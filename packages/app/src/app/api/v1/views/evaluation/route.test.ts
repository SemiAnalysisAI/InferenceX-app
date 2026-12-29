import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi, mock } from 'bun:test';

const { mockGetAllEvalResults, mockGetDb, mockUnofficial } = {
  mockGetAllEvalResults: vi.fn(),
  mockUnofficial: vi.fn(),
  mockGetDb: vi.fn(() => 'mock-sql'),
};
mock.module('@/app/api/unofficial-run/route', () => ({ GET: mockUnofficial }));

mock.module('@semianalysisai/inferencex-db/connection', () => ({
  getDb: mockGetDb,
  FIXTURES_MODE: false,
}));

mock.module('@semianalysisai/inferencex-db/queries/evaluations', () => ({
  getAllEvalResults: mockGetAllEvalResults,
}));

mock.module('@/lib/cache/api-cache', () => ({
  cachedQuery: (fn: (...args: unknown[]) => unknown) => fn,
  cachedJson: (_request: Request, data: unknown) => Response.json(data),
  cachedText: (data: string, contentType: string) =>
    new Response(data, { headers: { 'Content-Type': contentType } }),
}));

import {
  aggregateEvaluationChartRows,
  buildEvalChangelogEntries,
  buildEvaluationChartRows,
} from '@/components/evaluation/chart-data';
import type { EvalRow } from '@/lib/api/api';
import { Model } from '@/lib/catalog/data-mappings';

// Imported after mock.module so the route builds its reader from the mocked cachedQuery.
const { GET } = await import('./route');

function request(path: string): NextRequest {
  return new NextRequest(new URL(path, 'http://localhost'));
}

function evalRow(overrides: Partial<EvalRow> = {}): EvalRow {
  return {
    id: 1,
    config_id: 1,
    hardware: 'h200',
    framework: 'sglang',
    model: 'dsr1',
    precision: 'fp8',
    spec_method: 'none',
    spec_algorithm: null,
    spec_draft_model: null,
    disagg: false,
    is_multinode: false,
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
    task: 'gsm8k',
    date: '2026-03-01',
    conc: 128,
    metrics: { em_strict: 0.9, em_strict_se: 0.01 },
    timestamp: '2026-03-01T00:00:00Z',
    run_url: 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/123',
    ...overrides,
  };
}

const m4 = (overrides: Partial<EvalRow>) =>
  evalRow({
    model: 'minimaxm4',
    disagg: true,
    is_multinode: true,
    prefill_tp: 77,
    decode_tp: 78,
    prefill_ep: 79,
    decode_ep: 81,
    prefill_num_workers: 82,
    decode_num_workers: 83,
    num_prefill_gpu: 84,
    num_decode_gpu: 85,
    metrics: { em_strict: 0.5, em_strict_se: 0.25, dp: 86 },
    ...overrides,
  });

const ROWS: EvalRow[] = [
  evalRow({ id: 1, config_id: 1, metrics: { em_strict: 0.8, em_strict_se: 0.01 } }),
  evalRow({ id: 2, config_id: 1, metrics: { em_strict: 0.9, em_strict_se: 0.01 } }),
  evalRow({
    id: 3,
    config_id: 2,
    task: 'aime25',
    date: '2026-03-05',
    hardware: 'b200',
    framework: 'trtllm',
    metrics: { em_strict: 0.7, em_strict_se: 0.02 },
  }),
];

const MODEL = Model.DeepSeek_R1;

beforeEach(() => {
  vi.clearAllMocks();
  mockGetAllEvalResults.mockResolvedValue(ROWS);
  mockUnofficial.mockImplementation(() => Response.json({ evaluations: [] }));
});

describe('GET /api/v1/views/evaluation', () => {
  it('accepts public run IDs without changing the official date domain and keeps sources separate', async () => {
    mockUnofficial.mockImplementation(() =>
      Response.json({
        evaluations: [
          evalRow({
            id: 99,
            date: '2026-04-01',
            run_url: 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/456',
          }),
        ],
      }),
    );
    const response = await GET(
      request(
        `/api/v1/views/evaluation?model=${MODEL}&benchmark=gsm8k&unofficialrun=456&gpus=h200`,
      ),
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.params.date).toBe('2026-03-05');
    expect(body.rows).toHaveLength(2);
    expect(body.rows.map((row: { source: string }) => row.source)).toEqual([
      'official',
      'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/456',
    ]);
    expect(mockUnofficial.mock.calls[0][0].nextUrl.searchParams.get('runId')).toBe('456');
  });
  it('requires model', async () => {
    const res = await GET(request('/api/v1/views/evaluation'));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.param).toBe('model');
    expect(Array.isArray(body.allowed)).toBe(true);
  });

  it('rejects unknown models with the allowed list', async () => {
    const res = await GET(request('/api/v1/views/evaluation?model=not-a-model'));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.param).toBe('model');
    expect(body.allowed).toContain(MODEL);
  });

  it('defaults benchmark to the first available and date to the latest', async () => {
    const res = await GET(request(`/api/v1/views/evaluation?model=${MODEL}`));
    expect(res.status).toBe(200);
    const body = await res.json();

    expect(body.view).toBe('evaluation');
    expect(body.apiVersion).toBe('v1');
    expect(body.benchmarks).toEqual(['aime25', 'gsm8k']);
    expect(body.params).toEqual({
      model: MODEL,
      benchmark: 'aime25',
      date: '2026-03-05',
      precisions: ['fp8'],
      format: 'json',
      gpus: [],
      unofficialrun: null,
    });
    expect(body.rows).toHaveLength(1);
    expect(body.rows[0]).toMatchObject({
      hwKey: 'b200_trt',
      score: 0.7,
      n: 1,
      precision: 'fp8',
      framework: 'trtllm',
      date: '2026-03-05',
    });
    expect(body.rows[0].stderr).toBeCloseTo(0.02, 10);
  });

  it('aggregates same-config retries into one row with mean score and n', async () => {
    const res = await GET(request(`/api/v1/views/evaluation?model=${MODEL}&benchmark=gsm8k`));
    const body = await res.json();
    expect(body.rows).toHaveLength(1);
    expect(body.rows[0]).toMatchObject({ hwKey: 'h200_sglang', n: 2 });
    expect(body.rows[0].score).toBeCloseTo(0.85, 10);
  });

  it('matches the shared chart-data pipeline (parity)', async () => {
    const res = await GET(request(`/api/v1/views/evaluation?model=${MODEL}&benchmark=gsm8k`));
    const body = await res.json();

    const chartRows = buildEvaluationChartRows(ROWS, 'gsm8k', MODEL, ['fp8'], '2026-03-05');
    const expected = aggregateEvaluationChartRows(
      chartRows,
      new Set(chartRows.map((row) => String(row.hwKey))),
    );
    expect(body.rows).toHaveLength(expected.length);
    expect(body.rows[0].score).toBe(expected[0].score);
    expect(body.rows[0].stderr).toBe(expected[0].scoreError);
    expect(body.rows[0].label).toBe(expected[0].configLabel);
    expect(body.rows[0]).toMatchObject({
      min: expected[0].minScore,
      max: expected[0].maxScore,
      errorMin: expected[0].errorMin,
      errorMax: expected[0].errorMax,
      conc: 128,
      engine: expected[0].engineLabel,
      specMethod: 'none',
      chips: 8,
      evalResultId: 2,
      runUrl: expected[0].runUrl,
      samplesPath: '/api/v1/evaluations/2/samples',
      layout: {
        disagg: false,
        multinode: false,
        dp: null,
        prefill: null,
        decode: { tp: 8, ep: 1, dpAttention: false, workers: null, chips: 8 },
      },
    });
  });

  it('lists the available dates and the changelog of the resolved date', async () => {
    const res = await GET(
      request(`/api/v1/views/evaluation?model=${MODEL}&benchmark=gsm8k&date=2026-03-01`),
    );
    const body = await res.json();
    expect(body.availableDates.toSorted()).toEqual(['2026-03-01', '2026-03-05']);
    expect(body.changelog).toEqual(buildEvalChangelogEntries(ROWS, '2026-03-01', MODEL, ['fp8']));
    expect(body.changelog[0].benchmark).toBe('gsm8k');
  });

  it('keeps missing errors null and reads string ids and a split deployment', async () => {
    mockGetAllEvalResults.mockResolvedValue([
      evalRow({
        id: '7' as unknown as number,
        disagg: true,
        is_multinode: true,
        num_prefill_gpu: 8,
        num_decode_gpu: 16,
        prefill_num_workers: 1,
        decode_num_workers: 2,
        run_url: null,
        metrics: { em_strict: 0.9 },
      }),
    ]);
    const res = await GET(request(`/api/v1/views/evaluation?model=${MODEL}`));
    const body = await res.json();
    const [row] = body.rows;
    expect(row).toMatchObject({
      min: 0.9,
      max: 0.9,
      errorMin: null,
      errorMax: null,
      evalResultId: 7,
      runUrl: null,
      chips: 24,
      layout: { disagg: true, multinode: true, prefill: { workers: 1, chips: 8 } },
    });
    expect(row.layout.decode).toMatchObject({ workers: 2, chips: 16 });
  });

  it('gives unofficial rows no samples path', async () => {
    mockUnofficial.mockImplementation(() =>
      Response.json({ evaluations: [evalRow({ id: 99, run_url: 'https://github.com/x/y/1' })] }),
    );
    const res = await GET(
      request(`/api/v1/views/evaluation?model=${MODEL}&benchmark=gsm8k&unofficialrun=456`),
    );
    const body = await res.json();
    const row = body.rows.at(-1);
    expect(row).toMatchObject({ evalResultId: null, samplesPath: null });
  });

  it.each(['json', 'csv'])('withholds the MiniMax M4 layout everywhere in %s', async (format) => {
    mockGetAllEvalResults.mockResolvedValue([m4({ id: 1 })]);
    mockUnofficial.mockImplementation(() => Response.json({ evaluations: [m4({ id: 2 })] }));
    const res = await GET(
      request(`/api/v1/views/evaluation?model=MiniMax-M4&unofficialrun=456&format=${format}`),
    );
    expect(res.status).toBe(200);
    const body = await res.text();
    expect(body).toContain('0.5');
    expect(body).not.toMatch(/7[789]|8[1-6]|169/u);
    if (format === 'json') {
      const { rows, changelog } = JSON.parse(body);
      expect(rows).toHaveLength(2);
      for (const row of rows) expect(row).toMatchObject({ chips: null, layout: null, conc: 128 });
      expect(changelog).toHaveLength(1);
    }
  });

  it('resolves a requested date to the nearest available date', async () => {
    const res = await GET(
      request(`/api/v1/views/evaluation?model=${MODEL}&benchmark=gsm8k&date=2026-03-02`),
    );
    const body = await res.json();
    expect(body.params.date).toBe('2026-03-01');
  });

  it('rejects a malformed date', async () => {
    const res = await GET(request(`/api/v1/views/evaluation?model=${MODEL}&date=03-02-2026`));
    expect(res.status).toBe(400);
    const resBody = await res.json();
    expect(resBody.param).toBe('date');
  });

  it('rejects an unknown benchmark with the available list', async () => {
    const res = await GET(request(`/api/v1/views/evaluation?model=${MODEL}&benchmark=mmlu`));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.param).toBe('benchmark');
    expect(body.allowed).toEqual(['aime25', 'gsm8k']);
  });

  it('is case-insensitive for model and canonical for precisions', async () => {
    const res = await GET(
      request(
        `/api/v1/views/evaluation?model=${MODEL.toLowerCase()}&benchmark=gsm8k&precisions=fp8`,
      ),
    );
    const body = await res.json();
    expect(body.params.model).toBe(MODEL);
    expect(body.params.precisions).toEqual(['fp8']);
    expect(body.rows).toHaveLength(1);
  });

  it('returns empty rows for a model without eval data', async () => {
    const res = await GET(request('/api/v1/views/evaluation?model=DeepSeek-V4-Pro'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.benchmarks).toEqual([]);
    expect(body.rows).toEqual([]);
    expect(body.params.benchmark).toBeNull();
  });

  it('returns a CSV representation with format=csv', async () => {
    const res = await GET(
      request(`/api/v1/views/evaluation?model=${MODEL}&benchmark=gsm8k&format=csv`),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toContain('text/csv');
    const resText = await res.text();
    const lines = resText.trim().split('\r\n');
    expect(lines[0]).toBe(
      'source,hwKey,label,score,stderr,n,precision,framework,date,min,max,errorMin,errorMax,conc,engine,specMethod,chips,evalResultId,runUrl,samplesPath,disagg,multinode,dp,prefillTp,prefillEp,prefillDpAttention,prefillWorkers,prefillChips,decodeTp,decodeEp,decodeDpAttention,decodeWorkers,decodeChips',
    );
    expect(lines).toHaveLength(2);
    expect(lines[1]).toContain('h200_sglang');
    expect(lines[1]).not.toContain('\n');
  });

  it('returns 500 when the query throws', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    mockGetAllEvalResults.mockRejectedValueOnce(new Error('DB unreachable'));
    const res = await GET(request(`/api/v1/views/evaluation?model=${MODEL}`));
    expect(res.status).toBe(500);
    const resBody = await res.json();
    expect(resBody.error).toBe('Internal server error');
    expect(logged).toHaveBeenCalledWith(
      'Error building evaluation view:',
      expect.objectContaining({ message: 'DB unreachable' }),
    );
    logged.mockRestore();
  });
});
