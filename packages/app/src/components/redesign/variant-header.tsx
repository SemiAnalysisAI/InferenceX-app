'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useId, useRef, useState } from 'react';

import { GitHubStars } from '@/components/header/GithubStars';
import { InferenceXWordmark } from '@/components/header/inferencex-wordmark';
import { SiteSearchButton } from '@/components/header/site-search-button';
import { useLanguageHref } from '@/components/header/use-language-href';
import { ModeToggle } from '@/components/ui/mode-toggle';
import { useClientPathname } from '@/hooks/useClientPathname';
import { hasZhSibling, isZhPathname, zhPath } from '@/lib/i18n/i18n';
import { navItems } from '@/lib/redesign/nav-content';
import { getDashboardRoute } from '@/lib/routing/dashboard-routes';
import { cn } from '@/lib/shared/utils';

const DASHBOARD_ROOT = getDashboardRoute('inference').path;

function activeHref(pathname: string, href: string): boolean {
  const enPath = isZhPathname(pathname)
    ? pathname === '/zh'
      ? '/'
      : pathname.slice('/zh'.length)
    : pathname;
  if (href === '/') return enPath === '/';
  if (href === DASHBOARD_ROOT) {
    return enPath.startsWith('/infx') || DASHBOARD_ROOT === enPath;
  }
  return enPath === href || enPath.startsWith(`${href}/`);
}

/** Language switch that keeps the reader on the same page when a translation exists. */
function LocaleSwitch({ className }: { className?: string }) {
  const routerPathname = usePathname();
  const pathname = useClientPathname(routerPathname);
  const isZh = isZhPathname(pathname);
  const href = useLanguageHref(pathname);
  return (
    <Link
      href={href}
      prefetch={false}
      hrefLang={isZh ? 'en' : 'zh-CN'}
      data-testid="language-toggle"
      className={cn('uiv-locale inline-flex items-center justify-center', className)}
    >
      {isZh ? 'EN' : '中文'}
    </Link>
  );
}

function BrandLink({ locale }: { locale: 'en' | 'zh' }) {
  return (
    <Link
      href={locale === 'zh' ? '/zh' : '/'}
      prefetch={false}
      data-testid="header-brand"
      className="uiv-brand flex min-h-11 items-center gap-2"
    >
      <InferenceXWordmark />
      <span className="uiv-brand-by flex items-baseline gap-1 text-xs">
        {locale === 'zh' ? '来自' : 'by'}
        <img
          src="/brand/logo-color.webp"
          alt={locale === 'zh' ? 'SemiAnalysis 标志' : 'SemiAnalysis logo'}
          className="uiv-brand-logo"
          width={90}
          height={27}
        />
      </span>
    </Link>
  );
}

function DesktopNav({
  locale,
  pathname,
  className,
  linkClassName,
  showLong,
}: {
  locale: 'en' | 'zh';
  pathname: string;
  className?: string;
  linkClassName?: string;
  showLong?: boolean;
}) {
  const router = useRouter();
  return (
    <nav className={cn('uiv-nav', className)}>
      {navItems(locale).map((item, index) => {
        const href = locale === 'zh' && hasZhSibling(item.href) ? zhPath(item.href) : item.href;
        const current = activeHref(pathname, item.href);
        return (
          <Link
            key={item.href}
            href={href}
            prefetch={false}
            aria-current={current ? 'page' : undefined}
            data-testid={`uiv-nav-${index}`}
            className={cn('uiv-nav-link', linkClassName, current && 'is-active')}
            onClick={(event) => {
              if (item.href === DASHBOARD_ROOT) {
                // Same client-side jump the shipped header uses for the dashboard tab.
                const target = locale === 'zh' ? zhPath(href) : href;
                if (current) {
                  event.preventDefault();
                  return;
                }
                router.push(target);
                event.preventDefault();
              }
            }}
          >
            {showLong ? item.labelLong : item.label}
          </Link>
        );
      })}
    </nav>
  );
}

