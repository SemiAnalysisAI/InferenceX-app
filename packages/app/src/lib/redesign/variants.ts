export const UIV_COOKIE_NAME = 'infx-uiv';
export const UIV_HEADER_NAME = 'x-infx-uiv';
export const UIV_QUERY_PARAM = 'uiv';

export type UiVariantId = '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8';

export interface UiVariantMeta {
  id: UiVariantId;
  slug: string;
  name: string;
  nameZh: string;
  shortName: string;
  tagline: string;
  taglineZh: string;
}

export const UI_VARIANTS: readonly UiVariantMeta[] = [
  {
    id: '1',
    slug: 'obsidian-flagship',
    name: 'Obsidian Flagship',
    nameZh: '曜石旗舰',
    shortName: 'Obsidian Flagship',
    tagline: 'Dark-first cinematic hardware hero inspired by the NewsAbout banner.',
    taglineZh: '源自新闻页横幅的深色硬件视觉旗舰风格。',
  },
  {
    id: '2',
    slug: 'swiss-editorial',
    name: 'Swiss Editorial',
    nameZh: '瑞士刊物',
    shortName: 'Swiss Editorial',
    tagline: 'Warm archival paper, serif masthead, and hairline grid typography.',
    taglineZh: '暖纸质底色、衬线刊头与细线网格排版。',
  },
  {
    id: '3',
    slug: 'silicon-terminal',
    name: 'Silicon Terminal',
    nameZh: '硅谷终端',
    shortName: 'Silicon Terminal',
    tagline: 'High-density telemetry cockpit with monospace metrics and data ledger.',
    taglineZh: '高密度遥测控制台、等宽指标与紧凑数据列表。',
  },
  {
    id: '4',
    slug: 'bento-showcase',
    name: 'Bento Showcase',
    nameZh: '便当网格',
    shortName: 'Bento Showcase',
    tagline: 'Floating glass navbar and modular spatial bento tiles.',
    taglineZh: '悬浮导航栏与模块化空间便当格布局。',
  },
  {
    id: '5',
    slug: 'command-workspace',
    name: 'Command Workspace',
    nameZh: '侧栏工作台',
    shortName: 'Command Workspace',
    tagline: 'Persistent left-rail navigation app shell built for deep analysis.',
    taglineZh: '常驻左侧导航栏的专业分析工作台架构。',
  },
  {
    id: '6',
    slug: 'silicon-blueprint',
    name: 'Silicon Blueprint',
    nameZh: '芯片蓝图',
    shortName: 'Silicon Blueprint',
    tagline: 'Neo-industrial datasheet grid with hairline rules and amber specs.',
    taglineZh: '半导体技术规格书网格、细线框架与琥珀色标注。',
  },
  {
    id: '7',
    slug: 'emerald-research',
    name: 'Emerald Research',
    nameZh: '松石研究',
    shortName: 'Emerald Research',
    tagline: 'Calm institutional intelligence in deep pine, alabaster, and gold.',
    taglineZh: '深松绿、暖白与金铜色调的沉稳研究机构风格。',
  },
  {
    id: '8',
    slug: 'prism-portal',
    name: 'Prism Executive',
    nameZh: '棱镜门户',
    shortName: 'Prism Executive',
    tagline: 'Edge-to-edge dark hero fold, floating quick-launch bar, and visual suites.',
    taglineZh: '全宽深色首屏、跨界快速入口栏与套件视觉门户。',
  },
] as const;

const VALID_VARIANT_SET = new Set<string>(UI_VARIANTS.map((variant) => variant.id));

export function parseUiVariant(raw: string | null | undefined): UiVariantId | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  return VALID_VARIANT_SET.has(trimmed) ? (trimmed as UiVariantId) : null;
}

export function isResetUiVariant(raw: string | null | undefined): boolean {
  return raw?.trim() === '0';
}

export function getUiVariantMeta(id: UiVariantId): UiVariantMeta {
  return UI_VARIANTS.find((variant) => variant.id === id) ?? UI_VARIANTS[0];
}
