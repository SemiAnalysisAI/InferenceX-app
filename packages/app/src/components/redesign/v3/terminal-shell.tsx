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
import { REDESIGN_FACTS } from '../shared/redesign-data';

export function TerminalShell({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? '/';
  const isZh = isZhPathname(pathname);
  const locale = isZh ? 'zh' : 'en';
  const embed = isEmbedPathname(pathname);

  if (embed) return <>{children}</>;

  return (
    <div className="flex min-h-screen flex-col">
      <header
        data-testid="header"
        className="sticky top-0 z-50 border-b border-border/60 bg-card/95 backdrop-blur-md"
      >
        <div className="container mx-auto flex h-12 items-center justify-between gap-3 px-4 lg:px-6">
          <div className="flex items-center gap-4">
            <RedesignBrandMark isZh={isZh} mono showBy={false} />
            <div className="hidden items-center gap-2 border-l border-border/50 pl-3 font-mono text-2xs text-muted-foreground xl:flex">
              <span className="inline-block size-2 rounded-full bg-emerald-500" aria-hidden />
              <span>SKUS:{REDESIGN_FACTS.chips}</span>
              <span className="text-border">|</span>
              <span>MODELS:{REDESIGN_FACTS.models}</span>
              <span className="text-border">|</span>
              <span>1K+/WK</span>
            </div>
          </div>

          <nav
            aria-label={isZh ? '主导航' : 'Primary navigation'}
            className="hidden h-full items-stretch gap-0.5 lg:flex"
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
                    'inline-flex items-center border-b-2 px-3 font-mono text-xs font-medium transition-colors',
                    active
                      ? 'border-emerald-500 bg-emerald-500/10 text-foreground'
                      : 'border-transparent text-muted-foreground hover:bg-muted/30 hover:text-foreground',
                  )}
                >
                  {isZh ? item.labelZh : item.labelEn}
                </IntentPrefetchLink>
              );
            })}
          </nav>

          <div className="flex items-center gap-1">
            <RedesignUtilities compact />
            <RedesignMobileMenu />
          </div>
        </div>
      </header>

      <div className="flex grow flex-col pt-4">{children}</div>

      <footer data-testid="footer" className="mt-12 border-t border-border/60 bg-card/80">
        <div className="container mx-auto px-4 py-8 lg:px-6">
          <RedesignFooterContent locale={locale} compact />
        </div>
      </footer>
    </div>
  );
}