function MobileDrawer({
  locale,
  pathname,
  open,
  onClose,
  menuId,
}: {
  locale: 'en' | 'zh';
  pathname: string;
  open: boolean;
  onClose: () => void;
  menuId: string;
}) {
  if (!open) return null;
  return (
    <>
      <button
        type="button"
        tabIndex={-1}
        aria-hidden
        onClick={onClose}
        className="fixed inset-0 top-14 z-40 bg-black/40"
      />
      <nav
        id={menuId}
        aria-label={locale === 'zh' ? '导航菜单' : 'Navigation menu'}
        data-testid="uiv-mobile-menu"
        className="uiv-mobile-panel fixed inset-x-2 top-[3.5rem] z-50 flex flex-col gap-1 rounded-xl border border-border/60 bg-card p-2 shadow-xl"
      >
        {navItems(locale).map((item, index) => {
          const href = locale === 'zh' && hasZhSibling(item.href) ? zhPath(item.href) : item.href;
          const current = activeHref(pathname, item.href);
          return (
            <Link
              key={item.href}
              href={href}
              prefetch={false}
              onClick={onClose}
              aria-current={current ? 'page' : undefined}
              className={cn('uiv-mobile-link', current && 'is-active')}
            >
              <span className="uiv-mobile-index">{String(index + 1).padStart(2, '0')}</span>
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>
    </>
  );
}

function MenuButton({
  open,
  onClick,
  menuId,
  label,
}: {
  open: boolean;
  onClick: () => void;
  menuId: string;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-expanded={open}
      aria-controls={open ? menuId : undefined}
      aria-label={label}
      data-testid="mobile-menu-toggle"
      className="uiv-menu-button inline-flex size-11 items-center justify-center rounded-md"
    >
      <span aria-hidden className="text-lg leading-none">
        {open ? '×' : '≡'}
      </span>
    </button>
  );
}

export function VariantHeader({ variant }: { variant: number }) {
  const pathname = usePathname() ?? '/';
  const locale = isZhPathname(pathname) ? 'zh' : 'en';
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const headerRef = useRef<HTMLElement>(null);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  const toggle = useCallback(() => setOpen((value) => !value), []);
  const menuLabel = locale === 'zh' ? '导航菜单' : 'Navigation menu';

  const actions = (
    <div className="uiv-actions flex items-center gap-1">
      <span className="uiv-github hidden sm:flex">
        <GitHubStars owner="SemiAnalysisAI" repo="InferenceX" />
      </span>
      <SiteSearchButton />
      <LocaleSwitch />
      <ModeToggle />
    </div>
  );

  const menu = (
    <div className="uiv-menu-toggle min-[1120px]:hidden">
      <MenuButton open={open} onClick={toggle} menuId={menuId} label={menuLabel} />
    </div>
  );

  return (
    <header
      ref={headerRef}
      data-testid="header"
      data-uiv-header={variant}
      className={cn('uiv-header', `uiv-header-${variant}`)}
    >
      {variant === 1 && (
        <div className="container mx-auto px-4 lg:px-8">
          <div className="uiv-row uiv-row-top">
            <BrandLink locale={locale} />
            <div className="uiv-dateline">
              {locale === 'zh'
                ? '加速器系统基准测试 · 每周更新'
                : 'Accelerator System Benchmarking · Updated Weekly'}
            </div>
            <div className="flex items-center gap-1">
              {actions}
              {menu}
            </div>
          </div>
          <div className="uiv-row uiv-row-nav">
            <DesktopNav locale={locale} pathname={pathname} className="uiv-nav-center" />
          </div>
        </div>
      )}

      {variant === 2 && (
        <div className="container mx-auto px-4 lg:px-8">
          <div className="uiv-row">
            <span className="uiv-prompt" aria-hidden>
              INFX://
            </span>
            <BrandLink locale={locale} />
            <DesktopNav locale={locale} pathname={pathname} className="uiv-nav-bracket" />
            <span className="uiv-live">{locale === 'zh' ? '运行中' : 'LIVE'}</span>
            <div className="flex items-center gap-1">
              {actions}
              {menu}
            </div>
          </div>
        </div>
      )}

      {variant === 3 && (
        <div className="container mx-auto px-4 lg:px-8">
          <div className="uiv-row">
            <BrandLink locale={locale} />
            <DesktopNav locale={locale} pathname={pathname} className="uiv-nav-marketing" />
            <div className="uiv-cta-group">
              <Link
                href={locale === 'zh' ? zhPath(DASHBOARD_ROOT) : DASHBOARD_ROOT}
                prefetch={false}
                className="uiv-nav-cta"
              >
                {locale === 'zh' ? '打开仪表板' : 'Open the dashboard'}
              </Link>
            </div>
            <div className="flex items-center gap-1">
              {actions}
              {menu}
            </div>
          </div>
        </div>
      )}

      {variant === 4 && (
        <div className="container mx-auto px-4 lg:px-8">
          <div className="uiv-row">
            <BrandLink locale={locale} />
            <DesktopNav locale={locale} pathname={pathname} className="uiv-nav-slashes" />
            <div className="flex items-center gap-1">
              {actions}
              {menu}
            </div>
          </div>
        </div>
      )}

      {variant === 5 && (
        <div className="container mx-auto px-4 lg:px-8">
          <div className="uiv-row uiv-row-pill">
            <BrandLink locale={locale} />
            <DesktopNav locale={locale} pathname={pathname} className="uiv-nav-pill" />
            <div className="flex items-center gap-1">
              {actions}
              {menu}
            </div>
          </div>
        </div>
      )}

      {variant === 6 && (
        <div className="container mx-auto px-4 lg:px-8">
          <div className="uiv-row">
            <BrandLink locale={locale} />
            <DesktopNav locale={locale} pathname={pathname} className="uiv-nav-glass" />
            <div className="flex items-center gap-1">
              {actions}
              {menu}
            </div>
          </div>
        </div>
      )}

      {variant === 7 && (
        <>
          <div className="uiv-rail-top min-[1120px]:hidden">
            <BrandLink locale={locale} />
            <div className="flex items-center gap-1">
              {actions}
              {menu}
            </div>
          </div>
          <div className="uiv-rail hidden min-[1120px]:flex">
            <div className="uiv-rail-brand">
              <BrandLink locale={locale} />
            </div>
            <DesktopNav locale={locale} pathname={pathname} className="uiv-nav-rail" showLong />
            <div className="uiv-rail-foot">
              <SiteSearchButton />
              <LocaleSwitch />
              <ModeToggle />
            </div>
          </div>
        </>
      )}

      {variant === 8 && (
        <div className="container mx-auto px-4 lg:px-8">
          <div className="uiv-row">
            <BrandLink locale={locale} />
            <DesktopNav locale={locale} pathname={pathname} className="uiv-nav-poster" />
            <div className="flex items-center gap-1">
              {actions}
              {menu}
            </div>
          </div>
        </div>
      )}

      <MobileDrawer
        locale={locale}
        pathname={pathname}
        open={open}
        onClose={() => setOpen(false)}
        menuId={menuId}
      />
    </header>
  );
}
