import { describe, expect, it } from 'bun:test';
import { mapEvalArtifact, evalPointKey, newerEval } from './eval-artifacts';
import { mapAggEvalRow } from './eval-mapper';
import { createSkipTracker } from './skip-tracker';

const meta = {
  infmax_model_prefix: 'dsr1',
  hw: 'h200-nv',
  framework: 'vllm',
  precision: 'fp8',
  tp: 8,
  ep: 1,
  isl: 0,
  osl: 0,
  conc: 64,
};
const result = (score: number) => ({
  result_format: 'inferencex-eval-v1',
  results: { gsm8k: { acc: score, acc_stderr: 0.04 } },
});

describe('raw eval artifacts', () => {
  it('uses the newest recognized result per completed concurrency and pairs its sample suffix', () => {
    const files = new Map<string, unknown>([
      ['meta_env.json', { ...meta, eval_concs: [64, 16, 4], completed_eval_concs: ['16', 4] }],
      ['results_2026-10-10T01-02-03.000000002_conc16_2.json', result(0.6)],
      ['results_2026-10-10T01-02-03.000000001_conc16.json', result(0.2)],
      ['results_2026-10-10T01-02-04_conc16.json', { results: {} }],
      ['results_2026-10-10T01-02-05_conc16.json', null],
      ['results_2026-10-10T01-02-06_conc64.json', result(0.9)],
      ['results_2026-10-10T01-02-07.json', result(1)],
      ['results_2026-10-10T01-02-08_conc4.json', result(0)],
    ]);
    const rows = mapEvalArtifact(files, createSkipTracker());
    expect(rows.map((r) => [r.params.conc, r.params.metrics.score])).toEqual([
      [4, 0],
      [16, 0.6],
    ]);
    expect(rows[1].samplesName).toBe('samples_gsm8k_2026-10-10T01-02-03.000000002_conc16_2.jsonl');
    expect(rows[1].params.metrics).toMatchObject({ score_se: 0.04, acc: 0.6 });
    expect(newerEval(rows[0], rows[1])).toBe(true);
  });

  it('uses mtime and then filename for non-timestamped results, including vendor formats', () => {
    const files = new Map<string, unknown>([
      ['meta_env.json', meta],
      ['results_z.json', result(0.8)],
      ['results_a.json', result(0.3)],
      ['report.json', result(0.1)],
    ]);
    const modified = new Map([
      ['report.json', 42],
      ['results_a.json', 42],
      ['results_z.json', 40],
    ]);
    expect(
      mapEvalArtifact(files, createSkipTracker(), null, modified)[0].params.metrics.score,
    ).toBe(0.3);
  });

  it('maps GPQA once, preserves AL counters and matches the legacy identity', () => {
    const task = 'gpqa_diamond';
    const files = new Map<string, unknown>([
      ['meta_env.json', meta],
      [
        'al_gate_job.json',
        { status: 'pass', acceptance_length: 3.51, verifications: 500, ratio: 1 },
      ],
      ['gpqa_report.json', { status: 'ok', score: 0.4 }],
      [
        'results_job.json',
        {
          lm_eval_version: '0.4.9',
          results: {
            [task]: { 'exact_match,strict-match': 0.8, 'exact_match_stderr,strict-match': 0.01 },
          },
          configs: { [task]: { filter_list: [{ name: 'strict-match' }] } },
          'n-samples': { [task]: { effective: 396 } },
        },
      ],
    ]);
    const rows = mapEvalArtifact(files, createSkipTracker());
    expect(rows).toHaveLength(1);
    expect(rows[0].samplesName).toBe('samples_gpqa_diamond_job.jsonl');
    expect(rows[0].params.metrics).toEqual({
      score: 0.8,
      score_se: 0.01,
      em_strict: 0.8,
      em_strict_se: 0.01,
      n_eff: 396,
      al_gate_acceptance_length: 3.51,
      al_gate_verifications: 500,
      al_gate_ratio: 1,
      al_gate_pass: 1,
    });
    const legacy = mapAggEvalRow({ ...meta, task }, createSkipTracker())!;
    expect(evalPointKey(rows[0].params)).toEqual(evalPointKey(legacy));
  });

  it('honors configured family order and retains raw metrics without invalid standard errors', () => {
    const files = new Map<string, unknown>([
      ['meta_env.json', meta],
      [
        'results.json',
        {
          lm_eval_version: '0.4.9',
          results: {
            a: { 'acc,none': 0.7, 'acc_stderr,none': 'N/A', 'acc,flex': 0.9 },
            b: {
              'f1,strict': 0.4,
              'f1,strict-final': 0.6,
              'f1_stderr,strict-final': -1,
              'f1,extract': 0.8,
            },
            c: { 'exact_match,extract': 0.2 },
          },
          configs: {
            a: {
              metric_list: [{ metric: 'acc' }],
              filter_list: [{ name: 'none' }, { name: 'flex' }],
            },
            b: {
              metric_list: [{ metric: 'f1' }],
              filter_list: [{ name: 'strict' }, { name: 'strict-final' }, { name: 'extract' }],
            },
            c: { filter_list: [{ name: 'extract' }] },
          },
        },
      ],
    ]);
    const metrics = mapEvalArtifact(files, createSkipTracker()).map((r) => r.params.metrics);
    expect(metrics[0]).toMatchObject({ 'acc,none': 0.7, score: 0.7, em_flexible: 0.9 });
    expect(metrics[1]).toMatchObject({ score: 0.6, em_strict: 0.6, em_flexible: 0.8 });
    expect(metrics[2]).toMatchObject({ score: 0.2, em_flexible: 0.2 });
    for (const m of metrics) expect(m).not.toHaveProperty('score_se');
  });

  it('does not turn invalid primaries or infrastructure errors into scores', () => {
    for (const data of [
      { ...result(0.9), integration_error: { message: 'private diagnostic' } },
      { ...result(0.9), 'n-samples': { gsm8k: { effective: 0 } } },
      {
        ...result(0.9),
        results: { gsm8k: { 'exact_match,strict-match': 2, 'exact_match,flexible-extract': 0.9 } },
      },
    ]) {
      const files = new Map<string, unknown>([
        ['meta_env.json', meta],
        ['results.json', data],
      ]);
      const [row] = mapEvalArtifact(files, createSkipTracker());
      expect(row.params.metrics).toEqual({
        integration_error: 1,
        infrastructure_success: 0,
        n_eff: 0,
      });
    }
  });
});
