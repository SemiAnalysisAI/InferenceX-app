import { select } from 'd3';
import { useCallback, type RefObject } from 'react';

import { track } from '@/lib/analytics/analytics';
import { computeToggle } from '@/lib/shared/toggle-set';

import type { CalculatorVisibilityIntent } from './ThroughputCalculatorDisplay';

export function calculatorLegendSelection(
  visible: Set<string>,
  all: Set<string>,
  key: string,
  hide: boolean,
): Set<string> {
  if (!all.has(key)) return visible;
  if (!hide) return computeToggle(visible, key, all);
  if (!visible.has(key) || visible.size <= 1) return visible;
  const next = new Set(visible);
  next.delete(key);
  return next;
}

export function useCalculatorLegend(
  prefix: 'calculator' | 'profit' | 'first_token' | 'fleet',
  figureRef: RefObject<HTMLElement | null>,
  scopeKey: string,
  keys: readonly string[],
  visible: Set<string>,
  setIntent: (intent: CalculatorVisibilityIntent) => void,
  onPick?: (keys: Set<string>) => void,
) {
  const preview = prefix === 'fleet' ? previewFleetSeries : previewCalculatorBars;
  const onItemHover = useCallback(
    (key: string) => preview(figureRef.current, key),
    [preview, figureRef],
  );
  const onItemHoverEnd = useCallback(() => preview(figureRef.current), [preview, figureRef]);
  const change = useCallback(
    (key: string, hide: boolean) => {
      const known = new Set(keys);
      const next = calculatorLegendSelection(visible, known, key, hide);
      if (next === visible) return;
      // Hiding a hovered row may remove its mouseleave handler.
      onItemHoverEnd();
      setIntent({ scopeKey, visible: next, known });
      onPick?.(next);
      track(`${prefix}_gpu_${hide ? 'removed' : 'toggled'}`, { gpu: key });
    },
    [keys, visible, scopeKey, setIntent, onPick, prefix, onItemHoverEnd],
  );
  const toggleGpuVisibility = useCallback((key: string) => change(key, false), [change]);
  const removeGpu = useCallback((key: string) => change(key, true), [change]);
  const handleResetGpus = useCallback(() => {
    onItemHoverEnd();
    const all = new Set(keys);
    setIntent({ scopeKey, visible: all, known: all });
    onPick?.(all);
    track(`${prefix}_gpu_reset`, { gpu_count: keys.length });
  }, [keys, scopeKey, setIntent, onPick, prefix, onItemHoverEnd]);
  return { toggleGpuVisibility, removeGpu, handleResetGpus, onItemHover, onItemHoverEnd };
}

// Preserve the chart's own opacity (history fades and pinned bars) during a preview.
interface CalculatorBar {
  hwKey?: string;
  winner?: { hwKey: string };
  row?: { hwKey: string };
}

export function previewCalculatorBars(root: HTMLElement | null, key?: string) {
  if (!root) return;
  const bars = select(root).selectAll<SVGRectElement, CalculatorBar>('rect.bar');
  const matches = (d: CalculatorBar) => (d.hwKey ?? d.winner?.hwKey ?? d.row?.hwKey) === key;
  const found = Boolean(key) && !bars.filter(matches).empty();
  bars.classed('[filter:opacity(0.22)]', (d) => found && !matches(d));
}

// Fleet pools software configurations by chip before computing its progressions.
export function previewFleetSeries(root: HTMLElement | null, key?: string) {
  if (!root) return;
  const chip = key?.split('_')[0];
  const marks = select(root).selectAll<SVGElement, { key?: string; seriesKey?: string }>(
    '.line-path, .dot-group',
  );
  const matches = (d: { key?: string; seriesKey?: string }) => (d.key ?? d.seriesKey) === chip;
  const found = Boolean(chip) && !marks.filter(matches).empty();
  marks.classed('[filter:opacity(0.22)]', (d) => found && !matches(d));
}
