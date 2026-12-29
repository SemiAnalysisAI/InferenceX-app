import {
  AGENTX_ROUTE,
  DEFAULT_INFERENCE_MODEL_SLUG,
  getDashboardRoute,
} from '@/lib/routing/dashboard-routes';

/**
 * Task-based navigation for the Leaderboard First variants: the job a visitor came to do, not the
 * product name. Every destination already exists; most of them were footer-only before.
 */
export interface R2NavItem {
  key: string;
  href: string;
  label: string;
  labelZh: string;
  /** One line describing the task, shown in the More panel. */
  hint: string;
  hintZh: string;
}

export const R2_PRIMARY_NAV: readonly R2NavItem[] = [
  {
    key: 'leaderboard',
    href: '/',
    label: 'Leaderboard',
    labelZh: '排行榜',
    hint: 'Ranked results, newest run first',
    hintZh: '按最新运行排序的结果',
  },
  {
    key: 'charts',
    href: `${getDashboardRoute('inference').path}/${DEFAULT_INFERENCE_MODEL_SLUG}`,
    label: 'Charts',
    labelZh: '图表',
    hint: 'The speed curve for one model',
    hintZh: '单个模型的速度曲线',
  },
  {
    key: 'comparisons',
    href: '/compare',
    label: 'Comparisons',
    labelZh: '性能对比',
    hint: 'Chips and setups side by side',
    hintZh: '芯片与配置并排比较',
  },
  {
    key: 'rankings',
    href: '/rankings',
    label: 'GPU Rankings',
    labelZh: 'GPU 排行榜',
    hint: 'Every accelerator, one table',
    hintZh: '所有加速器，一张表',
  },
  {
    key: 'cost',
    href: getDashboardRoute('calculator').path,
    label: 'TCO Calculator',
    labelZh: 'TCO 计算器',
    hint: 'Cost per token from your own prices',
    hintZh: '用你的价格计算每 token 成本',
  },
  {
    key: 'news',
    href: '/news',
    label: 'News',
    labelZh: '动态',
    hint: 'Dated changelog of every result',
    hintZh: '按日期排列的结果变更记录',
  },
];

export const R2_MORE_NAV: readonly R2NavItem[] = [
  {
    key: 'hardware',
    href: '/hardware',
    label: 'Hardware',
    labelZh: '硬件结果',
    hint: 'Per-accelerator family scorecards',
    hintZh: '按加速器家族的评分卡',
  },
  {
    key: 'per-dollar',
    href: '/compare-per-dollar',
    label: 'Performance per Dollar',
    labelZh: '每美元性能',
    hint: 'Tokens per dollar across chips',
    hintZh: '各芯片每美元 token 数',
  },
  {
    key: 'methods',
    href: `${AGENTX_ROUTE.path}/methodology`,
    label: 'Methods · AgentX',
    labelZh: '测试方法 · AgentX',
    hint: 'How a run is measured and published',
    hintZh: '运行如何测量与发布',
  },
  {
    key: 'historical',
    href: getDashboardRoute('historical').path,
    label: 'Historical Trends',
    labelZh: '历史趋势',
    hint: 'The same metric over time',
    hintZh: '同一指标的时间走势',
  },
  {
    key: 'chip-specs',
    href: '/chips',
    label: 'Chip Specs',
    labelZh: '芯片规格',
    hint: 'Memory, bandwidth and prices',
    hintZh: '显存、带宽与价格',
  },
];

export const R2_ALL_NAV: readonly R2NavItem[] = [...R2_PRIMARY_NAV, ...R2_MORE_NAV];

/** Bottom tab bar destinations; the fifth tab opens the More sheet. */
export const R2_MOBILE_TABS: readonly R2NavItem[] = [
  R2_PRIMARY_NAV[0],
  R2_PRIMARY_NAV[1],
  R2_PRIMARY_NAV[2],
  R2_PRIMARY_NAV[5],
];

export function navItemActive(pathname: string, href: string): boolean {
  const path = pathname.replace(/^\/zh(?=\/|$)/, '') || '/';
  if (href === '/') return path === '/';
  return path === href || path.startsWith(`${href}/`);
}
