/**
 * Round-two "Leaderboard First" variants.
 *
 * The variant is picked from `?uiv=` and kept in the `infx-uiv` cookie. A blocking inline script
 * (see `variantPrepaintScript`) reads both before the first paint and writes `<html data-uiv>`, so
 * the static markup can serve every variant and the default site without calling `cookies()` in the
 * root layout. Visitors without the query parameter or the cookie see the shipped site unchanged.
 */

export const UI_VARIANT_COOKIE = 'infx-uiv';
export const UI_VARIANT_PARAM = 'uiv';
export const UI_VARIANT_ATTRIBUTE = 'data-uiv';

/** `0` is the shipped site; `1..3` are the Leaderboard First variants. */
export type UiVariantId = '0' | '1' | '2' | '3';

export interface R2Variant {
  id: Exclude<UiVariantId, '0'>;
  slug: string;
  name: string;
  /** One line for the picker and the PR body. */
  promise: string;
  promiseZh: string;
}

export const R2_VARIANTS: readonly R2Variant[] = [
  {
    id: '1',
    slug: 'rank-board',
    name: 'Rank Board',
    promise: 'Leaderboard rows above a hairline grid; the chart answers the rank.',
    promiseZh: '排行榜行置于细线网格之上，图表回答排名。',
  },
  {
    id: '2',
    slug: 'signal-desk',
    name: 'Signal Desk',
    promise: 'One number up top, one chart under it, the desk drawer one tap away.',
    promiseZh: '顶部一个结论、其下一张图表，配置抽屉一键可达。',
  },
  {
    id: '3',
    slug: 'persona-picks',
    name: 'Persona Picks',
    promise: 'The chart framed by three buyer pick cards, story-first news.',
    promiseZh: '图表由三种买家选择卡片框定，新闻以故事为先。',
  },
];

export const R2_VARIANT_IDS = R2_VARIANTS.map((variant) => variant.id);

export function isR2Variant(value: string | null | undefined): value is R2Variant['id'] {
  return value === '1' || value === '2' || value === '3';
}

/**
 * Runs before paint: copies `?uiv=` into the cookie, mirrors it onto `<html data-uiv>`, and keeps
 * the first-visit news modal out of the way while a variant is active. Kept dependency-free and
 * wrapped in `try` so a blocked storage API cannot break first paint.
 */
export const variantPrepaintScript = `(function(){try{
var p=new URLSearchParams(location.search),raw=p.get('${UI_VARIANT_PARAM}');
var m=document.cookie.match(/(?:^|;\\s*)${UI_VARIANT_COOKIE}=([^;]+)/);
var stored=m?decodeURIComponent(m[1]):null;
var pick=raw!==null?raw:stored;
if(pick===null)return;
if(!/^[0-3]$/.test(pick))return;
if(raw!==null){document.cookie='${UI_VARIANT_COOKIE}='+pick+';path=/;max-age=31536000;samesite=lax';}
var root=document.documentElement;
if(pick==='0'){root.removeAttribute('${UI_VARIANT_ATTRIBUTE}');}
else{root.setAttribute('${UI_VARIANT_ATTRIBUTE}',pick);
try{localStorage.setItem('inferencex-landing-news-modal-dismissed',String(Date.now()));}catch(e){}
try{sessionStorage.setItem('inferencex-landing-news-modal-dismissed','1');}catch(e){}}
}catch(e){}})();`;

/** Same rule client-side, for pickers that switch variants without a reload. */
export function applyVariantCookie(id: UiVariantId): void {
  try {
    document.cookie = `${UI_VARIANT_COOKIE}=${id};path=/;max-age=31536000;samesite=lax`;
  } catch {}
  const root = document.documentElement;
  if (id === '0') root.removeAttribute(UI_VARIANT_ATTRIBUTE);
  else root.setAttribute(UI_VARIANT_ATTRIBUTE, id);
}
