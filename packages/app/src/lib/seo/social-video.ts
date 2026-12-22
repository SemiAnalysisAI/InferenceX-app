import type { Locale } from '@/lib/i18n/i18n';

// The video contains the caption. Match the exact page so a different model or
// microbenchmark never inherits the wrong caption.
const covers = new Map([
  ['/', 'acceleratorx'],
  ['/infx/inference/deepseek-v41-flash', 'deepseek-v41-flash'],
  ['/infx/agentx', 'agentx'],
  ['/pwx', 'powerx'],
  ['/opx', 'operatorx'],
  ['/ubx/mem-bw', 'hbm-bandwidth'],
  ['/colx', 'collectivex'],
  ['/vgx', 'videogenx'],
]);

export function socialPagePath(pathname: string, locale: Locale) {
  return locale === 'zh' ? pathname.replace(/^\/zh(?=\/|$)/u, '') || '/' : pathname;
}

export function socialVideoPath(pathname: string, locale: Locale) {
  const name = covers.get(socialPagePath(pathname, locale));
  if (!name) return;
  return `/brand/clips/${name}${name === 'videogenx' ? '' : `-${locale}`}.mp4`;
}
