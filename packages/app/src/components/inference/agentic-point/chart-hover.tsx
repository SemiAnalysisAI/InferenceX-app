'use client';

import { createContext, useContext, useId, useState, type ReactNode } from 'react';

import { ChartHoverCardBody } from '@/components/ui/chart-hover-card';

export interface HoverItem {
  color: string;
  label: string;
  value: string;
  hint?: string;
}

export const TraceChartTitle = createContext<string | null>(null);

export function closestSample(samples: ArrayLike<number>, value: number) {
  let low = 0;
  let high = samples.length - 1;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (samples[mid]! < value) low = mid + 1;
    else high = mid;
  }
  return low > 0 && value - samples[low - 1]! < samples[low]! - value ? low - 1 : low;
}

interface ChartHoverProps {
  pad: { top: number; right: number; bottom: number; left: number };
  width: number;
  height: number;
  resolve: (xFraction: number) => { items: HoverItem[]; title?: string } | null;
  ariaLabel?: string;
  keyboardSteps?: number;
  showTooltips?: boolean;
  /** Sorted positions for irregular samples. Histograms default to uniform bin centers. */
  keyboardFractions?: ArrayLike<number>;
  formatAriaValueText?: (items: HoverItem[]) => string;
  children: ReactNode;
}

export function ChartHover({
  pad,
  width,
  height,
  resolve,
  ariaLabel,
  keyboardSteps,
  showTooltips = true,
  keyboardFractions,
  formatAriaValueText,
  children,
}: ChartHoverProps) {
  const tooltipId = useId();
  const title = useContext(TraceChartTitle);
  const [index, setIndex] = useState(0);
  const [cursor, setCursor] = useState<number | 'keyboard' | null>(null);
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;
  const label = title ?? ariaLabel;
  const steps = keyboardFractions?.length ?? keyboardSteps ?? 0;
  const accessible = Boolean(label && steps > 0);
  const keyboardIndex = Math.min(index, Math.max(0, steps - 1));
  const keyboardFraction =
    keyboardFractions?.[keyboardIndex] ?? (keyboardIndex + 0.5) / (steps || 1);
  const activeFraction = typeof cursor === 'number' ? cursor : keyboardFraction;
  const current = accessible || cursor !== null ? resolve(activeFraction) : null;
  const hover =
    showTooltips && cursor !== null && current ? { ...current, fraction: activeFraction } : null;
  const ariaValueText = current
    ? (formatAriaValueText?.(current.items) ??
      [current.title, ...current.items.map((item) => `${item.label}: ${item.value}`)]
        .filter(Boolean)
        .join('; '))
    : undefined;

  const showKeyboardStep = (next: number) => {
    if (!accessible) return;
    setIndex(Math.max(0, Math.min(steps - 1, next)));
    setCursor('keyboard');
  };

  const onMove = (e: React.MouseEvent<SVGRectElement>) => {
    const svg = e.currentTarget.ownerSVGElement;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const sx = ((e.clientX - rect.left) * width) / rect.width;
    const fraction = Math.max(0, Math.min(1, (sx - pad.left) / innerW));
    if (accessible) {
      setIndex(
        keyboardFractions
          ? closestSample(keyboardFractions, fraction)
          : Math.min(steps - 1, Math.floor(fraction * steps)),
      );
    }
    setCursor(fraction);
  };

  const onLeave = () => {
    setCursor((previous) => (previous === 'keyboard' ? previous : null));
  };

  const onKeyDown = (e: React.KeyboardEvent<SVGRectElement>) => {
    if (!accessible) return;
    let nextIndex: number | null = null;
    if (e.key === 'Escape' && hover) {
      e.preventDefault();
      e.stopPropagation();
      setCursor(null);
      return;
    }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') nextIndex = keyboardIndex - 1;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') nextIndex = keyboardIndex + 1;
    if (e.key === 'Home') nextIndex = 0;
    if (e.key === 'End') nextIndex = steps - 1;
    if (nextIndex === null) return;
    e.preventDefault();
    showKeyboardStep(nextIndex);
  };

  return (
    <div className="relative w-full">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="xMidYMid meet"
        className="w-full h-auto text-foreground"
      >
        {children}
        {hover && (
          <line
            x1={pad.left + hover.fraction * innerW}
            x2={pad.left + hover.fraction * innerW}
            y1={pad.top}
            y2={pad.top + innerH}
            stroke="currentColor"
            strokeWidth={1}
            strokeDasharray="3 3"
            opacity={0.4}
            pointerEvents="none"
          />
        )}
        <rect
          x={pad.left}
          y={pad.top}
          width={innerW}
          height={innerH}
          fill="transparent"
          onMouseMove={onMove}
          onMouseLeave={onLeave}
          {...(accessible
            ? {
                role: 'slider',
                tabIndex: 0,
                'aria-label': label,
                className:
                  'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-foreground',
                'aria-orientation': 'horizontal' as const,
                'aria-valuemin': 1,
                'aria-valuemax': steps,
                'aria-valuenow': keyboardIndex + 1,
                'aria-valuetext': ariaValueText,
                'aria-describedby': hover?.items.length ? tooltipId : undefined,
                onMouseDown: onMove,
                onFocus: () => setCursor((previous) => previous ?? 'keyboard'),
                onBlur: () => setCursor(null),
                onKeyDown,
              }
            : {})}
        />
      </svg>
      {hover && hover.items.length > 0 && (
        <HoverTooltip
          xFraction={hover.fraction}
          containerWidth={width}
          padLeft={pad.left}
          innerW={innerW}
          title={hover.title}
          items={hover.items}
          id={tooltipId}
        />
      )}
    </div>
  );
}

function HoverTooltip({
  xFraction,
  containerWidth,
  padLeft,
  innerW,
  title,
  items,
  id,
}: {
  xFraction: number;
  containerWidth: number;
  padLeft: number;
  innerW: number;
  title?: string;
  items: HoverItem[];
  id: string;
}) {
  const xPx = padLeft + xFraction * innerW;
  const onRight = xPx < containerWidth * 0.55;
  const left = onRight ? `${(xPx / containerWidth) * 100}%` : 'auto';
  const right = onRight ? 'auto' : `${((containerWidth - xPx) / containerWidth) * 100}%`;
  return (
    <div
      id={id}
      role="tooltip"
      className="pointer-events-none absolute top-2 z-10 rounded-md border border-border bg-popover p-3 text-popover-foreground shadow-md"
      style={{ left, right, marginLeft: onRight ? 8 : 0, marginRight: onRight ? 0 : 8 }}
    >
      <ChartHoverCardBody
        title={title}
        metrics={items.map((it) => ({
          value: it.value,
          label: it.hint ? `${it.label} · ${it.hint}` : it.label,
          color: it.color,
        }))}
      />
    </div>
  );
}
