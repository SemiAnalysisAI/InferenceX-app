import { describe, expect, it } from 'bun:test';
import type { VideoPoint } from './metrics';
import { repeatability, repeatabilityRows } from './repeatability';

const run = (id: string, p50: number, observedAt: string, patch: object = {}) =>
  ({
    id,
    hardwareKey: 'b200',
    workloadKey: 'plan-a',
    runtime: 'rev-1',
    concurrency: 1,
    scheduled: 20,
    samples: 20,
    status: 'complete',
    participating: 4,
    server: { tp: 1, ulysses: 4, attention: null },
    results: { engine: 'sglang', optimizations: [], precision: 'bf16' },
    p50,
    observedAt,
    ...patch,
  }) as unknown as VideoPoint;

const latest = run('c', 35.4, '2026-11-07T21:40:47Z');
const three = [
  latest,
  run('b', 36.2, '2026-11-06T07:52:17Z'),
  run('a', 35.7, '2026-11-04T11:14:45Z'),
];

describe('repeatability', () => {
  it('gives the count, first day and range of three comparable runs', () => {
    expect(repeatability(latest, three)).toEqual({
      runs: 3,
      since: '2026-11-04',
      min: 35.4,
      max: 36.2,
      otherRevisions: 0,
    });
  });

  it('keeps a run on another engine revision out of the range and counts it apart', () => {
    const other = run('d', 31, '2026-11-01T00:00:00Z', { runtime: 'rev-0' });
    expect(repeatability(latest, [...three, other])).toEqual({
      runs: 3,
      since: '2026-11-04',
      min: 35.4,
      max: 36.2,
      otherRevisions: 1,
    });
  });

  it('never joins a run of another workload, GPU count or precision', () => {
    const others = [
      run('w', 20, '2026-11-01T00:00:00Z', { workloadKey: 'plan-b' }),
      run('g', 19.5, '2026-11-01T00:00:00Z', { participating: 8 }),
      run('f', 30, '2026-11-01T00:00:00Z', {
        results: { engine: 'sglang', optimizations: [], precision: 'fp8' },
      }),
    ];
    expect(repeatability(latest, [latest, ...others])).toEqual({
      runs: 1,
      since: '2026-11-07',
      min: 35.4,
      max: 35.4,
      otherRevisions: 0,
    });
  });

  it('is unstated for a point that was not published', () => {
    expect(repeatability(run('unofficial', 34, '2026-11-09T00:00:00Z'), three)).toBeNull();
  });
});

describe('repeatabilityRows', () => {
  it('writes the range of the median and its width', () => {
    const measured = { runs: 3, since: '2026-11-04', min: 35.4, max: 36.2, otherRevisions: 0 };
    expect(repeatabilityRows(measured, 'en')).toEqual([
      { label: '3 runs since 2026-11-04', value: '35.4–36.2 s (2.3%)' },
    ]);
    expect(repeatabilityRows(measured, 'zh')).toEqual([
      { label: '2026-11-04 起共 3 次运行', value: '35.4–36.2 s（2.3%）' },
    ]);
  });

  it('says a single run measured no repeatability, and names runs on another Runtime', () => {
    const single = { runs: 1, since: '2026-11-07', min: 35.4, max: 35.4, otherRevisions: 2 };
    expect(repeatabilityRows(single, 'en')).toEqual([
      { label: '1 run', value: 'repeatability not measured' },
      { label: 'On another Runtime', value: '2 runs, kept apart' },
    ]);
  });
});
