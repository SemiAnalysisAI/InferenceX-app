'use client';

import { Star } from 'lucide-react';

import { useGitHubStarCount } from '@/lib/github/github-star-count';
import type { Locale } from '@/lib/i18n/i18n';

/** Live star count for the benchmark repo; renders nothing until the count arrives. */
export function NewsAboutStars({ locale, label }: { locale: Locale; label?: string }) {
  const stars = useGitHubStarCount();
  if (stars === null) return null;
  return (
    <span className="inline-flex items-center gap-1 tabular-nums" data-testid="news-about-stars">
      <Star className="size-3.5 fill-yellow-500 text-yellow-500" aria-hidden />
      {stars.toLocaleString(locale === 'zh' ? 'zh-CN' : 'en-US')}
      {label && <span className="text-muted-foreground">{label}</span>}
    </span>
  );
}
