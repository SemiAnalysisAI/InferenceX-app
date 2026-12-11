'use client';

import { X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

import { useReproduce } from '@/hooks/api/use-reproduce';
import { useLocale } from '@/lib/i18n/use-locale';
import {
  parseReproduceLink,
  pointFromReproducePayload,
  type ReproduceLink,
} from '@/lib/reproduce/reproduce-link';

import { ReproduceDrawer } from './ReproduceDrawer';

const STRINGS = {
  en: {
    loading: 'Opening the linked reproduce panel…',
    failed: 'The linked result could not be loaded.',
    dismiss: 'Dismiss',
  },
  zh: {
    loading: '正在打开链接中的复现面板…',
    failed: '无法加载链接中的结果。',
    dismiss: '关闭',
  },
} as const;

/**
 * Opens the reproduce drawer a shared link names (`?reproduce=<id>&reproduce_tab=<tab>`). The
 * point is rebuilt from the stored record, so the link works whatever the charts are showing.
 * Read once on load: drawers opened from a chart afterwards manage the address bar themselves,
 * and one opened while the record loads replaces the link.
 */
export function ReproduceLinkHost() {
  const t = STRINGS[useLocale()];
  const [link, setLink] = useState<ReproduceLink | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => setLink(parseReproduceLink(window.location.search)), []);
  const { data, isError } = useReproduce(link?.id ?? null, link !== null);
  // One point per record: a new object each render would reopen the drawer on its first tab.
  const point = useMemo(() => (data ? pointFromReproducePayload(data) : null), [data]);
  useEffect(() => {
    if (!point) return;
    // A reader who opened a drawer from a chart while the record loaded keeps that one.
    if (document.querySelector('[data-testid="reproduce-drawer"]')) setLink(null);
    else setReady(true);
  }, [point]);
  if (!link) return null;
  if (point && ready) {
    return (
      <ReproduceDrawer
        point={point}
        source="link"
        initialTab={link.tab}
        onClose={() => setLink(null)}
      />
    );
  }
  if (point) return null;
  return (
    <div
      role={isError ? 'alert' : 'status'}
      data-testid="reproduce-link-status"
      className="fixed right-4 bottom-4 z-50 flex items-center gap-2 rounded-md border bg-background px-3 py-2 text-sm shadow-md"
    >
      <span>{isError ? t.failed : t.loading}</span>
      {isError && (
        <button type="button" aria-label={t.dismiss} onClick={() => setLink(null)}>
          <X className="size-4" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
