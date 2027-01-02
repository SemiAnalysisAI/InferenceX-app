'use client';

import { Search } from 'lucide-react';
import { type RefObject, Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';

import { HEADER_ACTION_STYLE } from '@/components/ui/control-styles';
import { track } from '@/lib/analytics/analytics';
import { useDialogCloseTracking } from '@/lib/analytics/use-dialog-close-tracking';
import { useLocale } from '@/lib/i18n/use-locale';
import { cn } from '@/lib/shared/utils';

const loadDialog = () => import('./site-search-dialog');
const SiteSearchDialog = lazy(loadDialog);

const STRINGS = {
  en: { label: 'Search InferenceX' },
  zh: { label: '搜索 InferenceX' },
} as const;

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || /^(?:INPUT|TEXTAREA|SELECT)$/u.test(target.tagName);
}

function saveDataEnabled(): boolean {
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  return connection?.saveData === true;
}

export function SiteSearchButton({
  fallbackFocus,
}: {
  fallbackFocus?: RefObject<HTMLButtonElement | null>;
}) {
  const locale = useLocale();
  const strings = STRINGS[locale];
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  useDialogCloseTracking(open, 'header_search_closed');

  const openSearch = useCallback((method: 'click' | 'shortcut') => {
    setMounted(true);
    setOpen(true);
    track('header_search_opened', { method });
  }, []);

  // Hovering or focusing the button signals intent: load the dialog and its index before the click.
  const warm = useCallback(() => {
    void loadDialog().then((dialog) => {
      if (!saveDataEnabled()) dialog.prefetchSiteSearch(locale);
    });
  }, [locale]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // Autofill dispatches keydown events without a key.
      const isModK = event.key?.toLowerCase() === 'k' && (event.metaKey || event.ctrlKey);
      const isSlash =
        event.key === '/' &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey &&
        !isTypingTarget(event.target);
      if (!isModK && !isSlash) return;
      event.preventDefault();
      if (!open && !document.querySelector('dialog:modal')) openSearch('shortcut');
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, openSearch]);

  return (
    <>
      <button
        ref={trigger}
        type="button"
        data-testid="site-search-toggle"
        aria-label={strings.label}
        aria-haspopup="dialog"
        aria-keyshortcuts="Meta+K Control+K /"
        title={strings.label}
        className={cn(
          HEADER_ACTION_STYLE,
          'size-11 focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground',
        )}
        onClick={() => openSearch('click')}
        onPointerEnter={warm}
        onFocus={warm}
      >
        <Search size={20} aria-hidden />
      </button>
      {mounted && (
        <Suspense fallback={null}>
          <SiteSearchDialog
            open={open}
            onOpenChange={setOpen}
            locale={locale}
            trigger={trigger}
            fallbackFocus={fallbackFocus}
          />
        </Suspense>
      )}
    </>
  );
}
