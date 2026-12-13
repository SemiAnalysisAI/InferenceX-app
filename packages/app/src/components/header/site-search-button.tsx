'use client';

import { Search } from 'lucide-react';
import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';

import { HEADER_ACTION_STYLE } from '@/components/ui/control-styles';
import { track } from '@/lib/analytics/analytics';
import { useDialogCloseTracking } from '@/lib/analytics/use-dialog-close-tracking';
import { useLocale } from '@/lib/i18n/use-locale';
import { cn } from '@/lib/shared/utils';

const loadDialog = () => import('./site-search-dialog');
const SiteSearchDialog = lazy(() =>
  loadDialog().then((module) => ({ default: module.SiteSearchDialog })),
);

const STRINGS = {
  en: { label: 'Search InferenceX' },
  zh: { label: '搜索 InferenceX' },
} as const;

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || /^(?:INPUT|TEXTAREA|SELECT)$/u.test(target.tagName);
}

export function SiteSearchButton() {
  const locale = useLocale();
  const strings = STRINGS[locale];
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  useDialogCloseTracking(open, 'header_search_closed');

  const openSearch = useCallback((method: 'click' | 'shortcut') => {
    const active = document.activeElement;
    opener.current =
      method === 'shortcut' && active instanceof HTMLElement && active !== document.body
        ? active
        : trigger.current;
    setMounted(true);
    setOpen(true);
    track('header_search_opened', { method });
  }, []);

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
      if (!open) openSearch('shortcut');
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
        onPointerEnter={() => void loadDialog()}
        onFocus={() => void loadDialog()}
      >
        <Search size={20} aria-hidden />
      </button>
      {mounted && (
        <Suspense fallback={null}>
          <SiteSearchDialog
            open={open}
            onOpenChange={setOpen}
            locale={locale}
            restoreFocus={() =>
              (opener.current?.isConnected ? opener.current : trigger.current)?.focus({
                preventScroll: true,
              })
            }
          />
        </Suspense>
      )}
    </>
  );
}
