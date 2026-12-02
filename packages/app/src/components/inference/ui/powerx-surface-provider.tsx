'use client';

import { useMemo, useState, type ReactNode } from 'react';

import { readUrlParams, writeUrlParams } from '@/lib/routing/url-state';

import type { InferenceData } from '../types';

import {
  parsePowerXCompareAt,
  POWERX_COMPARE_AT_DEFAULT,
  resolvePowerXCompareAt,
} from '../powerx/powerx-compare-at';
import {
  ActivePointContext,
  CompareTargetContext,
  IncludeFacilityContext,
  PowerXSurfaceContext,
  SetActivePointContext,
  SetCompareRangeContext,
  SetCompareTargetContext,
  SetIncludeFacilityContext,
} from './powerx-surface';

export function PowerXSurfaceProvider({ children }: { children: ReactNode }) {
  const [stored, setStored] = useState<{ value: number; explicit: boolean }>(() => {
    const raw = readUrlParams().i_at;
    return { value: parsePowerXCompareAt(raw), explicit: Boolean(raw) };
  });
  const [range, setRangeState] = useState<readonly [number, number] | null>(null);
  const setRange = useMemo(
    () => (next: readonly [number, number] | null) =>
      setRangeState((current) =>
        current?.[0] === next?.[0] && current?.[1] === next?.[1] ? current : next,
      ),
    [],
  );
  const target = resolvePowerXCompareAt(stored.value, stored.explicit, range);
  // A pick is explicit and lands in `i_at`; `null` returns to the (clamped) default.
  const setTarget = useMemo(
    () => (value: number | null) => {
      const next = parsePowerXCompareAt(
        value === null ? String(POWERX_COMPARE_AT_DEFAULT) : String(value),
      );
      setStored({ value: next, explicit: value !== null });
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
                    {children}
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
