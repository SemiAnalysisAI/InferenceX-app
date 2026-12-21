'use client';

import { usePathname, useSearchParams } from 'next/navigation';
import { useState } from 'react';

import { isZhPathname } from '@/lib/i18n/i18n';
import { UI_VARIANT_QUERY_KEY, UI_VARIANTS, uiVariantInfo } from '@/lib/redesign/ui-variant';
import { cn } from '@/lib/shared/utils';

/**
 * Floating switcher for reviewers: one button per variant plus "Off", which clears the cookie and
 * returns to the shipped design. It only mounts when a variant cookie is set.
 */
export function VariantPicker({ variant }: { variant: number }) {
  const pathname = usePathname() ?? '/';
  const searchParams = useSearchParams();
  const [open, setOpen] = useState(false);
  const isZh = isZhPathname(pathname);
  const current = uiVariantInfo(variant);

  const hrefFor = (id: number) => {
    const params = new URLSearchParams(searchParams?.toString() ?? '');
    params.set(UI_VARIANT_QUERY_KEY, String(id));
    return `${pathname}?${params.toString()}`;
  };

  const label = current ? `v${current.id} ${isZh ? current.nameZh : current.name}` : '';

  return (
    <div
      data-testid="uiv-picker"
      data-uiv-picker
      className={cn('fixed right-3 bottom-3 z-[60] flex flex-col items-end gap-2', 'print:hidden')}
    >
      {open && (
        <div
          role="group"
          aria-label={isZh ? '界面方案切换' : 'UI variant switcher'}
          className="flex flex-col gap-1 rounded-xl border border-border/60 bg-card/98 p-2 shadow-xl backdrop-blur-md"
        >
          {UI_VARIANTS.map((item) => (
            <a
              key={item.id}
              href={hrefFor(item.id)}
              data-testid={`uiv-option-${item.id}`}
              aria-current={item.id === variant ? 'true' : undefined}
              className={cn(
                'flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors',
                item.id === variant
                  ? 'bg-brand-fill text-primary-foreground'
                  : 'text-muted-foreground hover:bg-muted/50 hover:text-foreground',
              )}
            >
              <span className="w-4 text-center tabular-nums">{item.id}</span>
              <span>{isZh ? item.nameZh : item.name}</span>
            </a>
          ))}
          <a
            href={hrefFor(0)}
            data-testid="uiv-option-0"
            className="mt-1 flex items-center gap-2 rounded-lg border-t border-border/40 px-2.5 pt-2 pb-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            <span className="w-4 text-center">×</span>
            <span>{isZh ? '当前设计' : 'Current design'}</span>
          </a>
        </div>
      )}
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        data-testid="uiv-picker-toggle"
        className="flex items-center gap-2 rounded-full border border-border/60 bg-card/95 px-3 py-2 text-xs font-semibold text-foreground shadow-lg backdrop-blur-md hover:bg-card"
      >
        <span className="inline-flex size-4 items-center justify-center rounded-full bg-brand-fill text-3xs text-primary-foreground tabular-nums">
          {variant}
        </span>
        <span className="max-sm:sr-only">{label}</span>
        <span aria-hidden className="text-muted-foreground">
          {open ? '▾' : '▴'}
        </span>
      </button>
    </div>
  );
}
