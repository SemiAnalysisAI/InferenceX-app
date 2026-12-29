'use client';

import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

import { IntentPrefetchLink } from '@/components/ui/intent-prefetch-link';
import { isEmbedPathname } from '@/lib/embed/embed-route';
import { isZhPathname } from '@/lib/i18n/i18n';
import { cn } from '@/lib/shared/utils';

import {
  isRedesignNavActive,
  REDESIGN_NAV_ITEMS,
  RedesignBrandMark,
  RedesignFooterContent,
  RedesignMobileMenu,
  RedesignUtilities,
  resolveNavHref,
} from '../shared/nav-items';

export function BentoShell({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? '/';
  const isZh = isZhPathname(pathname);
  const locale = isZh ? 'zh' : 'en';
  const embed = isEmbedPathname(pathname);

  if (embed) return <>{children}</>;

  return (
    <div className="flex min-h-screen flex-col">
      <div className="sticky top-0 z-50 px-3 pt-3 sm:px-6">
        <header
          data-testid="header"
          className="container mx-auto flex h-14 items-center justify-between gap-4 rounded-2xl border border-border/35 bg-card/90 px-4 shadow-sm backdrop-blur-xl lg:px-6"
        >
          <RedesignBrandMark isZh={isZh} />

          <nav
            aria-label={isZh ? '主导航' : 'Primary navigation'}
            className="hidden items-center gap-1 lg:flex"
          >
            {REDESIGN_NAV_ITEMS.map((item) => {
              const active = isRedesignNavActive(pathname, item.href);
              return (
                <IntentPrefetchLink
                  key={item.href}
                  data-testid={item.testId}
                  href={resolveNavHref(item, isZh)}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'rounded-xl px-3.5 py-1.5 text-sm font-medium transition-colors',
                    active
                      ? 'bg-brand text-white shadow-xs'
                      : 'text-muted-foreground hover:bg-muted/30 hover:text-foreground',
                  )}
                >
                  {isZh ? item.labelZh : item.labelEn}
                </IntentPrefetchLink>
              );
            })}
          </nav>

          <div className="flex items-center gap-1">
            <RedesignUtilities />
            <RedesignMobileMenu />
          </div>
        </header>
      </div>

      <div className="flex grow flex-col pt-5">{children}</div>

      <footer data-testid="footer" className="mt-14 px-3 pb-6 sm:px-6">
        <div className="container mx-auto rounded-3xl border border-border/35 bg-card px-6 py-10 shadow-xs lg:px-10">
          <RedesignFooterContent locale={locale} />
        </div>
      </footer>
    </div>
  );
}
