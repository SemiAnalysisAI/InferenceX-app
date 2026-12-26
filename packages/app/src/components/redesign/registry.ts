import type { Locale } from '@/lib/i18n/i18n';

export interface RedesignVariant {
  n: number;
  name: Record<Locale, string>;
}

/** One entry per `?uiv=<n>` direction. The picker, tests and evidence labels read from here. */
export const REDESIGN_VARIANTS: readonly RedesignVariant[] = [
  { n: 1, name: { en: 'Midnight Premium', zh: '午夜高端' } },
  { n: 2, name: { en: 'Data Terminal', zh: '数据终端' } },
  { n: 3, name: { en: 'Editorial Front Page', zh: '编辑头版' } },
  { n: 4, name: { en: 'Swiss Grid', zh: '瑞士网格' } },
  { n: 5, name: { en: 'Bento Dashboard', zh: '便当卡片' } },
  { n: 6, name: { en: 'Launch Gradient', zh: '发布渐变' } },
];
