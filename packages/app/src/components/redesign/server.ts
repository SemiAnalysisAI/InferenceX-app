import { cookies, headers } from 'next/headers';

import { parseDesign, UI_COOKIE } from './registry';

export async function previewDesign() {
  // Reading cookies opts a route into dynamic rendering. Keep production prerendering intact.
  if (process.env.VERCEL_ENV === 'production') return;
  const jar = await cookies();
  const design = parseDesign(jar.get(UI_COOKIE)?.value);
  if (!design) return;
  const requestHeaders = await headers();
  if (!requestHeaders.has('x-inferencex-embed')) return design;
}
