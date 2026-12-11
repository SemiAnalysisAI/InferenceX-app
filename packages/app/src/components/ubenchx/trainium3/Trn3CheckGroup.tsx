'use client';

import { CheckIcon } from 'lucide-react';
import type { ReactNode } from 'react';

import { CONTROL_MIN_HEIGHT } from '@/components/ui/control-styles';
import { LabelWithTooltip } from '@/components/ui/label-with-tooltip';
import { track } from '@/lib/analytics/analytics';
import { cn } from '@/lib/shared/utils';

/**
 * The checked values after toggling one, in option order; null when that would leave fewer than
 * `min` checked.
 */
export function toggledTrainium3Values<TValue extends string>(
  options: readonly TValue[],
  values: readonly TValue[],
  toggled: TValue,
  min = 1,
): TValue[] | null {
  const next = options.filter((option) => (option === toggled) !== values.includes(option));
  return next.length < min ? null : next;
}

/**
 * One labelled multi-select cell of a Trainium3 view's "Chart config" panel: a row of checkboxes,
 * so it reads as "pick any" beside the single-choice dropdowns of `Trn3Select`. At least `min`
 * options stay checked (one, unless the caller says otherwise).
 */
export function Trn3CheckGroup<TValue extends string>({
  id,
  label,
  tooltip,
  values,
  options,
  onChange,
  min = 1,
  lastCheckedHint,
  hint,
  stacked = false,
  className,
  test,
  control,
}: {
  /** Element id and test id of the group; each option's test id is `<id>-<value>`. */
  id: string;
  label: string;
  tooltip: ReactNode;
  /** The checked options. */
  values: readonly TValue[];
  options: readonly { value: TValue; label: string }[];
  /** Receives the checked options in option order. */
  onChange: (values: TValue[]) => void;
  /** How many options stay checked. */
  min?: number;
  /** Hover text of a checked option that cannot be unchecked, because `min` are left. */
  lastCheckedHint?: string;
  /** One short line under the options, for what the current selection changes elsewhere. */
  hint?: ReactNode;
  /** One option per line, each as wide as the cell, instead of a wrapping row. */
  stacked?: boolean;
  /** Extra classes of the cell, for example a grid span. */
  className?: string;
  /** The Trainium3 test slug, for analytics. */
  test: string;
  /** Which control this is, for analytics (snake_case). */
  control: string;
}) {
  const order = options.map((option) => option.value);
  return (
    <div className={cn('flex min-w-0 flex-col space-y-1.5', className)}>
      <LabelWithTooltip label={label} tooltip={tooltip} />
      <div
        id={id}
        data-testid={id}
        role="group"
        aria-label={label}
        className={cn('flex min-w-0 gap-1.5', stacked ? 'flex-col' : 'flex-wrap')}
      >
        {options.map((option) => {
          const checked = values.includes(option.value);
          const last = checked && values.length <= min;
          return (
            <label
              key={option.value}
              data-testid={`${id}-${option.value}`}
              data-state={checked ? 'checked' : 'unchecked'}
              title={last ? lastCheckedHint : undefined}
              className={cn(
                'inline-flex min-w-0 cursor-pointer items-center gap-2 rounded-md border px-2.5 text-sm shadow-xs transition-colors select-none',
                'has-[:focus-visible]:ring-ring/50 has-[:focus-visible]:ring-2',
                CONTROL_MIN_HEIGHT.default,
                checked
                  ? 'border-foreground/40 bg-foreground/[0.06] text-foreground'
                  : 'border-input text-muted-foreground hover:text-foreground dark:bg-input/30',
              )}
            >
              <input
                type="checkbox"
                className="peer sr-only"
                checked={checked}
                aria-disabled={last || undefined}
                onChange={() => {
                  const next = toggledTrainium3Values(order, values, option.value, min);
                  if (!next) return;
                  onChange(next);
                  track('ubenchx_control_changed', { test, control, value: next.join(',') });
                }}
              />
              <span
                aria-hidden
                className={cn(
                  'flex size-4 shrink-0 items-center justify-center rounded-sm border transition-colors',
                  checked
                    ? 'border-foreground bg-foreground text-background'
                    : 'border-muted-foreground/70',
                )}
              >
                {checked && <CheckIcon className="size-3" strokeWidth={3} />}
              </span>
              <span className="min-w-0 truncate">{option.label}</span>
            </label>
          );
        })}
      </div>
      {hint !== undefined && (
        <p data-testid={`${id}-hint`} className="text-muted-foreground text-xs leading-5">
          {hint}
        </p>
      )}
    </div>
  );
}
