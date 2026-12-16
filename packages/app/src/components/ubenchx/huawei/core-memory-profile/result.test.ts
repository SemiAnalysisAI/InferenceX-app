import { describe, expect, it } from 'bun:test';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';

import data from '../../data/ascend-core-profiles.json';
import {
  ASCEND_CORE_MEMORY_PROFILE,
  CORE_MEMORY_PROFILE_RESULT,
  CORE_PROFILE_GPU,
  coreProfileCsvTable,
  summarizeCoreProfile,
} from './result';

describe('core profile pair statistics', () => {
  it('averages unique off-diagonal pairs in their decoded groups', () => {
    const result = summarizeCoreProfile(
      [
        [0, 2, 8],
        [2, 0, 10],
        [8, 10, 0],
      ],
      ['A', 'A', 'B'],
    );
    expect(result).toEqual({ withinDieGroupMean: 2, betweenDieGroupMean: 9 });
  });
  it('rejects malformed, asymmetric and nonfinite measurements', () => {
    expect(() => summarizeCoreProfile([[0, 2]], ['A'])).toThrow('dimensions');
    expect(() =>
      summarizeCoreProfile(
        [
          [0, 2],
          [3, 0],
        ],
        ['A', 'B'],
      ),
    ).toThrow('symmetric');
    expect(() =>
      summarizeCoreProfile(
        [
          [0, NaN],
          [NaN, 0],
        ],
        ['A', 'B'],
      ),
    ).toThrow('Invalid');
  });
});

it('preserves an absent pair class instead of inventing a zero measurement', () => {
  expect(
    summarizeCoreProfile(
      [
        [0, 8],
        [8, 0],
      ],
      ['A', 'B'],
    ),
  ).toEqual({ withinDieGroupMean: null, betweenDieGroupMean: 8 });
});

describe('Ascend 950PR core memory-access profile', () => {
  const profile = ASCEND_CORE_MEMORY_PROFILE;

  it('keeps the four panels of the data file with their actual core ids and unrounded cells', () => {
    expect(profile.gpu).toBe(CORE_PROFILE_GPU);
    expect(profile.panels.map((panel) => [panel.coreType, panel.launchMode])).toEqual([
      ['cube', 'isolated'],
      ['cube', 'concurrent'],
      ['vector', 'isolated'],
      ['vector', 'concurrent'],
    ]);
    expect(profile.panels.map((panel) => panel.coreIds.length)).toEqual([28, 28, 56, 56]);
    profile.panels.forEach((panel, index) => {
      const source = data.panels[index];
      expect(panel.condition).toBe(source.condition);
      expect(panel.coreIds).toEqual(source.coreids);
      expect(panel.matrix).toEqual(source.matrix);
      expect(panel.unit).toBe('SYS_CNT ticks');
      expect(panel.stats).toEqual(summarizeCoreProfile(source.matrix, source.dieGroups));
    });
    // The ids are the physical ones and have gaps: 5 is absent among the Cube cores.
    expect(profile.panels[0].coreIds.slice(0, 6)).toEqual([0, 1, 2, 3, 4, 6]);
    expect(profile.panels[0].matrix[0][1]).toBe(19.027974446614582);
    expect(profile.colorLimits).toEqual([0, 113.63708496093749]);
  });

  it('is the set result the API serves: no chart, the profile under extras', () => {
    const { test, metadata, charts, tables, extras } = CORE_MEMORY_PROFILE_RESULT;
    expect(test).toBe('core-memory-profile');
    expect(charts).toEqual([]);
    expect(tables).toBeUndefined();
    expect(extras).toEqual({ profile });
    expect(metadata.limitations).toBe(profile.limitations);
    expect(metadata.run).toEqual({
      device: 'Ascend950PR_9579',
      driver: '25.7.rc1.10',
      cann: '9.1.0',
      timer: 'SYS_CNT',
      footprint_bytes: '134217728',
      passes: '6',
      dates: '2026-10-06 to 2026-10-07 (Asia/Singapore)',
    });
  });

  it('writes every cell of the four panels to the CSV table, named by panel and core ids', () => {
    const { headers, rows } = coreProfileCsvTable(profile.panels);
    expect(headers).toEqual([
      'panel',
      'core_type',
      'launch_mode',
      'row_core_id',
      'row_die_group',
      'column_core_id',
      'column_die_group',
      'mean_abs_diff_sys_cnt_ticks',
    ]);
    expect(rows).toHaveLength(28 * 28 * 2 + 56 * 56 * 2);
    expect(rows[1]).toEqual([
      'scalar_128MiB_cube_isolated',
      'cube',
      'isolated',
      0,
      'A',
      1,
      'A',
      19.027974446614582,
    ]);
    // The last row of the last panel starts with a pair across the die groups, core 101 and 18.
    expect(rows.at(-56)).toEqual([
      'scalar_128MiB_vector_concurrent',
      'vector',
      'concurrent',
      101,
      'B',
      18,
      'A',
      57.90551757812501,
    ]);
  });

  it('names the published data file as its source, with the hash the file in the tree has', () => {
    const [source, ...others] = CORE_MEMORY_PROFILE_RESULT.metadata.sources;
    expect(others).toEqual([]);
    expect(source.url).toBe(
      `https://github.com/${source.repository}/blob/${source.commit}/${source.path}`,
    );
    // The link the page shows as "Source data" has not moved.
    expect(profile.sourceUrl).toBe(
      'https://github.com/SemiAnalysisAI/InferenceX-app/blob/1de1fe014f05cdfb4fd029f5bd6d547a0ffbbdc7/packages/app/src/components/ubenchx/data/ascend-core-profiles.json',
    );
    expect(source.url).toBe(profile.sourceUrl);
    const file = path.resolve(import.meta.dirname, '../../data/ascend-core-profiles.json');
    expect(path.resolve(import.meta.dirname, '../../../../../../..', source.path)).toBe(file);
    expect(createHash('sha256').update(readFileSync(file)).digest('hex')).toBe(source.sha256);
  });
});
