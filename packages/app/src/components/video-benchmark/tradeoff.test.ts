import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'bun:test';
import { tradeoffPoints, latencyValue, type TradeoffBundle } from './tradeoff';
import { at, loadBundle, type Json } from './bundle';
import { servingFixture } from './serving.fixture';

function fixture(
  records: Json[] = Array.from({ length: 10 }, (_, i) => ({
    phase: 'measurement',
    status: 'succeeded',
    submit_to_media_seconds: i + 1,
    media: { valid: true, video: { duration_seconds: 8 } },
  })),
): TradeoffBundle {
  return {
    manifest: { run_id: '10' },
    manifestSha256: 'synthetic',
    result: {
      schema_version: '1.0.0',
      bundle_type: 'h3_benchmark_result',
      workload: {
        plan: {
          model_id: 'synthetic-model',
          model_revision: 'frozen',
          plan_id: 'synthetic-plan',
          generation: {
            width: 1280,
            height: 720,
            duration_seconds: 8,
            fps: 24,
            num_inference_steps: 50,
          },
          cases: [{ prompt: 'Synthetic fixture', seed: 1 }],
          repetitions: 10,
          warmup_runs: 1,
        },
      },
      hardware: {
        reserved_gpu_count: 8,
        selected_gpu_count: 4,
        devices: [{ name: 'Synthetic GPU' }],
      },
      roles: {
        baseline: {
          records,
          metrics: {
            status: 'valid',
            completion: {
              valid: records.length,
              completed: records.length,
              scheduled: records.length + 1,
              failed: 1,
            },
            measurement: {
              wall_seconds: 3600,
              concurrency: 1,
              boundary: 'submit_to_validated_media',
            },
          },
          power: {
            phases: {
              measurement: { valid: true, aggregate: { joules_per_valid_clip: 360000 } },
            },
          },
        },
      },
    },
  };
}
describe('H3 tradeoff metrics (synthetic result-contract fixtures)', () => {
  it('uses nearest-rank P90 and excludes warmup while preserving failures', () => {
    const run = fixture();
    const data = run.result as { roles: { baseline: { records: Json[] } } };
    data.roles.baseline.records.push({
      phase: 'warmup',
      status: 'succeeded',
      submit_to_media_seconds: 1000,
      media: { valid: true },
    });
    const p = tradeoffPoints(run)[0];
    expect(latencyValue(p, 'p90')).toBe(9);
    expect(latencyValue(p, 'median')).toBe(5.5);
    expect(p.failed).toBe(1);
  });
  it('distinguishes participating and allocated GPUs with actual valid video durations', () => {
    expect(tradeoffPoints(fixture())[0]).toMatchObject({
      participating: 4,
      allocated: 8,
      secondsRate: 80,
      energy: 360000,
    });
  });
  it('groups workload identity independently of plan names and repetition counts', () => {
    const a = fixture();
    const b = fixture();
    const result = b.result as { workload: { plan: Record<string, Json> } };
    result.workload.plan.plan_id = 'renamed';
    result.workload.plan.repetitions = 20;
    expect(tradeoffPoints(a)[0].group).toBe(tradeoffPoints(b)[0].group);
    expect(tradeoffPoints(a)[0].workloadLabel).toBe(tradeoffPoints(b)[0].workloadLabel);
    result.workload.plan.model_revision = 'changed';
    expect(tradeoffPoints(a)[0].group).not.toBe(tradeoffPoints(b)[0].group);
  });
});

function matrixFixture(): TradeoffBundle {
  return { ...servingFixture(), result: null, manifestSha256: 'synthetic-serving' };
}
function replace(value: Json, key: string, replacement: Json) {
  if (value === null || typeof value !== 'object' || Array.isArray(value))
    throw new Error('Expected object');
  value[key] = replacement;
}

