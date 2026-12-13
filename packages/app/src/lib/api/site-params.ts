import type { Locale } from '@/lib/i18n/i18n';
import { ViewsApiParamError } from '@/lib/views-api/errors';
import { validateParams } from '@/lib/views-api/params';

export const SITE_HEADERS = { 'Cache-Control': 'public, max-age=0, s-maxage=300' };
export const SECTIONS = [
  'blog',
  'hardware',
  'model',
  'chips',
  'glossary',
  'whitepaper',
  'quotes',
  'guides',
] as const;
export type Section = (typeof SECTIONS)[number];

export function siteLocale(search: URLSearchParams, allowed: readonly string[]): Locale {
  validateParams(search, ['locale', ...allowed]);
  for (const [key, value] of search) {
    if (!value.trim()) throw new ViewsApiParamError(key, 'Expected a non-empty value');
  }
  const locale = search.get('locale') ?? 'en';
  if (locale !== 'en' && locale !== 'zh') {
    throw new ViewsApiParamError('locale', 'Unknown locale', ['en', 'zh']);
  }
  return locale;
}
