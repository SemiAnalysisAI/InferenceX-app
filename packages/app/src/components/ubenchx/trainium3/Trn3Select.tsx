'use client';

import type { ReactNode } from 'react';

import { LabelWithTooltip } from '@/components/ui/label-with-tooltip';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { track } from '@/lib/analytics/analytics';
import { cn } from '@/lib/shared/utils';

import styles from '../ubenchx.module.css';

/** One labelled select cell of a Trainium3 view's "Chart config" panel. */
export function Trn3Select<TValue extends string>({
  id,
  label,
  tooltip,
  value,
  options,
  onChange,
  test,
  control,
  className,
}: {
  /** Element id and test id. */
  id: string;
  label: string;
  tooltip: ReactNode;
  value: TValue;
  options: readonly { value: TValue; label: string }[];
  onChange: (value: TValue) => void;
  /** The Trainium3 test slug, for analytics. */
  test: string;
  /** Which control this is, for analytics (snake_case). */
  control: string;
  className?: string;
}) {
  return (
    <div className={cn('flex min-w-0 flex-col gap-1', className)}>
      <LabelWithTooltip htmlFor={id} label={label} tooltip={tooltip} />
      <Select
        value={value}
        onValueChange={(next) => {
          if (next === value) return;
          onChange(next as TValue);
          track('ubenchx_control_changed', { test, control, value: next });
        }}
      >
        <SelectTrigger id={id} data-testid={id} className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent className={styles.options} collisionPadding={12}>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
