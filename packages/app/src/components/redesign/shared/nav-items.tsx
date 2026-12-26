'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Menu, X } from 'lucide-react';
import { useEffect, useState } from 'react';

import { GitHubStars } from '@/components/header/GithubStars';
import { SiteSearchButton } from '@/components/header/site-search-button';
import { useLanguageHref } from '@/components/header/use-language-href';
import { StarButton } from '@/components/footer/footer-star-cta';
import { IntentPrefetchLink } from '@/components/ui/intent-prefetch-link';
import { ModeToggle } from '@/components/ui/mode-toggle';
import { ShareLinkedInButton, ShareTwitterButton } from '@/components/ui/share-buttons';
import { useClientPathname } from '@/hooks/useClientPathname';
import { hasZhSibling, isZhPathname, ZH_PREFIX, zhPath, type Locale } from '@/lib/i18n/i18n';
import { navigateInApp } from '@/lib/routing/client-navigation';
import {
  AGENTX_ROUTE,
  DASHBOARD_ROUTES,
  DEFAULT_INFERENCE_MODEL_SLUG,
  getDashboardRoute,
} from '@/lib/routing/dashboard-routes';
import { NAV_LABELS_ZH, type HeaderNavHref } from '@/lib/routing/tab-meta-zh';
import { cn } from '@/lib/shared/utils';

import { REDESIGN_ENDORSERS } from './redesign-data';

const DASHBOARD_TABS = DASHBOARD_ROUTES.map((route) => route.path);

export interface RedesignNavItem {
  href: HeaderNavHref | '/news';
  path: string;
  labelEn: string;
  labelZh: string;
  testId: string;
}

export const REDESIGN_NAV_ITEMS: readonly RedesignNavItem[] = [
  { href: '/', path: '/', labelEn: 'Home', labelZh: '首页', testId: 'nav-link-home' },
  {
    href: getDashboardRoute('inference').path,
    path: `${getDashboardRoute('inference').path}/${DEFAULT_INFERENCE_MODEL_SLUG}`,
    labelEn: 'Dashboard',
    labelZh: NAV_LABELS_ZH[getDashboardRoute('inference').path] ?? '仪表板',
    testId: 'nav-link-dashboard',
  },
  {
    href: '/ubx',
    path: '/ubx/mem-bw',
    labelEn: 'UBenchX',
    labelZh: 'UBenchX',
    testId: 'nav-link-ubenchx',
  },
  {
    href: AGENTX_ROUTE.path,
    path: AGENTX_ROUTE.path,
    labelEn: 'AgentX',
    labelZh: 'AgentX',
    testId: 'nav-link-agentx',
  },
  { href: '/news', path: '/news', labelEn: 'News', labelZh: '动态', testId: 'nav-link-news' },
  {
    href: '/about',
    path: '/about',
    labelEn: 'About',
    labelZh: NAV_LABELS_ZH['/about'] ?? '关于',
    testId: 'nav-link-about',
  },
] as const;

