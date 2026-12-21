'use client';

import {
  Activity,
  BarChart3,
  BookOpen,
  Cpu,
  Flame,
  Home,
  Info,
  Layers,
  Newspaper,
  Zap,
} from 'lucide-react';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

import { IntentPrefetchLink } from '@/components/ui/intent-prefetch-link';
import { isEmbedPathname } from '@/lib/embed/embed-route';
import { isZhPathname, localePath } from '@/lib/i18n/i18n';
import {
  AGENTX_ROUTE,
  DEFAULT_INFERENCE_MODEL_SLUG,
  getDashboardRoute,
} from '@/lib/routing/dashboard-routes';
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
import { REDESIGN_FACTS, REDESIGN_HARDWARE_RESULTS } from '../shared/redesign-data';

const NAV_ICONS: Record<string, typeof Home> = {
  '/': Home,
  '/infx/inference': BarChart3,
  '/ubx': Cpu,
  [AGENTX_ROUTE.path]: Layers,
  '/news': Newspaper,
  '/about': Info,
};

export function WorkspaceShell({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? '/';
  const isZh = isZhPathname(pathname);
  const locale = isZh ? 'zh' : 'en';
  const embed = isEmbedPathname(pathname);

  if (embed) return <>{children}</>;

  const activeNav = REDESIGN_NAV_ITEMS.find((item) => isRedesignNavActive(pathname, item.href));

  return (
    <div className="flex min-h-screen bg-background">
      {/* Persistent Desktop Left Sidebar */}
      <aside
        aria-label={isZh ? '侧边导航栏' : 'Workspace navigation'}
        className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col justify-between border-r border-white/10 bg-[#0f172a] text-slate-200 lg:flex"
      >
        <div className="flex flex-col gap-5 overflow-y-auto px-4 py-5">
          <div className="px-2">
            <RedesignBrandMark isZh={isZh} darkSurface showBy={false} />
            <p className="mt-1 text-2xs text-slate-400">
              {isZh ? 'SemiAnalysis 基准测试工作台' : 'SemiAnalysis Benchmark Studio'}
            </p>
          </div>

          <div className="flex flex-col gap-1">
            <div className="px-2 pb-1 font-mono text-3xs font-semibold tracking-widest uppercase text-slate-400">
              {isZh ? '核心导航' : 'Workspace'}
            </div>
            {REDESIGN_NAV_ITEMS.map((item) => {
              const active = isRedesignNavActive(pathname, item.href);
              const Icon = NAV_ICONS[item.href] ?? Activity;
              return (
                <IntentPrefetchLink
                  key={item.href}
                  data-testid={item.testId}
                  href={resolveNavHref(item, isZh)}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors',
                    active
                      ? 'bg-sky-500/20 text-sky-300'
                      : 'text-slate-300 hover:bg-white/5 hover:text-white',
                  )}
                >
                  <Icon className="size-4 shrink-0" aria-hidden />
                  <span>{isZh ? item.labelZh : item.labelEn}</span>
                </IntentPrefetchLink>
              );
            })}
          </div>

          <div className="flex flex-col gap-1 border-t border-white/10 pt-4">
            <div className="px-2 pb-1 font-mono text-3xs font-semibold tracking-widest uppercase text-slate-400">
              {isZh ? '快速工具' : 'Tools'}
            </div>
            <IntentPrefetchLink
              href={localePath(getDashboardRoute('profit-estimator').path, locale)}
              className="flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-xs text-slate-300 transition-colors hover:bg-white/5 hover:text-white"
            >
              <Zap className="size-3.5 shrink-0 text-amber-400" aria-hidden />
              <span>{isZh ? 'Token 收入计算器' : 'Token Revenue Calculator'}</span>
            </IntentPrefetchLink>
            <IntentPrefetchLink
              href={localePath(getDashboardRoute('powerx').path, locale)}
              className="flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-xs text-slate-300 transition-colors hover:bg-white/5 hover:text-white"
            >
              <Flame className="size-3.5 shrink-0 text-orange-400" aria-hidden />
              <span>PowerX</span>
            </IntentPrefetchLink>
            <IntentPrefetchLink
              href={localePath(`${AGENTX_ROUTE.path}/methodology`, locale)}
              className="flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-xs text-slate-300 transition-colors hover:bg-white/5 hover:text-white"
            >
              <BookOpen className="size-3.5 shrink-0 text-sky-400" aria-hidden />
              <span>{isZh ? 'AgentX 方法论' : 'AgentX Methodology'}</span>
            </IntentPrefetchLink>
          </div>

          <div className="flex flex-col gap-1 border-t border-white/10 pt-4">
            <div className="px-2 pb-1 font-mono text-3xs font-semibold tracking-widest uppercase text-slate-400">
              {isZh ? '最新硬件' : 'Latest Systems'}
            </div>
            {REDESIGN_HARDWARE_RESULTS.slice(0, 4).map((item) => (
              <IntentPrefetchLink
                key={item.id}
                href={localePath(item.href, locale)}
                className="truncate rounded-md px-2.5 py-1.5 text-xs text-slate-400 transition-colors hover:bg-white/5 hover:text-white"
              >
                {isZh ? item.titleZh : item.title}
              </IntentPrefetchLink>
            ))}
          </div>
        </div>

        <div className="border-t border-white/10 px-5 pt-3.5 pb-16">
          <div className="flex items-center justify-between font-mono text-2xs text-slate-400">
            <span>{REDESIGN_FACTS.chips} SKUs</span>
            <span>{REDESIGN_FACTS.models} Models</span>
            <IntentPrefetchLink
              href={localePath(
                `${getDashboardRoute('inference').path}/${DEFAULT_INFERENCE_MODEL_SLUG}`,
                locale,
              )}
              className="text-sky-400 hover:underline"
            >
              Live
            </IntentPrefetchLink>
          </div>
        </div>
      </aside>

      {/* Main Content Pane */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header
          data-testid="header"
          className="sticky top-0 z-40 border-b border-border/35 bg-card/90 backdrop-blur-md"
        >
          <div className="flex h-13 items-center justify-between gap-3 px-4 lg:px-6">
            <div className="flex items-center gap-3">
              <span className="lg:hidden">
                <RedesignBrandMark isZh={isZh} showBy={false} />
              </span>
              <span className="hidden items-center gap-2 text-sm font-semibold text-foreground lg:flex">
                <span className="text-muted-foreground">InferenceX</span>
                <span className="text-border">/</span>
                <span>
                  {activeNav
                    ? isZh
                      ? activeNav.labelZh
                      : activeNav.labelEn
                    : isZh
                      ? '工作台'
                      : 'Studio'}
                </span>
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <RedesignUtilities />
              <RedesignMobileMenu />
            </div>
          </div>
        </header>

        <div className="flex grow flex-col pt-5">{children}</div>

        <footer data-testid="footer" className="mt-14 border-t border-border/35 bg-card/70">
          <div className="container mx-auto px-4 py-10 lg:px-6">
            <RedesignFooterContent locale={locale} compact />
          </div>
        </footer>
      </div>
    </div>
  );
}
