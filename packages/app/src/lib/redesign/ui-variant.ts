import type { Locale } from '@/lib/i18n/i18n';

export type UiVariantId = '1' | '2' | '3';

export const UI_VARIANT_COOKIE = 'infx-uiv';
export const UI_VARIANT_ATTR = 'data-uiv';
export const UI_VARIANT_EVENT = 'infx:uiv-change';

export interface UiVariantMeta {
  id: UiVariantId;
  slug: string;
  name: Record<Locale, string>;
  shortName: Record<Locale, string>;
  tagline: Record<Locale, string>;
  featuredColor: { light: string; dark: string };
  mutedColor: { light: string; dark: string };
}

export const UI_VARIANTS: readonly UiVariantMeta[] = [
  {
    id: '1',
    slug: 'dark-observatory',
    name: { en: 'Dark Observatory', zh: '暗夜观测台' },
    shortName: { en: 'v1 Observatory', zh: 'v1 观测台' },
    tagline: {
      en: 'Obsidian telemetry stage with an electric cyan frontier curve',
      zh: '深邃暗夜遥测舞台与电光青前沿曲线',
    },
    featuredColor: { light: '#38bdf8', dark: '#38bdf8' },
    mutedColor: { light: '#64748b', dark: '#64748b' },
  },
  {
    id: '2',
    slug: 'warm-broadsheet',
    name: { en: 'Warm Broadsheet', zh: '暖纸特刊' },
    shortName: { en: 'v2 Broadsheet', zh: 'v2 特刊' },
    tagline: {
      en: 'Warm newsprint edition, serif headlines, crimson highlight curve',
      zh: '暖纸特刊版式、衬线主标题与深红高亮曲线',
    },
    featuredColor: { light: '#b91c1c', dark: '#f87171' },
    mutedColor: { light: '#9c948b', dark: '#78716c' },
  },
  {
    id: '3',
    slug: 'precision-spec',
    name: { en: 'Precision Spec', zh: '精密规格表' },
    shortName: { en: 'v3 Spec Sheet', zh: 'v3 规格表' },
    tagline: {
      en: 'Swiss hairline laboratory grid with emerald frontier callouts',
      zh: '瑞士极细网格实验室布局与翡翠绿前沿指标',
    },
    featuredColor: { light: '#047857', dark: '#34d399' },
    mutedColor: { light: '#9ca3af', dark: '#6b7280' },
  },
] as const;

export const UI_VARIANT_MAP: Record<UiVariantId, UiVariantMeta> = {
  '1': UI_VARIANTS[0],
  '2': UI_VARIANTS[1],
  '3': UI_VARIANTS[2],
};

export function parseUiVariant(value: string | null | undefined): UiVariantId | null {
  if (value === '1' || value === '2' || value === '3') return value;
  return null;
}

export function getFeaturedPalette(
  variant: UiVariantId,
  isDark: boolean,
): { featured: string; muted: string } {
  const meta = UI_VARIANT_MAP[variant];
  return {
    featured: isDark ? meta.featuredColor.dark : meta.featuredColor.light,
    muted: isDark ? meta.mutedColor.dark : meta.mutedColor.light,
  };
}

/**
 * Static/ISR-safe inline prepaint script.
 * Runs synchronously before hydration without reading server cookies, keeping all static/ISR
 * routes statically renderable.
 * - `?uiv=1|2|3` writes the `infx-uiv` cookie and sets `<html data-uiv="...">`
 * - `?uiv=0` clears the cookie and removes `data-uiv`
 * - Otherwise restores `data-uiv` from the `infx-uiv` cookie when present
 */
export function buildUiVariantPrepaintScript(): string {
  return `(function(){try{var p=new URLSearchParams(window.location.search).get('uiv');var c='${UI_VARIANT_COOKIE}';var a='${UI_VARIANT_ATTR}';var r=document.documentElement;if(p==='0'){document.cookie=c+'=; Path=/; Max-Age=0; SameSite=Lax';r.removeAttribute(a);return;}if(p==='1'||p==='2'||p==='3'){document.cookie=c+'='+p+'; Path=/; Max-Age=2592000; SameSite=Lax';r.setAttribute(a,p);return;}var m=document.cookie.match(new RegExp('(?:^|; )'+c+'=([1-3])(?:;|$)'));if(m){r.setAttribute(a,m[1]);}}catch(e){}})();`;
}
