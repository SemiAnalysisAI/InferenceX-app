import { createHash } from 'node:crypto';
import { expect, it } from 'bun:test';
import { checkScope, exactTotal } from './relink-agentx-child';

it('requires both the pinned review identity and entire fingerprinted registry', () => {
  const branch = 'br-dry-hill-aib9iap4';
  const endpoint = 'ep-flat-bar-aib3do83';
  const host = `${endpoint}.test.neon.tech`;
  const url = `postgresql://${host}/neondb`;
  const identity = createHash('sha256')
    .update(['neondb', branch, endpoint, host].join('|'))
    .digest('hex');
  const flag = `--relink-${branch}`;
  const args = [flag, '--points=registered'];
  checkScope(args, url, identity);
  expect(() => checkScope(args, url, '')).toThrow();
  expect(() => checkScope([flag], url, identity)).toThrow();
  expect(() => checkScope([flag, '--points=439242'], url, identity)).toThrow();
  expect(() => checkScope([...args, '--all'], url, identity)).toThrow();
  expect(() => checkScope(args, url.replace(endpoint, 'ep-other'), identity)).toThrow();
});

it('requires the unique integer supported by the five-decimal benchmark mean', () => {
  exactTotal(110604.54647, 6187, 684310329);
  expect(() => exactTotal(110604.54647, 6187, 684310328)).toThrow();
  expect(() => exactTotal(110604.54647, 6186, 684310329)).toThrow();
  expect(() => exactTotal(1, 100000, 100000)).toThrow();
});
