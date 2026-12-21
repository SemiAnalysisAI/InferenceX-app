'use client';

import { useLocale } from '@/lib/i18n/use-locale';
import { UI_VARIANTS, type UiVariantId } from '@/lib/redesign/ui-variant';
import { cn } from '@/lib/shared/utils';
import { setUiVariant, useUiVariant } from './use-ui-variant';

function handleSelectVariant(next: UiVariantId | null) {
  setUiVariant(next, { updateUrl: true });
}

export function VariantPicker() {
  const variant = useUiVariant();
  const locale = useLocale();

  if (!variant) return null;

  return (
    <aside
      aria-label={locale === 'zh' ? '重设计方案切换器' : 'Redesign variant switcher'}
      data-testid="uiv-variant-picker"
      className="fixed bottom-16 right-3 z-40 hidden items-center gap-1 rounded-full border border-border bg-card/95 p-1 text-xs shadow-lg backdrop-blur lg:bottom-4 lg:flex"
    >
      <span className="px-2 font-medium text-muted-foreground">
        {locale === 'zh' ? '周度曲线' : "The Week's Curve"}
      </span>
      {UI_VARIANTS.map((item) => {
        const active = variant === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => handleSelectVariant(item.id)}
            aria-pressed={active}
            className={cn(
              'rounded-full px-2.5 py-1 font-medium transition-colors',
              active
                ? 'bg-primary text-primary-foreground'
                : 'text-muted-foreground hover:bg-muted hover:text-foreground',
            )}
          >
            {item.shortName[locale]}
          </button>
        );
      })}
      <button
        type="button"
        onClick={() => handleSelectVariant(null)}
        className="rounded-full px-2.5 py-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
      >
        {locale === 'zh' ? '默认站点' : 'Default'}
      </button>
    </aside>
  );
}
