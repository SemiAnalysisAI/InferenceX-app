import { describe, expect, it } from 'bun:test';
import { tradeoffPoints, latencyValue, type TradeoffBundle } from './tradeoff';
import { at, rows, type Json } from './bundle';
import { servingFixture } from './serving.fixture';

function matrixFixture(requests?: number): TradeoffBundle {
  return { ...servingFixture('123', 'NVIDIA H200', requests), manifestSha256: 'synthetic-serving' };
}
function replace(value: Json, key: string, replacement: Json) {
  if (value === null || typeof value !== 'object' || Array.isArray(value))
    throw new Error('Expected object');
  value[key] = replacement;
}

describe('Serving matrix tradeoff metrics (synthetic contract fixture)', () => {
  it('plots one point per concurrency and never pools twelve requests into P90', () => {
    const points = tradeoffPoints(matrixFixture());
    expect(points.map((p) => [p.cellId, p.concurrency, p.latencies.length])).toEqual([
      ['c1', 1, 4],
      ['c2', 2, 4],
      ['c4', 4, 4],
    ]);
    expect(points.map((p) => latencyValue(p, 'median'))).toEqual([120, 240, 300]);
    expect(points.map((p) => latencyValue(p, 'p90'))).toEqual([null, null, null]);
    expect(new Set(points.map((p) => p.group)).size).toBe(1);
    expect(points.every((p) => p.completeWorkload)).toBe(true);
  });
  it('uses nearest-rank P90 over measured requests and excludes warmup', () => {
    const run = matrixFixture(10);
    const records = rows(at(run.documents.get('gpu/c1/baseline/run.json') ?? null, 'records'));
    for (const [i, record] of records.entries())
      replace(record, 'submit_to_media_seconds', i === 0 ? 1000 : i);
    const [c1] = tradeoffPoints(run);
    expect(latencyValue(c1, 'p90')).toBe(9);
    expect(latencyValue(c1, 'median')).toBe(5.5);
  });
  it('uses all allocated GPUs, actual durations and one shared power envelope', () => {
    const points = tradeoffPoints(matrixFixture());
    for (const p of points) {
      expect(p.allocated).toBe(2);
      expect(p.participating).toBe(2);
      expect(p.secondsRate).toBeCloseTo(133.75);
      expect(p.power).toBe(1400);
      expect(p.energy).toBe(168000);
    }
  });
  it('does not substitute requested or participating GPUs for missing allocation evidence', () => {
    const run = matrixFixture();
    replace(at(run.ci, 'slurm_job'), 'AllocTRES', 'cpu=32,mem=512G,node=1');
    expect(tradeoffPoints(run).map((p) => p.allocated)).toEqual([null, null, null]);
  });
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
