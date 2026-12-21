'use client';

import {
  ArrowLeftRight,
  ChartColumn,
  Calculator,
  ChartLine,
  CircleDollarSign,
  Code,
  Cpu,
  Ellipsis,
  FlaskConical,
  History,
  House,
  Info,
  Microchip,
  Newspaper,
  Search,
  Server,
  Target,
  Trophy,
  X,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

import { InferenceXWordmark } from '@/components/header/inferencex-wordmark';
import { track } from '@/lib/analytics/analytics';
import { useLocale } from '@/lib/i18n/use-locale';
import type { WorkbenchNavLink } from '@/lib/redesign/site-content';
import { cn } from '@/lib/shared/utils';

import { useUiv } from './use-uiv';
import { useWorkbenchContent } from './workbench-context';

const ICONS: Record<string, LucideIcon> = {
  home: House,
  dashboard: ChartLine,
  comparisons: ArrowLeftRight,
  perfPerDollar: CircleDollarSign,
  historical: History,
  evaluation: Target,
  profit: ChartColumn,
  rankings: Trophy,
  hardware: Cpu,
  chips: Microchip,
  calculator: Calculator,
  fleet: Server,
  news: Newspaper,
  methods: FlaskConical,
  about: Info,
  api: Code,
};

const STRINGS = {
  en: {
    changed: 'What changed',
    all: 'All changes',
    more: 'More',
    close: 'Close',
    tools: 'All tools',
    ask: 'Search models, GPUs, news',
    sections: 'Sections',
  },
  zh: {
    changed: '最新变化',
    all: '全部变化',
    more: '更多',
    close: '关闭',
    tools: '全部工具',
    ask: '搜索模型、GPU、动态',
    sections: '栏目',
  },
} as const;

/** The section a link highlights: the dashboard link covers every model page. */
function matchPrefix(link: WorkbenchNavLink): string {
  if (link.key === 'dashboard') return link.href.replace(/\/[^/]+$/u, '');
  return link.href;
}

function isActive(pathname: string, link: WorkbenchNavLink): boolean {
  const prefix = matchPrefix(link);
  if (link.key === 'home') return pathname === prefix;
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

/** One line under the header listing the latest published changes; replaces the news modal. */
function ChangeTicker() {
  const content = useWorkbenchContent();
  const locale = useLocale();
  if (!content) return null;
  const t = STRINGS[locale];
  const c = content[locale];
  return (
    <div
      data-wb="ticker"
      data-testid="wb-ticker"
      className="wb-ticker flex h-9 items-center gap-3 overflow-hidden border-b px-4 text-xs lg:px-6"
    >
      <span className="wb-ticker-label shrink-0 font-mono text-2xs font-semibold tracking-wide uppercase">
        {t.changed}
      </span>
      <ul className="wb-ticker-list flex min-w-0 flex-1 items-center gap-5 overflow-hidden whitespace-nowrap">
        {c.ticker.map((item) => (
          <li key={item.id} className="flex min-w-0 items-center gap-2">
            <time dateTime={item.date} className="wb-muted shrink-0 font-mono tabular-nums">
              {item.date.slice(5)}
            </time>
            {item.delta && <span className="wb-delta shrink-0 font-mono">{item.delta}</span>}
            <Link
              href={item.href}
              prefetch={false}
              className="wb-ticker-link min-w-0 truncate hover:underline"
              onClick={() => track('redesign_ticker_clicked', { news_id: item.id })}
            >
              {item.title}
            </Link>
          </li>
        ))}
      </ul>
      <Link
        href={c.newsHref}
        prefetch={false}
        className="wb-ticker-all hidden shrink-0 font-medium hover:underline sm:inline"
      >
        {t.all} →
      </Link>
    </div>
  );
}

/** Task-grouped left rail on desktop; it surfaces the tools that used to live only in the footer. */
function Rail() {
  const content = useWorkbenchContent();
  const locale = useLocale();
  const pathname = usePathname() ?? '/';
  if (!content) return null;
  const c = content[locale];
  return (
    <aside
      data-wb="rail"
      data-testid="wb-rail"
      className="wb-rail fixed inset-y-0 left-0 z-[51] hidden flex-col lg:flex"
    >
      <Link
        href={c.homeHref}
        prefetch={false}
        className="wb-rail-brand flex h-14 shrink-0 items-center px-4"
      >
        <InferenceXWordmark />
      </Link>
      <nav aria-label={STRINGS[locale].sections} className="flex-1 overflow-y-auto px-2 pt-2 pb-6">
        {c.nav.map((group) => (
          <div key={group.heading} className="wb-rail-group mb-3">
            <p className="wb-rail-heading px-2 pb-1 font-mono text-3xs font-semibold tracking-wider uppercase">
              {group.heading}
            </p>
            <ul>
              {group.links.map((link) => {
                const Icon = ICONS[link.key] ?? ChartLine;
                const active = isActive(pathname, link);
                return (
                  <li key={link.key}>
                    <Link
                      href={link.href}
                      prefetch={false}
                      title={link.label}
                      aria-current={active ? 'page' : undefined}
                      data-active={active || undefined}
                      className="wb-rail-link flex min-h-9 items-center gap-2.5 rounded-md px-2 text-sm"
                      onClick={() =>
                        track('redesign_nav_clicked', { target: link.key, placement: 'rail' })
                      }
                    >
                      <Icon className="size-4 shrink-0" aria-hidden />
                      <span className="wb-rail-label truncate">{link.label}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
    </aside>
  );
}

/** Phone navigation: four destinations and a More sheet with every tool. */
function TabBar() {
  const content = useWorkbenchContent();
  const locale = useLocale();
  const pathname = usePathname() ?? '/';
  const [open, setOpen] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    const { overflow } = document.body.style;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
    };
  }, [open]);

  if (!content) return null;
  const t = STRINGS[locale];
  const c = content[locale];
  const tabActive = c.tabs.map((tab) => isActive(pathname, tab));
  return (
    <>
      <nav
        data-wb="tabbar"
        data-testid="wb-tabbar"
        aria-label={t.sections}
        className="wb-tabbar fixed inset-x-0 bottom-0 z-[55] grid grid-cols-5 border-t pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        {c.tabs.map((tab, i) => {
          const Icon = ICONS[tab.key] ?? ChartLine;
          return (
            <Link
              key={tab.key}
              href={tab.href}
              prefetch={false}
              aria-current={tabActive[i] ? 'page' : undefined}
              data-active={tabActive[i] || undefined}
              className="wb-tab flex h-14 flex-col items-center justify-center gap-0.5 text-2xs font-medium"
              onClick={() =>
                track('redesign_nav_clicked', { target: tab.key, placement: 'tabbar' })
              }
            >
              <Icon className="size-5" aria-hidden />
              {tab.label}
            </Link>
          );
        })}
        <button
          type="button"
          data-testid="wb-more"
          aria-expanded={open}
          aria-haspopup="dialog"
          data-active={(!tabActive.some(Boolean) && open) || undefined}
          onClick={() => {
            setOpen(true);
            track('redesign_more_opened', { placement: 'tabbar' });
          }}
          className="wb-tab flex h-14 flex-col items-center justify-center gap-0.5 text-2xs font-medium"
        >
          <Ellipsis className="size-5" aria-hidden />
          {t.more}
        </button>
      </nav>
      {open && (
        <div className="fixed inset-0 z-[70] lg:hidden" data-testid="wb-more-sheet">
          <button
            type="button"
            tabIndex={-1}
            aria-hidden
            onClick={() => setOpen(false)}
            className="absolute inset-0 bg-black/50"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t.tools}
            className="wb-sheet motion-pop-in absolute inset-x-0 bottom-0 max-h-[80dvh] overflow-y-auto rounded-t-2xl border-t p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]"
          >
            <div className="mb-3 flex items-center justify-between">
              <p className="text-base font-semibold">{t.tools}</p>
              <button
                ref={closeRef}
                type="button"
                onClick={() => setOpen(false)}
                aria-label={t.close}
                className="wb-icon-button flex size-10 items-center justify-center rounded-full"
              >
                <X className="size-5" aria-hidden />
              </button>
            </div>
            {c.nav.map((group) => (
              <div key={group.heading} className="mb-3">
                <p className="wb-rail-heading pb-1 font-mono text-2xs font-semibold tracking-wider uppercase">
                  {group.heading}
                </p>
                <ul className="grid grid-cols-2 gap-1.5">
                  {group.links.map((link) => {
                    const Icon = ICONS[link.key] ?? ChartLine;
                    return (
                      <li key={link.key}>
                        <Link
                          href={link.href}
                          prefetch={false}
                          className="wb-sheet-link flex min-h-12 items-center gap-2 rounded-lg border px-3 text-sm"
                          onClick={() =>
                            track('redesign_nav_clicked', {
                              target: link.key,
                              placement: 'more_sheet',
                            })
                          }
                        >
                          <Icon className="size-4 shrink-0" aria-hidden />
                          {link.label}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );
}

/** Variant chrome: change ticker, desktop rail and phone tab bar. Renders nothing on the current design. */
export function WorkbenchChrome() {
  const uiv = useUiv();
  const pathname = usePathname() ?? '/';
  if (!uiv || pathname.startsWith('/embed') || pathname.startsWith('/zh/embed')) return null;
  return (
    <>
      <ChangeTicker />
      <Rail />
      <TabBar />
    </>
  );
}

/** Header command box; opens the existing site search, which also answers ⌘K and /. */
export function WorkbenchHeaderAsk() {
  const uiv = useUiv();
  const locale = useLocale();
  if (!uiv) return null;
  return (
    <button
      type="button"
      data-testid="wb-ask"
      onClick={() => {
        const toggle = document.querySelector<HTMLElement>('[data-testid="site-search-toggle"]');
        toggle?.click();
      }}
      className="wb-ask hidden h-9 w-full max-w-md min-w-0 items-center gap-2 rounded-lg border px-3 text-sm md:flex"
    >
      <Search className="size-4 shrink-0" aria-hidden />
      <span className="truncate">{STRINGS[locale].ask}</span>
      <kbd className="wb-kbd ml-auto rounded border px-1.5 font-mono text-2xs">⌘K</kbd>
    </button>
  );
}

const fmtNumber = (value: number, locale: string) =>
  value.toLocaleString(locale === 'zh' ? 'zh-CN' : 'en-US');

/** Compact form of the news proof banner: headline, real fact chips and endorser logos. */
export function ProofMasthead({ className }: { className?: string }) {
  const content = useWorkbenchContent();
  const locale = useLocale();
  if (!content) return null;
  const c = content[locale];
  const t = c.banner;
  const facts = [
    [fmtNumber(content.facts.chips, locale), t.chips],
    [fmtNumber(content.facts.models, locale), t.models],
    [`${fmtNumber(content.facts.weekly, locale)}+`, t.weekly],
  ];
  return (
    <section
      data-testid="wb-proof"
      className={cn(
        'wb-proof relative isolate overflow-hidden rounded-xl bg-[#0b1014] text-white',
        className,
      )}
    >
      <img
        src="/brand/social/home.jpg"
        alt=""
        width={1200}
        height={630}
        className="absolute inset-0 -z-10 h-full w-full object-cover object-right opacity-40"
      />
      <div className="flex flex-col gap-3 bg-gradient-to-r from-[#0b1014] via-[#0b1014]/90 to-[#0b1014]/40 p-4">
        <h2 className="text-base leading-snug font-semibold text-balance">{t.title}</h2>
        <dl className="flex flex-wrap gap-1.5">
          {facts.map(([value, label]) => (
            <div
              key={label}
              className="flex items-baseline gap-1 rounded-full border border-white/20 bg-white/10 px-2.5 py-1 text-xs"
            >
              <dt className="font-mono font-semibold tabular-nums">{value}</dt>
              <dd className="text-white/80">{label}</dd>
            </div>
          ))}
        </dl>
        <div className="flex items-center gap-2.5">
          <ul className="flex shrink-0 -space-x-1.5" aria-hidden>
            {content.endorsers.map((company) => (
              <li
                key={company.name}
                className="flex size-7 items-center justify-center rounded-full bg-white p-1.5 ring-2 ring-[#0b1014]"
              >
                <img src={`/logos/${company.logo}`} alt="" className="max-h-full w-auto" />
              </li>
            ))}
          </ul>
          <p className="text-xs leading-5 text-white/85">{t.endorsed}</p>
        </div>
        <Link
          href={c.methodologyHref}
          prefetch={false}
          className="self-start text-xs font-medium text-white underline decoration-white/40 underline-offset-4 hover:decoration-white"
        >
          {t.methodology} →
        </Link>
      </div>
    </section>
  );
}
