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

export function BlueprintShell({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? '/';
  const isZh = isZhPathname(pathname);
  const locale = isZh ? 'zh' : 'en';
  const embed = isEmbedPathname(pathname);

  if (embed) return <>{children}</>;

  return (
    <div className="flex min-h-screen flex-col">
      <header
        data-testid="header"
        className="sticky top-0 z-50 border-b border-foreground/75 bg-background/95 backdrop-blur-sm"
      >
        <div className="container mx-auto flex h-14 items-stretch justify-between px-4 lg:px-8">
          <div className="flex items-center gap-4 border-r border-border/50 pr-5">
            <RedesignBrandMark isZh={isZh} showBy={false} />
            <span className="hidden border border-amber-600/50 bg-amber-500/10 px-1.5 py-0.5 font-mono text-3xs font-bold tracking-wider uppercase text-amber-700 sm:inline dark:text-amber-400">
              SPEC // OPEN
            </span>
          </div>

          <nav
            aria-label={isZh ? '主导航' : 'Primary navigation'}
            className="hidden items-stretch divide-x divide-border/45 lg:flex"
          >
            {REDESIGN_NAV_ITEMS.map((item, idx) => {
              const active = isRedesignNavActive(pathname, item.href);
              return (
                <IntentPrefetchLink
                  key={item.href}
                  data-testid={item.testId}
                  href={resolveNavHref(item, isZh)}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'inline-flex items-center gap-1.5 px-4 font-mono text-xs font-medium uppercase transition-colors',
                    active
                      ? 'bg-foreground text-background'
                      : 'text-muted-foreground hover:bg-card hover:text-foreground',
                  )}
                >
                  <span className="opacity-55">0{idx + 1}</span>
                  <span>{isZh ? item.labelZh : item.labelEn}</span>
                </IntentPrefetchLink>
              );
            })}
          </nav>

          <div className="flex items-center gap-1.5 border-l border-border/50 pl-4">
            <RedesignUtilities compact />
            <RedesignMobileMenu />
          </div>
        </div>
      </header>

      <div className="flex grow flex-col pt-6">{children}</div>

      <footer data-testid="footer" className="mt-16 border-t border-foreground/75 bg-card">
        <div className="container mx-auto px-4 py-12 lg:px-8">
          <RedesignFooterContent locale={locale} />
        </div>
      </footer>
    </div>
  );
}
