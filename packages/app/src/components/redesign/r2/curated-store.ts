'use client';

import { useSyncExternalStore } from 'react';

/**
 * The Leaderboard First view draws at most five series: one featured in its vendor color, the rest
 * muted. The chart components resolve every series color through `useThemeColors`, so the curated
 * set lives in one small external store they can read instead of prop-drilling through three
 * wrappers.
 */
export interface CuratedSeriesState {
  /** True while the page curates its own selection; false once a reader asks for every series. */
  curated: boolean;
  /** Hardware key drawn in full color. */
  featured: string | null;
  /** Hardware keys drawn muted. */
  muted: readonly string[];
  /** Series drawn, curated or not. */
  drawn: number;
  /** Series available for the current selection. */
  total: number;
}

const EMPTY: CuratedSeriesState = {
  curated: true,
  featured: null,
  muted: [],
  drawn: 0,
  total: 0,
};

let state: CuratedSeriesState = EMPTY;
const listeners = new Set<() => void>();

export function curatedState(): CuratedSeriesState {
  return state;
}

export function isSeriesMuted(key: string): boolean {
  return state.curated && state.muted.includes(key);
}

/** A real color, not a CSS variable: canvas points cannot resolve `var(...)`. */
export function mutedSeriesColor(): string {
  if (typeof document === 'undefined') return '#9aa1a9';
  return document.documentElement.classList.contains('dark') ? '#7d858f' : '#a8aeb6';
}

export function setCuratedSeries(next: Partial<CuratedSeriesState>): void {
  const merged: CuratedSeriesState = { ...state, ...next };
  const same =
    merged.curated === state.curated &&
    merged.featured === state.featured &&
    merged.drawn === state.drawn &&
    merged.total === state.total &&
    merged.muted.length === state.muted.length &&
    merged.muted.every((key, index) => key === state.muted[index]);
  if (same) return;
  state = merged;
  for (const listener of listeners) listener();
}

export function resetCuratedSeries(): void {
  setCuratedSeries(EMPTY);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function snapshot(): CuratedSeriesState {
  return state;
}

export function useCuratedSeries(): CuratedSeriesState {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}
