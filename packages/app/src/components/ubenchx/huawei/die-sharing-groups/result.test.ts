import { describe, expect, it } from 'bun:test';

import { trainium3Table } from '../../trainium3/dataset';
import { HUAWEI_FIGURE_COMMIT, staleFigureSources } from '../figure-sources';
import {
  DIE_SHARING_GROUPS_PROVENANCE,
  DIE_SHARING_GROUPS_RESULT,
  DIE_SHARING_LAYOUT,
} from './result';

const subsystems = trainium3Table(DIE_SHARING_GROUPS_RESULT, 'subsystems').rows;
const groups = trainium3Table(DIE_SHARING_GROUPS_RESULT, 'groups').rows;
const clusters = trainium3Table(DIE_SHARING_GROUPS_RESULT, 'ai_cpu_clusters').rows;

/** A die as the figure draws it: one text per cell, row by row. */
const drawn = (die: number) =>
  Array.from({ length: DIE_SHARING_LAYOUT.rows }, (_cells, row) =>
    Array.from({ length: DIE_SHARING_LAYOUT.columns }, (_cell, column) => {
      if (
        clusters.some((entry) => entry.die === die && entry.row === row && entry.column === column)
      )
        return 'AI CPU cluster';
      const cell = subsystems.find(
        (entry) => entry.die === die && entry.row === row && entry.column === column,
      )!;
      const head = `S${cell.subsystem} / ${cell.group}`;
      return cell.observed
        ? `${head}: C${cell.cube} V${cell.vector_a} V${cell.vector_b}`
        : `${head}: Unobserved`;
    }),
  );

/** The within-die subsystems the result puts in a group, on either die. */
const members = (group: string) => [
  ...new Set(subsystems.filter((entry) => entry.group === group).map((entry) => entry.subsystem)),
];

