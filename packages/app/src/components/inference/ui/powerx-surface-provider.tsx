'use client';

import { useMemo, useState, type ReactNode } from 'react';

import { readUrlParams, writeUrlParams } from '@/lib/routing/url-state';

import type { InferenceData } from '../types';

import {
  parsePowerXCompareAt,
  POWERX_COMPARE_AT_DEFAULT,
  powerXCompareAtBounds,
} from '../powerx/powerx-compare-at';
import {
  ActivePointContext,
  CompareBoundsContext,
  CompareTargetContext,
  IncludeFacilityContext,
  PowerXSurfaceContext,
  SetActivePointContext,
  SetCompareRangeContext,
  SetCompareTargetContext,
  SetIncludeFacilityContext,
} from './powerx-surface';

export function PowerXSurfaceProvider({ children }: { children: ReactNode }) {
  const [stored, setStored] = useState(() => parsePowerXCompareAt(readUrlParams().i_at));
  const [range, setRangeState] = useState<readonly [number, number] | null>(null);
  const setRange = useMemo(
    () => (next: readonly [number, number] | null) =>
      setRangeState((current) =>
        current?.[0] === next?.[0] && current?.[1] === next?.[1] ? current : next,
      ),
    [],
  );
  // One value for the slider, the field and every tab: `i_at` inside the slider's span. The
  // clamp is never written back, so the pick returns when the covered range reaches it.
  const bounds = useMemo(() => powerXCompareAtBounds(range), [range]);
  const target = Math.min(bounds[1], Math.max(bounds[0], stored));
  // A pick lands in `i_at`; `null` returns to the default.
  const setTarget = useMemo(
    () => (value: number | null) => {
      const next = parsePowerXCompareAt(
        value === null ? String(POWERX_COMPARE_AT_DEFAULT) : String(value),
      );
      setStored(next);
      writeUrlParams({ i_at: value === null ? '' : String(next) });
    },
    [],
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
                      {children}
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
