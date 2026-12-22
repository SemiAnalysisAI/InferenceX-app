'use client';

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { initialPowerTimelineRequests } from '@/lib/prefetch/powerx-start';
import { readUrlParams, writeUrlParams } from '@/lib/routing/url-state';

import type { InferenceData } from '../types';

import {
  parsePowerXCompareAt,
  POWERX_COMPARE_AT_DEFAULT,
  powerXCompareAtBounds,
  roundVideoCompareAt,
  videoCompareAtBounds,
  videoCompareAtDefault,
  type PowerXCompareAxis,
} from '../powerx/powerx-compare-at';
import {
  ActivePointContext,
  CompareAxisContext,
  CompareBoundsContext,
  CompareTargetContext,
  IncludeFacilityContext,
  PowerXSurfaceContext,
  SetActivePointContext,
  SetCompareRangeContext,
  SetCompareTargetContext,
  SetIncludeFacilityContext,
} from './powerx-surface';
import { prepareTimeline, discardInitialReads } from './PowerTimelineLoader';

// Page code arrives before hydration. If startup fails the mounted loader still fetches.
if (typeof window !== 'undefined') {
  try {
    prepareTimeline(initialPowerTimelineRequests());
  } catch {
    // Inaccessible storage or unexpected data must not prevent normal startup.
  }
}

export function PowerXSurfaceProvider({ children }: { children: ReactNode }) {
  useEffect(() => discardInitialReads, []);
  const [stored, setStored] = useState(() => parsePowerXCompareAt(readUrlParams().i_at));
  const [storedVideo, setStoredVideo] = useState(() => Number(readUrlParams().i_vat) || null);
  const [published, setPublished] = useState<{
    range: readonly [number, number] | null;
    axis: PowerXCompareAxis;
  }>({ range: null, axis: 'tokens' });
  const axisRef = useRef<PowerXCompareAxis>('tokens');
  const setRange = useMemo(
    () =>
      (next: readonly [number, number] | null, axis: PowerXCompareAxis = 'tokens') => {
        // A video pick is in its axis' unit: another X-Axis Metric starts from its default.
        if (axisRef.current !== 'tokens' && axisRef.current !== axis) {
          setStoredVideo(null);
          writeUrlParams({ i_vat: '' });
        }
        axisRef.current = axis;
        setPublished((current) =>
          current.axis === axis &&
          current.range?.[0] === next?.[0] &&
          current.range?.[1] === next?.[1]
            ? current
            : { range: next, axis },
        );
      },
    [],
  );
  const { range, axis } = published;
  // One value for the slider, the field and every tab: `i_at` inside the slider's span. The
  // clamp is never written back, so the pick returns when the covered range reaches it.
  // Video reads `i_vat` inside its covered range, defaulting to the range's geometric middle.
  const videoBounds = useMemo(
    () => (axis === 'tokens' ? null : videoCompareAtBounds(range, axis)),
    [range, axis],
  );
  const bounds = useMemo(
    () => videoBounds ?? powerXCompareAtBounds(axis === 'tokens' ? range : null),
    [videoBounds, axis, range],
  );
  const target =
    axis === 'tokens'
      ? Math.min(bounds[1], Math.max(bounds[0], stored))
      : videoBounds &&
        Math.min(
          videoBounds[1],
          Math.max(videoBounds[0], storedVideo ?? videoCompareAtDefault(videoBounds, axis)),
        );
  // A pick lands in `i_at` (or `i_vat` on a video axis); `null` returns to the default.
  const setTarget = useMemo(
    () => (value: number | null) => {
      if (axis !== 'tokens') {
        const next = value === null ? null : roundVideoCompareAt(value, axis);
        setStoredVideo(next);
        writeUrlParams({ i_vat: next === null ? '' : String(next) });
        return;
      }
      const next = parsePowerXCompareAt(
        value === null ? String(POWERX_COMPARE_AT_DEFAULT) : String(value),
      );
      setStored(next);
      writeUrlParams({ i_at: value === null ? '' : String(next) });
    },
    [axis],
  );
  const [includeFacility, setIncludeFacility] = useState(true);
  const [activePoint, setActivePoint] = useState<InferenceData | null>(null);
  return (
    <PowerXSurfaceContext.Provider value>
      <SetCompareTargetContext.Provider value={setTarget}>
        <SetCompareRangeContext.Provider value={setRange}>
          <CompareTargetContext.Provider value={target}>
            <SetIncludeFacilityContext.Provider value={setIncludeFacility}>
              <IncludeFacilityContext.Provider value={includeFacility}>
                <SetActivePointContext.Provider value={setActivePoint}>
                  <ActivePointContext.Provider value={activePoint}>
                    <CompareBoundsContext.Provider value={bounds}>
                      <CompareAxisContext.Provider value={axis}>
                        {children}
                      </CompareAxisContext.Provider>
                    </CompareBoundsContext.Provider>
                  </ActivePointContext.Provider>
                </SetActivePointContext.Provider>
              </IncludeFacilityContext.Provider>
            </SetIncludeFacilityContext.Provider>
          </CompareTargetContext.Provider>
        </SetCompareRangeContext.Provider>
      </SetCompareTargetContext.Provider>
    </PowerXSurfaceContext.Provider>
  );
}
