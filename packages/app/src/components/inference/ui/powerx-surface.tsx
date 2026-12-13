'use client';

import { createContext, useContext } from 'react';

import type { PowerXCompareAxis } from '../powerx/powerx-compare-at';
import type { InferenceData } from '../types';

/**
 * True when the inference chart renders as the dedicated PowerX dashboard tab
 * rather than inside Inference Performance. Lets the shared chart stack swap
 * the generic Y-axis picker for page-level PowerX questions.
 */
export const PowerXSurfaceContext = createContext(false);

/**
 * Compare at: the interactivity Breakdown reads at (`i_at`, default 80 tok/s/user).
 * Chart Config and the Breakdown drill-down move it.
 * Split into value and setter so charts that only write it do not re-render when it changes.
 */
export const CompareTargetContext = createContext<number | null>(null);
export const SetCompareTargetContext = createContext<((value: number | null) => void) | null>(null);
/** The page publishes the range its visible GPUs cover, on the axis Compare at reads. */
export const SetCompareRangeContext = createContext<
  ((range: readonly [number, number] | null, axis?: PowerXCompareAxis) => void) | null
>(null);
/** The axis Compare at reads: interactivity, or the video scenario's X-Axis Metric. */
export const CompareAxisContext = createContext<PowerXCompareAxis>('tokens');
/** The span Compare at is read inside, and the one its slider shows. */
export const CompareBoundsContext = createContext<readonly [number, number] | null>(null);

/**
 * Whether the Breakdown view counts the facility (PUE) overhead. On by default so
 * PowerX shows facility power like the rest of the site; switch it off for IT only.
 */
export const IncludeFacilityContext = createContext(true);
export const SetIncludeFacilityContext = createContext<((value: boolean) => void) | null>(null);

/** The chart's pinned point, or null. */
export const ActivePointContext = createContext<InferenceData | null>(null);
export const SetActivePointContext = createContext<((point: InferenceData | null) => void) | null>(
  null,
);

export function usePowerXSurface(): boolean {
  return useContext(PowerXSurfaceContext);
}

/** Compare at (tok/s/user) on PowerX; null outside PowerX. */
export function usePowerXCompareTarget(): number | null {
  return useContext(CompareTargetContext);
}

/** Setter for the shared comparison interactivity; null outside PowerX. */
export function useSetPowerXCompareTarget(): ((value: number | null) => void) | null {
  return useContext(SetCompareTargetContext);
}

/** Publishes the covered range Compare at clamps into, and the axis it is read on. */
export function useSetPowerXCompareRange():
  | ((range: readonly [number, number] | null, axis?: PowerXCompareAxis) => void)
  | null {
  return useContext(SetCompareRangeContext);
}

/** The axis Compare at reads; `tokens` outside PowerX. */
export function usePowerXCompareAxis(): PowerXCompareAxis {
  return useContext(CompareAxisContext);
}

/** The whole tok/s/user span of the Compare at slider; null outside PowerX. */
export function usePowerXCompareBounds(): readonly [number, number] | null {
  return useContext(CompareBoundsContext);
}

/** Whether breakdown stacks include the facility (PUE) part; always true outside PowerX. */
export function usePowerXIncludeFacility(): boolean {
  return useContext(IncludeFacilityContext);
}

/** Setter for the Include facility switch; null outside PowerX. */
export function useSetPowerXIncludeFacility(): ((value: boolean) => void) | null {
  return useContext(SetIncludeFacilityContext);
}

/** The pinned chart point; null when none is pinned and outside PowerX. */
export function usePowerXActivePoint(): InferenceData | null {
  return useContext(ActivePointContext);
}

/** Pins a point, or releases the pin with null; null outside PowerX. */
export function useSetPowerXActivePoint(): ((point: InferenceData | null) => void) | null {
  return useContext(SetActivePointContext);
}
