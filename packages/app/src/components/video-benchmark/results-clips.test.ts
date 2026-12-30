import { describe, expect, it } from 'bun:test';
import { at, rows } from './bundle';
import type { CaseRecord } from './compare';
import { videoHistoryEntry, type VideoHistoryPage } from './history';
import { namedRunPoints } from './points';
import {
  publishedResultsSide,
  resultsClipEvidence,
  resultsClipPairs,
  resultsClipRequests,
  resultsClipGroups,
  resultsClipReference,
  type ResultsClipSide,
} from './results-clips';
import { referenceQualityFixture } from './reference-quality.fixture';
import { withQuality } from './stored';
import { verifiedQuality } from './reference-quality';

const record = (changes: Partial<CaseRecord> = {}): CaseRecord => ({
  slotId: 'measurement-r001-c001',
  caseId: 'crane',
  prompt: 'A crane lifts off a frozen lake.',
  seed: 11,
  status: 'succeeded',
  valid: true,
  seconds: 120,
  mediaPath: 'artifacts/crane.mp4',
  ...changes,
});
const side = (
  hardwareKey: string,
  records: CaseRecord[],
  generationKey = 'same-workload',
): ResultsClipSide => ({
  pointId: hardwareKey,
  hardwareKey,
  generationKey,
  quality: new Map(),
  unscored: new Map(),
  records,
  media: new Map(
    records.flatMap((r) => {
      const url = `https://media.test/${hardwareKey}/${r.mediaPath}`;
      return r.mediaPath ? [[r.mediaPath, { url, downloadUrl: url }]] : [];
    }),
  ),
});

