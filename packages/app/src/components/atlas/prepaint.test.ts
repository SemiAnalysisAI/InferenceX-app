import { expect, it } from 'bun:test';
import { runInNewContext } from 'node:vm';
import { atlasPrepaint } from './prepaint';

function visit(path: string, cookie = '') {
  const document = { cookie, documentElement: { dataset: {} as Record<string, string> } };
  const location = { href: new URL(path, 'https://example.org').href };
  const history = {
    replaceState(_state: unknown, _name: string, href: string) {
      location.href = href;
    },
  };
  runInNewContext(atlasPrepaint, { URL, document, history, location });
  return {
    flag: document.documentElement.dataset.uiv,
    cookie: document.cookie,
    url: location.href,
  };
}

it('preserves the chart state and persists the choice across locales', () => {
  const view = visit('/?i_metric=y_tpPerGpu&uiv=3#chart');
  expect(view.flag).toBe('3');
  expect(view.url).toBe('https://example.org/?i_metric=y_tpPerGpu#chart');
  expect(view.cookie).toContain('infx-uiv=3; Path=/; SameSite=Lax');
  expect(visit('/zh/news', 'test=yes; infx-uiv=3').flag).toBe('3');
});
it('leaves normal and embedded visits alone and rejects malformed values', () => {
  expect(visit('/').flag).toBeUndefined();
  expect(visit('/?uiv=10').cookie).toBe('');
  expect(visit('/zh/embed/bench', 'infx-uiv=2').flag).toBeUndefined();
  expect(visit('/', 'infx-uiv=12').flag).toBeUndefined();
  expect(visit('/', 'prefix-infx-uiv=1').flag).toBeUndefined();
});
it('clears the choice when the original design is selected', () => {
  const view = visit('/?uiv=0', 'infx-uiv=2');
  expect(view.flag).toBeUndefined();
  expect(view.cookie).toContain('Max-Age=0');
});