describe('Serving matrix tradeoff metrics (synthetic contract fixture)', () => {
  it('keeps changed quality semantics separate while allowing parallel layout comparisons', () => {
    const run = matrixFixture();
    const initial = tradeoffPoints(run)[0].group;
    const server = at(run.documents!.get('gpu/c2/spec.json'), 'server');
    replace(server, 'ulysses_degree', 4);
    replace(server, 'attention_backend', 'aiter');
    expect(tradeoffPoints(run)[1].group).toBe(initial);
    replace(server, 'performance_mode', 'quality');
    expect(tradeoffPoints(run)[1].group).not.toBe(initial);
    expect(tradeoffPoints(run)[1].server).toEqual(server);
  });
  it('counts all eight AMD allocations only with a matching physical step inventory', () => {
    const run = matrixFixture();
    const ids = Array.from(
      { length: 8 },
      (_, i) => `75ff75a3-0000-1000-80e3-${String(i).padStart(12, '0')}`,
    );
    replace(run.ci ?? null, 'site', { cluster: 'mi355x-amds' });
    replace(run.ci ?? null, 'slurm_job', {
      AllocTRES: 'cpu=128,mem=512G,node=1,billing=128',
      TresPerNode: 'gres/gpu:8',
      OverSubscribe: 'NO',
      NumNodes: '1',
    });
    run.documents!.set('binding.json', {
      slurm: { H3_AMD_ALLOCATION_UUIDS: ids.join(',') },
    });
    run.documents!.set(
      'amd-allocated-devices.json',
      ids.map((uuid) => ({ uuid })),
    );
    expect(tradeoffPoints(run)[0].allocated).toBe(8);
    run.documents!.set(
      'amd-allocated-devices.json',
      ids.slice(1).map((uuid) => ({ uuid })),
    );
    expect(tradeoffPoints(run)[0].allocated).toBeNull();
  });
  it('withholds incomplete latency data and invalid power without dropping their cells', () => {
    const run = matrixFixture();
    replace(
      at(run.documents!.get('gpu/c1/baseline/run.json'), 'records', 1),
      'submit_to_media_seconds',
      null,
    );
    const phase = at(run.documents!.get('gpu/c2/power.json'), 'phases', 'measurement');
    replace(phase, 'valid', false);
    replace(
      at(run.documents!.get('serving-smoke.json'), 'cells', 1, 'power', 'phases', 'measurement'),
      'valid',
      false,
    );
    const points = tradeoffPoints(run);
    expect(points).toHaveLength(3);
    expect(points[0].latencies).toEqual([]);
    expect(points[1].energy).toBeNull();
    expect(points[1].power).toBeNull();
    expect(points[2].energy).toBe(168000);
  });
  it('withholds stale latency and power for an unverified cell while retaining verified siblings', () => {
    const run = matrixFixture();
    const matrix = run.documents!.get('serving-smoke.json');
    replace(matrix!, 'status', 'failed');
    replace(at(matrix, 'cells', 0), 'status', 'failed');
    replace(at(matrix, 'cells', 0), 'verified', false);
    const points = tradeoffPoints(run);
    expect(points).toHaveLength(3);
    expect(points[0].valid).toBe(4);
    expect(points[0].completeWorkload).toBe(false);
    expect(latencyValue(points[0], 'median')).toBeNull();
    expect(points[0].secondsRate).toBeNull();
    expect(points[0].energy).toBeNull();
    expect(points[0].power).toBeNull();
    expect(latencyValue(points[1], 'median')).toBe(240);
    expect(points[1].completeWorkload).toBe(true);
    expect(points[1].energy).toBe(168000);
  });
});

it.skipIf(!process.env.H3_SERVING_ARTIFACT_DIR)(
  'extracts three measured points from the original serving CI artifact',
  async () => {
    const bundle = await loadBundle(
      async (path) => new Blob([await readFile(join(process.env.H3_SERVING_ARTIFACT_DIR!, path))]),
    );
    const points = tradeoffPoints(bundle);
    expect(points).toHaveLength(3);
    const expected = [119.5026524469722, 237.67639482504455, 297.68666791851865];
    for (const [index, p] of points.entries()) {
      expect(latencyValue(p, 'median')).toBeCloseTo(expected[index]);
      expect(latencyValue(p, 'p90')).toBeNull();
      expect(p.valid).toBe(4);
      expect(p.hardware).toBe('NVIDIA H200');
      expect(p.allocated).toBe(2);
      expect(p.participating).toBe(2);
      expect(p.completeWorkload).toBe(true);
    }
    expect(new Set(points.map((p) => p.group)).size).toBe(1);
    expect(points[0].energy).toBeCloseTo(164180.49905077327);
    expect(points[0].powerLimit).toBe(1400);
  },
);
