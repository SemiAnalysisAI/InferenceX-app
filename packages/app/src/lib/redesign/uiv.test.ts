import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'bun:test';

import {
  UIV_ATTRIBUTE,
  UIV_COOKIE,
  UIV_COUNT,
  parseUiv,
  uivCookie,
  uivFromCookie,
  uivPrepaintScript,
} from './uiv';
import { REDESIGN_VARIANTS } from '@/components/workbench/registry';

/** Runs the inline script against a fake document and returns the cookie and attribute it set. */
function runPrepaint(search: string, cookie = '') {
  const attributes = new Map<string, string>();
  const doc = {
    cookie,
    documentElement: { setAttribute: (name: string, value: string) => attributes.set(name, value) },
  };
  runInNewContext(uivPrepaintScript(), { document: doc, location: { search }, URLSearchParams });
  return { cookie: doc.cookie, attribute: attributes.get(UIV_ATTRIBUTE) };
}

describe('parseUiv', () => {
  it('accepts only single-digit variants within range', () => {
    expect(parseUiv('1')).toBe(1);
    expect(parseUiv(String(UIV_COUNT))).toBe(UIV_COUNT);
    expect(parseUiv('0')).toBe(0);
    expect(parseUiv(String(UIV_COUNT + 1))).toBe(0);
    expect(parseUiv('12')).toBe(0);
    expect(parseUiv('x')).toBe(0);
    expect(parseUiv(null)).toBe(0);
    expect(parseUiv(undefined)).toBe(0);
  });
});

describe('uiv cookie', () => {
  it('round-trips through a cookie string', () => {
    const value = uivCookie(3).split(';')[0];
    expect(uivFromCookie(`theme=dark; ${value}; other=1`)).toBe(3);
    expect(uivFromCookie('theme=dark')).toBe(0);
    expect(uivFromCookie(`x${UIV_COOKIE}=2`)).toBe(0);
  });

  it('clears the cookie for variant 0', () => {
    expect(uivCookie(0)).toContain('max-age=0');
  });
});

describe('uivPrepaintScript', () => {
  it('stores ?uiv=n and sets the html attribute', () => {
    const result = runPrepaint('?uiv=2');
    expect(result.attribute).toBe('2');
    expect(uivFromCookie(result.cookie)).toBe(2);
  });

  it('reads the stored cookie when the query is absent', () => {
    expect(runPrepaint('', `${UIV_COOKIE}=3`).attribute).toBe('3');
  });

  it('leaves the page untouched without a cookie', () => {
    const result = runPrepaint('');
    expect(result.attribute).toBeUndefined();
    expect(result.cookie).toBe('');
  });

  it('clears the cookie for ?uiv=0 and out of range values', () => {
    for (const search of ['?uiv=0', `?uiv=${UIV_COUNT + 1}`, '?uiv=abc']) {
      const result = runPrepaint(search, `${UIV_COOKIE}=4`);
      expect(result.attribute).toBeUndefined();
      expect(result.cookie).toContain('max-age=0');
    }
  });
});

describe('variant registry', () => {
  it('names every variant in English and Chinese', () => {
    expect(REDESIGN_VARIANTS.map((v) => v.n)).toEqual(
      Array.from({ length: UIV_COUNT }, (_, i) => i + 1),
    );
    for (const variant of REDESIGN_VARIANTS) {
      expect(variant.name.en.length).toBeGreaterThan(0);
      expect(variant.name.zh).toMatch(/[\u4E00-\u9FFF]/);
    }
  });
});
