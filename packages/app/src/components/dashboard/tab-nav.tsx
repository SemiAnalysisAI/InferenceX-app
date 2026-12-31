'use client';

import { ChevronDown } from 'lucide-react';
import dynamic from 'next/dynamic';
import { usePathname, useRouter } from 'next/navigation';
import {
  type MouseEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  useTransition,
} from 'react';

import { track } from '@/lib/analytics/analytics';
import type { Model } from '@/lib/catalog/data-mappings';
import {
  DASHBOARD_ROUTES,
  dashboardNavTabForPathname,
  getDashboardRoute,
  type DashboardRoute,
  type DashboardRouteKey,
} from '@/lib/routing/dashboard-routes';
import { localePath } from '@/lib/i18n/i18n';
import { modelRouteAvailableForTab } from '@/lib/routing/model-routes';
import { TAB_LABELS_ZH } from '@/lib/routing/tab-meta-zh';
import { useFeatureGate } from '@/lib/runtime/use-feature-gate';
import { IntentPrefetchLink } from '@/components/ui/intent-prefetch-link';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useClientRouteSearch } from '@/hooks/useClientSearch';
import { profitRoutePathname } from '@/lib/routing/profit-estimator-routes';
import { isInferenceDashboardPath } from '@/lib/routing/inference-model-slug';
import { isUnofficialRunParam } from '@/lib/routing/unofficial-run-param';
import {
  getInferenceNavigationModel,
  subscribeInferenceNavigationModel,
} from '@/lib/routing/inference-navigation-state';
import { dropPreparedNavigation } from '@/lib/routing/url-state';
import { cn } from '@/lib/shared/utils';

// Keep the quotes catalog out of the other dashboard tabs' initial JavaScript.
const SupportersBar = dynamic(() =>
  import('@/components/quotes/supporters-bar').then((module) => module.SupportersBar),
);

const TAB_LABELS_EN: Record<DashboardRouteKey, string> = {
  inference: 'Inference Performance',
  powerx: 'PowerX',
  evaluation: 'Accuracy Evals',
  historical: 'Historical Trends',
  calculator: 'TCO Calculator',
  fleet: 'Fleet Lifecycle',
  'first-token': 'First-Token Limits',
  'cache-reuse': 'Prefix Cache Reuse',
  'profit-estimator': 'Profit Estimator',
  'profit-estimator-per-gigawatt': 'Profit Estimator per GW',
  'gpu-specs': 'Chip Specs',
  submissions: 'Submissions',
  operatorx: 'OperatorX',
  collectivex: 'CollectiveX',
  'agentic-workload-explorer': 'Agentic Workloads',
  'current-inferencex-image': 'Images',
  video: 'VideoGenX',
  feedback: 'Feedback',
};

const PRIMARY_TABS = DASHBOARD_ROUTES.filter((route) => route.navGroup === 'primary');
const GATED_TABS = DASHBOARD_ROUTES.filter((route) => route.navGroup === 'feature-gated');

const tabLinkClass = cn(
  'relative inline-flex items-center justify-center py-3',
  'text-sm font-medium whitespace-nowrap',
  'text-muted-foreground',
  'border-b-2 border-transparent',
  'transition-colors duration-200',
  'focus-visible:outline-none focus-visible:text-foreground',
);

const currentTabClass = (active: boolean) =>
  active ? 'border-brand text-foreground' : 'hover:text-foreground';

const SELECTION_TABS: ReadonlySet<DashboardRouteKey> = new Set([
  'inference',
  'profit-estimator',
  'profit-estimator-per-gigawatt',
]);

function isPlainClick(event: MouseEvent<HTMLAnchorElement>): boolean {
  return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
}

function handleMobileSelect(tab: DashboardRouteKey) {
  window.dispatchEvent(new CustomEvent('inferencex:tab-change'));
  track('tab_changed', { tab, surface: 'mobile_strip' });
}

function handleDesktopClick(tab: DashboardRouteKey) {
  window.dispatchEvent(new CustomEvent('inferencex:tab-change'));
  track('tab_changed', { tab });
}

