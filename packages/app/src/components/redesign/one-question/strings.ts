import type { Locale } from '@/lib/i18n/i18n';

type Copy = Record<Locale, string>;

export interface QuestionMetric {
  key: string;
  tab: Copy;
  /** The tab label on a phone, where the four tabs share one row. */
  short: Copy;
  /** The question a home card asks. */
  question: Copy;
  /** What the value counts, after the number. */
  unit: Copy;
  verb: Copy;
  prefix: string;
}

/** The four metric tabs, in the order the tabs and the home cards show them. */
export const QUESTION_METRICS: readonly QuestionMetric[] = [
  {
    key: 'y_tokensPerDollarH',
    tab: { en: 'Tokens per $', zh: '每美元 token' },
    short: { en: 'Tokens/$', zh: '每美元' },
    question: {
      en: 'Which chip returns the most tokens per dollar?',
      zh: '哪款芯片每美元产出的 token 最多？',
    },
    unit: { en: 'tokens per $1 of TCO', zh: '个 token（每 1 美元 TCO）' },
    verb: { en: 'returns', zh: '可产出' },
    prefix: '',
  },
  {
    key: 'y_tpPerGpu',
    tab: { en: 'Throughput per chip', zh: '每芯片吞吐量' },
    short: { en: 'Per chip', zh: '每芯片' },
    question: {
      en: 'Which chip has the highest throughput?',
      zh: '哪款芯片的吞吐量最高？',
    },
    unit: { en: 'tok/s per chip', zh: 'tok/s（每芯片）' },
    verb: { en: 'delivers', zh: '达到' },
    prefix: '',
  },
  {
    key: 'y_tpPerMw',
    tab: { en: 'Throughput per MW', zh: '每 MW 吞吐量' },
    short: { en: 'Per MW', zh: '每 MW' },
    question: {
      en: 'Which chip does the most per megawatt?',
      zh: '哪款芯片每兆瓦的产出最高？',
    },
    unit: { en: 'tok/s per MW', zh: 'tok/s（每 MW）' },
    verb: { en: 'delivers', zh: '达到' },
    prefix: '',
  },
  {
    key: 'y_costh',
    tab: { en: 'Cost per M tokens', zh: '每百万 token 成本' },
    short: { en: 'Cost/M', zh: '成本' },
    question: {
      en: 'Which chip is cheapest per million tokens?',
      zh: '哪款芯片每百万 token 的成本最低？',
    },
    unit: { en: 'per million tokens', zh: '（每百万 token）' },
    verb: { en: 'costs', zh: '成本为' },
    prefix: '$',
  },
] as const;

