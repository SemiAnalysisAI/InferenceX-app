import { describe, expect, it } from 'bun:test';

import { SM_L2_RUNS } from '../../sm-l2-data';
import { transformSmL2Run } from '../../sm-l2-transform';
import {
  B200_CORE_MEMORY_PROFILE,
  B200_CORE_PROFILE_GPU,
  CORE_MEMORY_PROFILE_RESULT,
  smCoreMemoryProfile,
} from './result';

describe('B200 core memory-access profile', () => {
  const run = SM_L2_RUNS[B200_CORE_PROFILE_GPU];
  const profile = B200_CORE_MEMORY_PROFILE;

  it('is the SM matrix its page draws, with its native unit and its own colour range', () => {
    // The page draws transformSmL2Run of the same run (SmL2Content).
    const drawn = transformSmL2Run(B200_CORE_PROFILE_GPU, run);
    expect(profile).toMatchObject(drawn);
    expect(profile.gpu).toBe('B200 SXM');
    expect(profile.numSms).toBe(148);
    expect(profile.dieACount).toBe(74);
    expect(profile.matrix).toBe(run.matrix);
    expect(profile.matrix).toHaveLength(148);
    expect(profile.unit).toBe('clock64 cycles');
    expect(profile.colorLimits).toEqual([0, drawn.stats.max]);
    expect(profile.stats.crossDieMean).toBeGreaterThan(profile.stats.intraGpcMean);
  });

  it('builds the same profile for any run of the SM matrix data', () => {
    expect(smCoreMemoryProfile(B200_CORE_PROFILE_GPU, run)).toEqual(profile);
  });

  it('is the set result the API serves: no chart, the profile under extras', () => {
    const { test, metadata, charts, tables, extras } = CORE_MEMORY_PROFILE_RESULT;
    expect(test).toBe('core-memory-profile');
    expect(charts).toEqual([]);
    expect(tables).toBeUndefined();
    expect(extras).toEqual({ profile });
    expect(metadata.limitations).toBe(profile.limitations);
    // Published through an InferenceX pull request: no result file at a pinned commit to name.
    expect(metadata.sources).toEqual([]);
    expect(metadata.run).toEqual({
      gpu: 'NVIDIA B200 SXM',
      driver: '580.159.03',
      cuda: '13.0',
      container: 'sglang-20260922-582389ce-amd64.sqsh',
      date: '2026-10-09',
      source: 'https://github.com/SemiAnalysisAI/InferenceX/pull/3881',
    });
    expect(metadata.method).toContain(`${profile.numSms} SMs`);
  });
});