function useTabIndicator(current: DashboardRouteKey, gateUnlocked: boolean) {
  const navRef = useRef<HTMLElement>(null);
  const hasAnimatedRef = useRef(false);
  const [indicator, setIndicator] = useState<{ left: number; width: number } | null>(null);

  const measure = useCallback(() => {
    const nav = navRef.current;
    if (!nav) return;
    const active = nav.querySelector<HTMLElement>('[data-tab-active="true"]');
    if (!active) {
      setIndicator(null);
      return;
    }
    setIndicator({ left: active.offsetLeft, width: active.offsetWidth });
  }, []);

  useLayoutEffect(measure, [measure, current]);

  useLayoutEffect(() => {
    hasAnimatedRef.current = false;
    measure();
  }, [measure, gateUnlocked]);

  useLayoutEffect(() => {
    if (indicator) {
      const id = requestAnimationFrame(() => {
        hasAnimatedRef.current = true;
      });
      return () => cancelAnimationFrame(id);
    }
    hasAnimatedRef.current = false;
  }, [indicator]);

  useEffect(() => {
    const nav = navRef.current;
    if (!nav || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      hasAnimatedRef.current = false;
      measure();
    });
    observer.observe(nav);
    return () => observer.disconnect();
  }, [measure]);

  return { navRef, indicator, animate: hasAnimatedRef.current };
}