describe('results clip matching', () => {
  it('uses only explicit exact-bound reference pairs and hides the reference with its hardware', () => {
    const f = referenceQualityFixture();
    const path = f.attachment.pairs[0].candidate.media_path;
    f.stored.sources[0].assets = [[path, { url: '/candidate.mp4', downloadUrl: '/candidate.mp4' }]];
    const page: VideoHistoryPage = {
      schemaVersion: 1,
      nextPage: null,
      entries: [videoHistoryEntry(f.stored, null)],
    };
    const point = namedRunPoints([page], '123').find((item) => item.cell === 'c1')!;
    expect(publishedResultsSide(f.stored, point).quality.size).toBe(0);
    // The side carries its cell's CFG factor from the same read; this fixture's launch records none.
    expect(publishedResultsSide(f.stored, point).cfg).toBeNull();
    expect(() => publishedResultsSide(f.stored, { ...point, id: `missing:${point.cell}` })).toThrow(
      'Selected observation is not published',
    );
    expect(() => publishedResultsSide({ ...f.stored, runId: 'other' }, point)).toThrow(
      'Stored artifact identity mismatch',
    );
    const quality = verifiedQuality(f.attachment, f.descriptor, f.stored, '9'.repeat(64)).pairs;
    quality[0].reference.url = '/reference.mp4';
    f.stored.quality = quality;
    const [group] = resultsClipGroups([publishedResultsSide(f.stored, point)]);
    expect(group.clips.get('h200')?.quality?.psnrDb).toBe(25);
    expect(resultsClipReference(group, new Set())?.url).toBe('/reference.mp4');
    expect(resultsClipReference(group, new Set(['h200']))).toBeNull();
    quality[0].candidate.artifact_id = 8;
    expect(publishedResultsSide(f.stored, point).quality.size).toBe(0);
  });
  it('keeps an unpublished run clip with its PSNR or unscored reason but no media or reference', () => {
    const f = referenceQualityFixture();
    const page: VideoHistoryPage = {
      schemaVersion: 1,
      nextPage: null,
      entries: [videoHistoryEntry(f.stored, null)],
    };
    const point = namedRunPoints([page], '123').find((item) => item.cell === 'c1')!;
    expect(resultsClipGroups([publishedResultsSide(f.stored, point)])).toEqual([]);
    const pair = f.attachment.pairs[0];
    f.attachment.unscored.push({
      candidate: { ...pair.candidate, slot_id: 'measurement-r002-c001' },
      reason: 'no_reference',
      fields: [],
    });
    const live = withQuality(
      f.stored,
      verifiedQuality(f.attachment, f.descriptor, f.stored, '9'.repeat(64)),
    );
    const groups = resultsClipGroups([publishedResultsSide(live, point)]);
    expect(
      groups.map((group) => {
        const clip = group.clips.get('h200')!;
        return [group.take, clip.url, clip.quality?.psnrDb ?? null, clip.unscored?.reason ?? null];
      }),
    ).toEqual([
      [1, '', 25, null],
      [2, '', null, 'no_reference'],
    ]);
    expect(resultsClipReference(groups[0], new Set())).toBeNull();
    const unreadable = withQuality(f.stored, { pairs: [], unscored: [], unreadable: true });
    expect(
      resultsClipGroups([publishedResultsSide(unreadable, point)]).map(
        (group) => group.clips.get('h200')?.unscored?.reason,
      ),
    ).toEqual(['unreadable', 'unreadable', 'unreadable', 'unreadable']);
    // A published run hides a clip whose MP4 is not stored, as before quality existed.
    live.sources[0].assets = [
      [pair.candidate.media_path, { url: '/c.mp4', downloadUrl: '/c.mp4' }],
    ];
    expect(
      resultsClipGroups([publishedResultsSide(live, point)]).map((group) => group.take),
    ).toEqual([1]);
  });
  it('groups exact seeds and workloads by recorded take without shifting missing records', () => {
    const later = record({ slotId: 'measurement-r002-c001', seconds: 121 });
    const groups = resultsClipGroups([
      side('b200', [record(), later]),
      side('h200', [later]),
      side('mi355x', [record({ seed: 12 })]),
      side('gb200', [record()], 'other-workload'),
      side('h100', [record()], ''),
    ]);
    expect(groups).toHaveLength(4);
    expect(groups[0].take).toBe(2);
    expect([...groups[0].clips.keys()]).toEqual(['b200', 'h200']);
    expect(groups[0].clips.get('h200')?.record.seconds).toBe(121);
    expect(groups.slice(1).every((group) => group.clips.size === 1)).toBe(true);
    expect(
      groups
        .slice(1)
        .flatMap((group) => [...group.clips.keys()])
        .sort(),
    ).toEqual(['b200', 'gb200', 'mi355x']);
  });
  it('never pairs a case ID without known prompt and seed, failed media or an unknown take', () => {
    const records = [
      record({ prompt: null }),
      record({ seed: null }),
      record({ valid: false }),
      record({ status: 'failed' }),
      record({ slotId: 'unknown' }),
      record({ mediaPath: null }),
    ];
    expect(resultsClipGroups([side('h200', records)])).toEqual([]);
  });
  it('pairs two deployments of one GPU and keeps failed requests out of the pairs only', () => {
    const failed = record({
      slotId: 'measurement-r002-c001',
      status: 'failed',
      valid: false,
      seconds: null,
      outcome: 'timed_out',
      attemptSeconds: 300,
      mediaPath: null,
    });
    const candidate = side('h200', [record({ seconds: 50 }), failed]);
    const baseline = side('h200', [record({ seconds: 100 })]);
    const [pair, ...rest] = resultsClipPairs(candidate, baseline);
    expect(rest).toEqual([]);
    expect([pair.candidate?.seconds, pair.baseline?.seconds]).toEqual([50, 100]);
    expect(resultsClipPairs(candidate, null)[0].baseline).toBeNull();
    expect(resultsClipRequests([candidate])[0].requests[1]).toMatchObject({
      status: 'failed',
      outcome: 'timed_out',
      seconds: null,
      attemptSeconds: 300,
    });
  });
  it('binds safe file checks to the playable slot from its published cell', () => {
    // A failed check makes the producer mark media invalid, and invalid clips never reach the
    // player, so a playable clip's checks are passed, not applicable or unrecorded.
    const f = referenceQualityFixture();
    const candidate = f.attachment.pairs[0].candidate;
    const source = f.stored.sources[0];
    const run = source.documents.find(([path]) => path === 'gpu/c1/baseline/run.json')![1];
    const measurement = rows(at(run, 'records')).find(
      (item) => at(item, 'slot_id') === candidate.slot_id,
    )!;
    Object.assign(measurement as object, {
      media: {
        valid: true,
        checks: [
          { name: 'media.decode', status: 'passed', expected: true, observed: true },
          { name: 'video.frame_count', status: 'passed', expected: 124, observed: 124 },
          { name: 'audio.required', status: 'not_applicable', expected: false, observed: true },
          { name: 'audio.codec', status: 'passed', expected: 'aac', observed: 'aac' },
          { name: 'video.picture_presence', status: 'passed', observed: 1 },
          { name: 'video.diagonal_stripes', status: 'passed', observed: 0 },
          { name: 'video.encoder_settings', status: 'passed', observed: { crf: '18.0' } },
          { name: 'private.path', status: 'passed', detail: '/private/log' },
        ],
      },
    });
    source.assets = [[candidate.media_path, { url: '/clip.mp4', downloadUrl: '/clip.mp4' }]];
    const page: VideoHistoryPage = {
      schemaVersion: 1,
      nextPage: null,
      entries: [videoHistoryEntry(f.stored, null)],
    };
    const point = namedRunPoints([page], f.stored.runId).find((p) => p.cell === 'c1')!;
    const resultSide = publishedResultsSide(f.stored, point);
    const report = resultSide.fileChecks?.get(candidate.slot_id);
    if (!report) throw new Error('Playable clip is missing its file checks');
    expect(resultSide.fileChecks?.size).toBe(1);
    expect(report.main.find((check) => check.name === 'video.frame_count')?.observed).toBe(124);
    expect(report.main.find((check) => check.name === 'video.motion_presence')?.status).toBe(
      'missing',
    );
    expect(report.main.find((check) => check.name === 'audio.required')?.status).toBe(
      'not_applicable',
    );
    // Optional audio that is present still shows its recorded checks.
    expect(report.main.find((check) => check.name === 'audio.codec')?.observed).toBe('aac');
    expect(report.more.find((check) => check.name === 'video.picture_presence')?.status).toBe(
      'passed',
    );
    expect(report.more.find((check) => check.name === 'video.diagonal_stripes')?.status).toBe(
      'passed',
    );
    expect(JSON.stringify(report)).not.toContain('/private/log');
    expect(JSON.stringify(report)).not.toContain('crf');
    expect(resultSide.records[0]).not.toHaveProperty('fileChecks');
    // Only an approved publication's checks and link leave through the API.
    const [clip] = resultsClipEvidence([resultSide])[0].clips;
    expect([clip.fileChecks, clip.url]).toEqual([null, null]);
    const [approved] = resultsClipEvidence([{ ...resultSide, approved: true }])[0].clips;
    expect(approved.fileChecks).toEqual(report);
    expect(approved.url).toBeNull();
  });
});
