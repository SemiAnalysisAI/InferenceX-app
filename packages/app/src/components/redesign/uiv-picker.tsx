'use client';

import { Check, Palette, X } from 'lucide-react';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';

import { track } from '@/lib/analytics/analytics';
import { isEmbedPathname } from '@/lib/embed/embed-route';
import { useLocale } from '@/lib/i18n/use-locale';
import { UIV_PARAM, UIV_VARIANTS, type Uiv } from '@/lib/redesign/uiv';
import { setUiv, useUiv } from '@/lib/redesign/use-uiv';
import { cn } from '@/lib/shared/utils';

const STRINGS = {
  en: {
    label: 'Design variant',
    current: 'Current design',
    open: 'Switch design variant',
    close: 'Close',
    preview: 'Preview',
  },
  zh: {
    label: '设计方案',
    current: '当前线上设计',
    open: '切换设计方案',
    close: '关闭',
    preview: '预览',
  },
} as const;

/**
 * Floating switcher for the redesign variants. It renders nothing until a variant cookie is
 * set, so the production site never shows it.
 */
export function UivPicker() {
  const uiv = useUiv();
  const locale = useLocale();
  const pathname = usePathname() ?? '/';
  const [open, setOpen] = useState(false);
  const t = STRINGS[locale];

  // The prepaint script has already stored `?uiv=`; drop it so a reload keeps later choices.
  useEffect(() => {
    const url = new URL(window.location.href);
    if (!url.searchParams.has(UIV_PARAM)) return;
    url.searchParams.delete(UIV_PARAM);
    window.history.replaceState(window.history.state, '', url);
  }, [pathname]);

  if (uiv === 0 || isEmbedPathname(pathname)) return null;
  const active = UIV_VARIANTS.find((variant) => variant.id === uiv);
  const choose = (next: Uiv) => {
    track('uiv_variant_selected', { variant: next });
    setUiv(next);
    setOpen(false);
    window.scrollTo({ top: 0 });
  };
  const options: { id: Uiv; name: string }[] = [
    { id: 0, name: t.current },
    ...UIV_VARIANTS.map((variant) => ({
      id: variant.id,
      name: locale === 'zh' ? variant.nameZh : variant.name,
    })),
  ];

  return (
    <div
      data-testid="uiv-picker"
      data-uiv-picker
      className="fixed bottom-4 left-1/2 z-[70] flex -translate-x-1/2 flex-col items-center gap-2 font-sans text-sm text-white"
    >
      {open && (
        <div
          role="group"
          aria-label={t.label}
          className="flex w-60 flex-col gap-0.5 rounded-xl border border-white/15 bg-neutral-900 p-1.5 shadow-2xl"
        >
          <div className="flex items-center justify-between px-2.5 py-1.5 text-xs font-medium text-white/60">
            {t.label}
            <button
              type="button"
              aria-label={t.close}
              onClick={() => setOpen(false)}
              className="inline-flex size-7 cursor-pointer items-center justify-center rounded-md hover:bg-white/10"
            >
              <X aria-hidden className="size-4" />
            </button>
          </div>
          {options.map((option) => (
            <button
              key={option.id}
              type="button"
              aria-pressed={option.id === uiv}
              data-testid={`uiv-option-${option.id}`}
              onClick={() => choose(option.id)}
              className={cn(
                'flex min-h-10 cursor-pointer items-center gap-2.5 rounded-md px-2.5 text-left transition-colors hover:bg-white/10',
                option.id === uiv && 'bg-white/15',
              )}
            >
              <span className="w-5 text-xs text-white/55 tabular-nums">{option.id}</span>
              <span className="grow">{option.name}</span>
              {option.id === uiv && <Check aria-hidden className="size-4" />}
            </button>
          ))}
        </div>
      )}
      <button
        type="button"
        aria-expanded={open}
        aria-label={t.open}
        data-testid="uiv-picker-toggle"
        onClick={() => setOpen((value) => !value)}
        className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-full border border-white/15 bg-neutral-900 px-3.5 font-medium shadow-xl transition-colors hover:bg-neutral-800"
      >
        <Palette aria-hidden className="size-4" />
        <span className="hidden text-white/60 sm:inline">{t.preview}</span>
        <span className="tabular-nums">{uiv}</span>
        <span className="hidden sm:inline">{locale === 'zh' ? active?.nameZh : active?.name}</span>
      </button>
    </div>
  );
}
