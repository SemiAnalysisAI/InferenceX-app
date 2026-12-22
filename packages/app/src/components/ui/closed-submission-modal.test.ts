import { describe, expect, it } from 'bun:test';

import { hasClosedSubmissionRun } from './closed-submission-modal';

describe('hasClosedSubmissionRun', () => {
  it('matches the closed run under either query alias and in a run list', () => {
    expect(hasClosedSubmissionRun('?unofficialRun=46496439253')).toBe(true);
    expect(hasClosedSubmissionRun('?unofficialruns=123,46496439253')).toBe(true);
  });

  it('ignores other runs', () => {
    expect(hasClosedSubmissionRun('?unofficialRun=123')).toBe(false);
    expect(hasClosedSubmissionRun('')).toBe(false);
  });
});
