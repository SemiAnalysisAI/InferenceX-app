'use client';

import { useEffect, useMemo, useState } from 'react';

import { useReproduce } from '@/hooks/api/use-reproduce';
import {
  parseReproduceLink,
  pointFromReproducePayload,
  type ReproduceLink,
} from '@/lib/reproduce/reproduce-link';

import { ReproduceDrawer } from './ReproduceDrawer';

/**
 * Opens the reproduce drawer a shared link names (`?reproduce=<id>&reproduce_tab=<tab>`). The
 * point is rebuilt from the stored record, so the link works whatever the charts are showing.
 * Read once on load: drawers opened from a chart afterwards manage the address bar themselves.
 */
export function ReproduceLinkHost() {
  const [link, setLink] = useState<ReproduceLink | null>(null);
  useEffect(() => setLink(parseReproduceLink(window.location.search)), []);
  const { data } = useReproduce(link?.id ?? null, link !== null);
  // One point per record: a new object each render would reopen the drawer on its first tab.
  const point = useMemo(() => (data ? pointFromReproducePayload(data) : null), [data]);
  if (!link || !point) return null;
  return (
    <ReproduceDrawer
      point={point}
      source="link"
      initialTab={link.tab}
      onClose={() => setLink(null)}
    />
  );
}
