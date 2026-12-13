'use client';

import { useReducer, type Dispatch, type SetStateAction } from 'react';

import { Button } from '@/components/ui/button';
import { useLocale } from '@/lib/i18n/use-locale';
import { parseCalendarDate } from '@/lib/shared/display-date';
import { cn } from '@/lib/shared/utils';

export interface CalendarDateBounds {
  minAllowedDate: Date;
  maxAllowedDate: Date;
  earliestMonth: Date;
  latestMonth: Date;
}

export interface CalendarDayState {
  selected?: boolean;
  disabled?: boolean;
  hovered?: boolean;
  inRange?: boolean;
  outOfRange?: boolean;
}

export interface CalendarMonthPanelProps {
  month: Date;
  largeDays?: boolean;
  onPreviousMonth?: () => void;
  onNextMonth?: () => void;
  canGoPrevious?: boolean;
  canGoNext?: boolean;
  isDisabled?: boolean;
  getDayState: (date: Date) => CalendarDayState;
  onDateClick: (date: Date) => void;
  onDateHover?: (date: Date | null) => void;
}

type CalendarMonthResetDep = string | number | boolean | null | undefined;

interface CalendarMonthState {
  resetKey: string;
  currentMonth: Date;
}

type CalendarMonthAction =
  | { type: 'reset'; resetKey: string; currentMonth: Date }
  | { type: 'set'; currentMonth: SetStateAction<Date> };

function calendarMonthReducer(
  state: CalendarMonthState,
  action: CalendarMonthAction,
): CalendarMonthState {
  if (action.type === 'reset') {
    return { resetKey: action.resetKey, currentMonth: action.currentMonth };
  }
  return {
    ...state,
    currentMonth:
      typeof action.currentMonth === 'function'
        ? action.currentMonth(state.currentMonth)
        : action.currentMonth,
  };
}

export function formatCalendarDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getLatestSelectableDate(availableDates?: string[], maxDate?: string): string {
  if (availableDates && availableDates.length > 0) {
    return availableDates.at(-1)!;
  }

  return maxDate || formatCalendarDate(new Date());
}

export function resolveCalendarDateBounds(
  minDate: string | undefined,
  maxDate: string | undefined,
  availableDates: string[] | undefined,
  fallbackMinDate: string,
): CalendarDateBounds {
  const minAllowedDate = parseCalendarDate(minDate || fallbackMinDate);
  let maxAllowedDate = maxDate ? parseCalendarDate(maxDate) : new Date();
  // Run dates are UTC calendar days, so the newest one can be a day ahead of the
  // viewer's local "today" (any time zone behind UTC, in the evening). Without an
  // explicit maxDate, never let "today" lock out a date that has data.
  if (!maxDate && availableDates && availableDates.length > 0) {
    const latestAvailableDate = parseCalendarDate(availableDates.at(-1)!);
    if (latestAvailableDate > maxAllowedDate) maxAllowedDate = latestAvailableDate;
  }
  maxAllowedDate.setHours(23, 59, 59, 999);

  const earliestMonth =
    availableDates && availableDates.length > 0
      ? parseCalendarDate(availableDates[0])
      : minAllowedDate;
  const latestMonth =
    availableDates && availableDates.length > 0
      ? parseCalendarDate(availableDates.at(-1)!)
      : maxAllowedDate;

  return {
    minAllowedDate,
    maxAllowedDate,
    earliestMonth,
    latestMonth,
  };
}

export function isCalendarDateOutOfRange(
  date: Date,
  minAllowedDate: Date,
  maxAllowedDate: Date,
): boolean {
  const dateOnly = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const minDateOnly = new Date(
    minAllowedDate.getFullYear(),
    minAllowedDate.getMonth(),
    minAllowedDate.getDate(),
  );
  const maxDateOnly = new Date(
    maxAllowedDate.getFullYear(),
    maxAllowedDate.getMonth(),
    maxAllowedDate.getDate(),
  );
  return dateOnly < minDateOnly || dateOnly > maxDateOnly;
}

export function getInitialCalendarMonth(
  selectedDate: string | undefined,
  availableDates: string[] | undefined,
  maxAllowedDate: Date,
): Date {
  const selectedCalendarDate = selectedDate
    ? formatCalendarDate(parseCalendarDate(selectedDate))
    : undefined;

  if (
    selectedDate &&
    (availableDates === undefined ||
      (selectedCalendarDate && availableDates.includes(selectedCalendarDate)))
  ) {
    return parseCalendarDate(selectedDate);
  }

  if (availableDates && availableDates.length > 0) {
    return parseCalendarDate(availableDates.at(-1)!);
  }

  const today = new Date();
  return maxAllowedDate >= today ? today : maxAllowedDate;
}

export function useCalendarMonth(
  selectedDate: string | undefined,
  availableDates: string[] | undefined,
  maxAllowedDate: Date,
  deps: readonly CalendarMonthResetDep[],
) {
  const initialMonth = getInitialCalendarMonth(selectedDate, availableDates, maxAllowedDate);
  const resetMonthKey = formatCalendarDate(initialMonth);
  const resetKey = [
    availableDates?.join(',') ?? '',
    formatCalendarDate(maxAllowedDate),
    resetMonthKey,
    deps.map((dep) => String(dep ?? '')).join('\u001F'),
  ].join('\u001E');
  const [state, dispatch] = useReducer(calendarMonthReducer, {
    resetKey,
    currentMonth: initialMonth,
  });

  let currentMonth = state.currentMonth;
  if (state.resetKey !== resetKey) {
    currentMonth = initialMonth;
    dispatch({ type: 'reset', resetKey, currentMonth });
  }

  const setCurrentMonth: Dispatch<SetStateAction<Date>> = (nextMonth) => {
    dispatch({ type: 'set', currentMonth: nextMonth });
  };
  return [currentMonth, setCurrentMonth] as const;
}

