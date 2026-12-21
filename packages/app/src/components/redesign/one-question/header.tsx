'use client';

import * as DialogPrimitive from '@radix-ui/react-dialog';
import {
  ArrowRight,
  BarChart3,
  Calculator,
  ChevronLeft,
  ChevronRight,
  Cpu,
  FlaskConical,
  GitCompareArrows,
  LayoutGrid,
  Newspaper,
  Trophy,
  X,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';

import { TAB_LABELS_EN } from '@/components/dashboard/tab-nav';
import { FOOTER_LINK_GROUPS, FOOTER_STRINGS } from '@/components/footer/footer';
import { LanguageToggle, NAV_LINKS } from '@/components/header/header';
import { InferenceXWordmark } from '@/components/header/inferencex-wordmark';
import { SiteSearchButton } from '@/components/header/site-search-button';
import { ModeToggle } from '@/components/ui/mode-toggle';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { track } from '@/lib/analytics/analytics';
import { isEmbedPathname } from '@/lib/embed/embed-route';
import { hasZhSibling, isZhPathname, ZH_PREFIX, zhPath, type Locale } from '@/lib/i18n/i18n';
import { getAllNews } from '@/lib/news/news';
import { headlineDelta } from '@/lib/redesign/question';
import {
  AGENTX_ROUTE,
  DASHBOARD_ROUTES,
  DEFAULT_INFERENCE_MODEL_SLUG,
  getDashboardRoute,
} from '@/lib/routing/dashboard-routes';
import { NAV_LABELS_ZH, TAB_LABELS_ZH } from '@/lib/routing/tab-meta-zh';

import type { UivSlotProps } from '../registry';
import { formatDay, OQ } from './strings';

interface Task {
  id: string;
  /** Section root the item highlights. */
  match: string;
  href: string;
  label: Record<Locale, string>;
  /** Shorter label under a phone tab icon. */
  short?: Record<Locale, string>;
  icon: LucideIcon;
  /** Hidden from the desktop row below this width; the More menu still lists it. */
  wide?: boolean;
}

const INFERENCE = getDashboardRoute('inference').path;

/** The jobs people come to do. Each one was a footer link or a dashboard tab before. */
const TASKS: readonly Task[] = [
  {
    id: 'results',
    match: INFERENCE,
    href: `${INFERENCE}/${DEFAULT_INFERENCE_MODEL_SLUG}`,
    label: { en: 'Results', zh: '结果' },
    icon: BarChart3,
  },
  {
    id: 'compare',
    match: '/compare',
    href: '/compare',
    label: { en: 'Compare', zh: '对比' },
    icon: GitCompareArrows,
  },
  {
    id: 'rankings',
    match: '/rankings',
    href: '/rankings',
    label: { en: 'GPU Rankings', zh: 'GPU 排名' },
    short: { en: 'Rankings', zh: '排名' },
    icon: Trophy,
  },
  {
    id: 'calculator',
    match: getDashboardRoute('calculator').path,
    href: getDashboardRoute('calculator').path,
    label: { en: 'TCO Calculator', zh: 'TCO 计算器' },
    icon: Calculator,
  },
  {
    id: 'per-dollar',
    match: '/compare-per-dollar',
    href: '/compare-per-dollar',
    label: { en: 'Performance per Dollar', zh: '每美元性能' },
    icon: Calculator,
    wide: true,
  },
  {
    id: 'hardware',
    match: '/hardware',
    href: '/hardware',
    label: { en: 'Hardware', zh: '硬件' },
    icon: Cpu,
  },
  {
    id: 'news',
    match: '/news',
    href: '/news',
    label: { en: 'News', zh: '动态' },
    icon: Newspaper,
  },
  {
    id: 'methods',
    match: AGENTX_ROUTE.path,
    href: `${AGENTX_ROUTE.path}/methodology`,
    label: { en: 'Methods', zh: '方法' },
    icon: FlaskConical,
  },
];

/** Four tabs plus More on a phone. */
const PHONE_TABS = ['results', 'compare', 'rankings', 'news'] as const;

const OTHER_TASK_ROOTS = TASKS.filter((task) => task.id !== 'results').map((task) => task.match);
const DASHBOARD_ROOTS = DASHBOARD_ROUTES.map((route) => route.path);

function englishPath(pathname: string): string {
  if (!isZhPathname(pathname)) return pathname;
  return pathname === ZH_PREFIX ? '/' : pathname.slice(ZH_PREFIX.length);
}

function under(pathname: string, root: string): boolean {
  return pathname === root || pathname.startsWith(`${root}/`);
}

function taskActive(task: Task, pathname: string): boolean {
  if (task.id !== 'results') return under(pathname, task.match);
  // Every dashboard tab without a task of its own belongs to Results.
  return (
    DASHBOARD_ROOTS.some((root) => under(pathname, root)) &&
    !OTHER_TASK_ROOTS.some((root) => under(pathname, root))
  );
}

function useLocalHref(locale: Locale) {
  return (path: string) =>
    locale === 'zh' && !path.startsWith('https://') && hasZhSibling(path) ? zhPath(path) : path;
}

/** One line of real news: date, the delta the headline states, the headline. */
function Ticker({ locale }: { locale: Locale }) {
  const t = OQ[locale];
  const href = useLocalHref(locale);
  const entries = useMemo(() => getAllNews().slice(0, 6), []);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (paused || entries.length < 2) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const id = window.setInterval(() => setIndex((value) => (value + 1) % entries.length), 7000);
    return () => window.clearInterval(id);
  }, [paused, entries.length]);
  const entry = entries[index];
  if (!entry) return null;
  const { title } = entry[locale];
  const delta = headlineDelta(title);
  const step = (by: number) => {
    setPaused(true);
    setIndex((value) => (value + by + entries.length) % entries.length);
  };
  return (
    <div
      className="oq-ticker"
      data-testid="oq-ticker"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
    >
      <div className="oq-ticker-inner container mx-auto px-4 lg:px-8">
        <span className="oq-ticker-label">{t.whatChanged}</span>
        <Link
          href={href(`/news/${entry.id}`)}
          prefetch={false}
          className="oq-ticker-item"
          data-testid="oq-ticker-item"
          onClick={() => track('uiv_ticker_clicked', { entry: entry.id })}
        >
          <time dateTime={entry.date}>{formatDay(entry.date, locale, false)}</time>
          {delta && <span className="oq-delta">{delta}</span>}
          <span className="oq-ticker-title">{title}</span>
        </Link>
        <span className="oq-ticker-steps">
          <button type="button" aria-label={t.previous} onClick={() => step(-1)}>
            <ChevronLeft aria-hidden className="size-4" />
          </button>
          <span aria-hidden className="tabular-nums">
            {index + 1}/{entries.length}
          </span>
          <button type="button" aria-label={t.next} onClick={() => step(1)}>
            <ChevronRight aria-hidden className="size-4" />
          </button>
        </span>
        <Link href={href('/news')} prefetch={false} className="oq-ticker-all">
          {t.allChanges}
          <ArrowRight aria-hidden className="size-3.5" />
        </Link>
      </div>
    </div>
  );
}

