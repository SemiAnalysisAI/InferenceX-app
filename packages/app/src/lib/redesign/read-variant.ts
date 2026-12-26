import { cookies } from 'next/headers';

import { parseUiVariant, UI_VARIANT_COOKIE } from './ui-variant';

/**
 * The variant chosen with `?uiv=<n>`, read on the server so the first paint already carries the
 * right chrome. Returns 0 for the shipped design when the cookie is missing or unreadable.
 */
export async function readUiVariant(): Promise<number> {
  try {
    const store = await cookies();
    return parseUiVariant(store.get(UI_VARIANT_COOKIE)?.value);
  } catch {
    return 0;
  }
}