export function getCalendarMonthNavState(
  currentMonth: Date,
  earliestMonth: Date,
  latestMonth: Date,
  nextButtonMonth = currentMonth,
) {
  const canGoPrevious =
    currentMonth.getFullYear() > earliestMonth.getFullYear() ||
    (currentMonth.getFullYear() === earliestMonth.getFullYear() &&
      currentMonth.getMonth() > earliestMonth.getMonth());
  const canGoNext =
    nextButtonMonth.getFullYear() < latestMonth.getFullYear() ||
    (nextButtonMonth.getFullYear() === latestMonth.getFullYear() &&
      nextButtonMonth.getMonth() < latestMonth.getMonth());

  return { canGoPrevious, canGoNext };
}

function getCalendarMonthDays(month: Date): (Date | null)[] {
  const year = month.getFullYear();
  const monthIndex = month.getMonth();
  const firstDay = new Date(year, monthIndex, 1);
  const lastDay = new Date(year, monthIndex + 1, 0);
  const daysInMonth = lastDay.getDate();
  const startingDayOfWeek = firstDay.getDay();

  const days: (Date | null)[] = [];

  for (let i = 0; i < startingDayOfWeek; i++) {
    days.push(null);
  }

  for (let day = 1; day <= daysInMonth; day++) {
    days.push(new Date(year, monthIndex, day));
  }

  while (days.length < 42) {
    days.push(null);
  }

  return days;
}

export function CalendarMonthPanel({
  month,
  largeDays = false,
  onPreviousMonth,
  onNextMonth,
  canGoPrevious = true,
  canGoNext = true,
  isDisabled = false,
  getDayState,
  onDateClick,
  onDateHover,
}: CalendarMonthPanelProps) {
  const locale = useLocale();
  const monthName = month.toLocaleDateString(locale === 'zh' ? 'zh-CN' : 'en-US', {
    month: 'long',
    year: 'numeric',
  });
  const weekdays =
    locale === 'zh'
      ? ['日', '一', '二', '三', '四', '五', '六']
      : ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
  const days = getCalendarMonthDays(month);
  const previousMonthLabel = locale === 'zh' ? '上个月' : 'Previous month';
  const nextMonthLabel = locale === 'zh' ? '下个月' : 'Next month';

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        {onPreviousMonth ? (
          <Button
            variant="outline"
            size="icon"
            onClick={onPreviousMonth}
            disabled={isDisabled || !canGoPrevious}
            className={cn(!canGoPrevious && 'opacity-30')}
            aria-label={previousMonthLabel}
          >
            ‹
          </Button>
        ) : (
          <div className="w-10" />
        )}
        <h3 className="font-semibold">{monthName}</h3>
        {onNextMonth ? (
          <Button
            variant="outline"
            size="icon"
            onClick={onNextMonth}
            disabled={isDisabled || !canGoNext}
            className={cn(!canGoNext && 'opacity-30')}
            aria-label={nextMonthLabel}
          >
            ›
          </Button>
        ) : (
          <div className="w-10" />
        )}
      </div>

      <div className={cn('grid grid-cols-7', largeDays ? 'gap-1' : 'gap-2')}>
        {weekdays.map((weekday) => (
          <div key={weekday} className="text-center text-xs font-medium text-muted-foreground py-2">
            {weekday}
          </div>
        ))}

        {days.map((day, index) => {
          if (!day) {
            return <div key={`empty-${index}`} className={largeDays ? 'h-11' : 'h-9'} />;
          }

          const { selected, disabled, hovered, inRange, outOfRange } = getDayState(day);
          const isToday = day.toDateString() === new Date().toDateString();

          return (
            <button
              type="button"
              key={formatCalendarDate(day)}
              onClick={() => !disabled && !isDisabled && onDateClick(day)}
              onMouseEnter={() => !isDisabled && onDateHover?.(day)}
              onMouseLeave={() => !isDisabled && onDateHover?.(null)}
              disabled={disabled || isDisabled}
              className={cn(
                'w-full rounded-md text-sm transition-colors',
                largeDays ? 'h-11' : 'h-9',
                'focus-visible:outline-none',
                selected && 'bg-primary text-primary-foreground hover:bg-primary/90',
                hovered && !selected && 'bg-primary text-primary-foreground',
                inRange && !selected && !hovered && 'bg-primary/20',
                (disabled || isDisabled) &&
                  !selected &&
                  'opacity-30 cursor-not-allowed hover:bg-transparent hover:text-current line-through',
                !(disabled || isDisabled) &&
                  !selected &&
                  !hovered &&
                  !inRange &&
                  'hover:bg-accent hover:text-accent-foreground',
                isToday && !selected && 'border-2 border-primary',
                !selected && !(disabled || isDisabled) && !inRange && !hovered && 'bg-background',
                outOfRange && !selected && 'text-muted-foreground',
              )}
            >
              {day.getDate()}
            </button>
          );
        })}
      </div>
    </div>
  );
}
