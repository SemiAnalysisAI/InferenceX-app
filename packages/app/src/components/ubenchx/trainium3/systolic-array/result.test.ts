import { describe, expect, it } from 'bun:test';

import { buildSystolicModel, type SystolicModel } from './model';
import {
  SYSTOLIC_ARRAY_COLUMNS,
  SYSTOLIC_ARRAY_DEFAULT_COLUMNS,
  SYSTOLIC_ARRAY_K,
  SYSTOLIC_ARRAY_M,
  SYSTOLIC_ARRAY_MODELS,
  SYSTOLIC_ARRAY_RESULT,
} from './result';

const extras = SYSTOLIC_ARRAY_RESULT.extras as { model: SystolicModel; variants: SystolicModel[] };

describe('Trainium3 systolic array result', () => {
  it('is a model without sources, runs, charts or tables', () => {
    expect(SYSTOLIC_ARRAY_RESULT.test).toBe('systolic-array');
    expect(SYSTOLIC_ARRAY_RESULT.metadata.sources).toEqual([]);
    expect(SYSTOLIC_ARRAY_RESULT.metadata.run).toEqual({});
    expect(SYSTOLIC_ARRAY_RESULT.charts).toEqual([]);
    expect(SYSTOLIC_ARRAY_RESULT.tables).toBeUndefined();
    expect(Object.keys(SYSTOLIC_ARRAY_RESULT.extras!)).toEqual(['model', 'variants']);
  });

  it('says in its metadata that it is not a measurement and what it leaves out', () => {
    const { method, limitations } = SYSTOLIC_ARRAY_RESULT.metadata;
    expect(limitations[0]).toStartWith('An explanatory model, not a measurement');
    expect(limitations).toHaveLength(4);
    expect(limitations.join(' ')).toContain('N + 254 cycles');
    expect(limitations.join(' ')).toContain('Pipeline stages inside a PE');
    expect(limitations.join(' ')).toContain('Row tiling');
    expect(limitations.join(' ')).toContain('precision');
    expect(method).toContain('LoadStationary');
    expect(method).toContain('MultiplyMoving');
    expect(method).toContain('steps = N + K + M - 2');
    expect(method).toContain('at cycle i + j + k');
  });

  it('draws a 4 x 4 array with 3, 5 or 8 moving columns, 5 by default', () => {
    expect([SYSTOLIC_ARRAY_K, SYSTOLIC_ARRAY_M]).toEqual([4, 4]);
    expect(SYSTOLIC_ARRAY_COLUMNS).toEqual([3, 5, 8]);
    expect(SYSTOLIC_ARRAY_DEFAULT_COLUMNS).toBe(5);
    expect(Object.keys(SYSTOLIC_ARRAY_MODELS).map(Number)).toEqual([3, 5, 8]);
  });

  it('serves the schedule the pure model builds, for the default and for each other N', () => {
    expect(extras.model).toEqual(buildSystolicModel({ k: 4, m: 4, n: 5 }));
    expect(extras.variants).toEqual([
      buildSystolicModel({ k: 4, m: 4, n: 3 }),
      buildSystolicModel({ k: 4, m: 4, n: 8 }),
    ]);
    // The page animates these very objects, so it cannot show anything the API does not return.
    expect(extras.model).toBe(SYSTOLIC_ARRAY_MODELS[5]);
    expect(extras.variants[0]).toBe(SYSTOLIC_ARRAY_MODELS[3]);
    expect(extras.variants[1]).toBe(SYSTOLIC_ARRAY_MODELS[8]);
  });

  it.each([
    [3, 9, 11],
    [5, 11, 13],
    [8, 14, 16],
  ] as const)('takes N + 6 cycles at N = %i: %i cycles in %i frames', (n, steps, frames) => {
    const model = SYSTOLIC_ARRAY_MODELS[n];
    expect([model.k, model.m, model.n]).toEqual([4, 4, n]);
    expect(model.steps).toBe(steps);
    expect(model.steps).toBe(n + 6);
    expect(model.schedule).toHaveLength(frames);
    expect(model.schedule.at(-1)!.cycle).toBe(steps - 1);
    expect(model.stationary).toHaveLength(16);
  });

  it('holds the frames the page shows at the named steps of the default model', () => {
    const { schedule, stationary } = extras.model;
    expect(stationary[0]).toEqual({ row: 0, column: 0, i: 0, k: 0 });
    // Row 2, column 1 holds x transposed [1][2].
    expect(stationary[9]).toEqual({ row: 2, column: 1, i: 1, k: 2 });

    expect(schedule[0]).toMatchObject({ step: 0, phase: 'empty', cycle: null, loaded: false });
    expect(schedule[0].waiting).toHaveLength(20);
    expect(schedule[1]).toMatchObject({ phase: 'LoadStationary', cycle: null, loaded: true });
    expect(schedule[1].products).toEqual([]);

    expect(schedule[2]).toMatchObject({ phase: 'MultiplyMoving', cycle: 0 });
    expect(schedule[2].products).toEqual([{ i: 0, k: 0, j: 0, terms: 1 }]);

    const cycle6 = schedule[8];
    expect(cycle6.cycle).toBe(6);
    expect(cycle6.products).toHaveLength(13);
    expect(cycle6.waiting).toEqual([{ k: 3, j: 4, slot: 1 }]);
    expect(cycle6.entering).toEqual([
      { k: 2, j: 4 },
      { k: 3, j: 3 },
    ]);
    expect(cycle6.written).toEqual([
      { i: 0, j: 3 },
      { i: 1, j: 2 },
      { i: 2, j: 1 },
      { i: 3, j: 0 },
    ]);
    expect(cycle6.accumulated).toEqual([
      [4, 4, 4, 4, 3],
      [4, 4, 4, 3, 2],
      [4, 4, 3, 2, 1],
      [4, 3, 2, 1, 0],
    ]);

    expect(schedule[12].written).toEqual([{ i: 3, j: 4 }]);
  });

  it('is plain JSON of a modest size, as the API sends it', () => {
    const json = JSON.stringify(SYSTOLIC_ARRAY_RESULT);
    expect(JSON.parse(json)).toEqual(SYSTOLIC_ARRAY_RESULT);
    expect(json.length).toBeLessThan(40_000);
  });
});
