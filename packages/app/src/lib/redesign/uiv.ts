/**
 * Site redesign variants of the "One Screen, One Question" concept. `?uiv=<n>` stores the choice in the `infx-uiv` cookie and
 * `?uiv=0` clears it. Without the cookie nothing here changes what the site renders.
 */
export const UIV_COOKIE = 'infx-uiv';
export const UIV_PARAM = 'uiv';
export const UIV_ATTRIBUTE = 'data-uiv';
export const UIV_CHANGE_EVENT = 'infx-uiv-change';
const UIV_MAX_AGE_SECONDS = 60 * 60 * 24 * 30;

export const UIV_VARIANTS = [
  {
    id: 1,
    name: 'Answer Sheet',
    nameZh: '答卷',
    summary: 'Light, sentence over a full-width chart',
  },
  {
    id: 2,
    name: 'Night Desk',
    nameZh: '夜班台',
    summary: 'Dark chrome, chart beside a question rail',
  },
  {
    id: 3,
    name: 'Ticker Tape',
    nameZh: '行情纸带',
    summary: 'High contrast, number first',
  },
] as const;

export type UivId = (typeof UIV_VARIANTS)[number]['id'];
/** `0` is the current production design. */
export type Uiv = 0 | UivId;

export function parseUiv(value: string | null | undefined): Uiv {
  if (!value || !/^\d$/u.test(value)) return 0;
  const id = Number(value);
  return UIV_VARIANTS.some((variant) => variant.id === id) ? (id as UivId) : 0;
}

export function uivFromCookieHeader(cookie: string): Uiv {
  for (const part of cookie.split(';')) {
    const [name, value] = part.trim().split('=');
    if (name === UIV_COOKIE) return parseUiv(value);
  }
  return 0;
}

export function uivCookie(uiv: Uiv): string {
  return uiv === 0
    ? `${UIV_COOKIE}=; path=/; max-age=0; samesite=lax`
    : `${UIV_COOKIE}=${uiv}; path=/; max-age=${UIV_MAX_AGE_SECONDS}; samesite=lax`;
}

/**
 * Runs before first paint. A statically rendered page cannot read the cookie on the server
 * without turning every route dynamic, so the root layout inlines this instead: it applies
 * `?uiv=`, then copies the cookie to `<html data-uiv>` for the variant styles.
 */
export function uivPrepaintScript(): string {
  const ids = JSON.stringify(UIV_VARIANTS.map((variant) => String(variant.id)));
  return `(function(){try{var d=document,q=new URLSearchParams(location.search).get(${JSON.stringify(UIV_PARAM)}),ids=${ids};if(q!==null){d.cookie=ids.indexOf(q)<0?${JSON.stringify(uivCookie(0))}:${JSON.stringify(`${UIV_COOKIE}=`)}+q+${JSON.stringify(`; path=/; max-age=${UIV_MAX_AGE_SECONDS}; samesite=lax`)}}var m=d.cookie.match(/(?:^|;\\s*)${UIV_COOKIE}=(\\d)(?:;|$)/);if(m&&ids.indexOf(m[1])>=0){d.documentElement.setAttribute(${JSON.stringify(UIV_ATTRIBUTE)},m[1])}else{d.documentElement.removeAttribute(${JSON.stringify(UIV_ATTRIBUTE)})}}catch(e){}})()`;
}
