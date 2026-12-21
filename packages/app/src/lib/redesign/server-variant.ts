import { cookies, headers } from 'next/headers';

import {
  isResetUiVariant,
  parseUiVariant,
  UIV_COOKIE_NAME,
  UIV_HEADER_NAME,
  type UiVariantId,
} from './variants';

/**
 * Reads the active UI redesign variant on the server.
 * Checks the request header injected by `proxy.ts` for `?uiv=` first so the
 * initial landing request renders the requested variant without a redirect,
 * then falls back to the persistent `infx-uiv` cookie.
 */
export async function getServerUiVariant(): Promise<UiVariantId | null> {
  try {
    const headerStore = await headers();
    const fromHeader = headerStore.get(UIV_HEADER_NAME);
    if (isResetUiVariant(fromHeader)) return null;
    const headerVariant = parseUiVariant(fromHeader);
    if (headerVariant) return headerVariant;

    const cookieStore = await cookies();
    return parseUiVariant(cookieStore.get(UIV_COOKIE_NAME)?.value);
  } catch {
    return null;
  }
}
