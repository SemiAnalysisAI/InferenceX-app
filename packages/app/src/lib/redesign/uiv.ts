/**
 * Preview switch for the site-wide redesign variants.
 *
 * `?uiv=<n>` (1..UIV_COUNT) stores the variant in the `infx-uiv` cookie and `?uiv=0` clears it. An
 * inline script reads the cookie before first paint and sets `data-uiv` on `<html>`, so variant
 * CSS applies without a flash and pages keep their static and ISR rendering. With no cookie the
 * attribute is absent and the site renders exactly as before.
 */
export const UIV_COOKIE = 'infx-uiv';
export const UIV_PARAM = 'uiv';
export const UIV_ATTRIBUTE = 'data-uiv';
export const UIV_COUNT = 6;
/** Thirty days, long enough for a review pass. */
export const UIV_MAX_AGE = 60 * 60 * 24 * 30;

/** A valid variant number, or 0 for the current design. */
export function parseUiv(value: string | null | undefined): number {
  if (!value || !/^\d$/.test(value)) return 0;
  const n = Number(value);
  return n >= 1 && n <= UIV_COUNT ? n : 0;
}

/** Reads the variant from a `document.cookie` style string. */
export function uivFromCookie(cookie: string): number {
  const match = new RegExp(`(?:^|;\\s*)${UIV_COOKIE}=([^;]*)`).exec(cookie);
  return parseUiv(match?.[1]);
}

export function uivCookie(n: number): string {
  return n > 0
    ? `${UIV_COOKIE}=${n}; path=/; max-age=${UIV_MAX_AGE}; samesite=lax`
    : `${UIV_COOKIE}=; path=/; max-age=0; samesite=lax`;
}

/** Writes the cookie and the `<html>` attribute; the variant hooks follow the attribute. */
export function applyUiv(n: number): void {
  document.cookie = uivCookie(n);
  if (n > 0) document.documentElement.setAttribute(UIV_ATTRIBUTE, String(n));
  else document.documentElement.removeAttribute(UIV_ATTRIBUTE);
}

/** Inline script run before the body paints. Kept free of imports so it can be stringified. */
export function uivPrepaintScript(): string {
  return [
    `(function(){try{var d=document,q=new URLSearchParams(location.search).get(${JSON.stringify(UIV_PARAM)}),n=0,m;`,
    `if(q!==null){n=/^\\d$/.test(q)?+q:0;if(n<1||n>${UIV_COUNT})n=0;`,
    `d.cookie=n?${JSON.stringify(`${UIV_COOKIE}=`)}+n+${JSON.stringify(`; path=/; max-age=${UIV_MAX_AGE}; samesite=lax`)}:${JSON.stringify(`${UIV_COOKIE}=; path=/; max-age=0; samesite=lax`)};}`,
    `else{m=/(?:^|;\\s*)${UIV_COOKIE}=(\\d)/.exec(d.cookie);n=m?+m[1]:0;if(n<1||n>${UIV_COUNT})n=0;}`,
    `if(n)d.documentElement.setAttribute(${JSON.stringify(UIV_ATTRIBUTE)},String(n));`,
    `}catch(e){}})()`,
  ].join('');
}
