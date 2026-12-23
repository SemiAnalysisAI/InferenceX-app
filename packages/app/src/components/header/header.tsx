'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { Design } from '@/components/redesign/registry';
import { DesignPicker } from '@/components/redesign/picker';
import { track } from '@/lib/analytics/analytics';
import { analyticsPlacement, placementFor } from '@/lib/analytics/placement';

import { IntentPrefetchLink } from '@/components/ui/intent-prefetch-link';
import { ModeToggle } from '@/components/ui/mode-toggle';
import { HEADER_ACTION_STYLE } from '@/components/ui/control-styles';
import { MinecraftTogglesLazy } from '@/components/minecraft/minecraft-toggles-lazy';
import { navigateInApp } from '@/lib/routing/client-navigation';
import {
  AGENTX_ROUTE,
  DASHBOARD_ROUTES,
  DEFAULT_INFERENCE_MODEL_SLUG,
  getDashboardRoute,
} from '@/lib/routing/dashboard-routes';
import { useClientPathname } from '@/hooks/useClientPathname';
import { isEmbedPathname } from '@/lib/embed/embed-route';
import { hasZhSibling, isZhPathname, ZH_PREFIX, zhPath } from '@/lib/i18n/i18n';
import { NAV_LABELS_ZH, type HeaderNavHref } from '@/lib/routing/tab-meta-zh';
import { cn } from '@/lib/shared/utils';

import { GitHubStars } from './GithubStars';
import { InferenceXWordmark } from './inferencex-wordmark';
import { SiteSearchButton } from './site-search-button';
import { useLanguageHref } from './use-language-href';

const DASHBOARD_TABS = DASHBOARD_ROUTES.map((route) => route.path);

interface NavLink {
  href: HeaderNavHref;
  /** Where the link goes when it differs from the section root it highlights. */
  path?: string;
  label: string;
  testId: string;
  event: string;
}

const NAV_LINKS: readonly NavLink[] = [
  { href: '/', label: 'Home', testId: 'nav-link-home', event: 'header_home_clicked' },
  {
    href: getDashboardRoute('inference').path,
    // The bare Inference path 307-redirects here; linking straight to it saves that round trip.
    path: `${getDashboardRoute('inference').path}/${DEFAULT_INFERENCE_MODEL_SLUG}`,
    label: 'Dashboard',
    testId: 'nav-link-dashboard',
    event: 'header_dashboard_clicked',
  },
  {
    href: '/ubx',
    path: '/ubx/mem-bw',
    label: 'UBenchX',
    testId: 'nav-link-ubenchx',
    event: 'header_ubenchx_clicked',
  },
  {
    href: AGENTX_ROUTE.path,
    label: 'AgentX',
    testId: 'nav-link-agentx',
    event: 'header_agentx_clicked',
  },
  { href: '/about', label: 'About', testId: 'nav-link-about', event: 'header_about_clicked' },
] as const;

function isActive(pathname: string, href: string): boolean {
  const enPathname = isZhPathname(pathname)
    ? pathname === ZH_PREFIX
      ? '/'
      : pathname.slice(ZH_PREFIX.length)
    : pathname;
  if (href === '/') return enPathname === '/';
  if (href === getDashboardRoute('inference').path) {
    return DASHBOARD_TABS.some((tab) => enPathname.startsWith(tab));
  }
  return enPathname === href || enPathname.startsWith(`${href}/`);
}

function isCurrentPage(pathname: string, displayHref: string): boolean {
  return pathname === displayHref;
}

function LanguageToggle({
  pathname: routerPathname,
  router,
}: {
  pathname: string;
  router: ReturnType<typeof useRouter>;
}) {
  const pathname = useClientPathname(routerPathname);
  const isZh = isZhPathname(pathname);
  const href = useLanguageHref(pathname);
  const isOverview = isActive(pathname, '/overview');
  return (
    <Link
      href={href}
      prefetch={false}
      data-testid="language-toggle"
      hrefLang={isZh ? 'en' : 'zh-CN'}
      className={cn(HEADER_ACTION_STYLE, 'min-h-11 px-2 text-sm font-medium whitespace-nowrap')}
      onClick={(event) => {
        track('header_language_toggled', {
          to: isZh ? 'en' : 'zh',
          placement: placementFor(event.currentTarget),
        });
        if (!isOverview) navigateInApp(event, router, href);
      }}
    >
      {isZh ? 'EN' : '中文'}
    </Link>
  );
}

