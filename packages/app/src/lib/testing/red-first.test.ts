import { describe, expect, it } from 'bun:test';

import { planRedFirst, RED_FIRST_WAIVER } from './red-first';

const source = { status: 'M', path: 'packages/app/src/components/ui/chart-legend.tsx' };
const unit = { status: 'M', path: 'packages/app/src/components/ui/chart-legend.test.tsx' };
const fixture = { status: 'M', path: 'packages/app/src/lib/power/nvl72-power.fixture.ts' };
const spec = { status: 'M', path: 'packages/app/cypress/component/chart-legend.cy.tsx' };

describe('planRedFirst', () => {
  it('asks for a base-tree run only when existing app source and a unit test both changed', () => {
    expect(planRedFirst([source, unit], [])).toEqual({
      kind: 'run',
      tests: [unit.path],
      support: [],
      cypress: false,
    });
    // A changed fixture travels to the base with the tests and is not itself the change.
    expect(planRedFirst([source, unit, fixture, spec], [])).toMatchObject({
      kind: 'run',
      support: [fixture.path],
      cypress: true,
    });
    expect(planRedFirst([fixture, unit], []).kind).toBe('skip');
    // With no changed unit test there is nothing to run on the base.
    expect(planRedFirst([source], []).kind).toBe('skip');
    expect(planRedFirst([source, { ...unit, status: 'D' }], []).kind).toBe('skip');
    expect(planRedFirst([source, unit], [RED_FIRST_WAIVER]).kind).toBe('skip');
    // New files and other packages have no base behavior in the app to compare against.
    expect(planRedFirst([{ ...source, status: 'A' }, unit], []).kind).toBe('skip');
    const db = { status: 'M', path: 'packages/db/src/etl/normalizers.ts' };
    const dbTest = { status: 'M', path: 'packages/db/src/etl/normalizers.test.ts' };
    expect(planRedFirst([db, dbTest], []).kind).toBe('skip');
    expect(planRedFirst([source, dbTest], []).kind).toBe('skip');
  });
});
