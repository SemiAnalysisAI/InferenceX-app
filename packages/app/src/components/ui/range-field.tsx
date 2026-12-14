import type { ComponentProps } from 'react';

import { CONTROL_HEIGHT, rangeProgressStyle } from '@/components/ui/control-styles';
import { Input } from '@/components/ui/input';
import { RangeTicks } from '@/components/ui/range-ticks';
import { cn } from '@/lib/shared/utils';

export function RangeField({
  label,
  min,
  max,
  value,
  onSliderChange,
  onSliderCommit,
  sliderRef,
  sliderTestId,
  input,
  compact = false,
  ticks,
  className,
  step = 1,
}: {
  label: string;
  min: number;
  max: number;
  value: number;
  onSliderChange: (value: number) => void;
  onSliderCommit?: () => void;
  sliderRef?: ComponentProps<'input'>['ref'];
  sliderTestId?: string;
  input: Omit<ComponentProps<typeof Input>, 'type'> & { 'data-testid'?: string };
  compact?: boolean;
  ticks?: readonly number[];
  className?: string;
  step?: number;
}) {
  return (
    <div className={cn('flex items-start gap-3 sm:gap-4', className)}>
      <div className="min-w-0 flex-1">
        <input
          ref={sliderRef}
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          aria-label={label}
          data-testid={sliderTestId}
          onChange={(event) => onSliderChange(Number(event.target.value))}
          onPointerUp={onSliderCommit}
          className={cn('range-slider block w-full', CONTROL_HEIGHT.default)}
          style={rangeProgressStyle(value, min, max)}
        />
        <div className="pointer-events-none -mt-3.5 md:-mt-2.5">
          <RangeTicks min={min} max={max} compact={compact} ticks={ticks} />
        </div>
      </div>
      <Input
        type="number"
        min={0}
        aria-label={label}
        {...input}
        className={cn(compact ? 'w-20' : 'w-24', 'shrink-0', input.className)}
      />
    </div>
  );
}
