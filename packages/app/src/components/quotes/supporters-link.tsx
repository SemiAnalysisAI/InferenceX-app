import { ArrowUpRight } from 'lucide-react';
import Link from 'next/link';
import type { MouseEventHandler } from 'react';

import { localePath, type Locale } from '@/lib/i18n/i18n';

export function SupportersLink({
  locale,
  onClick,
}: {
  locale: Locale;
  onClick?: MouseEventHandler<HTMLAnchorElement>;
}) {
  const zh = locale === 'zh';
  return (
    <Link
      href={localePath('/quotes', locale)}
      prefetch={false}
      onClick={onClick}
      className="inline-flex min-h-11 shrink-0 items-center gap-1 text-xs font-semibold hover:underline"
    >
      <span className="hidden sm:inline">{zh ? 'InferenceX 支持者' : 'InferenceX supporters'}</span>
      <span className="sm:hidden">{zh ? '支持者' : 'Supporters'}</span>
      <ArrowUpRight aria-hidden="true" className="size-4 text-muted-foreground" />
    </Link>
  );
}
