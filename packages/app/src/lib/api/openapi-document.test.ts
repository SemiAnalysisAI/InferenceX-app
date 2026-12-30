import { describe, expect, it } from 'bun:test';
import { isDeepStrictEqual } from 'node:util';
import type { BenchmarkRow } from '@semianalysisai/inferencex-db/queries/benchmarks';
import Ajv2020 from 'ajv/dist/2020';

import { GET as getNews } from '@/app/api/v1/news/route';
import { toBenchmarkApiRow } from '@/lib/benchmarks/benchmark-api-row';
import { publicPreviewRow } from '@/lib/benchmarks/partner-preview';

import { apiOperations, buildOpenApiDocument } from './api-documentation';

const { schemas } = buildOpenApiDocument().components;
const ajv = new Ajv2020({
  strict: false,
  formats: {
    date: /^\d{4}-\d{2}-\d{2}$/u,
    'date-time': /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/u,
  },
});

function mismatches(component: string, answer: unknown) {
  const validate = ajv.compile(schemas[component]);
  validate(answer);
  return validate.errors ?? [];
}

// A production row as the database driver returns it, with most metrics left out.
const storedRow = {
  id: '443075',
  hardware: 'h100',
  framework: 'sglang',
  model: 'dsv41flash',
  precision: 'fp4',
  spec_method: 'mtp',
  disagg: false,
  is_multinode: false,
  prefill_tp: 8,
  prefill_ep: 8,
  prefill_dp_attention: false,
  prefill_num_workers: 0,
  decode_tp: 8,
  decode_ep: 8,
  decode_dp_attention: false,
  decode_num_workers: 0,
  num_prefill_gpu: 8,
  num_decode_gpu: 8,
  benchmark_type: 'agentic_traces',
  offload_mode: 'off',
  isl: null,
  osl: null,
  conc: 1,
  image: 'lmsysorg/sglang:nightly-dev-cu13-20260922-582389ce',
  recipe_fingerprint: '8634ff146c13e366cad8b4b33e87b9ea631bd2cedb42fb070d26d62e6b428fb0',
  metrics: {
    p90_intvty: 90.66183136899366,
    p90_ttft: 13.59186,
    p90_e2el: 39.81564,
    offload_mode: 'off',
    kv_offloading: 'none',
    spec_algorithm: 'dspark',
    spec_draft_model: 'native',
  },
  workers: null,
  power_invalid_reasons: null,
  power_audit: null,
  active_token_weight_source: null,
  date: '2026-09-24',
  workflow_run_id: '2550',
  run_started_at: '2026-09-24 14:00:26+00',
  run_url: 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/35690159495/attempts/2',
  curve_date: '2026-09-24',
  curve_workflow_run_id: '2550',
  curve_run_started_at: '2026-09-24 14:00:26+00',
} as unknown as BenchmarkRow;

describe('OpenAPI document', () => {
  it('names components the way the specification allows', () => {
    expect(Object.keys(schemas).filter((name) => !/^[\w.-]+$/u.test(name))).toEqual([]);
  });

  it('describes every operation with its own answer schema', () => {
    const misdescribed = apiOperations.filter((operation) => {
      const success = operation.responses.find(({ status }) => status.startsWith('2'))!;
      return !isDeepStrictEqual(schemas[operation.responseShapeName], success.schema);
    });
    expect(misdescribed.map(({ id }) => id)).toEqual([]);
  });

  it('publishes calls that answer with JSON instead of a redirect', () => {
    const redirected = apiOperations.filter(
      ({ parameters, curlUrl }) =>
        parameters.some(({ name }) => name === 'redirect') &&
        new URL(curlUrl).searchParams.get('redirect') !== '0',
    );
    expect(redirected.map(({ id }) => id)).toEqual([]);
  });

  it('accepts benchmark rows as the routes send them', () => {
    expect(mismatches('BenchmarkRows', [toBenchmarkApiRow(storedRow)])).toEqual([]);
    expect(mismatches('BenchmarkRows', [storedRow])).toEqual([]);
    expect(mismatches('BenchmarkHistoryRows', [storedRow])).toEqual([]);
  });

  it('accepts rows of a preview model without its withheld deployment', () => {
    const row = { ...storedRow, model: 'minimaxm4' };
    expect(publicPreviewRow(row)).not.toHaveProperty('num_decode_gpu');
    expect(mismatches('BenchmarkRows', [publicPreviewRow(toBenchmarkApiRow(row))])).toEqual([]);
    expect(mismatches('BenchmarkHistoryRows', [publicPreviewRow(row)])).toEqual([]);

    const { model, hardware, framework, precision, spec_method, disagg, isl, osl, date } = row;
    const config = { model, hardware, framework, precision, spec_method, disagg, date };
    const available = { ...config, isl, osl, benchmark_type: 'agentic_traces' };
    expect(mismatches('AvailabilityRows', [publicPreviewRow(available)])).toEqual([]);
    const submission = {
      ...config,
      is_multinode: false,
      num_prefill_gpu: 1,
      num_decode_gpu: 1,
      prefill_tp: 1,
      prefill_ep: 1,
      decode_tp: 1,
      decode_ep: 1,
      image: null,
      total_datapoints: 6,
      distinct_sequences: 1,
      scenarios: ['agentic-traces'],
      distinct_concurrencies: 6,
      max_concurrency: 2432,
    };
    const answer = { summary: [submission, publicPreviewRow(submission)], volume: [] };
    expect(mismatches('Submissions', answer)).toEqual([]);
  });

  it('accepts every published news entry', async () => {
    const response = await getNews(new Request('https://example.org/api/v1/news'));
    const answer = await response.json();
    expect(mismatches('SiteNews', answer)).toEqual([]);
  });
});
