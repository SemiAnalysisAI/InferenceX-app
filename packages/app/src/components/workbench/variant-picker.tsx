'use client';

import { useState } from 'react';

import { track } from '@/lib/analytics/analytics';
import { useLocale } from '@/lib/i18n/use-locale';
import { applyUiv } from '@/lib/redesign/uiv';
import { cn } from '@/lib/shared/utils';

import { REDESIGN_VARIANTS } from './registry';
import { useUiv } from './use-uiv';

const STRINGS = {
  en: { label: 'UI variant', current: 'Current design', hide: 'Hide', show: 'Variants' },
  zh: { label: '界面方案', current: '当前设计', hide: '收起', show: '方案' },
} as const;

function choose(n: number) {
  track('redesign_variant_selected', { variant: n });
  applyUiv(n);
}

/** Floating switcher shown only while a variant cookie is set. */
export function VariantPicker() {
  const uiv = useUiv();
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  if (!uiv) return null;
  const t = STRINGS[locale];
  return (
    <div
      data-testid="redesign-variant-picker"
      className="wb-picker fixed right-3 bottom-3 z-[60] max-lg:bottom-[4.75rem] max-w-[calc(100vw-2rem)] rounded-xl border border-black/10 bg-white/95 p-2 text-neutral-900 shadow-lg backdrop-blur"
    >
      <div className="flex items-center justify-between gap-3 px-1 pb-1">
        <span className="text-xs font-medium">
          {t.label} {uiv} · {REDESIGN_VARIANTS.find((v) => v.n === uiv)?.name[locale]}
        </span>
        <button
          type="button"
          className="text-xs text-neutral-600 hover:text-neutral-900"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
        >
          {open ? t.hide : t.show}
        </button>
      </div>
      {open && (
        <div role="group" aria-label={t.label} className="flex flex-wrap gap-1">
          <button
            type="button"
            onClick={() => choose(0)}
            className="rounded-md border border-black/15 px-2 py-1 text-xs hover:bg-neutral-100"
          >
            {t.current}
          </button>
          {REDESIGN_VARIANTS.map((variant) => (
            <button
              key={variant.n}
              type="button"
              aria-pressed={uiv === variant.n}
              title={variant.name[locale]}
              onClick={() => choose(variant.n)}
              className={cn(
                'rounded-md border px-2 py-1 text-xs',
                uiv === variant.n
                  ? 'border-neutral-900 bg-neutral-900 text-white'
                  : 'border-black/15 hover:bg-neutral-100',
              )}
            >
              {variant.n} · {variant.name[locale]}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
