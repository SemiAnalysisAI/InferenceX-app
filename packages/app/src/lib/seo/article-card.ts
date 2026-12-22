import type { Locale } from '@/lib/i18n/i18n';

import type { SocialArt, SocialCard } from './og-image-render';

function subject(slug: string, fallback: SocialArt): SocialArt {
  const words = slug.split('-');
  if (words.includes('vs')) return 'compare';
  if (words.includes('ubenchx')) return 'ubenchx';
  if (words.includes('agentx') || words.includes('agentic')) return 'agentx';
  if (words.includes('powerx')) return 'powerx';
  if (words.includes('operatorx')) return 'operatorx';
  if (words.includes('collectivex')) return 'collectivex';
  if (words.includes('inferencex')) return 'inference';
  return fallback;
}

export function articleCard(
  { slug, title, date }: { slug: string; title: string; date: string },
  locale: Locale,
  fallback: SocialArt,
): SocialCard {
  return {
    art: subject(slug, fallback),
    title,
    locale,
    caption: new Intl.DateTimeFormat(locale === 'zh' ? 'zh-CN' : 'en-US', {
      dateStyle: 'medium',
      timeZone: 'UTC',
    }).format(new Date(date)),
  };
}
