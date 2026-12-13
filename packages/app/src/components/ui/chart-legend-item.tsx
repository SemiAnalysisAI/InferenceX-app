import { Plus, Table2, X } from 'lucide-react';
import React from 'react';

import { legendSwatchDasharray } from '@/lib/charts/framework-dash';
import { useLocale } from '@/lib/i18n/use-locale';
import { cn } from '@/lib/shared/utils';

import { LegendLabel } from './legend-label';

const STRINGS = {
  en: {
    hide: (label: string) => `Hide ${label}`,
    show: (label: string) => `Show ${label}`,
    showAllPoints: (label: string) => `Show all ${label} data points`,
  },
  zh: {
    hide: (label: string) => `隐藏 ${label}`,
    show: (label: string) => `显示 ${label}`,
    showAllPoints: (label: string) => `显示 ${label} 的全部数据点`,
  },
} as const;

export interface CommonLegendItemProps {
  name: string;
  hw?: string;
  label: string;
  /**
   * The name assistive technology reads for the item, its hide control and its points control,
   * when the visible label alone does not identify it (e.g. the same label under two sections).
   * It should start with the visible label.
   */
  accessibleLabel?: string;
  color: string;
  lineDasharray?: string;
  isActive: boolean;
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
  hideAriaLabel?: string;
  isRemovable?: boolean;
  onShowPoints?: (name: string) => void;
  showPointsAriaLabel?: string;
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

const ChartLegendItem: React.FC<CommonLegendItemProps> = ({
  name,
  label,
  accessibleLabel,
  color,
  lineDasharray: requestedDasharray,
  title,
  isActive,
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
  hideAriaLabel,
  showPointsAriaLabel,
  blockedReason,
  idScope,
  forceLineSwatch = false,
  swatch,
}) => {
  const locale = useLocale();
  const lineDasharray = forceLineSwatch
    ? requestedDasharray
    : legendSwatchDasharray(requestedDasharray);
  const t = STRINGS[locale];
  const id = `checkbox-${idScope ? `${idScope}-` : ''}${hw || name}`;
  const isLongText = (label ?? '').length > 8;
  const canRemove = isActive && Boolean(onRemove);
  const isBlocked = !isActive && Boolean(blockedReason);
  const canRestore = !isActive && !isBlocked;
  const blockedReasonId = `${id}-blocked-reason`;

  const content = (
    <>
      <input
        type="checkbox"
        id={id}
        checked={isActive}
        onChange={() => onClick(hw || name)}
        aria-label={accessibleLabel}
        aria-disabled={isBlocked || undefined}
        aria-describedby={isBlocked ? blockedReasonId : undefined}
        className="sr-only peer"
      />
      {isBlocked && (
        <span id={blockedReasonId} className="sr-only">
          {blockedReason}
        </span>
      )}
      <label
        htmlFor={id}
        className={cn(
          'group/item flex items-center rounded-sm peer-focus-visible:outline-2 peer-focus-visible:outline-ring',
          isBlocked ? 'cursor-not-allowed' : 'cursor-pointer hover:underline',
          isLegendExpanded ? 'w-fit whitespace-nowrap' : 'max-w-full',
          sidebarMode && 'min-w-0',
          // Stretch to the points button on phones. Export hides the button, so rows stay compact.
          onShowPoints && 'max-md:min-w-0 max-md:flex-1 max-md:self-stretch',
        )}
        title={isBlocked ? blockedReason : !isLegendExpanded && isLongText ? label : title}
        data-blocked={isBlocked || undefined}
        onMouseEnter={onHover && isActive ? () => onHover(hw || name) : undefined}
        onMouseLeave={onHoverEnd && isActive ? onHoverEnd : undefined}
      >
        <span
          className={cn(
            'relative inline-flex h-3 items-center justify-center mr-2 flex-shrink-0',
            lineDasharray === undefined && swatch === undefined ? 'w-3' : 'w-6',
          )}
        >
          {swatch === undefined ? (
            lineDasharray === undefined ? (
              <span
                className={cn(
                  'size-3 rounded-full transition-opacity',
                  (canRemove || canRestore) && 'group-hover/item:opacity-0!',
                )}
                style={{ backgroundColor: color, opacity: sidebarMode && !isActive ? 0.3 : 1 }}
              />
            ) : (
              <svg
                width="24"
                height="12"
                viewBox="0 0 24 12"
                data-testid="legend-line-swatch"
                className={cn(
                  'transition-opacity',
                  (canRemove || canRestore) && 'group-hover/item:opacity-0!',
                )}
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
                (canRemove || canRestore) && 'group-hover/item:opacity-0!',
              )}
              style={{ opacity: sidebarMode && !isActive ? 0.3 : 1 }}
              aria-hidden="true"
            >
              {swatch}
            </span>
          )}
          {canRemove && (
            <span
              role="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onRemove!(hw || name);
              }}
              className="absolute inset-0 inline-flex items-center justify-center opacity-0 group-hover/item:opacity-100"
              aria-label={hideAriaLabel ?? t.hide(accessibleLabel ?? label)}
              title={t.hide(label)}
            >
              <X size={14} strokeWidth={4} className="text-foreground" />
            </span>
          )}
          {canRestore && (
            <span
              className="absolute inset-0 inline-flex items-center justify-center opacity-0 group-hover/item:opacity-100"
              title={t.show(label)}
              aria-hidden="true"
            >
              <Plus size={14} strokeWidth={4} className="text-foreground" />
            </span>
          )}
        </span>
        <span
          className={cn(
            sidebarMode ? 'pr-1' : 'pr-2',
            isLongText && !isLegendExpanded
              ? 'truncate min-w-0'
              : isLegendExpanded
                ? 'whitespace-nowrap'
                : 'whitespace-normal',
            sidebarMode && !isActive && 'opacity-50',
          )}
        >
          <LegendLabel label={label} />
        </span>
      </label>
      {onShowPoints && (
        <button
          type="button"
          data-testid={`legend-points-${hw || name}`}
          aria-label={showPointsAriaLabel ?? t.showAllPoints(accessibleLabel ?? label)}
          onClick={() => onShowPoints(hw || name)}
          className="no-export ml-auto inline-flex size-11 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-opacity hover:text-foreground active:bg-muted md:-my-1 md:size-auto md:rounded-sm md:p-1 md:opacity-35 md:group-hover/row:opacity-100"
        >
          <Table2 size={13} className="max-md:size-4" />
        </button>
      )}
    </>
  );

  const wrapperClassName = cn(
    'transition-opacity duration-300',
    isActive ? 'opacity-100' : sidebarMode ? 'no-export' : 'opacity-50 no-export',
    isHighlighted && 'text-red-900 dark:text-red-400 font-bold',
    onShowPoints && 'group/row flex w-full items-center',
  );

  if (asFragment) {
    return (
      <div key={hw || name} className={wrapperClassName}>
        {content}
      </div>
    );
  }

  return (
    <li key={hw || name} className={wrapperClassName}>
      {content}
    </li>
  );
};

export default ChartLegendItem;
