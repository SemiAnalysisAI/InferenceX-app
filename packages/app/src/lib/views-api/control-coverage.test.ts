import { describe, expect, it } from 'bun:test';

import { apiOperations } from '@/lib/api/api-documentation';
import { PARAM_DEFAULTS } from '@/lib/routing/url-state';

import { CONTROL_API_COVERAGE } from './control-coverage';
import { VIEW_QUERY_PARAMS } from './registry';

describe('CONTROL_API_COVERAGE', () => {
  it('accounts for every share-link key', () => {
    expect(Object.keys(CONTROL_API_COVERAGE).toSorted()).toEqual(
      Object.keys(PARAM_DEFAULTS).toSorted(),
    );
  });

  it('names only parameters the API accepts, or says why there is none', () => {
    for (const [key, control] of Object.entries(CONTROL_API_COVERAGE)) {
      if ('view' in control) {
        const accepted: readonly string[] = VIEW_QUERY_PARAMS[control.view];
        expect(accepted.includes(control.param), `${key} -> ${control.param}`).toBe(true);
      } else if ('endpoint' in control) {
        const operation = apiOperations.find(({ path }) => path === control.endpoint);
        expect(operation?.parameters.map(({ name }) => name)).toContain(control.param);
      } else {
        const reason = 'derived' in control ? control.derived : control.presentation;
        expect(reason.length, key).toBeGreaterThan(20);
      }
    }
  });
});
