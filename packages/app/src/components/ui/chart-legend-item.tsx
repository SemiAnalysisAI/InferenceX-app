import { Check, Plus, Table2, X } from 'lucide-react';
import React from 'react';

import { measureTextWidth, useFontsVersion } from '@/lib/d3-chart/dynamic-margins';
import { legendSwatchDasharray } from '@/lib/charts/framework-dash';
import { useLocale } from '@/lib/i18n/use-locale';
import { cn } from '@/lib/shared/utils';

import { LegendLabel } from './legend-label';

const STRINGS = {
  en: {
    selectionHelp:
      'Select a visible series to isolate it. Select it again to restore all series. When multiple series are visible, use Hide to remove one.',
    hide: (label: string) => `Hide ${label}`,
    show: (label: string) => `Show ${label}`,
    showOnly: (label: string) => `Show only ${label}`,
    showAllPoints: (label: string) => `Show all ${label} data points`,
    showCount: (label: string, count: number) =>
      `View ${count} ${count === 1 ? 'point' : 'points'} for ${label}`,
  },
  zh: {
    selectionHelp:
      '选择某个可见序列可单独查看，再次选择可恢复显示全部序列。显示多个序列时，可用“隐藏”按钮移除其中一个。',
    hide: (label: string, spaced = false) =>
      `隐藏${spaced && /^[A-Za-z0-9]/u.test(label) ? ' ' : ''}${label}`,
    show: (label: string) => `显示 ${label}`,
    showOnly: (label: string) => `只显示 ${label}`,
    showAllPoints: (label: string) => `显示${label}的全部数据点`,
    showCount: (label: string, count: number) => `查看 ${label} 的 ${count} 个数据点`,
  },
} as const;

export interface CommonLegendItemProps {
  name: string;
  hw?: string;
  label: string;
  /** The inference workspace splits the hardware and engine and links the table's row count. */
  workspace?: boolean;
  seriesName?: string;
  pointCount?: number;
  /**
   * The name assistive technology reads for the item, its hide control and its points control,
   * when the visible label alone does not identify it (e.g. the same label under two sections).
   * It should start with the visible label.
   */
  accessibleLabel?: string;
  /** Compact sidebar rows with progressively shorter names for unusually narrow slots. */
  oneLine?: { dense: boolean; fallback: string; id: string };
  color: string;
  lineDasharray?: string;
  isActive: boolean;
  staticKey?: boolean;
  /** When defined, the checkbox controls glow instead of series visibility. */
  neonSelected?: boolean;
  isHighlighted?: boolean;
  onClick: (name: string) => void;
  onHover?: (id: string) => void;
  onHoverEnd?: () => void;
  title?: string;
  asFragment?: boolean;
  tooltip?: React.JSX.Element | null;
  isLegendExpanded?: boolean;
  sidebarMode?: boolean;
  onRemove?: (name: string) => void;
  isRemovable?: boolean;
  onShowPoints?: (name: string) => void;
  /** Items sharing a section render after the main list under that heading, in given order. */
  section?: string;
  /** Why enabling this inactive item is blocked; shown as its tooltip with a not-allowed cursor. */
  blockedReason?: string;
  /** Prefixes the checkbox id so several legends for the same items on one page do not share ids. */
  idScope?: string;
  /** Always draw the line swatch, for keys whose dash is the meaning (e.g. GPU role). */
  forceLineSwatch?: boolean;
  /** Custom 24×12 swatch drawn instead of the dot or line, e.g. a chart's hatched fill. */
  swatch?: React.ReactNode;
}

function ChartLegendItem(props: CommonLegendItemProps) {
  return props.oneLine ? (
    <MeasuredLegendRow {...props} oneLine={props.oneLine} />
  ) : (
    <LegendRow {...props} />
  );
}