export function TabNav({ footer }: { footer?: ReactNode }) {
  const pathname = usePathname();
  const featureGateUnlocked = useFeatureGate();
  const locale = pathname === '/zh' || pathname.startsWith('/zh/') ? 'zh' : 'en';
  const current = dashboardNavTabForPathname(pathname) ?? 'inference';
  const currentRoute = getDashboardRoute(current);
  const surfacedCurrentTab =
    currentRoute.navGroup === 'footer-only' ||
    (!featureGateUnlocked && currentRoute.navGroup === 'feature-gated')
      ? currentRoute
      : null;
  const stripTabs = surfacedCurrentTab ? [...PRIMARY_TABS, surfacedCurrentTab] : PRIMARY_TABS;
  const tabLabel = (route: DashboardRoute) =>
    locale === 'zh' ? TAB_LABELS_ZH[route.key] : TAB_LABELS_EN[route.key];

  const { navRef, indicator, animate } = useTabIndicator(current, featureGateUnlocked);
  const router = useRouter();
  const [crossTabPending, startCrossTab] = useTransition();
  const [crossTabDestination, setCrossTabDestination] = useState<DashboardRouteKey | null>(null);
  const pendingTab = crossTabPending ? crossTabDestination : null;
  const lastTabClick = useRef(0);
  useEffect(() => {
    if (!crossTabPending) dropPreparedNavigation();
  }, [crossTabPending]);
  /** Returns false for a click that does nothing. */
  const followCrossTab = (
    event: MouseEvent<HTMLAnchorElement>,
    destination: DashboardRouteKey,
    path: string,
  ): boolean => {
    if (event.defaultPrevented || !isPlainClick(event)) return true;
    // Another handoff to the tab still loading would rebuild it from what the first one consumed.
    if (pendingTab === destination) {
      event.preventDefault();
      return false;
    }
    const click = ++lastTabClick.current;
    setCrossTabDestination(null);
    if (
      current === destination ||
      !SELECTION_TABS.has(current) ||
      !SELECTION_TABS.has(destination)
    ) {
      return true;
    }
    event.preventDefault();
    // Loaded on click so the selection handoff stays out of every dashboard route's first load.
    // The source page has already loaded its dependencies, so this resolves at once.
    void import('@/lib/routing/cross-tab-href').then(({ prepareCrossTabNavigation }) => {
      if (click !== lastTabClick.current) return;
      setCrossTabDestination(destination);
      startCrossTab(() => router.push(prepareCrossTabNavigation(current, destination, path)));
    });
    return true;
  };
  const search = useClientRouteSearch();
  const retainedModel = useSyncExternalStore(
    subscribeInferenceNavigationModel,
    getInferenceNavigationModel,
    () => undefined,
  );
  const unofficialIds = useMemo(() => {
    for (const [key, value] of new URLSearchParams(search)) {
      if (isUnofficialRunParam(key) && value) return value;
    }
    return '';
  }, [search]);
  const profitParams = new URLSearchParams();
  if (unofficialIds) profitParams.set('unofficialruns', unofficialIds);
  // Hover preloads the href, so it names the model that a click hands to the profit estimator.
  if (
    current === 'inference' &&
    retainedModel &&
    modelRouteAvailableForTab('profit-estimator', retainedModel as Model)
  ) {
    profitParams.set('g_model', retainedModel);
  }
  const tabHref = (path: string) => {
    const profitPath = profitRoutePathname(path, profitParams);
    if (profitPath) return profitPath;
    const href = unofficialIds ? `${path}?unofficialruns=${unofficialIds}` : path;
    if (
      retainedModel &&
      (path === getDashboardRoute('inference').path ||
        path === `/zh${getDashboardRoute('inference').path}`)
    ) {
      return `${href}${unofficialIds ? '&' : '?'}g_model=${encodeURIComponent(retainedModel)}`;
    }
    return href;
  };

  return (
    <div className="mb-1 lg:mb-2" data-slot="dashboard-sections">
      {isInferenceDashboardPath(pathname) && (
        <SupportersBar locale={locale} placement="inference_dashboard" />
      )}
      <div className="vt-dashboard-tabs" data-slot="dashboard-navigation">
        <MobileTabStrip
          ariaLabel={locale === 'zh' ? '选择图表' : 'Select Chart'}
          current={current}
          pendingTab={pendingTab}
          routes={stripTabs}
          showHidden={featureGateUnlocked}
          locale={locale}
          tabLabel={tabLabel}
          tabHref={(path) => tabHref(localePath(path, locale))}
          isCurrentPage={(route) => {
            const enPath = pathname === '/zh' ? '/' : pathname.replace(/^\/zh(?=\/)/u, '');
            return enPath === route.path || enPath === route.canonicalPath;
          }}
          onSelect={(tab, event, href) => {
            if (followCrossTab(event, tab, href)) handleMobileSelect(tab);
          }}
        />

        <div className="hidden overflow-x-auto border-b border-border/30 lg:block">
          <nav
            ref={navRef}
            data-testid="chart-section-tabs"
            className="relative flex min-w-0 items-center gap-8"
          >
            {stripTabs.map((route) => (
              <IntentPrefetchLink
                key={route.key}
                href={tabHref(localePath(route.path, locale))}
                pending={pendingTab === route.key}
                data-testid={`tab-trigger-${route.key}`}
                data-ph-capture-attribute-tab={route.key}
                data-tab-active={current === route.key || undefined}
                onClick={(event) => {
                  if (followCrossTab(event, route.key, localePath(route.path, locale))) {
                    handleDesktopClick(route.key);
                  }
                }}
                className={cn(
                  tabLinkClass,
                  currentTabClass(current === route.key && !indicator),
                  current === route.key && 'text-foreground',
                )}
              >
                {tabLabel(route)}
              </IntentPrefetchLink>
            ))}
            {indicator && (
              <span
                aria-hidden
                className="tab-indicator bg-brand"
                style={{
                  transform: `translateX(${indicator.left}px) scaleX(${indicator.width})`,
                  ...(animate ? null : { transition: 'none' }),
                }}
              />
            )}
            {featureGateUnlocked && (
              <HiddenTabsPopover
                current={current}
                tabHref={(path) => tabHref(localePath(path, locale))}
                onSelect={(tab, event, href) => {
                  if (followCrossTab(event, tab, href)) handleDesktopClick(tab);
                }}
                tabLabel={tabLabel}
                locale={locale}
              />
            )}
          </nav>
        </div>
        {footer}
      </div>
    </div>
  );
}

