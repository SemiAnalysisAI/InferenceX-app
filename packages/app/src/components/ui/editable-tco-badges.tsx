'use client';

import { Pencil } from 'lucide-react';
import {
  Suspense,
  createContext,
  lazy,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

import { getModelSortIndex } from '@/lib/catalog/constants';
import { useLocale } from '@/lib/i18n/use-locale';
import { cn } from '@/lib/shared/utils';

export interface EditableTcoBadgeItem {
  base: string;
  label: string;
  value: string;
  overridden?: boolean;
}

export function twoDecimalValue(value: string): string {
  const parsed = Number(value);
  return value.trim() !== '' && Number.isFinite(parsed) ? parsed.toFixed(2) : value;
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

/**
 * Text version of a curve colour: 70% of the stroke mixed with the foreground, so thin price
 * digits keep at least 4.5:1 contrast in light and dark themes while keeping the line's hue.
 */
export function lineTextColour(stroke: string): string {
  return `color-mix(in oklab, ${stroke} 70%, var(--foreground))`;
}

function TcoCostField({
  id,
  testId,
  ariaLabel,
  value,
  overridden = false,
  twoDecimals = true,
  lineColour = null,
  className,
  onChange,
  onCommit,
}: {
  id: string;
  testId: string;
  ariaLabel: string;
  value: string;
  overridden?: boolean;
  twoDecimals?: boolean;
  /** Stroke of the curve this price moves. Custom prices take it so they match the line. */
  lineColour?: string | null;
  className?: string;
  onChange: (raw: string) => void;
  onCommit?: (raw: string) => void;
}) {
  const customColour = overridden && lineColour ? lineTextColour(lineColour) : null;
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? (twoDecimals ? twoDecimalValue(value) : value);
  return (
    <>
      <input
        id={id}
        data-testid={testId}
        type="number"
        inputMode="decimal"
        min={0}
        step={0.01}
        aria-label={ariaLabel}
        value={shown}
        onFocus={() => setDraft(shown)}
        onChange={(event) => {
          if (draft !== null) setDraft(event.target.value);
          onChange(event.target.value);
        }}
        onBlur={(event) => {
          setDraft(null);
          onCommit?.(event.target.value);
        }}
        onWheel={(event) => event.currentTarget.blur()}
        style={{
          width: `${Math.max(shown.length, 1) + 1.5}ch`,
          ...(customColour ? { color: customColour } : null),
        }}
        className={cn(
          'no-export h-11 min-w-11 rounded-xs border-b border-dashed border-muted-foreground/50 bg-transparent px-0.5 text-base font-medium tabular-nums outline-none transition-colors hover:border-foreground/60 focus-visible:border-solid focus-visible:border-ring sm:h-5 sm:min-w-0 sm:text-xs [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none',
          customColour ? null : overridden ? 'text-brand' : 'text-foreground',
          className,
        )}
      />
      <span
        className={cn(
          'export-only hidden font-medium',
          customColour ? null : overridden ? 'text-brand' : 'text-foreground',
        )}
        style={customColour ? { color: customColour } : undefined}
      >
        {shown}
      </span>
    </>
  );
}

/**
 * Upper end of the slider: three times the chip's first value, at least $2/hr (or finer
 * bounds for non-two-decimal rates like $/kWh). Stays put across reopenings unless a typed
 * value goes past it.
 */
export function tcoSliderMax(value: string, twoDecimals = true): number {
  const parsed = Number(value);
  if (!twoDecimals) {
    const start = value.trim() !== '' && Number.isFinite(parsed) && parsed > 0 ? parsed : 0.1;
    return Math.max(0.5, Math.ceil(start * 4 * 100) / 100);
  }
  const start = value.trim() !== '' && Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
  return Math.max(2, Math.ceil(start * 3));
}

// Loaded on first open so pages that only show prices do not ship the popover code.
const TcoCostSlider = lazy(() => import('@/components/ui/tco-cost-slider'));

const CLOSE_DELAY_MS = 200;

/**
 * The inline cost input plus a slider popover. It opens on mouse hover, or on tap for touch
 * and pen, and hides once the reader types in the field. Each slider step goes through the
 * same onChange as typing, so every perf-per-TCO curve fed by this price moves while the
 * reader drags.
 */
function TcoCostInput(
  props: Parameters<typeof TcoCostField>[0] & { unit?: string; base?: string },
) {
  const {
    base,
    id,
    testId,
    ariaLabel,
    value,
    overridden,
    twoDecimals = true,
    unit,
    onChange,
    onCommit,
  } = props;
  const [open, setOpen] = useState(false);
  const [max, setMax] = useState(() => tcoSliderMax(value, twoDecimals));
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dragging = useRef(false);
  const pointerInside = useRef(false);
  const anchorRef = useRef<HTMLSpanElement>(null);
  const [lineColour, setLineColour] = useState<string | null>(null);
  // The chart can redraw after the table, so look the colour up after every render.
  useEffect(() => {
    const next = lineColourFor(anchorRef.current, base);
    setLineColour((prev) => (prev === next ? prev : next));
  });
  useEffect(
    () => () => {
      if (closeTimer.current) clearTimeout(closeTimer.current);
    },
    [],
  );

  const cancelClose = () => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    closeTimer.current = null;
  };
  const show = () => {
    cancelClose();
    if (open) return;
    const current = Number(value);
    setMax((prev) =>
      Number.isFinite(current) && current > prev ? tcoSliderMax(value, twoDecimals) : prev,
    );
    setOpen(true);
  };
  const hideSoon = () => {
    cancelClose();
    if (dragging.current) return;
    closeTimer.current = setTimeout(() => {
      if (!pointerInside.current && !dragging.current) setOpen(false);
    }, CLOSE_DELAY_MS);
  };

  return (
    <span
      ref={anchorRef}
      className="inline-flex items-baseline"
      data-testid={`${testId}-hover`}
      onPointerEnter={(event) => {
        if (event.pointerType === 'mouse') {
          pointerInside.current = true;
          show();
        }
      }}
      onPointerLeave={(event) => {
        if (event.pointerType === 'mouse') {
          pointerInside.current = false;
          hideSoon();
        }
      }}
      onPointerDown={(event) => {
        if (event.pointerType === 'touch' || event.pointerType === 'pen') show();
      }}
      onKeyDown={(event) => {
        // Typing in the field hides the slider so it never covers the next field.
        if ((event.target as HTMLInputElement).type !== 'range') {
          cancelClose();
          setOpen(false);
        }
      }}
    >
      <TcoCostField {...props} lineColour={lineColour} />
      {open && (
        <Suspense fallback={null}>
          <TcoCostSlider
            anchorRef={anchorRef}
            lineColour={lineColour}
            onOpenChange={setOpen}
            id={id}
            testId={testId}
            ariaLabel={ariaLabel}
            value={value}
            overridden={overridden}
            twoDecimals={twoDecimals}
            unit={unit}
            max={max}
            onChange={onChange}
            onCommit={onCommit}
            onPointerEnter={() => {
              pointerInside.current = true;
              cancelClose();
            }}
            onPointerLeave={() => {
              pointerInside.current = false;
              hideSoon();
            }}
            onDragChange={(active) => {
              dragging.current = active;
              if (!active && !pointerInside.current) hideSoon();
            }}
          />
        </Suspense>
      )}
    </span>
  );
}

/**
 * Per-chip $/chip/hr assumptions as one quiet line of tabular figures. Each value is an
 * inline number input (dashed underline) so a reader can type their own cost in place.
 */
export function EditableTcoBadges({
  label,
  items,
  onChange,
  onCommit,
  inputLabel,
  testId,
  badgeTestId,
  inputIdPrefix,
  inputTestIdPrefix = inputIdPrefix,
  className,
}: {
  label: string;
  items: readonly EditableTcoBadgeItem[];
  onChange: (base: string, raw: string) => void;
  onCommit?: (base: string, raw: string) => void;
  inputLabel: (chipLabel: string) => string;
  testId: string;
  badgeTestId: string;
  inputIdPrefix: string;
  inputTestIdPrefix?: string;
  className?: string;
}) {
  return (
    <p
      className={cn(
        'mb-1 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-xs text-muted-foreground tabular-nums',
        className,
      )}
      data-testid={testId}
    >
      <span>{label}</span>
      {items.map(({ base, label: chipLabel, value }) => {
        const id = `${inputIdPrefix}-${base}`;
        return (
          <span
            key={base}
            data-testid={badgeTestId}
            className="inline-flex items-baseline gap-1 whitespace-nowrap"
          >
            <label htmlFor={id} className="cursor-text">
              {chipLabel}
            </label>
            <TcoCostInput
              base={base}
              id={id}
              testId={`${inputTestIdPrefix}-${base}`}
              ariaLabel={inputLabel(chipLabel)}
              value={value}
              onChange={(raw) => onChange(base, raw)}
              onCommit={onCommit ? (raw) => onCommit(base, raw) : undefined}
            />
          </span>
        );
      })}
    </p>
  );
}

const TABLE_CELL =
  'whitespace-nowrap px-2.5 py-0.5 text-right [&+&]:border-l [&+&]:border-border/60';

const CHIP_CELL = 'w-16';

// Column headers and editable cells remain in the same table for exports,
// focus and screen readers. A narrow dashboard can wrap the columns in threes.
function priceRow(index: number) {
  return {
    '--price-row': Math.floor(index / 3),
    '--export-price-row': Math.floor(index / 6),
  } as React.CSSProperties;
}

const TABLE_STRINGS = {
  en: {
    edit: 'Edit chip prices',
    header: '$/chip/hr',
    row: 'TCO',
    reset: 'Reset',
    input: (chip: string) => `${chip} $/chip/hr`,
  },
  zh: {
    edit: '编辑芯片价格',
    header: '$/芯片/小时',
    row: 'TCO',
    reset: '重置',
    input: (name: string) => `${name} $/芯片/小时`,
  },
} as const;

interface TcoPriceTableSlots {
  rowLabel?: ReactNode;
  footnote?: ReactNode;
}

const TcoPriceTableSlotsContext = createContext<TcoPriceTableSlots>({});

/**
 * Lets the chart footer hand the price table its row label (the cost tier that
 * produced the prices) and its footnote (their source).
 */
export function TcoPriceTableSlotsProvider({
  rowLabel,
  footnote,
  children,
}: TcoPriceTableSlots & { children: ReactNode }) {
  const slots = useMemo(() => ({ rowLabel, footnote }), [rowLabel, footnote]);
  return (
    <TcoPriceTableSlotsContext.Provider value={slots}>
      {children}
    </TcoPriceTableSlotsContext.Provider>
  );
}

export function plottedChipBases(
  hwKeys: Iterable<string>,
  hasPrice: (base: string) => boolean,
): string[] {
  return [
    ...new Set(
      [...new Set(hwKeys)]
        .toSorted((a, b) => getModelSortIndex(a) - getModelSortIndex(b) || a.localeCompare(b))
        .map((key) => key.split('_')[0]),
    ),
  ].filter(hasPrice);
}

export function TcoPriceTable({
  header,
  rowLabel,
  items,
  editable = false,
  showEditHint = false,
  twoDecimals = true,
  onChange,
  onCommit,
  inputLabel,
  onReset,
  resetTestId,
  testId,
  cellTestId,
  inputIdPrefix,
  inputTestIdPrefix = inputIdPrefix,
  className,
}: {
  header?: string;
  rowLabel?: string;
  items: readonly EditableTcoBadgeItem[];
  editable?: boolean;
  showEditHint?: boolean;
  twoDecimals?: boolean;
  onChange?: (base: string, raw: string) => void;
  onCommit?: (base: string, raw: string) => void;
  inputLabel?: (chipLabel: string) => string;
  onReset?: () => void;
  resetTestId?: string;
  testId: string;
  cellTestId: string;
  inputIdPrefix: string;
  inputTestIdPrefix?: string;
  className?: string;
}) {
  const t = TABLE_STRINGS[useLocale()];
  const slots = useContext(TcoPriceTableSlotsContext);
  const [editing, setEditing] = useState<{ item: EditableTcoBadgeItem; index: number } | null>(
    null,
  );
  const shownItems =
    editing && !items.some(({ base }) => base === editing.item.base)
      ? items.toSpliced(Math.min(editing.index, items.length), 0, editing.item)
      : items;
  return (
    <div className={cn('max-w-full', className)}>
      <div
        data-testid={testId}
        data-export-table
        className="w-fit max-w-full overflow-x-auto rounded-md border border-border/60 text-muted-foreground"
      >
        <table className="border-separate border-spacing-0 text-2xs tabular-nums">
          <thead>
            <tr>
              <th
                scope="col"
                className={cn(TABLE_CELL, 'border-b border-border/60 text-left font-normal')}
              >
                {editable && showEditHint && (
                  <span
                    data-slot="chip-price-edit-hint"
                    className="no-export hidden items-center gap-1.5 font-semibold text-foreground max-md:inline-flex"
                  >
                    <Pencil aria-hidden="true" className="size-3.5 text-brand" />
                    {t.edit}
                  </span>
                )}
                {header ?? t.header}
              </th>
              {shownItems.map(({ base, label }, index) => (
                <th
                  key={base}
                  scope="col"
                  style={priceRow(index)}
                  className={cn(TABLE_CELL, CHIP_CELL, 'border-b border-border/60 font-normal')}
                >
                  {editable ? (
                    <label htmlFor={`${inputIdPrefix}-${base}`} className="cursor-text">
                      {label}
                    </label>
                  ) : (
                    label
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              <th
                scope="row"
                className={cn(
                  TABLE_CELL,
                  'text-left font-normal [&_[data-slot=select-trigger]]:w-32 sm:[&_[data-slot=select-trigger]]:w-64',
                )}
              >
                {slots.rowLabel ?? rowLabel ?? t.row}
              </th>
              {shownItems.map(({ base, label, value, overridden }, index) => (
                <td
                  key={base}
                  style={priceRow(index)}
                  data-testid={cellTestId}
                  data-overridden={overridden ? '' : undefined}
                  className={cn(TABLE_CELL, CHIP_CELL, 'text-xs font-semibold')}
                  onFocus={() => setEditing({ item: shownItems[index], index })}
                  onBlur={() => setEditing(null)}
                >
                  {editable ? (
                    <TcoCostInput
                      base={base}
                      id={`${inputIdPrefix}-${base}`}
                      testId={`${inputTestIdPrefix}-${base}`}
                      ariaLabel={(inputLabel ?? t.input)(label)}
                      value={value}
                      overridden={overridden}
                      twoDecimals={twoDecimals}
                      unit={header}
                      className="text-right font-semibold"
                      onChange={(raw) => onChange?.(base, raw)}
                      onCommit={onCommit ? (raw) => onCommit(base, raw) : undefined}
                    />
                  ) : (
                    <span className="text-foreground">
                      {twoDecimals ? twoDecimalValue(value) : value}
                    </span>
                  )}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
      {(slots.footnote || onReset || editable) && (
        <div className="mt-1 flex min-h-4 flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          {slots.footnote}
          {onReset && (
            <button
              type="button"
              data-testid={resetTestId}
              className="no-export cursor-pointer rounded-xs text-2xs leading-4 text-muted-foreground underline-offset-2 hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-ring max-sm:min-h-11 max-sm:min-w-11 max-sm:text-sm"
              onClick={onReset}
            >
              {t.reset}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