export const Header = ({ design }: { design?: Design } = {}) => {
  const pathname = usePathname() ?? '/';
  const router = useRouter();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  const isZh = isZhPathname(pathname);
  const menuLabel = isZh ? '导航菜单' : 'Navigation menu';
  const navLinks = NAV_LINKS.map((link) => {
    const path = link.path ?? link.href;
    const active = isActive(pathname, link.href);
    return {
      ...link,
      href: String(link.href),
      label: isZh ? (NAV_LABELS_ZH[link.href] ?? link.label) : link.label,
      displayHref: isZh && hasZhSibling(link.href) ? zhPath(path) : path,
      active,
      colors: active
        ? 'text-foreground bg-muted/60'
        : 'text-muted-foreground hover:text-foreground hover:bg-muted/40',
    };
  });
  if (design) {
    navLinks.splice(-1, 0, {
      href: '/news',
      displayHref: isZh ? '/zh/news' : '/news',
      label: isZh ? '最新动态' : 'News',
      testId: 'nav-link-news',
      event: 'header_news_clicked',
      active: isActive(pathname, '/news'),
      colors: 'text-muted-foreground hover:text-foreground',
    });
  }

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname]);

  const dismissMenuAndFocusToggle = useCallback(() => {
    setMobileMenuOpen(false);
    toggleRef.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const handleClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMobileMenuOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (e.target instanceof Node && menuRef.current?.contains(e.target)) {
        dismissMenuAndFocusToggle();
      } else {
        setMobileMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClick);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleClick);
      document.removeEventListener('keydown', handleKey);
    };
  }, [mobileMenuOpen, dismissMenuAndFocusToggle]);

  const toggleMenu = useCallback(() => {
    setMobileMenuOpen((prev) => !prev);
    track('header_mobile_menu_toggled', { placement: 'header' });
  }, []);

  if (isEmbedPathname(pathname)) return null;

  return (
    <header
      data-testid="header"
      {...analyticsPlacement('header')}
      className="vt-site-header sticky top-0 z-50 border-b border-border/30 mb-4 bg-background/95 backdrop-blur-md"
    >
      <div className="container mx-auto px-4 lg:px-8">
        <div className="flex h-14 items-center gap-2 sm:gap-6">
          <Link
            href={isZh ? '/zh' : '/'}
            prefetch={false}
            data-testid="header-brand"
            className="flex items-center min-h-11 gap-2 shrink-0"
          >
            {design ? (
              <span className="ix-wordmark">
                Inference<span>X</span>
              </span>
            ) : (
              <InferenceXWordmark christmas />
            )}
            <span className="hidden sm:flex items-center gap-1.5 text-xs text-muted-foreground">
              {isZh ? '来自' : 'by'}
              <Image
                src="/brand/logo-color.webp"
                alt={isZh ? 'SemiAnalysis 标志' : 'SemiAnalysis logo'}
                width={90}
                height={27}
                className="inline h-auto lg:w-28"
              />
            </span>
          </Link>

          <nav
            className="hidden min-w-0 items-center gap-1 overflow-hidden min-[1120px]:flex"
            {...analyticsPlacement('header_desktop')}
          >
            {navLinks.map(({ href, displayHref, label, testId, event, active, colors }) => (
              <IntentPrefetchLink
                key={href}
                data-testid={testId}
                href={displayHref}
                prefetch={active ? false : undefined}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-medium transition-colors',
                  colors,
                )}
                onClick={(e) => {
                  track(event, { placement: placementFor(e.currentTarget) });
                  if (isCurrentPage(pathname, displayHref)) {
                    e.preventDefault();
                    return;
                  }
                  if (href === getDashboardRoute('inference').path) {
                    navigateInApp(e, router, displayHref);
                  }
                }}
              >
                <span>{label}</span>
              </IntentPrefetchLink>
            ))}
          </nav>

          <div className="ml-auto flex shrink-0 items-center gap-0.5 sm:gap-2">
            {design && <DesignPicker design={design} />}
            <span className="hidden sm:flex">
              <GitHubStars owner="SemiAnalysisAI" repo="InferenceX" />
            </span>
            <SiteSearchButton />
            <LanguageToggle pathname={pathname} router={router} />
            <span data-theme-toggles className="hidden items-center gap-2 sm:flex">
              <MinecraftTogglesLazy />
            </span>
            <ModeToggle />

            <div ref={menuRef} className="relative min-[1120px]:hidden">
              <button
                ref={toggleRef}
                type="button"
                data-testid="mobile-menu-toggle"
                onClick={toggleMenu}
                className={cn(HEADER_ACTION_STYLE, 'size-11')}
                aria-expanded={mobileMenuOpen}
                aria-controls={mobileMenuOpen ? menuId : undefined}
                aria-label={menuLabel}
              >
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 20 20"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden
                  className="overflow-visible"
                >
                  <g
                    className={cn(
                      'transition-transform duration-150 ease-out motion-reduce:transition-none',
                      mobileMenuOpen ? 'translate-y-[6px]' : 'delay-150',
                    )}
                  >
                    <line
                      x1="1"
                      y1="4"
                      x2="19"
                      y2="4"
                      className={cn(
                        'origin-center transition-transform duration-150 ease-out [transform-box:fill-box] motion-reduce:transition-none',
                        mobileMenuOpen && 'rotate-45 delay-150',
                      )}
                    />
                  </g>
                  <line
                    x1="1"
                    y1="10"
                    x2="19"
                    y2="10"
                    className={cn(
                      'transition-opacity duration-150 motion-reduce:transition-none',
                      mobileMenuOpen ? 'opacity-0' : 'delay-150',
                    )}
                  />
                  <g
                    className={cn(
                      'transition-transform duration-150 ease-out motion-reduce:transition-none',
                      mobileMenuOpen ? '-translate-y-[6px]' : 'delay-150',
                    )}
                  >
                    <line
                      x1="1"
                      y1="16"
                      x2="19"
                      y2="16"
                      className={cn(
                        'origin-center transition-transform duration-150 ease-out [transform-box:fill-box] motion-reduce:transition-none',
                        mobileMenuOpen && '-rotate-45 delay-150',
                      )}
                    />
                  </g>
                </svg>
              </button>
              {mobileMenuOpen && (
                <button
                  type="button"
                  tabIndex={-1}
                  aria-hidden
                  data-testid="mobile-menu-backdrop"
                  onClick={toggleMenu}
                  className="fixed inset-x-0 top-14 h-[100dvh] z-40 cursor-default bg-black/40 animate-in fade-in-0 duration-150 sm:hidden"
                />
              )}
              {mobileMenuOpen && (
                <nav
                  id={menuId}
                  aria-label={menuLabel}
                  data-testid="mobile-menu"
                  {...analyticsPlacement('header_mobile')}
                  className="motion-pop-in fixed inset-x-3 top-[3.75rem] z-50 flex max-h-[calc(100dvh-4.5rem)] flex-col overflow-y-auto overscroll-contain rounded-xl border border-border/30 bg-popover p-1.5 shadow-lg sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:min-w-40 sm:rounded-md sm:p-1"
                >
                  {navLinks.map(({ href, displayHref, label, event, active, colors }) => (
                    <IntentPrefetchLink
                      key={href}
                      href={displayHref}
                      prefetch={active ? false : undefined}
                      aria-current={active ? 'page' : undefined}
                      className={cn(
                        'flex items-center min-h-12 px-4 rounded-md text-base font-medium transition-colors sm:min-h-11 sm:px-3 sm:rounded-sm sm:text-sm',
                        colors,
                      )}
                      onClick={(e) => {
                        track(event, { placement: placementFor(e.currentTarget) });
                        if (isCurrentPage(pathname, displayHref)) {
                          e.preventDefault();
                          dismissMenuAndFocusToggle();
                          return;
                        }
                        if (href === getDashboardRoute('inference').path) {
                          navigateInApp(e, router, displayHref);
                        }
                      }}
                    >
                      <span>{label}</span>
                    </IntentPrefetchLink>
                  ))}
                  <span
                    data-theme-toggles
                    className="mt-1 flex items-center gap-2 border-t border-border/30 px-3 pt-2 pb-1 empty:hidden sm:hidden"
                  >
                    <MinecraftTogglesLazy />
                  </span>
                </nav>
              )}
            </div>
          </div>
        </div>
      </div>
    </header>
  );
};