/** Everything the footer and the dashboard tab strip link to, grouped the way the footer groups it. */
function AllTools({ locale, onNavigate }: { locale: Locale; onNavigate: () => void }) {
  const t = OQ[locale];
  const footer = FOOTER_STRINGS[locale];
  const href = useLocalHref(locale);
  const pathname = englishPath(usePathname() ?? '/');
  const groups = [
    {
      heading: t.dashboards,
      links: DASHBOARD_ROUTES.filter((route) => route.navGroup === 'primary').map((route) => ({
        id: `dashboard-${route.key}`,
        href:
          route.key === 'inference' ? `${route.path}/${DEFAULT_INFERENCE_MODEL_SLUG}` : route.path,
        label: locale === 'zh' ? TAB_LABELS_ZH[route.key] : TAB_LABELS_EN[route.key],
      })),
    },
    ...FOOTER_LINK_GROUPS.map((group) => ({
      heading: footer[group.heading],
      links: group.links.map(([id, link, label]) => ({ id, href: link, label: footer[label] })),
    })),
    {
      heading: 'InferenceX',
      links: NAV_LINKS.filter((link) => link.href !== INFERENCE).map((link) => ({
        id: `site-${link.testId}`,
        href: link.path ?? link.href,
        label: locale === 'zh' ? (NAV_LABELS_ZH[link.href] ?? link.label) : link.label,
      })),
    },
  ];
  return (
    <div className="oq-alltools" data-testid="oq-all-tools">
      {groups.map((group) => (
        <section key={group.heading}>
          <h3>{group.heading}</h3>
          <ul>
            {group.links.map((link) => (
              <li key={link.id}>
                {link.href.startsWith('https://') ? (
                  <a href={link.href} target="_blank" rel="noopener noreferrer">
                    {link.label}
                  </a>
                ) : (
                  <Link
                    href={href(link.href)}
                    prefetch={false}
                    aria-current={pathname === link.href ? 'page' : undefined}
                    onClick={() => {
                      track('uiv_nav_clicked', { item: link.id, placement: 'more' });
                      onNavigate();
                    }}
                  >
                    {link.label}
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

export function Header(_props: UivSlotProps) {
  const routerPathname = usePathname() ?? '/';
  const router = useRouter();
  const locale: Locale = isZhPathname(routerPathname) ? 'zh' : 'en';
  const pathname = englishPath(routerPathname);
  const t = OQ[locale];
  const href = useLocalHref(locale);
  const [moreOpen, setMoreOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  useEffect(() => {
    setMoreOpen(false);
    setSheetOpen(false);
  }, [routerPathname]);

  if (isEmbedPathname(routerPathname)) return null;
  const moreActive = !TASKS.some((task) => taskActive(task, pathname)) && pathname !== '/';
  const phoneMoreActive =
    pathname !== '/' &&
    !TASKS.some(
      (task) => (PHONE_TABS as readonly string[]).includes(task.id) && taskActive(task, pathname),
    );

  return (
    <>
      <header className="oq-header" data-testid="oq-header">
        <div className="oq-header-row container mx-auto px-4 lg:px-8">
          <Link
            href={locale === 'zh' ? '/zh' : '/'}
            prefetch={false}
            className="oq-brand"
            data-testid="oq-brand"
          >
            <InferenceXWordmark />
          </Link>
          <nav className="oq-nav" aria-label={t.primaryNav} data-testid="oq-nav">
            {TASKS.map((task) => (
              <Link
                key={task.id}
                href={href(task.href)}
                prefetch={false}
                data-testid={`oq-nav-${task.id}`}
                data-wide={task.wide || undefined}
                aria-current={taskActive(task, pathname) ? 'page' : undefined}
                className="oq-nav-item"
                onClick={() => track('uiv_nav_clicked', { item: task.id, placement: 'header' })}
              >
                {task.label[locale]}
              </Link>
            ))}
            <Popover open={moreOpen} onOpenChange={setMoreOpen}>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  className="oq-nav-item"
                  data-testid="oq-nav-more"
                  data-active={moreActive || undefined}
                >
                  {t.more}
                  <LayoutGrid aria-hidden className="size-3.5" />
                </button>
              </PopoverTrigger>
              <PopoverContent align="end" sideOffset={10} className="oq-more-popover">
                <AllTools locale={locale} onNavigate={() => setMoreOpen(false)} />
              </PopoverContent>
            </Popover>
          </nav>
          <div className="oq-header-actions">
            <SiteSearchButton />
            <LanguageToggle pathname={routerPathname} router={router} />
            <ModeToggle />
          </div>
        </div>
        <Ticker locale={locale} />
      </header>

      <nav className="oq-tabbar" aria-label={t.primaryNav} data-testid="oq-tabbar">
        {TASKS.filter((task) => (PHONE_TABS as readonly string[]).includes(task.id)).map((task) => (
          <Link
            key={task.id}
            href={href(task.href)}
            prefetch={false}
            data-testid={`oq-tab-${task.id}`}
            aria-current={taskActive(task, pathname) ? 'page' : undefined}
            className="oq-tabbar-item"
            onClick={() => track('uiv_nav_clicked', { item: task.id, placement: 'tabbar' })}
          >
            <task.icon aria-hidden className="size-5" />
            <span>{(task.short ?? task.label)[locale]}</span>
          </Link>
        ))}
        <DialogPrimitive.Root open={sheetOpen} onOpenChange={setSheetOpen}>
          <DialogPrimitive.Trigger
            className="oq-tabbar-item"
            data-testid="oq-tab-more"
            data-active={phoneMoreActive || undefined}
          >
            <LayoutGrid aria-hidden className="size-5" />
            <span>{t.more}</span>
          </DialogPrimitive.Trigger>
          <DialogPrimitive.Portal>
            <DialogPrimitive.Overlay className="oq-sheet-overlay" />
            <DialogPrimitive.Content
              className="oq-sheet"
              data-side="bottom"
              data-testid="oq-more-sheet"
              aria-describedby={undefined}
            >
              <header className="oq-sheet-header">
                <DialogPrimitive.Title className="oq-sheet-title">
                  {t.moreTitle}
                </DialogPrimitive.Title>
                <DialogPrimitive.Close className="oq-icon-button" aria-label={t.close}>
                  <X aria-hidden className="size-4" />
                </DialogPrimitive.Close>
              </header>
              <div className="oq-sheet-body">
                <ul className="oq-sheet-tasks">
                  {TASKS.filter((task) => !(PHONE_TABS as readonly string[]).includes(task.id)).map(
                    (task) => (
                      <li key={task.id}>
                        <Link
                          href={href(task.href)}
                          prefetch={false}
                          data-testid={`oq-sheet-${task.id}`}
                          aria-current={taskActive(task, pathname) ? 'page' : undefined}
                          onClick={() => setSheetOpen(false)}
                        >
                          <task.icon aria-hidden className="size-5" />
                          {task.label[locale]}
                        </Link>
                      </li>
                    ),
                  )}
                </ul>
                <AllTools locale={locale} onNavigate={() => setSheetOpen(false)} />
              </div>
            </DialogPrimitive.Content>
          </DialogPrimitive.Portal>
        </DialogPrimitive.Root>
      </nav>
    </>
  );
}
