'use client';

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type RefObject,
} from 'react';

import { rangeProgressStyle } from '@/components/ui/control-styles';
import { twoDecimalValue } from '@/components/ui/editable-tco-badges';
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover';
import { useLocale } from '@/lib/i18n/use-locale';
import { cn } from '@/lib/shared/utils';

const STRINGS = {
  en: {
    defaultUnit: '$/chip/hr',
    hint: (unit: string) => `Drag to change ${unit}`,
    slider: (label: string) => `${label} slider`,
  },
  zh: {
    defaultUnit: '$/芯片/小时',
    hint: (unit: string) => `拖动以调整 ${unit}`,
    slider: (label: string) => `${label} 滑块`,
  },
} as const;

function formatRate(value: number, twoDecimals: boolean): string {
  return twoDecimals ? value.toFixed(2) : Number(value.toFixed(4)).toString();
}

/**
 * Colour of the plotted curve for a chip, read from the chart next to the price table, so the
 * slider matches the line it moves. Returns null when no solid-coloured curve for the chip is
 * found (for example gradient strokes, or a table with no line chart).
 */
export function lineColourFor(anchor: Element | null, base: string | undefined): string | null {
  if (!anchor || !base) return null;
  const key = CSS.escape(base);
  const selector = `.roofline-path[data-hw-key="${key}"], .roofline-path[data-hw-key^="${key}_"]`;
  for (let el = anchor.parentElement; el; el = el.parentElement) {
    if (!el.querySelector('.roofline-path')) continue;
    const paths = [...el.querySelectorAll<SVGPathElement>(selector)];
    const path = paths.find((candidate) => candidate.style.opacity !== '0') ?? paths[0];
    const stroke = path?.getAttribute('stroke');
    return stroke && !stroke.startsWith('url(') ? stroke : null;
  }
  return null;
}

/** The slider popover for one TCO price. Mounted only while open. */
export default function TcoCostSlider({
  anchorRef,
  base,
  onOpenChange,
  id,
  testId,
  ariaLabel,
  value,
  overridden,
  twoDecimals = true,
  unit,
  max,
  onChange,
  onCommit,
  onPointerEnter,
  onPointerLeave,
  onDragChange,
}: {
  anchorRef: RefObject<HTMLSpanElement | null>;
  /** Chip key used to find the matching curve colour. */
  base?: string;
  onOpenChange: (open: boolean) => void;
  id: string;
  testId: string;
  ariaLabel: string;
  value: string;
  overridden?: boolean;
  twoDecimals?: boolean;
  unit?: string;
  max: number;
  onChange: (raw: string) => void;
  onCommit?: (raw: string) => void;
  onPointerEnter: () => void;
  onPointerLeave: () => void;
  onDragChange: (dragging: boolean) => void;
}) {
  const t = STRINGS[useLocale()];
  const [lineColour] = useState(() => lineColourFor(anchorRef.current, base));
  const min = twoDecimals ? 0.1 : 0.01;
  const step = twoDecimals ? 0.01 : 0.005;
  const parsed = Number(value);
  const sliderValue =
    value.trim() !== '' && Number.isFinite(parsed) ? Math.min(max, Math.max(min, parsed)) : min;

  const draggingRef = useRef(false);
  const lastValueRef = useRef<string | null>(null);
  const onCommitRef = useRef(onCommit);
  onCommitRef.current = onCommit;
  const onDragChangeRef = useRef(onDragChange);
  onDragChangeRef.current = onDragChange;

  const finishDrag = useCallback(() => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    onDragChangeRef.current(false);
    if (lastValueRef.current !== null) {
      onCommitRef.current?.(lastValueRef.current);
      lastValueRef.current = null;
    }
  }, []);

  useEffect(() => {
    window.addEventListener('pointerup', finishDrag);
    window.addEventListener('pointercancel', finishDrag);
    return () => {
      if (draggingRef.current) {
        draggingRef.current = false;
        onDragChangeRef.current(false);
      }
      window.removeEventListener('pointerup', finishDrag);
      window.removeEventListener('pointercancel', finishDrag);
    };
  }, [finishDrag]);

  const shownPrice = twoDecimals
    ? twoDecimalValue(value || formatRate(min, true))
    : value.trim() !== '' && Number.isFinite(parsed)
      ? formatRate(parsed, false)
      : formatRate(min, false);

  return (
    <Popover open onOpenChange={onOpenChange}>
      <PopoverAnchor virtualRef={anchorRef as RefObject<HTMLSpanElement>} />
      <PopoverContent
        side="bottom"
        sideOffset={6}
        collisionPadding={8}
        className="no-export w-56 p-3"
        data-testid={`${testId}-popover`}
        onOpenAutoFocus={(event) => event.preventDefault()}
        onCloseAutoFocus={(event) => event.preventDefault()}
        onInteractOutside={(event) => {
          if (anchorRef.current?.contains(event.target as Node)) event.preventDefault();
        }}
        onPointerEnter={onPointerEnter}
        onPointerLeave={(event) => {
          if (event.pointerType === 'mouse') onPointerLeave();
        }}
      >
        <div className="mb-2 flex items-baseline justify-between gap-2 text-xs text-muted-foreground">
          <span className="truncate">{t.hint(unit ?? t.defaultUnit)}</span>
          <span
            data-testid={`${testId}-price`}
            className={cn(
              'shrink-0 font-semibold tabular-nums',
              lineColour ? null : overridden ? 'text-brand' : 'text-foreground',
            )}
            style={lineColour ? { color: lineColour } : undefined}
          >
            ${shownPrice}
          </span>
        </div>
        <input
          type="range"
          data-testid={`${testId}-slider`}
          aria-label={t.slider(ariaLabel)}
          aria-controls={id}
          min={min}
          max={max}
          step={step}
          value={sliderValue}
          onPointerDown={() => {
            draggingRef.current = true;
            onDragChange(true);
          }}
          onKeyUp={(event) => {
            if (
              event.key === 'ArrowLeft' ||
              event.key === 'ArrowRight' ||
              event.key === 'ArrowUp' ||
              event.key === 'ArrowDown' ||
              event.key === 'Home' ||
              event.key === 'End' ||
              event.key === 'PageUp' ||
              event.key === 'PageDown'
            ) {
              onCommit?.(formatRate(Number(event.currentTarget.value), twoDecimals));
            }
          }}
          onChange={(event) => {
            const formatted = formatRate(Number(event.target.value), twoDecimals);
            lastValueRef.current = formatted;
            onChange(formatted);
          }}
          className="range-slider block h-6 w-full"
          style={{
            ...rangeProgressStyle(sliderValue, min, max),
            ...(lineColour ? ({ '--range-fill': lineColour } as CSSProperties) : null),
          }}
        />
        <div className="mt-0.5 flex justify-between text-2xs text-muted-foreground tabular-nums">
          <span>${formatRate(min, twoDecimals)}</span>
          <span>${formatRate(max, twoDecimals)}</span>
        </div>
      </PopoverContent>
    </Popover>
  );
}
