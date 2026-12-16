import { ArrowUpRight } from 'lucide-react';
import Link from 'next/link';

import { SupporterMarquee } from '@/components/quotes/supporter-marquee';
import type { Locale } from '@/lib/i18n/i18n';

export function NewsSupporters({ locale }: { locale: Locale }) {
  const zh = locale === 'zh';
  const title = zh ? 'InferenceX 支持者' : 'InferenceX supporters';
  return (
    <section
      aria-label={title}
      data-testid="news-supporters"
      className="flex min-w-0 items-center gap-2 border-y border-border sm:gap-4"
    >
      <Link
        href={zh ? '/zh/quotes' : '/quotes'}
        prefetch={false}
        className="inline-flex min-h-11 shrink-0 items-center gap-1 text-xs font-semibold hover:underline"
      >
        <span className="hidden sm:inline">{title}</span>
        <span className="sm:hidden">{zh ? '支持者' : 'Supporters'}</span>
        <ArrowUpRight aria-hidden="true" className="size-4 text-muted-foreground" />
      </Link>
      <SupporterMarquee />
    </section>
  );
}
