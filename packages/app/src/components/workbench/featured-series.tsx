'use client';

import { useEffect, type RefObject } from 'react';

import type { InferenceData } from '@/components/inference/types';
import { canvasPointLayerOf } from '@/lib/d3-chart/layers/canvas-point-registry';

const SAFE_KEY = /^[\w.-]+$/u;

/**
 * Keeps one system in its own color and mutes the rest: curves and line labels through CSS, the
 * canvas points through the layer's fade. The chart redraws on resize and data changes, so the fade
 * is reapplied whenever its SVG changes.
 */
export function useFeaturedSeries(rootRef: RefObject<HTMLElement | null>, hwKey: string | null) {
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    let frame = 0;
    const apply = () => {
      frame = 0;
      // Icons are SVGs too; use the chart SVG that owns a canvas point layer.
      const layer = [...root.querySelectorAll('svg')]
        .map((svg) => canvasPointLayerOf<InferenceData>(svg))
        .find(Boolean);
      layer?.setFade(hwKey ? (d) => String(d.hwKey) !== hwKey : null);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(apply);
    };
    schedule();
    const observer = new MutationObserver(schedule);
    observer.observe(root, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      if (frame) cancelAnimationFrame(frame);
    };
  }, [rootRef, hwKey]);
}

/** Scoped CSS that greys the curves and labels of every system except the featured one. */
export function FeaturedSeriesStyle({ scope, hwKey }: { scope: string; hwKey: string | null }) {
  if (!hwKey || !SAFE_KEY.test(hwKey) || !SAFE_KEY.test(scope)) return null;
  const s = `[data-wb-feature-scope="${scope}"]`;
  const keep = `[data-hw-key="${hwKey}"]`;
  return (
    <style>
      {`${s} .roofline-path:not(${keep}){stroke:var(--wb-series-muted)!important;stroke-opacity:.9}` +
        `${s} .roofline-path${keep}{stroke-width:3.5px}` +
        `${s} .line-label:not(${keep}){filter:grayscale(1) opacity(.55)}`}
    </style>
  );
}
