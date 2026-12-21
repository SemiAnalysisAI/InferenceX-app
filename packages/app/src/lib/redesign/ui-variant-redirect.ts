import { NextResponse } from 'next/server';

import {
  isUiVariantOff,
  isUiVariant,
  parseUiVariant,
  UI_VARIANT_COOKIE,
  UI_VARIANT_QUERY_KEY,
} from './ui-variant';

const YEAR_SECONDS = 60 * 60 * 24 * 365;

/**
 * Turns `?uiv=<n>` into the `infx-uiv` cookie and drops the parameter from the URL, so the
 * variant survives navigation and shared links stay clean. `?uiv=0` clears the cookie.
 * Returns null when the request carries no `uiv` parameter.
 */
export function uiVariantRedirect(url: URL): NextResponse | null {
  if (!url.searchParams.has(UI_VARIANT_QUERY_KEY)) return null;
  const raw = url.searchParams.get(UI_VARIANT_QUERY_KEY) ?? '';
  const destination = new URL(url);
  destination.searchParams.delete(UI_VARIANT_QUERY_KEY);
  const response = NextResponse.redirect(destination, 307);

  const id = parseUiVariant(raw);
  if (isUiVariantOff(raw.trim()) || !isUiVariant(id)) {
    response.cookies.set(UI_VARIANT_COOKIE, '', {
      path: '/',
      maxAge: 0,
      sameSite: 'lax',
    });
    return response;
  }

  response.cookies.set(UI_VARIANT_COOKIE, String(id), {
    path: '/',
    maxAge: YEAR_SECONDS,
    sameSite: 'lax',
  });
  return response;
}
