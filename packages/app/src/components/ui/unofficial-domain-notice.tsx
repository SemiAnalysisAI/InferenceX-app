'use client';

import { ArrowUpRight, TriangleAlert } from 'lucide-react';
import { usePathname } from 'next/navigation';

import { SITE_URL } from '@semianalysisai/inferencex-constants';
import { isEmbedPathname } from '@/lib/embed/embed-route';
import { useLocale } from '@/lib/i18n/use-locale';
import { OFFICIAL_HOSTNAME } from '@/lib/runtime/unofficial-domain';

const STRINGS = {
  en: {
    title: 'Unofficial Deployment',
    text: 'This copy of InferenceX™ is not affiliated with or endorsed by SemiAnalysis. Its Data may be modified or out of date.',
    link: 'Official results',
  },
  zh: {
    title: '非官方部署',
    text: '此 InferenceX™ 副本与 SemiAnalysis 无关联，也未获其背书，其数据可能已被修改或已过期。',
    link: '官方结果',
  },
} as const;

export function UnofficialDomainNotice() {
  const t = STRINGS[useLocale()];
  const pathname = usePathname();

  if (isEmbedPathname(pathname)) return null;

  return (
    <div
      data-testid="unofficial-domain-notice"
      className="container mx-auto px-4 lg:px-8 mb-4 hidden in-data-unofficial-domain:block"
    >
      <div
        role="note"
        className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-destructive/60 bg-destructive/15 px-4 py-3"
      >
        {/* Text readers ignore the CSS that hides this on the official site, so it stays out of the text. */}
        <span
          data-text={t.title}
          className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md bg-red-600 px-2 py-1 text-xs font-semibold uppercase tracking-wide text-white after:content-[attr(data-text)]"
        >
          <TriangleAlert aria-hidden className="size-3.5 shrink-0" />
        </span>
        <p
          data-text={t.text}
          className="w-full min-w-0 text-sm text-foreground after:content-[attr(data-text)] sm:w-auto sm:flex-1"
        />
        <a
          href={SITE_URL}
          target="_blank"
          rel="noopener noreferrer"
          title={OFFICIAL_HOSTNAME}
          className="inline-flex shrink-0 items-center gap-1 text-sm font-medium text-foreground underline underline-offset-2 hover:text-destructive"
        >
          {t.link}
          <ArrowUpRight aria-hidden className="size-3.5" />
        </a>
      </div>
    </div>
  );
}
