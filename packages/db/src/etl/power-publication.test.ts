import { describe, expect, it } from 'bun:test';
import { mapBenchmarkRow } from './benchmark-mapper';
import { createSkipTracker } from './skip-tracker';
import {
  POWER_WORKLOADS,
  powerPublicationPoint,
  powerVerificationReceipt,
  unmappedPowerResultIssue,
  rawPowerWorkloadOf,
  verifyPowerPublication,
  type PublishedPowerRow,
} from './power-publication';

const raw = {
  infmax_model_prefix: 'qwen3.5',
  hw: 'b200',
  framework: 'sglang',
  precision: 'fp8',
  isl: 8192,
  osl: 1024,
  conc: 32,
  tp: 4,
  ep: 1,
  dp_attention: false,
  avg_power_w: 642,
  power_valid: 1,
  power_metric_schema_version: 2,
  joules_per_successful_query: 1200,
  power_audit: {
    window_start_unix: 100,
    window_end_unix: 120,
    observed_gpu_count: 4,
    source: 'power_validation.json',
  },
};
function expected(overrides = {}) {
  const row = mapBenchmarkRow({ ...raw, ...overrides }, createSkipTracker());
  if (!row) throw new Error('Fixture must map');
  const point = powerPublicationPoint(
    row,
    'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/123/attempts/2',
    { path: 'bmk_qwen3.5/results.json', sha256: 'abc' },
  );
  if (!point) throw new Error('Fixture must belong to a supported PowerX workload');
  return point;
}
function actual(point = expected()): PublishedPowerRow {
  return {
    ...point.identity,
    metrics: { ...point.metrics, tput_per_gpu: 400 },
    workers: point.workers,
    power_invalid_reasons: point.power_invalid_reasons,
    power_audit: point.power_audit,
    active_token_weight_source: point.active_token_weight_source,
  };
}

describe('PowerX publication', () => {
  it('derives the receipt predicate and the raw-row diagnostic from POWER_WORKLOADS', () => {
    const point = (overrides: Record<string, unknown>) =>
      powerPublicationPoint(mapBenchmarkRow({ ...raw, ...overrides }, createSkipTracker())!, '', {
        path: '',
        sha256: '',
      });
    expect(point({ isl: 4096, osl: 1024 })).toBeNull();
    expect(rawPowerWorkloadOf({ ...raw, isl: 4096, osl: 1024 })).toBeNull();
    for (const workload of POWER_WORKLOADS) {
      const row =
        workload.benchmarkType === 'agentic_traces'
          ? { isl: undefined, osl: undefined, scenario_type: 'agentic-coding', users: 32 }
          : { isl: workload.isl, osl: workload.osl };
      expect(point(row)?.identity).toMatchObject({
        benchmark_type: workload.benchmarkType,
        isl: workload.isl,
        osl: workload.osl,
      });
      expect(rawPowerWorkloadOf({ ...raw, ...row })).toBe(workload);
    }
  });
  it('verifies AgentX source identity, nullable sequences, energy and audit through DB/API', () => {
    const point = expected({
      scenario_type: 'agentic-coding',
      isl: undefined,
      osl: undefined,
      recipe_fingerprint: 'agentic-recipe',
      joules_per_output_token: 4.5,
      total_gpu_energy_j: 12000,
    });
    expect(point.identity).toMatchObject({
      benchmark_type: 'agentic_traces',
      isl: null,
      osl: null,
    });
    expect(verifyPowerPublication([point], [actual(point)], 'database')).toEqual([]);
    expect(verifyPowerPublication([point], [], 'public API')[0]).toContain('found 0');
    const missingEnergy = actual(point);
    delete missingEnergy.metrics.joules_per_output_token;
    expect(verifyPowerPublication([point], [missingEnergy], 'public API')).toContainEqual(
      expect.stringContaining('joules_per_output_token expected 4.5'),
    );
    expect(
      verifyPowerPublication([point], [{ ...actual(point), power_audit: null }], 'public API'),
    ).toContainEqual(expect.stringContaining('power_audit differs'));
  });
  it('matches the exact ordinary source and attempt through mapping, while ignoring unrelated performance metrics', () => {
    const point = expected();
    expect(verifyPowerPublication([point], [actual(point)], 'API')).toEqual([]);
    expect(point.power_audit).toMatchObject({
      source: 'power_validation.json',
      observed_gpu_count: 4,
    });
  });
  it('fails missing points, stale attempts and duplicate identities', () => {
    const point = expected();
    expect(verifyPowerPublication([point], [], 'DB')[0]).toContain('found 0');
    expect(
      verifyPowerPublication(
        [point],
        [
          {
            ...actual(),
            run_url: 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/123/attempts/1',
          },
        ],
        'API',
      )[0],
    ).toContain('found 0');
    expect(verifyPowerPublication([point], [actual(), actual()], 'API')[0]).toContain('found 2');
  });
  it('fails altered watts and audit provenance, including a newer performance point with older power', () => {
    const row = actual();
    row.metrics.avg_power_w = 650;
    expect(verifyPowerPublication([expected()], [row], 'API')).toContainEqual(
      expect.stringContaining('avg_power_w expected 642, got 650'),
    );
    expect(
      verifyPowerPublication([expected()], [{ ...actual(), power_audit: null }], 'API'),
    ).toContainEqual(expect.stringContaining('power_audit differs'));
    expect(
      verifyPowerPublication(
        [expected()],
        [{ ...actual(), recipe_fingerprint: 'different' }],
        'API',
      )[0],
    ).toContain('found 0');
  });
  it('fails a dropped or changed per-request split source', () => {
    const point = expected({
      active_token_joules_per_query_p50: 600,
      active_token_joules_per_query_p90: 2160,
      active_token_request_count: 40,
      active_token_weight_source: 'per_request',
    });
    expect(verifyPowerPublication([point], [actual(point)], 'API')).toEqual([]);
    for (const source of [null, 'total_tokens'])
      expect(
        verifyPowerPublication(
          [point],
          [{ ...actual(point), active_token_weight_source: source }],
          'API',
        ),
      ).toContainEqual(
        expect.stringContaining(
          `active_token_weight_source expected per_request, got ${source ?? 'absent'}`,
        ),
      );
  });
  it('preserves invalid diagnostics and rejects leaked invalid watts', () => {
    const point = expected({ power_valid: 0, power_invalid_reasons: ['sampling_gap_exceeded'] });
    expect(point.metrics).toMatchObject({ power_valid: 0 });
    expect(point.metrics).not.toHaveProperty('avg_power_w');
    expect(verifyPowerPublication([point], [actual(point)], 'API')).toEqual([]);
    const row = actual(point);
    row.metrics.avg_power_w = 642;
    expect(verifyPowerPublication([point], [row], 'API')[0]).toContain('expected absent, got 642');
  });
  it('rejects failed-client artifacts as performance points', () => {
    const tracker = createSkipTracker();
    expect(
      mapBenchmarkRow({ ...raw, benchmark_outcome: { status: 'failed' } }, tracker),
    ).toBeNull();
    expect(tracker.skips.failedRun).toBe(1);
  });
});