function MeasuredLegendRow(
  props: CommonLegendItemProps & { oneLine: NonNullable<CommonLegendItemProps['oneLine']> },
) {
  const { label, oneLine } = props;
  const slot = React.useRef<HTMLSpanElement>(null);
  const [alternate, setAlternate] = React.useState('');
  const version = useFontsVersion();
  const { dense, fallback, id: shortId } = oneLine;
  React.useLayoutEffect(() => {
    const el = slot.current;
    if (!el) return;
    const fit = () => {
      if (!el.clientWidth) return;
      const css = getComputedStyle(el);
      const room = el.clientWidth - (Number.parseFloat(css.paddingRight) || 0) - 1;
      const font = `${css.fontWeight} ${css.fontSize} ${css.fontFamily}`;
      const fits = (value: string) => measureTextWidth(value, font) <= room;
      setAlternate(fits(label) ? '' : fits(fallback) ? fallback : shortId);
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(el);
    return () => observer.disconnect();
  }, [label, fallback, shortId, dense, version]);
  const shown = alternate || label;
  return <LegendRow {...props} slot={slot} shown={shown} />;
}

function LegendRow({
  slot,
  shown,
  name,
  label,
  workspace,
  seriesName,
  pointCount,
  accessibleLabel: fullName,
  oneLine,
  color,
  lineDasharray: requestedDasharray,
  title,
  isActive,
  staticKey = false,
  neonSelected,
  onClick,
  onHover,
  onHoverEnd,
  hw,
  isHighlighted,
  asFragment = false,
  isLegendExpanded = true,
  sidebarMode = false,
  onRemove,
  onShowPoints,
  blockedReason,
  idScope,
  forceLineSwatch = false,
  swatch,
}: CommonLegendItemProps & { slot?: React.Ref<HTMLSpanElement>; shown?: string }) {
  const locale = useLocale();
  const lineDasharray = forceLineSwatch
    ? requestedDasharray
    : legendSwatchDasharray(requestedDasharray);
  const t = STRINGS[locale];
  const id = `checkbox-${idScope ? `${idScope}-` : ''}${hw || name}`;
  const isLongText = (label ?? '').length > 8;
  const canRemove = !staticKey && isActive && Boolean(onRemove);
  const isBlocked = !isActive && Boolean(blockedReason);
  const canRestore = !staticKey && !isActive && !isBlocked;
  const blockedReasonId = `${id}-blocked-reason`;
  const checkbox = React.useRef<HTMLInputElement>(null);

  const accessibleLabel =
    shown && fullName && !fullName.startsWith(shown) ? `${shown} · ${fullName}` : fullName;

  const suffix =
    workspace && seriesName && label.startsWith(`${seriesName} `)
      ? label.slice(seriesName.length + 1)
      : '';
  const inParentheses = suffix.startsWith('(') && suffix.endsWith(')');
  const pointsLabel =
    workspace && pointCount !== undefined
      ? t.showCount(accessibleLabel ?? label, pointCount)
      : t.showAllPoints(accessibleLabel ?? label);
  const marker = workspace && !lineDasharray && !swatch;
  const showSelectionHelp = Boolean(
    oneLine || (marker && neonSelected === undefined && !hw?.startsWith('overlay-run-')),
  );
  const remove = canRemove && (
    <button
      type="button"
      data-legend-remove=""
      aria-label={t.hide(accessibleLabel ?? label, Boolean(oneLine))}
      title={t.hide((oneLine && fullName) || label, Boolean(oneLine))}
      className={
        workspace
          ? 'no-export inline-grid size-11 shrink-0 place-items-center rounded-md'
          : 'no-export inline-flex size-6 shrink-0 items-center justify-center rounded-sm text-foreground pointer-coarse:max-md:h-8 pointer-coarse:max-md:w-11 pointer-fine:absolute pointer-fine:top-1/2 pointer-fine:left-0 pointer-fine:-translate-y-1/2 pointer-fine:opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-foreground'
      }
      onClick={() => {
        // The hide button disappears when the series is deselected.
        checkbox.current?.focus({ preventScroll: true });
        onHoverEnd?.();
        onRemove!(hw || name);
      }}
    >
      {marker ? (
        <span
          className="relative inline-grid size-5 place-items-center rounded-full border-3"
          style={{ borderColor: color }}
        >
          <Check size={12} strokeWidth={2.5} aria-hidden="true" />
        </span>
      ) : (
        <X size={14} strokeWidth={workspace ? 2 : 4} aria-hidden="true" />
      )}
    </button>
  );
  const Label = staticKey ? 'span' : 'label';
  const content = (
    <>
      {workspace && remove}
      {!staticKey && (
        <input
          ref={checkbox}
          type="checkbox"
          id={id}
          checked={neonSelected ?? isActive}
          onChange={() => {
            if (isActive) onHoverEnd?.();
            onClick(hw || name);
          }}
          aria-label={
            neonSelected === undefined
              ? accessibleLabel
              : `${accessibleLabel ?? label} · ${locale === 'zh' ? '霓虹高亮' : 'Neon'}`
          }
          aria-disabled={isBlocked || undefined}
          aria-describedby={
            isBlocked ? blockedReasonId : showSelectionHelp ? `${id}-help` : undefined
          }
          className="sr-only peer"
        />
      )}
      {!staticKey && showSelectionHelp && (
        <span className="sr-only" id={`${id}-help`}>
          {t.selectionHelp}
        </span>
      )}
      {!staticKey && isBlocked && (
        <span id={blockedReasonId} className="sr-only">
          {blockedReason}
        </span>
      )}
      <Label
        htmlFor={staticKey ? undefined : id}
        data-neon-selected={neonSelected}
        className={cn(
          'group/item flex min-h-6 items-center rounded-sm peer-focus-visible:outline-2 peer-focus-visible:-outline-offset-2 peer-focus-visible:outline-foreground',
          !staticKey && (isBlocked ? 'cursor-not-allowed' : 'cursor-pointer hover:underline'),
          isLegendExpanded ? 'w-fit whitespace-nowrap' : 'max-w-full',
          sidebarMode && 'min-w-0',
          oneLine && 'flex-1 whitespace-nowrap pointer-coarse:min-h-11',
          neonSelected && 'bg-foreground/10 font-semibold',
          // Stretch to the points button on phones. Export hides the button, so rows stay compact.
          onShowPoints && 'max-md:min-w-0 max-md:flex-1 max-md:self-stretch',
        )}
        title={
          isBlocked ? blockedReason : !oneLine && !isLegendExpanded && isLongText ? label : title
        }
        data-blocked={isBlocked || undefined}
      >
        <span
          data-series-key={marker ? (canRemove ? 'removable' : 'fixed') : undefined}
          className={cn(
            'relative inline-flex h-3 items-center justify-center mr-2 flex-shrink-0',
            neonSelected && 'drop-shadow-[0_0_3px_var(--series-glow)]',
            lineDasharray === undefined && swatch === undefined ? 'w-3 ml-1' : 'w-6',
            canRemove &&
              'pointer-fine:group-hover/row:invisible pointer-fine:group-has-[[data-legend-remove]:focus-visible]/row:invisible',
          )}
          style={neonSelected ? ({ '--series-glow': color } as React.CSSProperties) : undefined}
        >
          {swatch === undefined ? (
            lineDasharray === undefined ? (
              <span
                className={cn(
                  'size-3 rounded-full transition-opacity',
                  canRestore && 'group-hover/item:opacity-0!',
                )}
                style={{ backgroundColor: color, opacity: sidebarMode && !isActive ? 0.3 : 1 }}
              />
            ) : (
              <svg
                width="24"
                height="12"
                viewBox="0 0 24 12"
                data-testid="legend-line-swatch"
                className={cn('transition-opacity', canRestore && 'group-hover/item:opacity-0!')}
                style={{ opacity: sidebarMode && !isActive ? 0.3 : 1 }}
                aria-hidden="true"
              >
                <line
                  x1="1"
                  y1="6"
                  x2="23"
                  y2="6"
                  stroke={color}
                  strokeWidth="2.25"
                  strokeDasharray={lineDasharray === 'none' ? undefined : lineDasharray}
                />
              </svg>
            )
          ) : (
            <span
              data-testid="legend-custom-swatch"
              className={cn(
                'inline-flex transition-opacity',
                canRestore && 'group-hover/item:opacity-0!',
              )}
              style={{ opacity: sidebarMode && !isActive ? 0.3 : 1 }}
              aria-hidden="true"
            >
              {swatch}
            </span>
          )}
          {canRestore && (
            <span
              className="absolute inset-0 inline-flex items-center justify-center opacity-0 group-hover/item:opacity-100"
              title={t.show((oneLine && fullName) || label)}
              aria-hidden="true"
            >
              <Plus size={14} strokeWidth={4} className="text-foreground" />
            </span>
          )}
        </span>
        <span
          ref={slot}
          title={canRemove ? t.showOnly((oneLine && fullName) || label) : undefined}
          data-export-label={oneLine ? fullName : undefined}
          className={cn(
            sidebarMode ? 'pr-1' : 'pr-2',
            oneLine?.dense && 'text-xs',
            oneLine
              ? 'min-w-0 flex-1 whitespace-nowrap'
              : isLongText && !isLegendExpanded
                ? 'truncate min-w-0 max-md:text-balance'
                : isLegendExpanded
                  ? 'whitespace-nowrap'
                  : 'whitespace-normal',
            !isActive && 'opacity-75',
          )}
        >
          {oneLine ? (
            shown
          ) : suffix ? (
            <>
              {seriesName}{' '}
              <span data-series-engine="">
                {inParentheses && <span className="hidden export-only">(</span>}
                <LegendLabel label={inParentheses ? suffix.slice(1, -1) : suffix} />
                {inParentheses && <span className="hidden export-only">)</span>}
              </span>
            </>
          ) : (
            <LegendLabel label={label} />
          )}
        </span>
      </Label>
      {!staticKey && onShowPoints && (
        <button
          type="button"
          data-testid={`legend-points-${hw || name}`}
          aria-label={pointsLabel}
          title={workspace ? pointsLabel : undefined}
          onClick={() => onShowPoints(hw || name)}
          className={
            workspace
              ? 'no-export ml-auto inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-md font-medium text-brand tabular-nums hover:bg-accent hover:underline'
              : 'no-export ml-auto inline-flex h-8 w-11 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-opacity hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-foreground active:bg-muted md:size-6 md:rounded-sm md:opacity-75 md:group-hover/row:opacity-100 md:focus-visible:opacity-100'
          }
        >
          {workspace && pointCount !== undefined ? (
            pointCount.toLocaleString('en-US')
          ) : (
            <Table2 size={16} aria-hidden="true" />
          )}
        </button>
      )}
      {!workspace && remove}
    </>
  );

  const wrapperClassName = cn(
    'group/row relative flex items-center',
    oneLine &&
      'pointer-coarse:[&_[data-legend-remove]]:size-11! pointer-coarse:[&:not(:has([data-legend-remove]))]:pr-11',
    !isActive && 'no-export',
    isHighlighted && 'text-red-900 dark:text-red-400 font-bold',
    onShowPoints && 'w-full',
  );

  const Row = asFragment ? 'div' : 'li';
  return (
    <Row
      key={hw || name}
      className={wrapperClassName}
      onFocus={
        (workspace || oneLine) && !staticKey && isActive && onHover
          ? (event) => {
              if (!event.currentTarget.contains(event.relatedTarget)) onHover(hw || name);
            }
          : undefined
      }
      onBlur={
        (workspace || oneLine) && !staticKey && isActive && onHoverEnd
          ? (event) => {
              if (!event.currentTarget.contains(event.relatedTarget)) onHoverEnd();
            }
          : undefined
      }
      onMouseEnter={!staticKey && onHover && isActive ? () => onHover(hw || name) : undefined}
      onMouseLeave={!staticKey && isActive ? onHoverEnd : undefined}
    >
      {content}
    </Row>
  );
}

export default ChartLegendItem;
