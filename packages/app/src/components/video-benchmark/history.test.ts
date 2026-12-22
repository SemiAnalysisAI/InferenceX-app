import { describe, expect, it } from 'bun:test';
import { servingFixture } from './serving.fixture';
import { at, entries, type Json } from './bundle';
import { videoHistoryEntry } from './history';
import type { StoredArtifact } from './stored';

function saved(): StoredArtifact {
  const fixture = servingFixture();
  fixture.documents.set('manifest.json', fixture.manifest);
  fixture.documents.set('ci.json', {
    ...Object.fromEntries(entries(fixture.ci)),
    started_at: '2026-09-09T01:00:00Z',
    release_qualified: false,
  });
  fixture.checksums.set('manifest.json', 'a'.repeat(64));
  return {
    storageVersion: 1,
    runId: '123',
    artifact: { id: 40, name: 'h3-video-123-1', expired: false, size_in_bytes: 100 },
    sources: [
      {
        id: '123',
        documents: [...fixture.documents],
        checksums: [...fixture.checksums],
        assets: [],
        texts: [],
      },
    ],
  };
}

function changePlans(artifact: StoredArtifact, change: (plan: Json) => void) {
  for (const [path, document] of artifact.sources[0].documents) {
    const plan = at(document, path === 'manifest.json' ? 'workload_plan' : 'plan');
    if (plan !== null) change(plan);
  }
}

describe('video history projection', () => {
  it('keys frame-count plans that request no nominal duration (Wan-style specs)', () => {
    const artifact = saved();
    changePlans(artifact, (plan) => {
      const generation = at(plan, 'generation') as Record<string, Json>;
      delete generation.duration_seconds;
      Object.assign(generation, { width: 832, height: 480, frame_count: 81, fps: 16 });
    });
    const source = videoHistoryEntry(artifact, null).sources[0];
    expect(source.error).toBeNull();
    const [observation] = source.observations;
    expect(observation.workloadKey).toEqual(expect.any(String));
    expect(observation.durationSeconds).toBe(81 / 16);
    expect(observation.frameCount).toBe(81);
    // Without frames or a duration the workload is still incomplete.
    const incomplete = structuredClone(artifact);
    changePlans(incomplete, (plan) => {
      delete (at(plan, 'generation') as Record<string, Json>).frame_count;
    });
    expect(videoHistoryEntry(incomplete, null).sources[0].observations[0].workloadKey).toBeNull();
  });
  it('carries GPU counts, wall time, clip shape, board power and server layout per cell', () => {
    const artifact = saved();
    const entry = videoHistoryEntry(artifact, null);
    const c1 = entry.sources[0].observations[0];
    expect(c1).toMatchObject({
      participating: 2,
      allocated: 2,
      replicas: null,
      wallSeconds: 480,
      durationSeconds: 4,
      frameCount: 107,
      avgPowerW: 1400,
      // The synthetic bundle records no power-limit snapshots, so no limit is invented.
      enforcedLimitW: null,
      server: { tp: 1, ulysses: 2, attention: null },
    });
    expect(c1.videoSecondsPerHour).toBeCloseTo(133.75, 10);
    const run = new Map(artifact.sources[0].documents).get('gpu/c1/baseline/run.json');
    Object.assign(at(run, 'records', 1, 'media', 'video')!, { duration_seconds: null });
    expect(
      videoHistoryEntry(artifact, null).sources[0].observations[0].videoSecondsPerHour,
    ).toBeNull();
  });
  it('preserves failed cells and null power without inventing zero-valued performance', () => {
    const artifact = saved();
    const source = artifact.sources[0];
    const docs = new Map(source.documents);
    const matrix = docs.get('serving-smoke.json');
    const cell = at(matrix, 'cells', 2);
    Object.assign(cell!, {
      verified: false,
      status: 'failed',
      run: null,
      receipt: null,
      power: null,
    });
    const entry = videoHistoryEntry(artifact, null);
    expect(entry.sources[0].error).toBeNull();
    expect(entry.sources[0].observations[2]).toMatchObject({
      status: 'failed',
      p50: null,
      p90: null,
      energyKj: null,
      wallSeconds: null,
      avgPowerW: null,
      enforcedLimitW: null,
      workloadKey: null,
    });
  });
  it('reports no energy or board power for a legacy cell whose power document is invalid', () => {
    const artifact = saved();
    const power = new Map(artifact.sources[0].documents).get('gpu/c1/power.json');
    Object.assign(power!, { valid: false });
    const [c1, c2] = videoHistoryEntry(artifact, null).sources[0].observations;
    expect([c1.energyKj, c1.avgPowerW, c1.results?.powerValid]).toEqual([null, null, false]);
    expect([c2.energyKj, c2.avgPowerW, c2.results?.powerValid]).toEqual([168, 1400, true]);
  });
  it('retains source provenance and failure when a new artifact contract is unsupported', () => {
    const artifact = saved();
    const matrix = new Map(artifact.sources[0].documents).get('serving-smoke.json');
    Object.assign(matrix!, { schema_version: '9.0.0' });
    const source = videoHistoryEntry(artifact, null).sources[0];
    expect(source.error).toContain('unsupported matrix contract');
    expect(source.observations).toEqual([]);
    expect(source.observedAt).toBe('2026-09-09T01:00:00Z');
    expect(source.sourceSha).toBe('c'.repeat(40));
  });
});
