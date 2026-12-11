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
 * and a click or key press while the record loads drops the link.
 */
export function ReproduceLinkHost() {
  const t = STRINGS[useLocale()];
  const [link, setLink] = useState<ReproduceLink | null>(null);
  useEffect(() => setLink(parseReproduceLink(window.location.search)), []);
  const { data, isError, isPending } = useReproduce(link?.id ?? null, link !== null);
  // One point per record: a new object each render would reopen the drawer on its first tab.
  const point = useMemo(() => (data ? pointFromReproducePayload(data) : null), [data]);
  // A reader who clicks or presses a key while the record loads (say, to open a chart's drawer,
  // which loads lazily) has moved on: drop the link rather than open a drawer over theirs.
  // Scrolling and panning fire neither, so they keep the link.
  const waiting = link !== null && !point;
  useEffect(() => {
    if (!waiting) return;
    const outside = (event: Event) => {
      const status = document.querySelector('[data-testid="reproduce-link-status"]');
      return !(event.target instanceof Node && status?.contains(event.target));
    };
    const onClick = (event: MouseEvent) => {
      if (outside(event)) setLink(null);
    };
    const onKey = (event: KeyboardEvent) => {
      if ((event.key === 'Enter' || event.key === ' ') && outside(event)) setLink(null);
    };
    document.addEventListener('click', onClick, true);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('click', onClick, true);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [waiting]);
  // Checked once, when the record first arrives: a drawer already open (opened before this host
  // mounted, say) keeps the page. Later refreshes of the record skip the check.
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!point || shown) return;
    if (document.querySelector('[data-testid="reproduce-drawer"]')) setLink(null);
    else setShown(true);
  }, [point, shown]);
  if (!link) return null;
  if (point) {
    if (!shown) return null;
    return (
      <ReproduceDrawer
        point={point}
        source="link"
        initialTab={link.tab}
        onClose={() => setLink(null)}
      />
    );
  }
  // The API answers a result that no longer exists with null rather than an error.
  const failed = isError || (!isPending && !data);
  return (
    <div
      role={failed ? 'alert' : 'status'}
      data-testid="reproduce-link-status"
      className="fixed right-4 bottom-4 z-50 flex items-center gap-2 rounded-md border bg-background px-3 py-2 text-sm shadow-md"
    >
      <span>{failed ? t.failed : t.loading}</span>
      {failed && (
        <button type="button" aria-label={t.dismiss} onClick={() => setLink(null)}>
          <X className="size-4" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