function HiddenTabsPopover({
  current,
  tabHref,
  onSelect,
  tabLabel,
  locale,
  testId = 'tab-trigger-hidden',
  className,
}: {
  current: DashboardRouteKey;
  tabHref: (path: string) => string;
  onSelect: (tab: DashboardRouteKey, event: MouseEvent<HTMLAnchorElement>, href: string) => void;
  tabLabel: (route: DashboardRoute) => string;
  locale: 'en' | 'zh';
  testId?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const currentRoute = getDashboardRoute(current);
  const active = currentRoute.navGroup === 'feature-gated';

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        data-testid={testId}
        data-ph-capture-attribute-tab="hidden"
        aria-current={active ? 'page' : undefined}
        className={cn(tabLinkClass, currentTabClass(active), 'gap-1 cursor-pointer', className)}
      >
        {active ? tabLabel(currentRoute) : locale === 'zh' ? '隐藏' : 'Hidden'}
        <ChevronDown
          className={cn('size-4 transition-transform', open && 'rotate-180')}
          aria-hidden
        />
      </PopoverTrigger>
      <PopoverContent align="center" className="w-44 p-1" data-testid="tab-hidden-popover">
        <ul className="flex flex-col">
          {GATED_TABS.map((route) => {
            const isActive = current === route.key;
            return (
              <li key={route.key}>
                <IntentPrefetchLink
                  href={tabHref(route.path)}
                  data-testid={`tab-trigger-${route.key}`}
                  data-ph-capture-attribute-tab={route.key}
                  onClick={(event) => {
                    setOpen(false);
                    onSelect(route.key, event, localePath(route.path, locale));
                  }}
                  className={cn(
                    'block rounded-sm px-2 py-1.5 text-sm',
                    'transition-colors',
                    isActive
                      ? 'bg-muted text-foreground font-medium'
                      : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground',
                  )}
                >
                  {tabLabel(route)}
                </IntentPrefetchLink>
              </li>
            );
          })}
        </ul>
      </PopoverContent>
    </Popover>
  );
}

function MobileTabStrip({
  ariaLabel,
  current,
  pendingTab,
  routes,
  showHidden,
  locale,
  tabLabel,
  tabHref,
  isCurrentPage,
  onSelect,
}: {
  ariaLabel: string;
  current: DashboardRouteKey;
  pendingTab: DashboardRouteKey | null;
  routes: readonly DashboardRoute[];
  showHidden: boolean;
  locale: 'en' | 'zh';
  tabLabel: (route: DashboardRoute) => string;
  tabHref: (path: string) => string;
  isCurrentPage: (route: DashboardRoute) => boolean;
  onSelect: (tab: DashboardRouteKey, event: MouseEvent<HTMLAnchorElement>, href: string) => void;
}) {
  const scrollerRef = useRef<HTMLElement>(null);
  const [edges, setEdges] = useState({ start: false, end: false });

  const updateEdges = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const start = el.scrollLeft > 4;
    const end = el.scrollLeft + el.clientWidth < el.scrollWidth - 4;
    setEdges((prev) => (prev.start === start && prev.end === end ? prev : { start, end }));
  }, []);

  useLayoutEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const align = () => {
      const active = el.querySelector<HTMLElement>('[aria-current="page"]');
      if (active) el.scrollLeft = active.offsetLeft - (el.clientWidth - active.offsetWidth) / 2;
      updateEdges();
    };
    align();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(align);
    observer.observe(el);
    return () => observer.disconnect();
  }, [current, showHidden, updateEdges]);

  const renderPill = (route: DashboardRoute) => {
    const active = current === route.key;
    return (
      <IntentPrefetchLink
        key={route.key}
        href={tabHref(route.path)}
        pending={pendingTab === route.key}
        aria-current={active ? 'page' : undefined}
        data-testid={`mobile-tab-${route.key}`}
        data-ph-capture-attribute-tab={route.key}
        onClick={(event) => {
          if (active && isCurrentPage(route)) {
            event.preventDefault();
            return;
          }
          onSelect(route.key, event, localePath(route.path, locale));
        }}
        className={cn(tabLinkClass, currentTabClass(active), 'min-h-11 shrink-0 py-0')}
      >
        {tabLabel(route)}
      </IntentPrefetchLink>
    );
  };

  return (
    <nav
      ref={scrollerRef}
      id="chart-select"
      aria-label={ariaLabel}
      data-testid="mobile-chart-select"
      onScroll={updateEdges}
      className="no-scrollbar relative flex gap-6 overflow-x-auto overscroll-x-contain border-b border-border/30 lg:hidden"
      style={{
        maskImage: `linear-gradient(to right, ${edges.start ? 'transparent' : 'black'}, black 2rem, black calc(100% - 2.5rem), ${edges.end ? 'transparent' : 'black'})`,
      }}
    >
      {routes.map(renderPill)}
      {showHidden && (
        <HiddenTabsPopover
          current={current}
          tabHref={tabHref}
          onSelect={onSelect}
          tabLabel={tabLabel}
          locale={locale}
          testId="mobile-tab-hidden"
          className="min-h-11 shrink-0 py-0"
        />
      )}
    </nav>
  );
}
