'use client';

import {
  Activity,
  BarChart3,
  Calculator,
  ChevronDown,
  Compass,
  Grid2x2,
  Newspaper,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

import { InferenceXWordmark } from '@/components/header/inferencex-wordmark';
import { SiteSearchButton } from '@/components/header/site-search-button';
import { useLanguageHref } from '@/components/header/use-language-href';
import { HEADER_ACTION_STYLE } from '@/components/ui/control-styles';
import { ModeToggle } from '@/components/ui/mode-toggle';
import { useClientPathname } from '@/hooks/useClientPathname';
import {
  hasZhSibling,
  isZhPathname,
  localePath,
  type Locale,
  ZH_PREFIX,
  zhPath,
} from '@/lib/i18n/i18n';
import { UI_VARIANTS } from '@/lib/redesign/ui-variant';
import { navigateInApp } from '@/lib/routing/client-navigation';
import {
  AGENTX_ROUTE,
  DEFAULT_INFERENCE_MODEL_SLUG,
  getDashboardRoute,
} from '@/lib/routing/dashboard-routes';
import { cn } from '@/lib/shared/utils';
import { setUiVariant, useUiVariant } from './use-ui-variant';
import { WhatChangedTicker } from './what-changed-ticker';

interface NavMenuItem {
  href: string;
  label: Record<Locale, string>;
  desc: Record<Locale, string>;
}

interface NavGroup {
  id: string;
  label: Record<Locale, string>;
  matchPrefixes: readonly string[];
  items: readonly NavMenuItem[];
}

const INFERENCE_DEFAULT = `${getDashboardRoute('inference').path}/${DEFAULT_INFERENCE_MODEL_SLUG}`;

const TASK_GROUPS: readonly NavGroup[] = [
  {
    id: 'compare',
    label: { en: 'Compare', zh: '对比分析' },
    matchPrefixes: [
      '/infx/inference',
      '/compare',
      '/compare-per-dollar',
      '/infx/historical',
      '/pwx',
      '/infx/first-token',
      '/infx/cache-reuse',
    ],
    items: [
      {
        href: INFERENCE_DEFAULT,
        label: { en: 'Live Inference Curves', zh: '实时推理曲线' },
        desc: {
          en: 'Interactive Pareto frontier across chips & frameworks',
          zh: '跨芯片与框架的帕累托前沿曲线',
        },
      },
      {
        href: '/compare',
        label: { en: 'Head-to-Head Comparisons', zh: '双芯正面对比' },
        desc: { en: 'Direct accelerator pair comparisons', zh: '加速器两两实测对比' },
      },
      {
        href: '/compare-per-dollar',
        label: { en: 'Performance per Dollar', zh: '每美元性能' },
        desc: { en: 'TCO-normalized throughput rankings', zh: '按 TCO 归一化的性价比排行' },
      },
      {
        href: getDashboardRoute('historical').path,
        label: { en: 'Historical Trends', zh: '历史趋势' },
        desc: { en: 'Weekly software & hardware progression', zh: '软件与硬件周度演进曲线' },
      },
      {
        href: getDashboardRoute('powerx').path,
        label: { en: 'PowerX Efficiency', zh: 'PowerX 能效' },
        desc: { en: 'Measured GPU & system power telemetry', zh: '实测 GPU 与整机功耗遥测' },
      },
      {
        href: getDashboardRoute('first-token').path,
        label: { en: 'First-Token Limits', zh: '首 Token 延迟' },
        desc: { en: 'TTFT latency boundaries under load', zh: '不同负载下的 TTFT 延迟边界' },
      },
      {
        href: getDashboardRoute('cache-reuse').path,
        label: { en: 'Prefix Cache Reuse', zh: '前缀缓存复用' },
        desc: { en: 'KV cache hit impact on serving cost', zh: 'KV 缓存命中对推理成本的影响' },
      },
    ],
  },
  {
    id: 'rank',
    label: { en: 'Rank & Hardware', zh: '排行与硬件' },
    matchPrefixes: [
      '/rankings',
      '/hardware',
      '/run',
      '/chips',
      '/infx/gpu-specs',
      '/infx/evaluation',
    ],
    items: [
      {
        href: '/rankings',
        label: { en: 'GPU Rankings', zh: 'GPU 排行榜' },
        desc: { en: 'Cross-model hardware leaderboard', zh: '跨模型硬件综合排名' },
      },
      {
        href: '/hardware',
        label: { en: 'Hardware Results', zh: '硬件实测目录' },
        desc: { en: 'Every tested accelerator system', zh: '全部已测加速器系统结果' },
      },
      {
        href: '/run',
        label: { en: 'Model on GPU Results', zh: '模型 × GPU 矩阵' },
        desc: { en: 'Browse benchmarks by model and chip', zh: '按模型与芯片检索实测数据' },
      },
      {
        href: '/chips',
        label: { en: 'Chip Specs & Pricing', zh: '芯片规格与定价' },
        desc: { en: 'Hardware specs, memory & TCO assumptions', zh: '硬件参数、显存与 TCO 假设' },
      },
      {
        href: getDashboardRoute('gpu-specs').path,
        label: { en: 'Chip Specs Dashboard', zh: '芯片规格对比台' },
        desc: { en: 'Side-by-side silicon telemetry', zh: '芯片规格交互式对比' },
      },
      {
        href: getDashboardRoute('evaluation').path,
        label: { en: 'Accuracy Evals', zh: '精度评测' },
        desc: { en: 'Verification against reference quality', zh: '相对基准质量的精度验证' },
      },
    ],
  },
  {
    id: 'tools',
    label: { en: 'Tools', zh: '工具' },
    matchPrefixes: ['/infx/calculator', '/infx/fleet', '/infx/profit-estimator', '/ubx'],
    items: [
      {
        href: getDashboardRoute('calculator').path,
        label: { en: 'TCO Calculator', zh: 'TCO 计算器' },
        desc: { en: 'Model cluster ownership vs rental cost', zh: '测算自建集群与租赁成本' },
      },
      {
        href: getDashboardRoute('fleet').path,
        label: { en: 'Fleet Lifecycle', zh: '集群生命周期' },
        desc: { en: 'Multi-year depreciation & refresh economics', zh: '多年折旧与换代经济模型' },
      },
      {
        href: getDashboardRoute('profit-estimator').path,
        label: { en: 'Profit Estimator', zh: '收益估算器' },
        desc: { en: 'Token margin modeling at market pricing', zh: '按市场定价测算 token 利润' },
      },
      {
        href: getDashboardRoute('profit-estimator-per-gigawatt').path,
        label: { en: 'Profit per GW', zh: '每吉瓦收益' },
        desc: { en: 'Datacenter power-constrained revenue', zh: '数据中心功耗受限收益分析' },
      },
      {
        href: '/ubx/mem-bw',
        label: { en: 'UBenchX Microbenchmarks', zh: 'UBenchX 微基准' },
        desc: { en: 'Memory bandwidth & kernel primitives', zh: '显存带宽与算子微基准' },
      },
    ],
  },
  {
    id: 'news',
    label: { en: 'News & Methods', zh: '动态与方法' },
    matchPrefixes: ['/news', '/infx/agentx', '/blog', '/whitepaper', '/about'],
    items: [
      {
        href: '/news',
        label: { en: 'Weekly News & Changelog', zh: '每周动态与日志' },
        desc: { en: 'Dated benchmark milestones & curve deltas', zh: '按周归档的基准里程碑与变化' },
      },
      {
        href: `${AGENTX_ROUTE.path}/methodology`,
        label: { en: 'AgentX Methodology', zh: 'AgentX 测试方法' },
        desc: { en: 'Long-context multi-turn coding protocol', zh: '长上下文多轮编码评测协议' },
      },
      {
        href: AGENTX_ROUTE.path,
        label: { en: 'AgentX Overview', zh: 'AgentX 概览' },
        desc: { en: 'Production agentic serving benchmark', zh: '生产级智能体推理基准' },
      },
      {
        href: '/blog',
        label: { en: 'Articles', zh: '深度文章' },
        desc: { en: 'Technical writeups from SemiAnalysis', zh: 'SemiAnalysis 技术解读' },
      },
      {
        href: '/whitepaper',
        label: { en: 'Whitepapers', zh: '白皮书' },
        desc: { en: 'Deep dives on inference architecture', zh: '推理架构与系统深度报告' },
      },
      {
        href: '/about',
        label: { en: 'About InferenceX', zh: '关于 InferenceX' },
        desc: { en: 'Open-source benchmark charter & FAQ', zh: '开源基准章程与常见问题' },
      },
    ],
  },
];

function stripZh(pathname: string): string {
  if (!isZhPathname(pathname)) return pathname;
  return pathname === ZH_PREFIX ? '/' : pathname.slice(ZH_PREFIX.length);
}

function localizedHref(href: string, locale: Locale): string {
  if (locale === 'zh' && hasZhSibling(href)) return zhPath(href);
  return href;
}

export function TaskNavHeader() {
  const variant = useUiVariant();
  const routerPathname = usePathname() ?? '/';
  const pathname = useClientPathname(routerPathname);
  const router = useRouter();
  const isZh = isZhPathname(pathname);
  const locale: Locale = isZh ? 'zh' : 'en';
  const enPath = stripZh(pathname);
  const langHref = useLanguageHref(pathname);

  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const navRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setOpenMenu(null);
    setMoreOpen(false);
  }, [pathname]);

  useEffect(() => {
    const onPointerDown = (event: MouseEvent) => {
      if (navRef.current && !navRef.current.contains(event.target as Node)) {
        setOpenMenu(null);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpenMenu(null);
        setMoreOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  if (!variant) return null;

  const homeActive = enPath === '/';

  return (
    <>
      <header
        ref={navRef}
        data-testid="uiv-task-header"
        className="sticky top-0 z-40 w-full border-b border-border bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/85"
      >
        <div className="container mx-auto flex h-12 items-center justify-between gap-3 px-3 lg:h-13 lg:px-8">
          <div className="flex min-w-0 items-center gap-4 lg:gap-6">
            <Link
              href={localePath('/', locale)}
              className="flex shrink-0 items-center gap-2 focus-visible:outline-none"
              aria-label="InferenceX"
            >
              <InferenceXWordmark />
            </Link>

            <nav
              aria-label={locale === 'zh' ? '主导航' : 'Main navigation'}
              className="hidden items-center gap-1 lg:flex"
            >
              <Link
                href={localePath('/', locale)}
                className={cn(
                  'inline-flex h-8 items-center rounded-md px-2.5 text-sm font-medium transition-colors',
                  homeActive
                    ? 'bg-muted text-foreground'
                    : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground',
                )}
              >
                {locale === 'zh' ? '周度曲线' : "Week's Curve"}
              </Link>

              {TASK_GROUPS.map((group) => {
                const active = group.matchPrefixes.some(
                  (prefix) => enPath === prefix || enPath.startsWith(`${prefix}/`),
                );
                const isOpen = openMenu === group.id;
                return (
                  <div key={group.id} className="relative">
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      aria-haspopup="menu"
                      onClick={() => setOpenMenu(isOpen ? null : group.id)}
                      className={cn(
                        'inline-flex h-8 items-center gap-1 rounded-md px-2.5 text-sm font-medium transition-colors',
                        active || isOpen
                          ? 'bg-muted text-foreground'
                          : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground',
                      )}
                    >
                      {group.label[locale]}
                      <ChevronDown
                        className={cn('size-3.5 transition-transform', isOpen && 'rotate-180')}
                        aria-hidden
                      />
                    </button>

                    {isOpen && (
                      <div
                        role="menu"
                        className="uiv-surface-card absolute left-0 top-full z-50 mt-1.5 w-76 p-1.5 shadow-xl"
                      >
                        {group.items.map((item) => (
                          <Link
                            key={item.href}
                            href={localizedHref(item.href, locale)}
                            role="menuitem"
                            onClick={() => setOpenMenu(null)}
                            className="flex flex-col gap-0.5 rounded-md px-3 py-2 transition-colors hover:bg-muted"
                          >
                            <span className="text-sm font-medium text-foreground">
                              {item.label[locale]}
                            </span>
                            <span className="text-xs text-muted-foreground">
                              {item.desc[locale]}
                            </span>
                          </Link>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </nav>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <SiteSearchButton />
            <Link
              href={langHref}
              prefetch={false}
              data-testid="language-toggle"
              hrefLang={isZh ? 'en' : 'zh-CN'}
              className={cn(
                HEADER_ACTION_STYLE,
                'h-8 min-h-8 px-2 text-xs font-medium whitespace-nowrap',
              )}
              onClick={(event) => {
                if (!enPath.startsWith('/overview')) navigateInApp(event, router, langHref);
              }}
            >
              {isZh ? 'EN' : '中文'}
            </Link>
            <ModeToggle />
          </div>
        </div>
      </header>

      <WhatChangedTicker locale={locale} />

      {/* Mobile 4 + More bottom tab bar (never a clipped horizontal scroller) */}
      <nav
        aria-label={locale === 'zh' ? '移动底部导航' : 'Mobile bottom navigation'}
        data-testid="uiv-mobile-bottom-nav"
        className="uiv-mobile-bottom-bar fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 lg:hidden"
      >
        <Link
          href={localePath('/', locale)}
          className={cn(
            'flex flex-col items-center justify-center gap-0.5 py-2 text-xs font-medium',
            homeActive ? 'text-primary' : 'text-muted-foreground',
          )}
        >
          <Activity className="size-4" aria-hidden />
          <span>{locale === 'zh' ? '曲线' : 'Curve'}</span>
        </Link>
        <Link
          href={localizedHref(INFERENCE_DEFAULT, locale)}
          className={cn(
            'flex flex-col items-center justify-center gap-0.5 py-2 text-xs font-medium',
            enPath.startsWith('/infx/inference') || enPath.startsWith('/compare')
              ? 'text-primary'
              : 'text-muted-foreground',
          )}
        >
          <SlidersHorizontal className="size-4" aria-hidden />
          <span>{locale === 'zh' ? '对比' : 'Compare'}</span>
        </Link>
        <Link
          href={localizedHref('/rankings', locale)}
          className={cn(
            'flex flex-col items-center justify-center gap-0.5 py-2 text-xs font-medium',
            enPath.startsWith('/rankings') || enPath.startsWith('/hardware')
              ? 'text-primary'
              : 'text-muted-foreground',
          )}
        >
          <BarChart3 className="size-4" aria-hidden />
          <span>{locale === 'zh' ? '排行' : 'Rank'}</span>
        </Link>
        <Link
          href={localizedHref('/news', locale)}
          className={cn(
            'flex flex-col items-center justify-center gap-0.5 py-2 text-xs font-medium',
            enPath.startsWith('/news') ? 'text-primary' : 'text-muted-foreground',
          )}
        >
          <Newspaper className="size-4" aria-hidden />
          <span>{locale === 'zh' ? '动态' : 'News'}</span>
        </Link>
        <button
          type="button"
          onClick={() => setMoreOpen(true)}
          aria-expanded={moreOpen}
          className={cn(
            'flex flex-col items-center justify-center gap-0.5 py-2 text-xs font-medium',
            moreOpen ? 'text-primary' : 'text-muted-foreground',
          )}
        >
          <Grid2x2 className="size-4" aria-hidden />
          <span>{locale === 'zh' ? '更多' : 'More'}</span>
        </button>
      </nav>

      {/* Mobile "More" tools & navigation sheet */}
      {moreOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={locale === 'zh' ? '全部工具与导航' : 'All tools and navigation'}
          className="fixed inset-0 z-50 flex flex-col justify-end bg-black/50 lg:hidden"
          onClick={() => setMoreOpen(false)}
        >
          <div
            className="max-h-[82dvh] overflow-y-auto rounded-t-2xl border-t border-border bg-card p-4 pb-8 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                <Compass className="size-4 text-primary" aria-hidden />
                {locale === 'zh' ? '全部基准工具' : 'All InferenceX Tools'}
              </div>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                aria-label={locale === 'zh' ? '关闭' : 'Close'}
                className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted"
              >
                <X className="size-4" aria-hidden />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {[
                {
                  href: getDashboardRoute('calculator').path,
                  en: 'TCO Calculator',
                  zh: 'TCO 计算器',
                  icon: Calculator,
                },
                {
                  href: '/compare-per-dollar',
                  en: 'Perf per Dollar',
                  zh: '每美元性能',
                  icon: BarChart3,
                },
                { href: '/compare', en: 'Comparisons', zh: '双芯对比', icon: SlidersHorizontal },
                { href: '/hardware', en: 'Hardware Results', zh: '硬件结果', icon: Activity },
                { href: '/chips', en: 'Chip Specs', zh: '芯片规格', icon: Grid2x2 },
                {
                  href: getDashboardRoute('fleet').path,
                  en: 'Fleet Lifecycle',
                  zh: '集群周期',
                  icon: Compass,
                },
                {
                  href: getDashboardRoute('powerx').path,
                  en: 'PowerX',
                  zh: 'PowerX 能效',
                  icon: Activity,
                },
                {
                  href: getDashboardRoute('historical').path,
                  en: 'Historical Trends',
                  zh: '历史趋势',
                  icon: Activity,
                },
                {
                  href: `${AGENTX_ROUTE.path}/methodology`,
                  en: 'AgentX Methods',
                  zh: 'AgentX 方法',
                  icon: Newspaper,
                },
                { href: '/about', en: 'About', zh: '关于我们', icon: Compass },
              ].map((tool) => (
                <Link
                  key={tool.href}
                  href={localizedHref(tool.href, locale)}
                  onClick={() => setMoreOpen(false)}
                  className="flex items-center gap-2 rounded-lg border border-border bg-background px-3 py-2.5 text-xs font-medium text-foreground"
                >
                  <tool.icon className="size-3.5 shrink-0 text-primary" aria-hidden />
                  <span className="truncate">{locale === 'zh' ? tool.zh : tool.en}</span>
                </Link>
              ))}
            </div>

            <div className="mt-4 border-t border-border pt-3">
              <p className="mb-2 text-xs font-medium text-muted-foreground">
                {locale === 'zh' ? '切换视图方案' : "The Week's Curve variants"}
              </p>
              <div className="flex flex-wrap gap-1.5">
                {UI_VARIANTS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setUiVariant(item.id, { updateUrl: true });
                      setMoreOpen(false);
                    }}
                    className={cn(
                      'rounded-full px-3 py-1 text-xs font-medium',
                      variant === item.id
                        ? 'bg-primary text-primary-foreground'
                        : 'border border-border bg-background text-foreground',
                    )}
                  >
                    {item.shortName[locale]}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    setUiVariant(null, { updateUrl: true });
                    setMoreOpen(false);
                  }}
                  className="rounded-full border border-border bg-background px-3 py-1 text-xs text-muted-foreground"
                >
                  {locale === 'zh' ? '默认站点' : 'Default'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