describe('Huawei die sharing groups result', () => {
  it('pins the figure it was transcribed from by commit and sha256', () => {
    expect(DIE_SHARING_GROUPS_RESULT.test).toBe('die-sharing-groups');
    expect(DIE_SHARING_GROUPS_RESULT.metadata.sources).toEqual([
      {
        repository: 'SemiAnalysisAI/InferenceX-app',
        commit: HUAWEI_FIGURE_COMMIT,
        path: 'packages/app/public/images/huawei-deepseek/ascend-inferred-resource-groups.png',
        sha256: '48ae64b7b3a15c2bc1b03f0fba89ea4c47dd53a64b3547da05a3a3fedaa7ebc6',
        url: `https://github.com/SemiAnalysisAI/InferenceX-app/blob/${HUAWEI_FIGURE_COMMIT}/packages/app/public/images/huawei-deepseek/ascend-inferred-resource-groups.png`,
      },
    ]);
    expect(staleFigureSources(DIE_SHARING_GROUPS_RESULT)).toEqual([]);
  });

  it('says that the labels are transcribed and that positions are schematic', () => {
    expect(DIE_SHARING_GROUPS_PROVENANCE.kind).toBe('transcribed');
    expect(DIE_SHARING_GROUPS_PROVENANCE.digitized).toBe(false);
    const { limitations } = DIE_SHARING_GROUPS_RESULT.metadata;
    expect(limitations[0]).toContain('Transcribed from a published figure');
    expect(limitations[1]).toContain('Positions are schematic');
    expect(limitations[1]).toContain('not a floorplan');
    expect(DIE_SHARING_GROUPS_RESULT.charts).toEqual([]);
  });

  // The labels of the figure, typed here a second time from the figure, cell by cell.
  it('has AI die 0 as the figure draws it', () => {
    expect(drawn(0)).toEqual([
      ['S0 / A: C0 V18 V19', 'S2 / A: C2 V22 V23', 'S4 / A: C4 V26 V27', 'AI CPU cluster'],
      ['S1 / B: C1 V20 V21', 'S6 / C: C6 V30 V31', 'S7 / D: C7 V32 V33', 'S12 / E: Unobserved'],
      ['S3 / B: C3 V24 V25', 'S8 / C: C8 V34 V35', 'S9 / D: C9 V36 V37', 'S14 / E: C14 V46 V47'],
      ['S5 / B: Unobserved', 'S10 / C: C10 V38 V39', 'S11 / D: C11 V40 V41', 'S16 / E: Unobserved'],
      ['AI CPU cluster', 'S13 / F: C13 V44 V45', 'S15 / F: C15 V48 V49', 'S17 / F: Unobserved'],
    ]);
  });

  it('has AI die 1 as the figure draws it, mirrored', () => {
    expect(drawn(1)).toEqual([
      ['AI CPU cluster', 'S4 / A: C58 V80 V81', 'S2 / A: C56 V76 V77', 'S0 / A: C54 V72 V73'],
      ['S12 / E: C66 V96 V97', 'S7 / D: C61 V86 V87', 'S6 / C: C60 V84 V85', 'S1 / B: C55 V74 V75'],
      [
        'S14 / E: C68 V100 V101',
        'S9 / D: C63 V90 V91',
        'S8 / C: C62 V88 V89',
        'S3 / B: C57 V78 V79',
      ],
      ['S16 / E: Unobserved', 'S11 / D: Unobserved', 'S10 / C: C64 V92 V93', 'S5 / B: C59 V82 V83'],
      ['S17 / F: Unobserved', 'S15 / F: Unobserved', 'S13 / F: C67 V98 V99', 'AI CPU cluster'],
    ]);
  });

  it('counts what the figure states: 14 Cube and 28 Vector observed per die, 28 and 56 in all', () => {
    expect(DIE_SHARING_GROUPS_RESULT.extras!.observed_per_die).toEqual({ cube: 14, vector: 28 });
    const cubes: number[] = [];
    const vectors: number[] = [];
    for (const die of [0, 1]) {
      const observed = subsystems.filter((entry) => entry.die === die && entry.observed);
      expect(subsystems.filter((entry) => entry.die === die)).toHaveLength(18);
      expect(observed).toHaveLength(14);
      cubes.push(...observed.map((entry) => entry.cube as number));
      vectors.push(
        ...observed.flatMap((entry) => [entry.vector_a as number, entry.vector_b as number]),
      );
    }
    expect(new Set(cubes).size).toBe(28);
    expect(new Set(vectors).size).toBe(56);
    // Runtime IDs below 54 are on die 0 for Cube cores, as the core memory-access profile groups them.
    expect(Math.max(...cubes.slice(0, 14))).toBeLessThan(54);
    expect(Math.min(...cubes.slice(14))).toBeGreaterThanOrEqual(54);
    for (const entry of subsystems.filter((cell) => !cell.observed))
      expect([entry.cube, entry.vector_a, entry.vector_b]).toEqual([null, null, null]);
  });

  it('follows the ID pattern of each die, so a mistyped label would show', () => {
    for (const entry of subsystems.filter((cell) => cell.observed)) {
      const s = entry.subsystem as number;
      const [cube, vector] = entry.die === 0 ? [s, 18 + 2 * s] : [54 + s, 72 + 2 * s];
      expect([entry.cube, entry.vector_a, entry.vector_b]).toEqual([cube, vector, vector + 1]);
    }
  });

  it('has the groups of the legend, and dashes the one group per die with a single observed subsystem', () => {
    expect(Object.fromEntries(['A', 'B', 'C', 'D', 'E', 'F'].map((g) => [g, members(g)]))).toEqual({
      A: [0, 2, 4],
      B: [1, 3, 5],
      C: [6, 8, 10],
      D: [7, 9, 11],
      E: [12, 14, 16],
      F: [13, 15, 17],
    });
    expect(groups).toHaveLength(12);
    expect(
      groups.map((entry) => [entry.die, entry.group, entry.observed_subsystems, entry.dashed]),
    ).toEqual([
      [0, 'A', 3, false],
      [0, 'B', 2, false],
      [0, 'C', 3, false],
      [0, 'D', 3, false],
      [0, 'E', 1, true],
      [0, 'F', 2, false],
      [1, 'A', 3, false],
      [1, 'B', 3, false],
      [1, 'C', 3, false],
      [1, 'D', 2, false],
      [1, 'E', 2, false],
      [1, 'F', 1, true],
    ]);
    for (const entry of groups) {
      expect(entry.subsystems).toBe(3);
      expect(entry.observed_subsystems).toBe(
        subsystems.filter(
          (cell) => cell.die === entry.die && cell.group === entry.group && cell.observed,
        ).length,
      );
    }
  });

  it('puts the AI CPU clusters in opposite corners of each die', () => {
    expect(clusters.map((entry) => [entry.die, entry.row, entry.column])).toEqual([
      [0, 0, 3],
      [0, 4, 0],
      [1, 0, 0],
      [1, 4, 3],
    ]);
    expect(DIE_SHARING_LAYOUT).toEqual({ rows: 5, columns: 4 });
  });
});
