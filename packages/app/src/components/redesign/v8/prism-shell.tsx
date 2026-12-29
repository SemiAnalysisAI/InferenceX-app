'use client';

import { ArrowRight } from 'lucide-react';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

import { IntentPrefetchLink } from '@/components/ui/intent-prefetch-link';
import { isEmbedPathname } from '@/lib/embed/embed-route';
import { isZhPathname, localePath } from '@/lib/i18n/i18n';
import { DEFAULT_INFERENCE_MODEL_SLUG, getDashboardRoute } from '@/lib/routing/dashboard-routes';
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

export function PrismShell({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? '/';
  const isZh = isZhPathname(pathname);
  const locale = isZh ? 'zh' : 'en';
  const embed = isEmbedPathname(pathname);

  if (embed) return <>{children}</>;

  const dashboardHref = localePath(
    `${getDashboardRoute('inference').path}/${DEFAULT_INFERENCE_MODEL_SLUG}`,
    locale,
  );

  return (
    <div className="flex min-h-screen flex-col">
      <header
        data-testid="header"
        className="sticky top-0 z-50 border-b border-white/10 bg-[#09090b]/95 text-white backdrop-blur-lg"
      >
        <div className="container mx-auto flex h-16 items-center justify-between gap-4 px-4 lg:px-8">
          <RedesignBrandMark isZh={isZh} darkSurface />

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
                    'rounded-lg px-3 py-1.5 text-sm font-medium transition-colors',
                    active
                      ? 'bg-white/15 text-white'
                      : 'text-zinc-400 hover:bg-white/5 hover:text-white',
                  )}
                >
                  {isZh ? item.labelZh : item.labelEn}
                </IntentPrefetchLink>
              );
            })}
          </nav>

          <div className="flex items-center gap-2">
            <RedesignUtilities darkSurface compact />
            <IntentPrefetchLink
              href={dashboardHref}
              className="hidden h-9 items-center gap-1.5 rounded-lg bg-indigo-500 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-indigo-400 xl:inline-flex"
            >
              <span>{isZh ? '仪表板' : 'Dashboard'}</span>
              <ArrowRight className="size-3.5" aria-hidden />
            </IntentPrefetchLink>
            <RedesignMobileMenu darkSurface />
          </div>
        </div>
      </header>

      <div className="flex grow flex-col">{children}</div>

      <footer
        data-testid="footer"
        className="mt-16 border-t border-white/10 bg-[#09090b] text-white"
      >
        <div className="container mx-auto px-4 py-14 lg:px-8">
          <RedesignFooterContent locale={locale} darkSurface />
        </div>
      </footer>
    </div>
  );
}
