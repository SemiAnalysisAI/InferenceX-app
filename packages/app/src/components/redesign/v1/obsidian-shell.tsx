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

export function ObsidianShell({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? '/';
  const isZh = isZhPathname(pathname);
  const locale = isZh ? 'zh' : 'en';
  const embed = isEmbedPathname(pathname);

  if (embed) return <>{children}</>;

  return (
    <div className="flex min-h-screen flex-col">
      <header
        data-testid="header"
        className="sticky top-0 z-50 border-b border-white/10 bg-[#0b1014]/95 text-white backdrop-blur-md"
      >
        <div className="container mx-auto flex h-15 items-center justify-between gap-4 px-4 lg:px-8">
          <RedesignBrandMark isZh={isZh} darkSurface />

          <nav
            aria-label={isZh ? '主导航' : 'Primary navigation'}
            className="hidden items-center gap-1 rounded-full border border-white/10 bg-white/5 p-1 lg:flex"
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
                    'rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors',
                    active
                      ? 'bg-sky-500 text-slate-950 font-semibold'
                      : 'text-white/75 hover:bg-white/10 hover:text-white',
                  )}
                >
                  {isZh ? item.labelZh : item.labelEn}
                </IntentPrefetchLink>
              );
            })}
          </nav>

          <div className="flex items-center gap-1.5">
            <RedesignUtilities darkSurface />
            <RedesignMobileMenu darkSurface />
          </div>
        </div>
      </header>

      <div className="flex grow flex-col pt-5">{children}</div>

      <footer
        data-testid="footer"
        className="mt-16 border-t border-white/10 bg-[#0b1014] text-white"
      >
        <div className="container mx-auto px-4 py-12 lg:px-8">
          <RedesignFooterContent locale={locale} darkSurface />
        </div>
      </footer>
    </div>
  );
}
