'use client';

import {
  Calculator,
  ChartSpline,
  GitCompareArrows,
  LayoutList,
  Menu,
  Newspaper,
  Trophy,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';

import { localePath, type Locale } from '@/lib/i18n/i18n';
import { useLocale } from '@/lib/i18n/use-locale';
import {
  R2_ALL_NAV,
  R2_MORE_NAV,
  R2_MOBILE_TABS,
  R2_PRIMARY_NAV,
  navItemActive,
  type R2NavItem,
} from '@/lib/redesign/r2/nav-items';

import { useVariant } from './use-variant';

const ICONS: Record<string, typeof Trophy> = {
  leaderboard: Trophy,
  charts: ChartSpline,
  comparisons: GitCompareArrows,
  rankings: LayoutList,
  cost: Calculator,
  news: Newspaper,
};

function useNavLocale(): Locale {
  return useLocale();
}

/** Task-based navigation row, inside the shipped header. */
export function VariantNav() {
  const variant = useVariant();
  const pathname = usePathname();
  const locale = useNavLocale();
  const [moreOpen, setMoreOpen] = useState(false);
  const active = variant === '1' || variant === '2' || variant === '3';

  useEffect(() => {
    if (!moreOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMoreOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [moreOpen]);

  if (!active) return null;

  return (
    <div data-r2="nav" data-more={moreOpen || undefined}>
      <div data-r2="nav-row">
        {R2_PRIMARY_NAV.map((item) => (
          <Link
            key={item.key}
            href={localePath(item.href, locale)}
            prefetch={false}
            data-r2="nav-item"
            data-active={navItemActive(pathname, item.href) || undefined}
            title={locale === 'zh' ? item.hintZh : item.hint}
          >
            {locale === 'zh' ? item.labelZh : item.label}
          </Link>
        ))}
        <button
          type="button"
          data-r2="nav-more"
          aria-expanded={moreOpen}
          onClick={() => setMoreOpen((value) => !value)}
        >
          <Menu aria-hidden className="size-4" />
          {locale === 'zh' ? '更多' : 'More'}
        </button>
      </div>
      {moreOpen ? (
        <div data-r2="nav-panel">
          {R2_MORE_NAV.map((item) => (
            <MoreLink key={item.key} item={item} locale={locale} pathname={pathname} />
          ))}
          <button
            type="button"
            data-r2="nav-panel-close"
            onClick={() => setMoreOpen(false)}
            aria-label={locale === 'zh' ? '关闭' : 'Close'}
          >
            <X aria-hidden className="size-4" />
          </button>
        </div>
      ) : null}
    </div>
  );
}

function MoreLink({
  item,
  locale,
  pathname,
}: {
  item: R2NavItem;
  locale: Locale;
  pathname: string;
}) {
  return (
    <Link
      href={localePath(item.href, locale)}
      prefetch={false}
      data-r2="nav-panel-item"
      data-active={navItemActive(pathname, item.href) || undefined}
    >
      <b>{locale === 'zh' ? item.labelZh : item.label}</b>
      <span>{locale === 'zh' ? item.hintZh : item.hint}</span>
    </Link>
  );
}

/** Four tabs plus More on small screens; never a clipped scroller. */
export function MobileTabBar() {
  const variant = useVariant();
  const pathname = usePathname();
  const locale = useNavLocale();
  const [sheet, setSheet] = useState(false);
  const active = variant === '1' || variant === '2' || variant === '3';

  if (!active) return null;

  return (
    <>
      <nav data-r2="tabbar" aria-label={locale === 'zh' ? '主导航' : 'Main'}>
        {R2_MOBILE_TABS.map((item) => {
          const Icon = ICONS[item.key] ?? Trophy;
          return (
            <Link
              key={item.key}
              href={localePath(item.href, locale)}
              prefetch={false}
              data-r2="tab"
              data-active={navItemActive(pathname, item.href) || undefined}
            >
              <Icon aria-hidden className="size-5" />
              <span>{locale === 'zh' ? item.labelZh : item.label}</span>
            </Link>
          );
        })}
        <button
          type="button"
          data-r2="tab"
          data-active={sheet || undefined}
          aria-expanded={sheet}
          onClick={() => setSheet((value) => !value)}
        >
          <Menu aria-hidden className="size-5" />
          <span>{locale === 'zh' ? '更多' : 'More'}</span>
        </button>
        {sheet ? (
          <div data-r2="tab-sheet">
            <div data-r2="tab-sheet-head">
              <b>{locale === 'zh' ? '全部工具' : 'All tools'}</b>
              <button type="button" onClick={() => setSheet(false)} aria-label="Close">
                <X aria-hidden className="size-4" />
              </button>
            </div>
            <div data-r2="tab-sheet-grid">
              {R2_ALL_NAV.map((item) => (
                <Link
                  key={item.key}
                  href={localePath(item.href, locale)}
                  prefetch={false}
                  data-r2="tab-sheet-item"
                  onClick={() => setSheet(false)}
                >
                  <b>{locale === 'zh' ? item.labelZh : item.label}</b>
                  <span>{locale === 'zh' ? item.hintZh : item.hint}</span>
                </Link>
              ))}
            </div>
          </div>
        ) : null}
      </nav>
      {sheet ? (
        <button
          type="button"
          data-r2="tab-sheet-backdrop"
          aria-label="Close"
          tabIndex={-1}
          onClick={() => setSheet(false)}
        />
      ) : null}
    </>
  );
}
