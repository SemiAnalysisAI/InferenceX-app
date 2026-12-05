import { describe, expect, it } from 'bun:test';
import { at, type Json } from './bundle';
import { caseRecords } from './compare';
import { servingCells } from './serving';
import { servingFixture } from './serving.fixture';

function set(value: Json, key: string, replacement: Json) {
  if (value === null || typeof value !== 'object' || Array.isArray(value))
    throw new Error('Expected object');
  value[key] = replacement;
}

describe('caseRecords', () => {
  it('lists measurement requests with plan-derived case identity and safe media paths', () => {
    const [cell] = servingCells(servingFixture('123', 'NVIDIA H200', 4));
    const records = caseRecords(cell);
    expect(records).toHaveLength(4);
    expect(records[0]).toEqual({
      slotId: 'measurement-r001-c001',
      caseId: 'drum-taps',
      prompt: 'A drummer taps a snare drum.',
      seed: 11,
      status: 'succeeded',
      valid: true,
      seconds: 120,
      mediaPath: 'gpu/c1/baseline/artifacts/measurement-r001-c001.mp4',
    });
    expect(records.map((r) => r.slotId)).not.toContain('warmup-001');
  });
  it('prefers the record’s own case fields and drops unsafe or missing paths', () => {
    const fixture = servingFixture('123', 'NVIDIA H200', 4);
    const run = fixture.documents.get('gpu/c1/baseline/run.json')!;
    const first = at(run, 'records', 1);
    set(first, 'case_id', 'own-case');
    set(first, 'prompt', 'Own prompt');
    set(first, 'seed', 99);
    set(first, 'artifact_path', '../candidate/movie.mp4');
    const second = at(run, 'records', 2);
    set(second, 'artifact_path', null);
    set(second, 'submit_to_media_seconds', 0);
    set(at(second, 'media'), 'valid', null);
    const records = caseRecords({ run, runPath: 'gpu/c1/baseline/run.json' });
    expect(records[0]).toMatchObject({
      caseId: 'own-case',
      prompt: 'Own prompt',
      seed: 99,
      mediaPath: null,
    });
    expect(records[1]).toMatchObject({ mediaPath: null, seconds: null, valid: null });
    // A slot that names no plan case carries no identity.
    set(at(run, 'records', 3), 'slot_id', 'measurement-r003');
    expect(caseRecords({ run, runPath: 'gpu/c1/baseline/run.json' })[2]).toMatchObject({
      caseId: null,
      prompt: null,
      seed: null,
    });
  });
});