export const OQ = {
  en: {
    loading: 'Loading the latest results',
    noData: 'No results for this selection yet.',
    on: 'On',
    nextChip: 'the next chip',
    cheaper: 'cheaper than the next chip',
    ranked: (rank: number, total: number) => `ranked ${rank} of ${total} chips`,
    leads: 'leads at',
    leadsOn: 'leads on',
    at: 'at',
    finePrint: (chips: number, setups: number) =>
      `Best point on each chip's best setup. ${chips} chips and ${setups} setups have results here.`,
    metricTabs: 'Metric',
    model: 'Model',
    filters: 'Filters',
    settings: 'Settings',
    settingsHint: 'Workload, run date, axes, history and cost inputs.',
    close: 'Close',
    done: 'Show results',
    shown: (shown: number, total: number) => `${shown} of ${total} setups shown`,
    showAll: (total: number) => `All series (${total})`,
    preview: 'Preview',
    showTop: 'Top 5 chips',
    data: 'Data',
    run: 'Run',
    latestRun: 'Benchmark run',
    export: 'Export',
    cite: 'Cite',
    copyLink: 'Copy link',
    copied: 'Copied',
    citation: (title: string, date: string, url: string) =>
      `SemiAnalysis InferenceX, "${title}", data as of ${date}. ${url}`,
    ledger: 'The answer in numbers',
    ledgerHint: 'Each chip at its best setup. Select a row to feature it on the chart.',
    rank: '#',
    chip: 'Chip and setup',
    best: 'Best',
    vsLeader: 'vs leader',
    featured: 'Featured',
    feature: 'Feature',
    openDashboard: 'Open the full chart',
    setupsTested: 'How many setups have results?',
    setupsAnswer: (setups: number, chips: number) => `${setups} setups on ${chips} chips`,
    setupsCta: 'See them all',
    lastChange: 'What changed last?',
    whatChanged: 'What changed',
    allChanges: 'All changes',
    previous: 'Previous change',
    next: 'Next change',
    tools: 'Pick a task',
    proofTitle: 'The industry standard for accelerator benchmarking',
    methodology: 'Methodology',
    changelogTitle: 'What changed',
    changelogLead: (count: number, measured: number) =>
      `${count} dated changes since launch, ${measured} with a measured delta in the headline.`,
    all: 'All',
    openComparison: 'Open the comparison',
    openExact: 'Open the exact comparison',
    story: 'Story',
    older: 'Older',
    newer: 'Newer',
    more: 'More',
    moreTitle: 'All tools',
    dashboards: 'Dashboards',
    about: 'About',
    primaryNav: 'Tasks',
  },
  zh: {
    loading: '正在加载最新结果',
    noData: '当前选择暂无结果。',
    on: '在',
    nextChip: '第二名',
    cheaper: '低于第二名',
    ranked: (rank: number, total: number) => `在 ${total} 款芯片中排第 ${rank}`,
    leads: '领先，数值为',
    leadsOn: '领先：',
    at: '为',
    finePrint: (chips: number, setups: number) =>
      `取每款芯片最佳配置的最佳数据点。此处共有 ${chips} 款芯片、${setups} 套配置的结果。`,
    metricTabs: '指标',
    model: '模型',
    filters: '筛选',
    settings: '设置',
    settingsHint: '负载、运行日期、坐标轴、历史对比和成本参数。',
    close: '关闭',
    done: '查看结果',
    shown: (shown: number, total: number) => `显示 ${total} 套配置中的 ${shown} 套`,
    showAll: (total: number) => `全部系列（${total}）`,
    preview: '预览',
    showTop: '前 5 款芯片',
    data: '数据',
    run: '运行',
    latestRun: '基准测试运行',
    export: '导出',
    cite: '引用',
    copyLink: '复制链接',
    copied: '已复制',
    citation: (title: string, date: string, url: string) =>
      `SemiAnalysis InferenceX，《${title}》，数据截至 ${date}。${url}`,
    ledger: '数字答案',
    ledgerHint: '每款芯片取其最佳配置。选择一行可在图表中突出显示。',
    rank: '#',
    chip: '芯片与配置',
    best: '最佳值',
    vsLeader: '相对第一名',
    featured: '已突出',
    feature: '突出显示',
    openDashboard: '打开完整图表',
    setupsTested: '有多少套配置已出结果？',
    setupsAnswer: (setups: number, chips: number) => `${chips} 款芯片上的 ${setups} 套配置`,
    setupsCta: '查看全部',
    lastChange: '最近有什么变化？',
    whatChanged: '最新变化',
    allChanges: '全部变化',
    previous: '上一条',
    next: '下一条',
    tools: '选择任务',
    proofTitle: '加速器基准测试的行业标准',
    methodology: '测试方法',
    changelogTitle: '最新变化',
    changelogLead: (count: number, measured: number) =>
      `上线以来共 ${count} 条带日期的变化，其中 ${measured} 条的标题包含实测差值。`,
    all: '全部',
    openComparison: '打开对比',
    openExact: '打开对应的对比视图',
    story: '详情',
    older: '更早',
    newer: '更新',
    more: '更多',
    moreTitle: '全部工具',
    dashboards: '仪表板',
    about: '关于',
    primaryNav: '任务',
  },
} as const;

export function formatDay(date: string, locale: Locale, withYear = true): string {
  const parsed = new Date(`${date.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return date;
  return parsed.toLocaleDateString(locale === 'zh' ? 'zh-CN' : 'en-US', {
    year: withYear ? 'numeric' : undefined,
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}
