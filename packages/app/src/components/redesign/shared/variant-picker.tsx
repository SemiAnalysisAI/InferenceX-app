'use client';

import { Check, Layers, RotateCcw, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { useLocale } from '@/lib/i18n/use-locale';
import {
  getUiVariantMeta,
  UI_VARIANTS,
  UIV_QUERY_PARAM,
  type UiVariantId,
} from '@/lib/redesign/variants';
import { cn } from '@/lib/shared/utils';

const COPY = {
  en: {
    buttonLabel: 'Design variant',
    heading: 'Site Redesign Preview',
    currentDesign: 'Current design (v0)',
    close: 'Close variant switcher',
  },
  zh: {
    buttonLabel: '界面方案',
    heading: '界面重设计预览',
    currentDesign: '恢复当前设计 (v0)',
    close: '关闭方案切换器',
  },
} as const;

function buildVariantUrl(target: UiVariantId | '0'): string {
  const url = new URL(window.location.href);
  url.searchParams.set(UIV_QUERY_PARAM, target);
  return `${url.pathname}${url.search}${url.hash}`;
}

function navigateToVariant(target: UiVariantId | '0') {
  window.location.assign(buildVariantUrl(target));
}

/**
 * Floating variant switcher. Rendered ONLY when an active `?uiv=<n>` cookie is set.
 */
export function VariantPicker({ variant }: { variant: UiVariantId }) {
  const locale = useLocale();
  const t = COPY[locale];
  const activeMeta = getUiVariantMeta(variant);
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onMouseDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div
      ref={containerRef}
      data-testid="uiv-picker"
      className="fixed bottom-4 left-4 z-50 flex flex-col items-start gap-2"
    >
      {open && (
        <div
          role="dialog"
          aria-label={t.heading}
          className="w-72 overflow-hidden rounded-xl border border-border/50 bg-popover text-popover-foreground shadow-2xl"
        >
          <div className="flex items-center justify-between border-b border-border/30 px-3.5 py-2.5">
            <span className="text-xs font-semibold text-foreground">{t.heading}</span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label={t.close}
              className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted/40 hover:text-foreground"
            >
              <X className="size-3.5" aria-hidden />
            </button>
          </div>
          <div className="flex max-h-80 flex-col gap-0.5 overflow-y-auto p-1.5">
            {UI_VARIANTS.map((item) => {
              const selected = item.id === variant;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateToVariant(item.id)}
                  className={cn(
                    'flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors',
                    selected
                      ? 'bg-brand/15 text-foreground'
                      : 'text-muted-foreground hover:bg-muted/40 hover:text-foreground',
                  )}
                >
                  <span className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded bg-muted/60 font-mono text-2xs font-semibold text-foreground">
                    v{item.id}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs font-semibold text-foreground">
                      {locale === 'zh' ? item.nameZh : item.name}
                    </span>
                    <span className="block truncate text-2xs text-muted-foreground">
                      {locale === 'zh' ? item.taglineZh : item.tagline}
                    </span>
                  </span>
                  {selected && (
                    <Check className="mt-0.5 size-3.5 shrink-0 text-brand" aria-hidden />
                  )}
                </button>
              );
            })}
          </div>
          <div className="border-t border-border/30 p-1.5">
            <button
              type="button"
              onClick={() => navigateToVariant('0')}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted/40 hover:text-foreground"
            >
              <RotateCcw className="size-3.5" aria-hidden />
              <span>{t.currentDesign}</span>
            </button>
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-label={t.buttonLabel}
        className="inline-flex items-center gap-2 rounded-full border border-border/60 bg-popover/95 px-3 py-1.5 text-xs font-medium text-popover-foreground shadow-lg backdrop-blur-md transition-colors hover:border-brand/60 hover:text-foreground"
      >
        <Layers className="size-3.5 text-brand" aria-hidden />
        <span className="font-mono font-semibold">v{variant}</span>
        <span className="hidden sm:inline">
          {locale === 'zh' ? activeMeta.nameZh : activeMeta.shortName}
        </span>
      </button>
    </div>
  );
}
