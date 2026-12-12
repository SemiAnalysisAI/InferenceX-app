'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { historyIncomplete, VIDEO_HISTORY_MAX_PAGES, type VideoHistoryPage } from './history';
import { namedRunPoints } from './points';
import { dashboardPoints } from './preview-points';
import type { VideoHistoryData } from './initial-data';

/** Where the named run's overlay comes from; `live` is an unstored run read from GitHub. */
type NamedRunSource = 'none' | 'pending' | 'history' | 'live';

/** One read of `VIDEO_HISTORY_MAX_PAGES` History pages starting at `page`. */
export async function readHistory(page: number, signal: AbortSignal) {
  const response = await fetch(
    `/api/video-runs?format=history&page=${page}&pages=${VIDEO_HISTORY_MAX_PAGES}`,
    { signal, cache: 'no-store' },
  );
  if (!response.ok) throw new Error(`Published history HTTP ${response.status}`);
  const data = (await response.json()) as VideoHistoryPage;
  if (data.schemaVersion !== 1 || !Array.isArray(data.entries))
    throw new Error('Unsupported published history projection');
  return { data, response };
}

/**
 * `pending` means the server is still streaming the cohort for this render, so
 * the browser shows the loading state without starting its own read.
 */
export function useVideoPoints(
  runId: string | null,
  initial?: VideoHistoryData | null,
  pending = false,
) {
  const [pages, setPages] = useState<VideoHistoryPage[]>(initial?.pages ?? []);
  const [loading, setLoading] = useState(pending || !initial);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [replay, setReplay] = useState(initial?.replay ?? false);
  const [attempt, setAttempt] = useState(0);
  const [live, setLive] = useState<{
    key: string;
    page: VideoHistoryPage | null;
    error: string | null;
  } | null>(null);
  useEffect(() => {
    if (pending || (initial && attempt === 0)) return;
    const controller = new AbortController();
    setLoading(true);
    setLoadError(null);
    (async () => {
      const { data, response } = await readHistory(1, controller.signal);
      if (controller.signal.aborted) return;
      setPages([data]);
      setReplay(response.headers.get('x-videogenx-replay') === '1');
      // Entries whose index or approval read failed are missing or unapproved; keep what
      // arrived and leave the retry offered.
      if (historyIncomplete(response)) throw new Error('Published history incomplete');
    })()
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setLoadError(error instanceof Error ? error.message : String(error));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [attempt, initial, pending]);
  const points = useMemo(() => dashboardPoints(pages), [pages]);
  // The dashboard's read keeps one latest source per deployment beyond its window, so the earlier
  // runs of a deployment are read after it, for repeatability only. A failed or partial read
  // leaves them unknown; they count only beside the read they followed, so a retry drops them.
  const [earlier, setEarlier] = useState<{
    after: VideoHistoryPage;
    pages: VideoHistoryPage[];
  } | null>(null);
  const last = loading || loadError ? undefined : pages.at(-1);
  useEffect(() => {
    if (!last) return;
    const controller = new AbortController();
    (async () => {
      const read: VideoHistoryPage[] = [];
      for (let page = last.nextPage; page !== null;) {
        const { data, response } = await readHistory(page, controller.signal);
        if (historyIncomplete(response)) return;
        read.push(data);
        page = data.nextPage !== null && data.nextPage > page ? data.nextPage : null;
      }
      if (!controller.signal.aborted) setEarlier({ after: last, pages: read });
    })().catch(() => null);
    return () => controller.abort();
  }, [last]);
  const published = useMemo(
    () =>
      earlier && earlier.after === last ? dashboardPoints([...pages, ...earlier.pages]) : null,
    [pages, earlier, last],
  );
  const storedNamed = useMemo(() => namedRunPoints(pages, runId), [pages, runId]);
  const readLive = !loading && !loadError && storedNamed.length === 0 && runId !== null;
  // Retry and reselecting a dismissed run read again, so a transient failure is not final.
  const liveKey = runId === null ? null : `${attempt}:${runId}`;
  if (runId === null && live !== null) setLive(null);
  useEffect(() => {
    if (!readLive || runId === null || liveKey === null || live?.key === liveKey) return;
    const controller = new AbortController();
    (async () => {
      const response = await fetch(`/api/video-runs?run=${encodeURIComponent(runId)}&format=live`, {
        signal: controller.signal,
        cache: 'no-store',
      });
      if (!response.ok) throw new Error(`Named run HTTP ${response.status}`);
      const data = (await response.json()) as VideoHistoryPage;
      if (data.schemaVersion !== 1 || !Array.isArray(data.entries))
        throw new Error('Unsupported named run projection');
      return { page: data, error: null };
    })()
      .catch((error: unknown) => ({
        page: null,
        error: error instanceof Error ? error.message : String(error),
      }))
      .then((read) => {
        if (!controller.signal.aborted) setLive({ key: liveKey, ...read });
      });
    return () => controller.abort();
  }, [readLive, live?.key, liveKey, runId]);
  const liveRead = readLive && live?.key === liveKey ? live : null;
  const livePage = liveRead?.page ?? null;
  const namedPoints = useMemo(
    () => (livePage ? namedRunPoints([livePage], runId) : storedNamed),
    [livePage, runId, storedNamed],
  );
  let namedSource: NamedRunSource = 'none';
  if (storedNamed.length > 0) namedSource = 'history';
  else if (runId !== null && (loading || (readLive && live?.key !== liveKey)))
    namedSource = 'pending';
  else if (namedPoints.length > 0) namedSource = 'live';
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return {
    points,
    /** Every approved point of the whole History, earlier runs included; null until it is read. */
    published,
    namedPoints,
    namedSource,
    loading,
    error: loadError ?? liveRead?.error ?? null,
    replay,
    retry,
  };
}
