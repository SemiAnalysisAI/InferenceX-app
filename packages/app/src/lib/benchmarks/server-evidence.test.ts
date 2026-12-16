import { expect, it } from 'bun:test';
import { counterStatus } from './server-evidence';

it('prefers the current evidence classification over a rejected scrape flag', () => {
  expect(
    counterStatus({ server_counter_status: 'unverified', server_token_coverage_mismatch: 1 }),
  ).toBe('unverified');
  expect(counterStatus({ server_token_coverage_mismatch: 1 })).toBe('mismatch');
});
