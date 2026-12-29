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
import { formatFactNumber, REDESIGN_FACTS } from '../shared/redesign-data';

export function EditorialShell({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? '/';
  const isZh = isZhPathname(pathname);
  const locale = isZh ? 'zh' : 'en';
  const embed = isEmbedPathname(pathname);

  if (embed) return <>{children}</>;

  return (
    <div className="flex min-h-screen flex-col">
      <header data-testid="header" className="sticky top-0 z-50 bg-background/95 backdrop-blur-sm">
        {/* Top edition strip */}
        <div className="border-b border-border/35 bg-card/60">
          <div className="container mx-auto flex h-8 items-center justify-between px-4 text-2xs text-muted-foreground lg:px-8">
            <span className="truncate font-mono tracking-wider uppercase">
              {isZh
                ? `SemiAnalysis · ${formatFactNumber(REDESIGN_FACTS.chips, locale)} 款加速器 · ${formatFactNumber(REDESIGN_FACTS.models, locale)} 个模型`
                : `SemiAnalysis · ${formatFactNumber(REDESIGN_FACTS.chips, locale)} Accelerators · ${formatFactNumber(REDESIGN_FACTS.models, locale)} Models`}
            </span>
            <span className="hidden font-mono sm:inline">
              {isZh ? '开放、可复现的算力基准测试刊物' : 'Open Reproducible Compute Benchmarks'}
            </span>
          </div>
        </div>

        {/* Masthead bar */}
        <div className="border-b-2 border-foreground/80">
          <div className="container mx-auto flex h-14 items-center justify-between gap-4 px-4 lg:px-8">
            <RedesignBrandMark isZh={isZh} serif />

            <nav
              aria-label={isZh ? '主导航' : 'Primary navigation'}
              className="hidden items-center divide-x divide-border/40 lg:flex"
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
                      'px-4 py-1 text-sm transition-colors',
                      active
                        ? 'font-semibold text-brand underline decoration-2 underline-offset-8'
                        : 'text-muted-foreground hover:text-foreground',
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
          </div>
        </div>
      </header>

      <div className="flex grow flex-col pt-6">{children}</div>

      <footer data-testid="footer" className="mt-16 border-t-2 border-foreground/80 bg-card/60">
        <div className="container mx-auto px-4 py-12 lg:px-8">
          <RedesignFooterContent locale={locale} />
        </div>
      </footer>
    </div>
  );
}
