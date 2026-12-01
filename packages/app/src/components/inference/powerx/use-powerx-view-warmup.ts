'use client';

import { hashKey, useQueryClient, type QueryKey } from '@tanstack/react-query';
import { useCallback, useEffect, useRef } from 'react';

import type { PowerXView } from '@/components/inference/powerx/powerx-views';
import type { InferenceData, PowerCompare } from '@/components/inference/types';
import { usePowerXActivePoint } from '@/components/inference/ui/powerx-surface';
import {
  parsePowerTimelineParams,
  planPowerTimelineOpening,
  traceKeyForPoint,
} from '@/components/inference/utils/powerTimeline';
import type { QuickFilters } from '@/components/inference/utils/quickFilters';
import { saveDataRequested, speculationAllowed } from '@/components/ui/pointer-intent';
import { powerSeriesQueryOptions } from '@/hooks/api/use-power-series';
import { readUrlParams } from '@/lib/routing/url-state';

/**
 * The lazily loaded views. `ChartDisplay` renders them from these same loaders: a view opens
 * without its loading placeholder only when the import it suspends on has already resolved.
 */
export const POWERX_VIEW_CHUNKS = {
  where: () => import('@/components/inference/ui/PowerAnalysisPanels'),
  time: () => import('@/components/inference/ui/PowerTimeline'),
};
export type WarmablePowerXView = keyof typeof POWERX_VIEW_CHUNKS;

const isLazilyLoaded = (view: PowerXView): view is WarmablePowerXView => view in POWERX_VIEW_CHUNKS;

const openedViews = new Set<PowerXView>();
/**
 * True the first time a lazily loaded view opens, and the caller then switches as a transition:
 * rendered at once, the view would first show its loading placeholder, which React keeps on
 * screen for 300 ms even when the chunk is loaded. Later opens render at once; time-slicing them
 * would only let the frames in between delay the switch.
 */
export function opensForTheFirstTime(view: PowerXView): boolean {
  if (!isLazilyLoaded(view) || openedViews.has(view)) return false;
  openedViews.add(view);
  return true;
}

/** Warms a view; `focus` is the trace a point's "View power trace" would open Over time on. */
export type WarmPowerXView = (view: WarmablePowerXView, focus?: string) => void;

const IDLE_TIMEOUT_MS = 2000;

/** Runs `task` once the frame after the caller's commit has painted and the main thread is idle. */
function afterPaintWhenIdle(task: () => void): () => void {
  let idle = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const frame = requestAnimationFrame(() => {
    if (typeof window.requestIdleCallback === 'function') {
      idle = window.requestIdleCallback(task, { timeout: IDLE_TIMEOUT_MS });
    } else {
      timer = setTimeout(task, 200);
    }
  });
  return () => {
    cancelAnimationFrame(frame);
    if (idle) window.cancelIdleCallback(idle);
    clearTimeout(timer);
  };
}

/**
 * Props that warm `view` when the user shows intent on an element. As on `IntentPrefetchLink`,
 * hover does not count with Save-Data on; focus and touch do.
 */
export function powerXViewIntent(warm: WarmPowerXView | undefined, view: PowerXView) {
  if (!warm || !isLazilyLoaded(view)) return {};
  return {
    onMouseEnter: () => {
      if (!saveDataRequested()) warm(view);
    },
    onFocus: () => warm(view),
    onTouchStart: () => warm(view),
  };
}

export interface PowerXViewWarmupInput {
  /** The PowerX chart is drawn from loaded rows; nothing is warmed before that. */
  ready: boolean;
  /**
   * The rows the Over time view would plot under `compare` and the hardware it would show. Null
   * when only the open view can tell; its traces are then not warmed.
   */
  timeline: (compare: PowerCompare) => {
    rows: readonly InferenceData[];
    shownHwTypes: ReadonlySet<string>;
  } | null;
  /** The power comparison on screen: "View power trace" keeps it, the Over time tab clears it. */
  compare: PowerCompare;
  precisions: readonly string[];
  quickFilters: QuickFilters;
}

/**
 * Warms the traces "View power trace" opens Over time on, once a point is pinned and its details
 * offer the action. Like pointer prediction, it stands down with Save-Data on and on slow links.
 */
export function PinnedPowerTraceWarmup({ warm }: { warm: WarmPowerXView }): null {
  const active = usePowerXActivePoint();
  const traceKey = active?.source === 'pinned' ? traceKeyForPoint(active.point) : null;
  useEffect(() => {
    if (traceKey && speculationAllowed()) warm('time', traceKey);
  }, [traceKey, warm]);
  return null;
}

