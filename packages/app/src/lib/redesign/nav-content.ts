/**
 * Navigation and footer content for the redesign variants.
 *
 * Paths and labels mirror the shipped header and footer so every variant links to real routes and
 * `/zh` pages keep Chinese labels instead of falling back to English.
 */
import {
  AGENTX_ROUTE,
  DEFAULT_INFERENCE_MODEL_SLUG,
  getDashboardRoute,
} from '@/lib/routing/dashboard-routes';
import type { Locale } from '@/lib/i18n/i18n';

export interface NavItem {
  href: string;
  label: string;
  /** Longer label for wide layouts (the shipped header calls the dashboard link "Dashboard"). */
  labelLong: string;
}

const DASHBOARD_HREF = `${getDashboardRoute('inference').path}/${DEFAULT_INFERENCE_MODEL_SLUG}`;

const NAV_COPY = {
  en: [
    { href: '/', label: 'Home', labelLong: 'Overview' },
    {
      href: getDashboardRoute('inference').path,
      label: 'Dashboard',
      labelLong: 'Inference dashboard',
    },
    { href: '/ubx', label: 'UBenchX', labelLong: 'UBenchX memory bandwidth' },
    { href: AGENTX_ROUTE.path, label: 'AgentX', labelLong: 'AgentX methodology' },
    { href: '/news', label: 'News', labelLong: 'News and results' },
    { href: '/about', label: 'About', labelLong: 'About the benchmark' },
  ],
  zh: [
    { href: '/', label: '首页', labelLong: '总览' },
    { href: getDashboardRoute('inference').path, label: '仪表板', labelLong: '推理仪表板' },
    { href: '/ubx', label: 'UBenchX', labelLong: 'UBenchX 内存带宽' },
    { href: AGENTX_ROUTE.path, label: 'AgentX', labelLong: 'AgentX 测试方法' },
    { href: '/news', label: '动态', labelLong: '动态与结果' },
    { href: '/about', label: '关于', labelLong: '关于本基准' },
  ],
} as const;

export function navItems(locale: Locale): NavItem[] {
  return NAV_COPY[locale].map((item) => ({ ...item }));
}

export interface FooterLink {
  href: string;
  label: string;
  external?: boolean;
}

export interface FooterGroup {
  heading: string;
  links: FooterLink[];
}

