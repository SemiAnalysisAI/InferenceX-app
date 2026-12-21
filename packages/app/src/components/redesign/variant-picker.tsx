'use client';

import { Check, ChevronUp, Paintbrush, RotateCcw } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

import { isZhPathname } from '@/lib/i18n/i18n';

import { VARIANTS, variantName, type UiVariant } from './registry';

const STRINGS = {
  en: { label: 'UI variants', current: 'Current design', close: 'Close variant picker' },
  zh: { label: '界面方案', current: '当前设计', close: '收起界面方案选择器' },
} as const;

export function RedesignVariantPicker({ variant }: { variant: UiVariant }) {
  const pathname = usePathname() ?? '/';
  const locale = isZhPathname(pathname) ? 'zh' : 'en';
  const t = STRINGS[locale];

  return (
    <details className="redesign-picker" data-testid="redesign-variant-picker">
      <summary aria-label={t.label}>
        <Paintbrush aria-hidden="true" />
        <span>v{variant}</span>
        <span className="redesign-picker-current">{variantName(variant, locale)}</span>
        <ChevronUp aria-hidden="true" className="redesign-picker-chevron" />
      </summary>
      <nav aria-label={t.label} className="redesign-picker-menu">
        {VARIANTS.map((item) => (
          <Link
            key={item.id}
            href={`${pathname}?uiv=${item.id}`}
            aria-current={item.id === variant ? 'true' : undefined}
            className="redesign-picker-option"
          >
            <span className="redesign-picker-option-index">0{item.id}</span>
            <span>{item.name[locale]}</span>
            {item.id === variant && <Check aria-hidden="true" />}
          </Link>
        ))}
        <Link href={`${pathname}?uiv=0`} className="redesign-picker-reset">
          <RotateCcw aria-hidden="true" />
          {t.current}
        </Link>
      </nav>
    </details>
  );
}