/**
 * Brings the lazily loaded PowerX views within one render of a click: their chunks, and the traces
 * the Over time view requests when it opens. Runs once the chart has painted and the main thread
 * is idle, and on intent through the returned callback. The view still revalidates what it reads
 * when it opens.
 *
 * Warmed traces that no view reads are dropped when a later plan of the same kind (the tab's, or
 * a focused trace's) no longer includes them, and requests still in flight are aborted as soon as
 * a change of rows or filters takes them out of the plan. The cache so holds at most one unread
 * plan of each kind.
 */
export function usePowerXViewWarmup({
  ready,
  timeline,
  compare,
  precisions,
  quickFilters,
}: PowerXViewWarmupInput): WarmPowerXView {
  const queryClient = useQueryClient();
  const warmed = useRef(new Map<string, { queryKey: QueryKey; focused: boolean }>());

  /** Drops the warmed traces `stale` picks, unless a view is reading them. */
  const dropUnread = useCallback(
    (stale: (hash: string, focused: boolean, loading: boolean) => boolean) => {
      const cache = queryClient.getQueryCache();
      for (const [hash, { queryKey, focused }] of warmed.current) {
        const query = cache.find({ queryKey });
        if (query?.isActive()) continue;
        if (!stale(hash, focused, query?.state.fetchStatus === 'fetching')) continue;
        warmed.current.delete(hash);
        void queryClient.cancelQueries({ queryKey, exact: true });
        queryClient.removeQueries({ queryKey, exact: true });
      }
    },
    [queryClient],
  );

  /** The requests Over time sends when it opens, by query hash; null when only the view can tell. */
  const openingPlan = useCallback(
    (focus?: string) => {
      const opened = ready ? timeline(focus ? compare : 'none') : null;
      if (!opened) return null;
      const { requests, bucketSeconds } = planPowerTimelineOpening({
        ...opened,
        precisions,
        quickFilters,
        view: parsePowerTimelineParams(readUrlParams()),
        focus: focus ?? null,
      });
      return new Map(
        requests.map((request) => {
          const options = powerSeriesQueryOptions(request, bucketSeconds);
          return [hashKey(options.queryKey), options] as const;
        }),
      );
    },
    [ready, timeline, compare, precisions, quickFilters],
  );

  const warm = useCallback<WarmPowerXView>(
    (view, focus) => {
      if (!ready) return;
      POWERX_VIEW_CHUNKS[view]().catch(() => {});
      const plan = view === 'time' ? openingPlan(focus) : null;
      if (!plan) return;
      const focused = focus !== undefined;
      dropUnread((hash, ofFocus) => ofFocus === focused && !plan.has(hash));
      for (const [hash, options] of plan) {
        if (queryClient.getQueryState(options.queryKey)) continue;
        warmed.current.set(hash, { queryKey: options.queryKey, focused });
        // A failed warm-up leaves nothing behind: the view requests it again and shows the error.
        queryClient.fetchQuery(options).catch(() => dropUnread((failed) => failed === hash));
      }
    },
    [ready, openingPlan, queryClient, dropUnread],
  );

  useEffect(() => {
    // The rows or filters changed: requests still in flight that Over time no longer sends are
    // aborted. A view switch leaves them in its plan, and the view takes them over as it opens.
    let plan: ReturnType<typeof openingPlan> | undefined;
    dropUnread((hash, _focused, loading) => {
      if (!loading) return false;
      if (plan === undefined) plan = openingPlan();
      return !plan?.has(hash);
    });
    if (!ready) return undefined;
    let cancelScheduled: (() => void) | undefined;
    const schedule = () => {
      if (cancelScheduled || !speculationAllowed()) return;
      cancelScheduled = afterPaintWhenIdle(() => {
        cancelScheduled = undefined;
        // Hidden since it was scheduled: the next `visibilitychange` schedules it again.
        if (!speculationAllowed()) return;
        warm('where');
        warm('time');
      });
    };
    schedule();
    document.addEventListener('visibilitychange', schedule);
    return () => {
      document.removeEventListener('visibilitychange', schedule);
      cancelScheduled?.();
    };
  }, [ready, openingPlan, warm, dropUnread]);
  useEffect(() => () => dropUnread(() => true), [dropUnread]);

  return warm;
}