describe('NVL72 CPU publication', () => {
  it('retains CPU watts and socket provenance and rejects their loss in DB/API readback', () => {
    const point = expected({
      cpu_power_valid: 1,
      avg_total_cpu_power_w: 501,
      power_audit: {
        ...raw.power_audit,
        cpu: {
          sensor_kind: 'grace_socket',
          source: 'acpi',
          expected_sockets: 2,
          observed_sockets: 2,
          reason_codes: [],
        },
      },
    });
    expect(point.metrics).toMatchObject({ cpu_power_valid: 1, avg_total_cpu_power_w: 501 });
    expect(point.power_audit).toMatchObject({
      cpu: { sensor_kind: 'grace_socket', observed_sockets: 2 },
    });
    expect(verifyPowerPublication([point], [actual(point)], 'database')).toEqual([]);
    const missingCpu = actual(point);
    delete missingCpu.metrics.cpu_power_valid;
    delete missingCpu.metrics.avg_total_cpu_power_w;
    expect(verifyPowerPublication([point], [missingCpu], 'API')).toContainEqual(
      expect.stringContaining('cpu_power_valid expected 1'),
    );
    expect(
      verifyPowerPublication([point], [{ ...actual(point), power_audit: raw.power_audit }], 'API'),
    ).toContainEqual(expect.stringContaining('power_audit differs'));
  });
});

describe('known-failed PowerX results', () => {
  it('warns for results the benchmark marked failed', () => {
    expect(
      unmappedPowerResultIssue({ ...raw, isl: 8192, osl: 1024 }, true, 'bmk_a/r.json'),
    ).toEqual({ warning: 'Known-failed 8k1k result excluded: bmk_a/r.json' });
    expect(
      unmappedPowerResultIssue(
        { ...raw, isl: undefined, osl: undefined, scenario_type: 'agentic-coding', users: 32 },
        true,
        'bmk_agentic_a/r.json',
      ),
    ).toEqual({ warning: 'Known-failed agentic result excluded: bmk_agentic_a/r.json' });
  });

  it('keeps unmapped results that are not marked failed fatal', () => {
    expect(
      unmappedPowerResultIssue({ ...raw, isl: 1024, osl: 1024 }, false, 'bmk_b/r.json'),
    ).toEqual({ error: 'Unmapped 1k1k result: bmk_b/r.json' });
  });

  it('ignores results outside the PowerX workloads', () => {
    expect(unmappedPowerResultIssue({ ...raw, isl: 4096, osl: 1024 }, true, 'x.json')).toBeNull();
    expect(unmappedPowerResultIssue({ ...raw, isl: 4096, osl: 1024 }, false, 'x.json')).toBeNull();
  });

  it('copies publication warnings into the verification receipt without failing it', () => {
    const manifest = {
      version: 1 as const,
      runId: 7,
      runAttempt: 1,
      points: [],
      ingestErrors: [],
      publicationWarnings: ['Known-failed 8k1k result excluded: bmk_a/r.json'],
      telemetryWarnings: [],
    };
    expect(powerVerificationReceipt(manifest, [], '2026-10-15T00:00:00Z')).toEqual({
      runId: 7,
      runAttempt: 1,
      checkedAt: '2026-10-15T00:00:00Z',
      points: 0,
      counts: { strict: 0, invalid: 0, other: 0 },
      status: 'no_power_points',
      errors: [],
      publicationWarnings: ['Known-failed 8k1k result excluded: bmk_a/r.json'],
      telemetryWarnings: [],
    });
    expect(powerVerificationReceipt(manifest, ['Unmapped 1k1k result: bmk_b/r.json']).status).toBe(
      'failed',
    );
  });
});