export function isRedesignNavActive(pathname: string, href: string): boolean {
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

export function resolveNavHref(item: RedesignNavItem, isZh: boolean): string {
  if (!isZh) return item.path;
  if (item.href === '/news') return zhPath(item.path);
  return hasZhSibling(item.href) ? zhPath(item.path) : item.path;
}

export function RedesignLanguageToggle({ className }: { className?: string }) {
  const routerPathname = usePathname() ?? '/';
  const router = useRouter();
  const pathname = useClientPathname(routerPathname);
  const isZh = isZhPathname(pathname);
  const href = useLanguageHref(pathname);
  const isOverview = isRedesignNavActive(pathname, '/overview');

  return (
    <Link
      href={href}
      prefetch={false}
      data-testid="language-toggle"
      hrefLang={isZh ? 'en' : 'zh-CN'}
      className={cn(
        'inline-flex h-9 items-center justify-center rounded-md px-2.5 text-xs font-semibold whitespace-nowrap transition-colors',
        className,
      )}
      onClick={(event) => {
        if (!isOverview) navigateInApp(event, router, href);
      }}
    >
      {isZh ? 'EN' : '中文'}
    </Link>
  );
}

export function RedesignUtilities({
  darkSurface = false,
  compact = false,
}: {
  darkSurface?: boolean;
  compact?: boolean;
}) {
  return (
    <div
      className={cn(
        'flex shrink-0 items-center gap-1 sm:gap-1.5',
        darkSurface &&
          '[&_button]:text-white/85 [&_button:hover]:bg-white/10 [&_button:hover]:text-white [&_a]:text-white/85',
      )}
    >
      {!compact && (
        <span className={cn('hidden md:flex', darkSurface && 'uiv-dark-stars')}>
          <GitHubStars owner="SemiAnalysisAI" repo="InferenceX" />
        </span>
      )}
      <SiteSearchButton />
      <RedesignLanguageToggle
        className={
          darkSurface
            ? 'text-white/85 hover:bg-white/10 hover:text-white'
            : 'text-muted-foreground hover:bg-muted/40 hover:text-foreground'
        }
      />
      <ModeToggle />
    </div>
  );
}

export function RedesignMobileMenu({ darkSurface = false }: { darkSurface?: boolean }) {
  const pathname = usePathname() ?? '/';
  const isZh = isZhPathname(pathname);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  return (
    <div className="relative lg:hidden">
      <button
        type="button"
        data-testid="mobile-menu-toggle"
        aria-expanded={open}
        aria-label={isZh ? '导航菜单' : 'Navigation menu'}
        onClick={() => setOpen((prev) => !prev)}
        className={cn(
          'inline-flex size-9 items-center justify-center rounded-md transition-colors',
          darkSurface ? 'text-white hover:bg-white/10' : 'text-foreground hover:bg-muted/40',
        )}
      >
        {open ? <X className="size-5" aria-hidden /> : <Menu className="size-5" aria-hidden />}
      </button>

      {open && (
        <nav
          data-testid="mobile-menu"
          aria-label={isZh ? '导航菜单' : 'Navigation menu'}
          className="fixed inset-x-3 top-16 z-50 flex flex-col gap-0.5 rounded-xl border border-border/50 bg-popover p-2 text-popover-foreground shadow-2xl"
        >
          {REDESIGN_NAV_ITEMS.map((item) => {
            const active = isRedesignNavActive(pathname, item.href);
            const href = resolveNavHref(item, isZh);
            return (
              <IntentPrefetchLink
                key={item.href}
                href={href}
                onClick={() => setOpen(false)}
                className={cn(
                  'flex min-h-11 items-center rounded-lg px-3.5 text-sm font-medium transition-colors',
                  active
                    ? 'bg-brand/15 text-foreground'
                    : 'text-muted-foreground hover:bg-muted/40 hover:text-foreground',
                )}
              >
                {isZh ? item.labelZh : item.labelEn}
              </IntentPrefetchLink>
            );
          })}
        </nav>
      )}
    </div>
  );
}

export function RedesignBrandMark({
  isZh,
  darkSurface = false,
  serif = false,
  mono = false,
  showBy = true,
}: {
  isZh: boolean;
  darkSurface?: boolean;
  serif?: boolean;
  mono?: boolean;
  showBy?: boolean;
}) {
  return (
    <Link
      href={isZh ? '/zh' : '/'}
      prefetch={false}
      data-testid="header-brand"
      className="flex shrink-0 items-center gap-2.5"
    >
      <span
        className={cn(
          'text-lg font-bold tracking-tight',
          darkSurface ? 'text-white' : 'text-foreground',
          serif && 'uiv-serif-display text-2xl font-normal',
          mono && 'font-mono text-sm tracking-wide uppercase',
        )}
      >
        Inference<span className={darkSurface ? 'text-sky-400' : 'text-brand'}>X</span>
      </span>
      {showBy && (
        <span
          className={cn(
            'hidden items-center gap-1.5 text-xs sm:flex',
            darkSurface ? 'text-white/65' : 'text-muted-foreground',
          )}
        >
          <span>{isZh ? '来自' : 'by'}</span>
          <Image
            src={darkSurface ? '/brand/logo-white.png' : '/brand/logo-color.webp'}
            alt={isZh ? 'SemiAnalysis 标志' : 'SemiAnalysis logo'}
            width={88}
            height={26}
            className="inline h-4 w-auto object-contain"
          />
        </span>
      )}
    </Link>
  );
}

export function EndorserAvatarCluster({ ringClass = 'ring-[#0b1014]' }: { ringClass?: string }) {
  return (
    <ul className="flex shrink-0 -space-x-1.5" aria-hidden>
      {REDESIGN_ENDORSERS.map((company) => (
        <li
          key={company.name}
          title={company.name}
          className={cn(
            'flex size-8 items-center justify-center rounded-full bg-white p-1.5 ring-2',
            ringClass,
          )}
        >
          <img src={`/logos/${company.logo}`} alt="" className="max-h-full w-auto" />
        </li>
      ))}
    </ul>
  );
}

const FOOTER_COPY = {
  en: {
    description:
      'Continuous open-source AI accelerator system benchmarking. Reproducible, auditable performance data trusted by major compute buyers and operators globally.',
    platform: 'Platform',
    data: 'Data & Research',
    developers: 'Developers',
    semianalysis: 'SemiAnalysis',
    inference: 'Inference Performance',
    profit: 'Token Revenue Calculator',
    powerx: 'PowerX',
    ubenchx: 'UBenchX',
    agentx: 'AgentX',
    compare: 'Comparisons',
    hardware: 'Hardware Results',
    rankings: 'GPU Rankings',
    news: 'News',
    about: 'About & FAQ',
    api: 'API Reference',
    benchmarks: 'Benchmarks Repo',
    appRepo: 'Dashboard App',
    mainSite: 'Main Site',
    newsletter: 'Newsletter',
    supporters: 'Supporters',
    privacy: 'Privacy Policy',
    rights: 'All rights reserved.',
  },
  zh: {
    description:
      '持续开展开源 AI 加速器系统基准测试，发布可复现、可审计的真实性能数据，获全球主要算力买家与基础设施团队信赖。',
    platform: '平台',
    data: '数据与研究',
    developers: '开发者',
    semianalysis: 'SemiAnalysis',
    inference: '推理性能',
    profit: 'Token 收入计算器',
    powerx: 'PowerX',
    ubenchx: 'UBenchX',
    agentx: 'AgentX',
    compare: '性能对比',
    hardware: '硬件结果',
    rankings: 'GPU 排行榜',
    news: '动态',
    about: '关于与常见问题',
    api: 'API 文档',
    benchmarks: '基准测试仓库',
    appRepo: '仪表板仓库',
    mainSite: '官网',
    newsletter: '订阅通讯',
    supporters: '业界评价',
    privacy: '隐私政策',
    rights: '版权所有。',
  },
} as const;

export function RedesignFooterContent({
  locale,
  darkSurface = false,
  compact = false,
}: {
  locale: Locale;
  darkSurface?: boolean;
  compact?: boolean;
}) {
  const t = FOOTER_COPY[locale];
  const prefix = locale === 'zh' ? '/zh' : '';
  const headingClass = darkSurface
    ? 'text-xs font-semibold tracking-wider uppercase text-white/90'
    : 'text-xs font-semibold tracking-wider uppercase text-foreground';
  const linkClass = darkSurface
    ? 'text-sm text-white/65 transition-colors hover:text-white'
    : 'text-sm text-muted-foreground transition-colors hover:text-foreground';

  const columns: readonly {
    title: string;
    links: readonly { label: string; href: string; external?: boolean }[];
  }[] = [
    {
      title: t.platform,
      links: [
        {
          label: t.inference,
          href: `${prefix}${getDashboardRoute('inference').path}/${DEFAULT_INFERENCE_MODEL_SLUG}`,
        },
        { label: t.profit, href: `${prefix}${getDashboardRoute('profit-estimator').path}` },
        { label: t.powerx, href: `${prefix}${getDashboardRoute('powerx').path}` },
        { label: t.ubenchx, href: `${prefix}/ubx/mem-bw` },
        { label: t.agentx, href: `${prefix}${AGENTX_ROUTE.path}` },
      ],
    },
    {
      title: t.data,
      links: [
        { label: t.compare, href: `${prefix}/compare` },
        { label: t.hardware, href: `${prefix}/hardware` },
        { label: t.rankings, href: `${prefix}/rankings` },
        { label: t.news, href: `${prefix}/news` },
        { label: t.about, href: `${prefix}/about` },
      ],
    },
    {
      title: t.developers,
      links: [
        { label: t.api, href: `${prefix}/api` },
        {
          label: t.benchmarks,
          href: 'https://github.com/SemiAnalysisAI/InferenceX',
          external: true,
        },
        {
          label: t.appRepo,
          href: 'https://github.com/SemiAnalysisAI/InferenceX-app',
          external: true,
        },
      ],
    },
    {
      title: t.semianalysis,
      links: [
        { label: t.mainSite, href: 'https://semianalysis.com', external: true },
        { label: t.newsletter, href: 'https://newsletter.semianalysis.com', external: true },
        { label: t.supporters, href: `${prefix}/quotes` },
        { label: t.privacy, href: 'https://semianalysis.com/privacy-policy/', external: true },
      ],
    },
  ];

  return (
    <div className={cn('flex flex-col', compact ? 'gap-6' : 'gap-10')}>
      <div className="grid gap-8 lg:grid-cols-[16rem_minmax(0,1fr)]">
        <div className="flex flex-col gap-3">
          <a
            href="https://semianalysis.com/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-block w-fit"
          >
            <Image
              src={darkSurface ? '/brand/logo-white.png' : '/brand/logo-color.webp'}
              alt="SemiAnalysis"
              width={140}
              height={42}
              className="h-7 w-auto object-contain"
            />
          </a>
          <p
            className={cn(
              'text-sm leading-relaxed',
              darkSurface ? 'text-white/65' : 'text-muted-foreground',
            )}
          >
            {t.description}
          </p>
          <div className="mt-1 flex items-center gap-2">
            <StarButton />
            <ShareTwitterButton />
            <ShareLinkedInButton />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-6 sm:grid-cols-4">
          {columns.map((column) => (
            <div key={column.title} className="flex flex-col gap-2">
              <h2 className={headingClass}>{column.title}</h2>
              <ul className="flex flex-col gap-1.5">
                {column.links.map((item) => (
                  <li key={item.label}>
                    {item.external ? (
                      <a
                        href={item.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={linkClass}
                      >
                        {item.label}
                      </a>
                    ) : (
                      <IntentPrefetchLink href={item.href} className={linkClass}>
                        {item.label}
                      </IntentPrefetchLink>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>

      <div
        className={cn(
          'flex flex-col items-start justify-between gap-3 border-t pt-5 text-xs sm:flex-row sm:items-center',
          darkSurface ? 'border-white/15 text-white/55' : 'border-border/30 text-muted-foreground',
        )}
      >
        <p>
          &copy; {new Date().getFullYear()} semianalysis.com. {t.rights}
        </p>
        <div className="flex items-center gap-2">
          <EndorserAvatarCluster ringClass={darkSurface ? 'ring-[#0b1014]' : 'ring-background'} />
        </div>
      </div>
    </div>
  );
}
