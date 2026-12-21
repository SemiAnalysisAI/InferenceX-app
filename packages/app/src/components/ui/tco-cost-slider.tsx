'use client';

import type { RefObject } from 'react';

import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover';
import { twoDecimalValue } from '@/components/ui/editable-tco-badges';
import { useLocale } from '@/lib/i18n/use-locale';
import { cn } from '@/lib/shared/utils';

const STRINGS = {
  en: { hint: 'Drag to change $/chip/hr', slider: (label: string) => `${label} slider` },
  zh: { hint: '拖动以调整 $/芯片/小时', slider: (label: string) => `${label} 滑块` },
} as const;

/** The slider popover for one TCO price. Mounted only while open. */
export default function TcoCostSlider({
  anchorRef,
  onOpenChange,
  id,
  testId,
  ariaLabel,
  value,
  overridden,
  max,
  onChange,
  onCommit,
  onPointerEnter,
  onPointerLeave,
  onDragChange,
}: {
  anchorRef: RefObject<HTMLSpanElement | null>;
  onOpenChange: (open: boolean) => void;
  id: string;
  testId: string;
  ariaLabel: string;
  value: string;
  overridden?: boolean;
  max: number;
  onChange: (raw: string) => void;
  onCommit?: (raw: string) => void;
  onPointerEnter: () => void;
  onPointerLeave: () => void;
  onDragChange: (dragging: boolean) => void;
}) {
  const t = STRINGS[useLocale()];
  const parsed = Number(value);
  const sliderValue = value.trim() !== '' && Number.isFinite(parsed) ? Math.min(parsed, max) : 0;
  return (
    <Popover open onOpenChange={onOpenChange}>
      <PopoverAnchor virtualRef={anchorRef as RefObject<HTMLSpanElement>} />
      <PopoverContent
        side="bottom"
        sideOffset={6}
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
          <span>{t.hint}</span>
          <span
            className={cn(
              'font-semibold tabular-nums',
              overridden ? 'text-brand' : 'text-foreground',
            )}
          >
            ${twoDecimalValue(value || '0')}
          </span>
        </div>
        <input
          type="range"
          data-testid={`${testId}-slider`}
          aria-label={t.slider(ariaLabel)}
          aria-controls={id}
          min={0}
          max={max}
          step={0.01}
          value={sliderValue}
          onPointerDown={() => onDragChange(true)}
          onPointerUp={(event) => {
            onDragChange(false);
            onCommit?.(event.currentTarget.value);
          }}
          onKeyUp={(event) => onCommit?.(event.currentTarget.value)}
          onChange={(event) => onChange(Number(event.target.value).toFixed(2))}
          className="h-6 w-full cursor-pointer accent-brand"
        />
        <div className="flex justify-between text-2xs text-muted-foreground tabular-nums">
          <span>$0</span>
          <span>${max}</span>
        </div>
      </PopoverContent>
    </Popover>
  );
}