const FOOTER_COPY: Record<Locale, FooterGroup[]> = {
  en: [
    {
      heading: 'Tools',
      links: [
        { href: '/overview', label: 'Overview' },
        { href: getDashboardRoute('historical').path, label: 'Historical Trends' },
        { href: getDashboardRoute('calculator').path, label: 'TCO Calculator' },
        { href: getDashboardRoute('fleet').path, label: 'Fleet Lifecycle' },
        { href: getDashboardRoute('first-token').path, label: 'First-Token Limits' },
        { href: getDashboardRoute('cache-reuse').path, label: 'Prefix Cache Reuse' },
        { href: getDashboardRoute('gpu-specs').path, label: 'Chip Specs Dashboard' },
      ],
    },
    {
      heading: 'Data',
      links: [
        { href: '/compare', label: 'Comparisons' },
        { href: '/compare-per-dollar', label: 'Performance per Dollar' },
        { href: '/rankings', label: 'GPU Rankings' },
        { href: '/hardware', label: 'Hardware Results' },
        { href: '/run', label: 'Model on GPU Results' },
        { href: '/chips', label: 'Chip Specs & Pricing' },
      ],
    },
    {
      heading: 'Learn',
      links: [
        { href: AGENTX_ROUTE.path, label: 'AgentX' },
        { href: '/blog', label: 'Articles' },
        { href: '/news', label: 'News' },
        { href: '/whitepaper', label: 'Whitepapers' },
        { href: '/model', label: 'Model Architectures' },
        { href: '/glossary', label: 'AI Inference Glossary' },
      ],
    },
    {
      heading: 'Developers',
      links: [
        { href: '/api', label: 'API Reference' },
        { href: `${getDashboardRoute('inference').path}/agentic`, label: 'Telemetry' },
        {
          href: 'https://github.com/SemiAnalysisAI/InferenceX',
          label: 'Benchmarks',
          external: true,
        },
        {
          href: 'https://github.com/SemiAnalysisAI/agentx-harness',
          label: 'AgentX Harness',
          external: true,
        },
        {
          href: 'https://github.com/SemiAnalysisAI/InferenceX-app',
          label: 'Visualization',
          external: true,
        },
      ],
    },
    {
      heading: 'SemiAnalysis',
      links: [
        { href: 'https://semianalysis.com', label: 'Main Site', external: true },
        { href: 'https://newsletter.semianalysis.com', label: 'Newsletter', external: true },
        { href: '/quotes', label: 'Supporters' },
        { href: '/land-acknowledgement', label: 'Land Acknowledgement' },
        {
          href: 'https://semianalysis.com/privacy-policy/',
          label: 'Privacy Policy',
          external: true,
        },
        { href: 'https://semianalysis.com/cookie-policy/', label: 'Cookie Policy', external: true },
      ],
    },
  ],
  zh: [
    {
      heading: '工具',
      links: [
        { href: '/overview', label: '总览' },
        { href: getDashboardRoute('historical').path, label: '历史趋势' },
        { href: getDashboardRoute('calculator').path, label: 'TCO 计算器' },
        { href: getDashboardRoute('fleet').path, label: '集群生命周期' },
        { href: getDashboardRoute('first-token').path, label: '首 token 延迟约束' },
        { href: getDashboardRoute('cache-reuse').path, label: '前缀缓存复用' },
        { href: getDashboardRoute('gpu-specs').path, label: '芯片规格仪表板' },
      ],
    },
    {
      heading: '数据',
      links: [
        { href: '/compare', label: '性能对比' },
        { href: '/compare-per-dollar', label: '每美元性能' },
        { href: '/rankings', label: 'GPU 排行榜' },
        { href: '/hardware', label: '硬件结果' },
        { href: '/run', label: '模型在 GPU 上的实测结果' },
        { href: '/chips', label: '芯片规格与价格' },
      ],
    },
    {
      heading: '学习资源',
      links: [
        { href: AGENTX_ROUTE.path, label: 'AgentX' },
        { href: '/blog', label: '技术文章' },
        { href: '/news', label: '动态' },
        { href: '/whitepaper', label: '白皮书' },
        { href: '/model', label: '模型架构' },
        { href: '/glossary', label: 'AI 推理术语表' },
      ],
    },
    {
      heading: '开发者',
      links: [
        { href: '/api', label: 'API 文档' },
        { href: `${getDashboardRoute('inference').path}/agentic`, label: '遥测数据' },
        {
          href: 'https://github.com/SemiAnalysisAI/InferenceX',
          label: '基准测试仓库',
          external: true,
        },
        {
          href: 'https://github.com/SemiAnalysisAI/agentx-harness',
          label: 'AgentX 测试框架',
          external: true,
        },
        {
          href: 'https://github.com/SemiAnalysisAI/InferenceX-app',
          label: '可视化工具',
          external: true,
        },
      ],
    },
    {
      heading: 'SemiAnalysis',
      links: [
        { href: 'https://semianalysis.com', label: 'SemiAnalysis 官网', external: true },
        { href: 'https://newsletter.semianalysis.com', label: '订阅通讯', external: true },
        { href: '/quotes', label: '业界评价' },
        { href: '/land-acknowledgement', label: '原住民传统领地声明' },
        { href: 'https://semianalysis.com/privacy-policy/', label: '隐私政策', external: true },
        { href: 'https://semianalysis.com/cookie-policy/', label: 'Cookie 政策', external: true },
      ],
    },
  ],
};

export function footerGroups(locale: Locale): FooterGroup[] {
  return FOOTER_COPY[locale];
}

/** Default dashboard link used by headlines and CTAs in the variants. */
export const PRIMARY_DASHBOARD_HREF = DASHBOARD_HREF;

export const FOOTER_TAGLINE: Record<Locale, string> = {
  en: 'Continuous open-source AI accelerator system benchmarking. Real-world, reproducible, auditable performance data.',
  zh: '持续开展开源的 AI 加速器系统基准测试，发布来自真实环境、可复现、可审计的性能数据。',
};

export const FOOTER_RIGHTS: Record<Locale, string> = {
  en: 'All rights reserved.',
  zh: '版权所有。',
};
