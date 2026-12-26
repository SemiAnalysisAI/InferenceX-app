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

export function EmeraldShell({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? '/';
  const isZh = isZhPathname(pathname);
  const locale = isZh ? 'zh' : 'en';
  const embed = isEmbedPathname(pathname);

  if (embed) return <>{children}</>;

  return (
    <div className="flex min-h-screen flex-col">
      <header
        data-testid="header"
        className="sticky top-0 z-50 border-b border-border/35 bg-background/92 backdrop-blur-md"
      >
        <div className="container mx-auto flex h-17 items-center justify-between gap-4 px-4 lg:px-8">
          <RedesignBrandMark isZh={isZh} serif />

          <nav
            aria-label={isZh ? '主导航' : 'Primary navigation'}
            className="hidden items-center gap-6 lg:flex"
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
                    'relative py-1 text-sm transition-colors',
                    active
                      ? 'font-semibold text-foreground'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  <span>{isZh ? item.labelZh : item.labelEn}</span>
                  {active && (
                    <span
                      aria-hidden
                      className="absolute inset-x-0 -bottom-1.5 mx-auto size-1.5 rounded-full bg-teal-600 dark:bg-teal-400"
                    />
                  )}
                </IntentPrefetchLink>
              );
            })}
          </nav>

          <div className="flex items-center gap-1.5">
            <RedesignUtilities />
            <RedesignMobileMenu />
          </div>
        </div>
      </header>

      <div className="flex grow flex-col pt-6">{children}</div>

      <footer
        data-testid="footer"
        className="mt-16 border-t border-teal-900/50 bg-[#0b1f1a] text-white"
      >
        <div className="container mx-auto px-4 py-14 lg:px-8">
          <RedesignFooterContent locale={locale} darkSurface />
        </div>
      </footer>
    </div>
  );
}
