import type { Locale } from '@/lib/i18n/i18n';

export const UIV_COOKIE = 'infx-uiv';

export type UiVariant = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export const VARIANTS: readonly {
  id: UiVariant;
  name: Record<Locale, string>;
}[] = [
  { id: 1, name: { en: 'Signal Editorial', zh: '信号编辑' } },
  { id: 2, name: { en: 'Telemetry Terminal', zh: '遥测终端' } },
  { id: 3, name: { en: 'Inference Atlas', zh: '推理图谱' } },
  { id: 4, name: { en: 'Swiss Precision', zh: '瑞士精密' } },
  { id: 5, name: { en: 'Midnight Lab', zh: '午夜实验室' } },
  { id: 6, name: { en: 'Benchmark Workbench', zh: '基准工作台' } },
  { id: 7, name: { en: 'Field Notes', zh: '实测笔记' } },
];

export function parseUiVariant(value: string | null | undefined): UiVariant | null {
  if (!value) return null;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 1 && parsed <= VARIANTS.length
    ? (parsed as UiVariant)
    : null;
}

export function variantName(variant: UiVariant, locale: Locale): string {
  return VARIANTS[variant - 1].name[locale];
}
