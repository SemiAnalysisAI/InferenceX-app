'use client';

import { useCallback, useEffect, useMemo } from 'react';

import { track } from '@/lib/analytics/analytics';
import {
  layerHighlightOn,
  sameLayerTarget,
  type PowerLayerHighlight,
  type PowerLayerTarget,
} from '../utils/power-breakdown';

interface PowerLayerHighlightControls {
  highlight: PowerLayerHighlight | null;
  /**
   * Hover start (a band, or a part with its band) or end (`null`); ignored while pinned.
   * `chip` is the chip hovered, when it is not the one the controls were made for.
   */
  hover: (target: PowerLayerTarget | null, chip?: string) => void;
  /** Pins the target, or unpins it when it is the pinned one. */
  togglePin: (target: PowerLayerTarget) => void;
  /** Drops a pinned target (Escape, plot background). A plain hover is left alone. */
  unpin: () => void;
}

/**
 * Which breakdown band the viewer is telling apart, shared by the legends,
 * the stacked plot, the chip comparison and the parts list. A hover on a chip
 * (`chip`: its bar, or its drill-down) lights the band on that chip alone; a
 * legend hover and a pin light it everywhere. A parts-list row drives it
 * through its component (`partTarget`), which lights the row and raises its
 * band; the plot and the legends drive it by band alone (`bandTarget`).
 * The Breakdown view lifts the state above the panels. Escape unpins.
 */
export function usePowerLayerHighlight(
  highlight: PowerLayerHighlight | null,
  set: (next: PowerLayerHighlight | null) => void,
  chip?: string,
): PowerLayerHighlightControls {
  const hover = useCallback(
    (target: PowerLayerTarget | null, on = chip) => {
      if (highlight?.pinned) return;
      if (target === null) {
        if (highlight !== null) set(null);
        return;
      }
      if (sameLayerTarget(highlight, target) && highlight?.chip === on) return;
      set({ ...target, chip: on, pinned: false });
      // A part row reports its own event; the plot and the legends report the band.
      if (target.category === null) {
        track('powerx_breakdown_layer_highlighted', { band: target.band, pinned: false });
      }
    },
    [highlight, set, chip],
  );
  const togglePin = useCallback(
    (target: PowerLayerTarget) => {
      if (highlight?.pinned && sameLayerTarget(highlight, target)) {
        set(null);
        return;
      }
      set({ ...target, pinned: true });
      if (target.category === null) {
        track('powerx_breakdown_layer_highlighted', { band: target.band, pinned: true });
      }
    },
    [highlight, set],
  );
  const unpin = useCallback(() => {
    if (highlight?.pinned) set(null);
  }, [highlight, set]);
  const pinned = highlight?.pinned === true;
  useEffect(() => {
    if (!pinned) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') set(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pinned, set]);
  // The controls of one chip (the drill-down) show only what lights on that chip.
  const shown = chip === undefined ? highlight : layerHighlightOn(highlight, chip);
  return useMemo(
    () => ({ highlight: shown, hover, togglePin, unpin }),
    [shown, hover, togglePin, unpin],
  );
}
