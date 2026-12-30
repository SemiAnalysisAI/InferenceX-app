import { describe, expect, it } from 'bun:test';
import { artifactClips, clipSide, type ArtifactClips } from './artifact-clips';
import { at, rows } from './bundle';
import { videoHistoryEntry } from './history';
import { namedRunPoints } from './points';
import { verifiedQuality } from './reference-quality';
import { referenceQualityFixture, wan22QualityFixture } from './reference-quality.fixture';
import { publishedResultsSide } from './results-clips';
import { withQuality, type StoredArtifact } from './stored';

const pointsOf = (saved: StoredArtifact) =>
  namedRunPoints(
    [{ schemaVersion: 1, entries: [videoHistoryEntry(saved, null)], nextPage: null }],
    saved.runId,
  );
/** What a reader gets after the clips were stored as JSON. */
const stored = (saved: StoredArtifact): ArtifactClips => {
  const file = JSON.stringify(artifactClips(saved));
  return JSON.parse(file);
};

/** Stored media, file checks, one scored clip and one the scorer skipped, with the run's log. */
function published(f = referenceQualityFixture()) {
  const [source] = f.stored.sources;
  const run = source.documents.find(([path]) => path === 'gpu/c1/baseline/run.json')![1];
  for (const record of rows(at(run, 'records')))
    Object.assign(at(record, 'media') as object, {
      checks: [{ name: 'video.frame_count', status: 'passed', expected: 107, observed: 107 }],
    });
  source.assets = [...source.checksums.map(([path]) => path), 'gpu/c1/server.log'].map((path) => [
    path,
    { url: `https://media.test/${path}`, downloadUrl: `https://media.test/${path}?download=1` },
  ]);
  f.attachment.unscored.push({
    candidate: { ...f.attachment.pairs[0].candidate, slot_id: 'measurement-r002-c001' },
    reason: 'no_reference',
    fields: [],
  });
  return withQuality(
    f.stored,
    verifiedQuality(f.attachment, f.descriptor, f.stored, '9'.repeat(64)),
  );
}

describe('stored clips', () => {
  it('rebuild every side the artifact documents give, with only the media the stage plays', () => {
    const saved = published();
    const clips = stored(saved);
    const points = pointsOf(saved);
    expect(points.map((point) => point.cell)).toEqual(['c1', 'c2', 'c4']);
    for (const point of points) {
      const side = publishedResultsSide(saved, point);
      const videos = [...side.media].filter(([path]) => path.endsWith('.mp4'));
      expect(videos.length).toBeLessThan(side.media.size);
      expect(clipSide(clips, point)).toEqual({
        ...side,
        media: new Map(videos),
        referenceFamily: 'h3-quality',
      });
    }
    const side = clipSide(clips, points[0]);
    expect(side.quality.get('measurement-r001-c001')?.psnrDb).toBe(25);
    expect(side.unscored.get('measurement-r002-c001')?.reason).toBe('no_reference');
    expect(side.fileChecks?.get('measurement-r001-c001')?.main).toContainEqual(
      expect.objectContaining({ name: 'video.frame_count', observed: 107 }),
    );
    expect(() => clipSide(clips, { ...points[0], id: `${'0'.repeat(64)}:c1` })).toThrow(
      'Selected observation is not published',
    );
  });

  it('distinguishes missing scores from an unmatched reference for the same Wan plan', () => {
    for (const [gpu, family] of [
      ['NVIDIA H200', 'wan22-hopper-quality'],
      ['NVIDIA B200', null],
    ] as const) {
      const saved = wan22QualityFixture(gpu).stored;
      const side = clipSide(stored(saved), pointsOf(saved)[0]);
      expect(side.quality.size).toBe(0);
      expect(side.referenceFamily).toBe(family);
    }
  });

  it('preserves the stored clip records when a result is withdrawn from display', () => {
    const saved = published(referenceQualityFixture(4, '52395222846', 18097469912));
    expect(pointsOf(saved)).toEqual([]);
    const sides = Object.values(stored(saved).sides);
    expect(sides.map((side) => side.records.length)).toEqual([4, 4, 4]);
  });

  it('are empty for a baseline and candidate bundle, which has observations but no serving cell', () => {
    const { stored: saved } = referenceQualityFixture();
    const [source] = saved.sources;
    source.documents = [
      ...source.documents.filter(([path]) => path === 'manifest.json' || path === 'ci.json'),
      ['result.json', { schema_version: '1.0.0', bundle_type: 'h3_benchmark_result' }],
    ];
    expect(videoHistoryEntry(saved, null).sources[0].observations).toHaveLength(2);
    expect(artifactClips(saved).sides).toEqual({});
  });
});
