/**
 * Site-wide UI variants.
 *
 * `?uiv=<n>` is handled by the proxy, which stores the choice in the `infx-uiv` cookie, and the
 * root layout reads that cookie to put `data-uiv="<n>"` on `<html>`. Variant 0 (no cookie) is the
 * shipped design, so the flag only changes the site when somebody opts in.
 */

export const UI_VARIANT_COOKIE = 'infx-uiv';
export const UI_VARIANT_QUERY_KEY = 'uiv';
export const UI_VARIANT_MAX = 8;

export interface UiVariantInfo {
  /** 1..8, the value in `?uiv=` and `data-uiv`. */
  id: number;
  /** Short name used in the picker, the contact sheet and the PR body. */
  name: string;
  nameZh: string;
  /** One-line summary of the direction. */
  summary: string;
  summaryZh: string;
}

export const UI_VARIANTS: readonly UiVariantInfo[] = [
  {
    id: 1,
    name: 'Broadsheet',
    nameZh: '报纸版式',
    summary: 'Newspaper masthead, serif headlines, hairline rules and a warm paper background.',
    summaryZh: '报纸报头、衬线标题、细分割线与暖色纸张底色。',
  },
  {
    id: 2,
    name: 'Terminal',
    nameZh: '数据终端',
    summary: 'Monospace, near-black panels, green phosphor accents and dense tabular rows.',
    summaryZh: '等宽字体、近黑面板、荧光绿点缀与高密度表格行。',
  },
  {
    id: 3,
    name: 'Spotlight',
    nameZh: '图片主视觉',
    summary: 'Full-bleed image hero with fact chips and endorser logos, marketing sections below.',
    summaryZh: '全幅图片主视觉，配合数据徽章与背书标志，下方为营销风格分区。',
  },
  {
    id: 4,
    name: 'Grid',
    nameZh: '瑞士网格',
    summary: 'Swiss minimalism: white space, hairline borders, zero radius, one red accent.',
    summaryZh: '瑞士极简：大量留白、细边框、零圆角、单一红色强调。',
  },
  {
    id: 5,
    name: 'Bento',
    nameZh: '卡片面板',
    summary: 'Soft bento dashboard: rounded stat tiles, tinted cards and floating pill nav.',
    summaryZh: '柔和便当式面板：圆角数据块、浅色卡片与悬浮胶囊导航。',
  },
  {
    id: 6,
    name: 'Midnight',
    nameZh: '深色旗舰',
    summary: 'Dark-first premium surfaces with glass header, gold accent and gradient edges.',
    summaryZh: '深色优先的高级质感界面，玻璃顶栏、金色点缀与渐变描边。',
  },
  {
    id: 7,
    name: 'Console',
    nameZh: '侧栏控制台',
    summary: 'Persistent left nav rail, wide data area and teal accents for long sessions.',
    summaryZh: '常驻左侧导航栏、宽幅数据区与青色点缀，适合长时间使用。',
  },
  {
    id: 8,
    name: 'Poster',
    nameZh: '海报粗野',
    summary: 'Neo-brutalist blocks: heavy outlines, hard offset shadows, poster-sized type.',
    summaryZh: '粗野主义色块：粗描边、硬投影与海报级大字号。',
  },
] as const;

export function isUiVariant(value: number): boolean {
  return Number.isInteger(value) && value >= 1 && value <= UI_VARIANT_MAX;
}

/** `?uiv=` values that turn every variant off. */
export function isUiVariantOff(value: string): boolean {
  return value === '' || value === '0' || value === 'off';
}

/** Cookie or query value → variant id, 0 when off or unreadable. */
export function parseUiVariant(value: string | undefined | null): number {
  if (!value) return 0;
  const id = Number(value.trim());
  return isUiVariant(id) ? id : 0;
}

export function uiVariantInfo(id: number): UiVariantInfo | null {
  return UI_VARIANTS.find((variant) => variant.id === id) ?? null;
}

export function uiVariantDataAttribute(id: number): { 'data-uiv'?: string } {
  return isUiVariant(id) ? { 'data-uiv': String(id) } : {};
}
