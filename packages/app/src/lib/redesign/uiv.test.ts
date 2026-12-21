import { describe, expect, it } from 'bun:test';

import { parseUiv, UIV_VARIANTS, uivCookie, uivFromCookieHeader, uivPrepaintScript } from './uiv';

/** Runs the inline prepaint script against a stand-in `document` and `location`. */
function prepaint(search: string, cookie: string) {
  const attributes = new Map<string, string>();
  const jar = new Map<string, string>();
  for (const part of cookie.split(';')) {
    const [name, value] = part.trim().split('=');
    if (name) jar.set(name, value ?? '');
  }
  const document = {
    get cookie() {
      return [...jar].map(([name, value]) => `${name}=${value}`).join('; ');
    },
    set cookie(value: string) {
      const [pair, ...flags] = value.split(';').map((part) => part.trim());
      const [name, cookieValue] = pair.split('=');
      if (flags.includes('max-age=0')) jar.delete(name);
      else jar.set(name, cookieValue ?? '');
    },
    documentElement: {
      setAttribute: (name: string, value: string) => attributes.set(name, value),
      removeAttribute: (name: string) => attributes.delete(name),
    },
  };
  // eslint-disable-next-line no-new-func -- the script is what the layout inlines
  new Function('document', 'location', uivPrepaintScript())(document, {
    search,
  });
  return { attribute: attributes.get('data-uiv'), cookie: jar.get('infx-uiv') };
}

describe('parseUiv', () => {
  it('accepts every registered variant', () => {
    for (const variant of UIV_VARIANTS) expect(parseUiv(String(variant.id))).toBe(variant.id);
  });

  it('falls back to the production design for anything else', () => {
    for (const value of [null, undefined, '', '0', '9', '12', '-1', 'x', '1.5', ' 1']) {
      expect(parseUiv(value)).toBe(0);
    }
  });
});

describe('uivFromCookieHeader', () => {
  it('reads the variant among other cookies', () => {
    expect(uivFromCookieHeader('theme=dark; infx-uiv=3; other=1')).toBe(3);
  });

  it('is 0 without the cookie or with an unknown value', () => {
    expect(uivFromCookieHeader('')).toBe(0);
    expect(uivFromCookieHeader('theme=dark')).toBe(0);
    expect(uivFromCookieHeader('infx-uiv=9')).toBe(0);
    expect(uivFromCookieHeader('not-infx-uiv=2')).toBe(0);
  });
});

describe('uivCookie', () => {
  it('sets a site-wide cookie for a variant and expires it for 0', () => {
    expect(uivCookie(3)).toMatch(/^infx-uiv=3; path=\/; max-age=\d+; samesite=lax$/u);
    expect(uivCookie(0)).toBe('infx-uiv=; path=/; max-age=0; samesite=lax');
  });
});

describe('uivPrepaintScript', () => {
  it('leaves the page alone without a cookie or parameter', () => {
    expect(prepaint('', 'theme=dark')).toEqual({
      attribute: undefined,
      cookie: undefined,
    });
  });

  it('stores ?uiv=n and marks the document', () => {
    expect(prepaint('?uiv=3', '')).toEqual({ attribute: '3', cookie: '3' });
  });

  it('keeps the stored variant on later navigations', () => {
    expect(prepaint('?g_model=x', 'infx-uiv=2')).toEqual({
      attribute: '2',
      cookie: '2',
    });
  });

  it('clears the variant on ?uiv=0 and on an unknown value', () => {
    expect(prepaint('?uiv=0', 'infx-uiv=2')).toEqual({
      attribute: undefined,
      cookie: undefined,
    });
    expect(prepaint('?uiv=42', 'infx-uiv=2')).toEqual({
      attribute: undefined,
      cookie: undefined,
    });
  });

  it('replaces one variant with another', () => {
    expect(prepaint('?uiv=3', 'infx-uiv=2')).toEqual({
      attribute: '3',
      cookie: '3',
    });
  });
});
