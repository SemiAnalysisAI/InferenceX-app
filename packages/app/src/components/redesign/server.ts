import { cookies } from 'next/headers';

import { parseUiVariant, UIV_COOKIE, type UiVariant } from './registry';

export async function getUiVariant(): Promise<UiVariant | null> {
  const cookieStore = await cookies();
  return parseUiVariant(cookieStore.get(UIV_COOKIE)?.value);
}
