import { expect, it } from 'bun:test';

import { withoutPastedText } from './pasted-address';

it.each([
  ['/about)', '/about'],
  ['/infx/historical.', '/infx/historical'],
  ['/infx/inference/kimi-k3)[DeepSeekv4', '/infx/inference/kimi-k3'],
  ['/datasets](https:/inferencex.semianalysis.com/datasets', '/datasets'],
  ['/infx/inference/kimi-k31-pro%E3%80%82', '/infx/inference/kimi-k31-pro'],
  ['/zh/run/glm-5-3-on-b300%20%E3%80%81https:/example.com', '/zh/run/glm-5-3-on-b300'],
  ['/model/deepseek-v4&sa=U&ved=2ahUKEwiS9t', '/model/deepseek-v4'],
  ['/)', '/'],
])('opens %s as %s', (pasted, address) => {
  expect(withoutPastedText(pasted)).toBe(address);
});

it.each(['/run/deepseek-v3.2-on-b300', '/rankings/sitemap_index.xml', '/model/qwen3.8-flash-next'])(
  'leaves the missing address %s alone',
  (address) => {
    expect(withoutPastedText(address)).toBe(address);
  },
);

it('never leaves the site', () => {
  expect(withoutPastedText('//example.com)')).toBe('/example.com');
});
