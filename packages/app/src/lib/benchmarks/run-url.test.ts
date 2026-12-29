import { describe, expect, it } from 'bun:test';

import { runIdFromUrl } from './run-url';

describe('runIdFromUrl', () => {
  it('reads the id of a GitHub Actions run and nothing else', () => {
    expect(runIdFromUrl('https://github.com/SemiAnalysisAI/InferenceX/actions/runs/123')).toBe(123);
    expect(runIdFromUrl('https://github.com/run/1')).toBeUndefined();
    expect(runIdFromUrl(null)).toBeUndefined();
  });
});
