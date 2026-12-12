'use client';

import type { ReactNode } from 'react';

import { LabelWithTooltip } from '@/components/ui/label-with-tooltip';
import { MultiSelect } from '@/components/ui/multi-select';
import { track } from '@/lib/analytics/analytics';
import { cn } from '@/lib/shared/utils';

/** The selected values in option order, whatever order they were picked in. */
export function trainium3ValuesInOptionOrder<TValue extends string>(
  options: readonly TValue[],
  values: readonly string[],
): TValue[] {
  return options.filter((option) => values.includes(option));
}

/**
 * One labelled multi-select cell of a Trainium3 view's "Chart config" panel: the dashboard's
 * dropdown with one removable chip per selected option, as on the Precision control of the
 * inference charts, so it reads as "pick any" beside the single-choice dropdowns of `Trn3Select`.
 * At least `min` options stay selected (one, unless the caller says otherwise): the last chip has
 * no remove button, and the open list says how many must stay.
 */
export function Trn3MultiSelect<TValue extends string>({
  id,
  label,
  tooltip,
  values,
  options,
  onChange,
  min = 1,
  hint,
  className,
  test,
  control,
}: {
  /** Element id and test id of the trigger; each option's test id is `<id>-<value>`. */
  id: string;
  label: string;
  tooltip: ReactNode;
  /** The selected options. */
  values: readonly TValue[];
  options: readonly { value: TValue; label: string }[];
  /** Receives the selected options in option order. */
  onChange: (values: TValue[]) => void;
  /** How many options stay selected. */
  min?: number;
  /** One short line under the control, for what the current selection changes elsewhere. */
  hint?: ReactNode;
  /** Extra classes of the cell, for example a grid span for options with long names. */
  className?: string;
  /** The Trainium3 test slug, for analytics. */
  test: string;
  /** Which control this is, for analytics (snake_case). */
  control: string;
}) {
  const order = options.map((option) => option.value);
  return (
    <div className={cn('flex min-w-0 flex-col space-y-1.5', className)}>
      <LabelWithTooltip htmlFor={id} label={label} tooltip={tooltip} />
      <MultiSelect
        triggerId={id}
        triggerTestId={id}
        options={options.map((option) => ({
          value: option.value,
          label: option.label,
          testId: `${id}-${option.value}`,
        }))}
        value={[...values]}
        onChange={(picked) => {
          const next = trainium3ValuesInOptionOrder(order, picked);
          onChange(next);
          track('ubenchx_control_changed', { test, control, value: next.join(',') });
        }}
        placeholder=""
        minSelections={min}
        showClearAll={false}
        searchable={false}
      />
      {hint !== undefined && (
        <p data-testid={`${id}-hint`} className="text-muted-foreground text-xs leading-5">
          {hint}
        </p>
      )}
    </div>
  );
}
