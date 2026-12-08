import { describe, expect, it } from 'bun:test';
import { detailLinks } from './detail-links';

describe('detailLinks', () => {
  it('drops the artifact link when the artifact ID is missing', () => {
    expect(detailLinks({ runId: '123', artifactId: 0 }).map((link) => link.action)).toEqual([
      'run',
    ]);
  });
});
