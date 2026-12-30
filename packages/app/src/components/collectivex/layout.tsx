import type { ReactNode } from 'react';

import { Card } from '@/components/ui/card';
import { ControlPanel } from '@/components/ui/control-panel';
import { Label } from '@/components/ui/label';
import { useLocale } from '@/lib/i18n/use-locale';
import { SegmentedToggle } from '@/components/ui/segmented-toggle';

// Both suites and the initial placeholder use the same tracks. A row includes the
// caption, its gap and a 44px touch target (36px at desktop density), and grows to
// fit a note below its control.
export function FilterCard({
  context,
  children,
  testId,
  disabled,
}: {
  context: ReactNode;
  children?: ReactNode;
  testId?: string;
  disabled?: boolean;
}) {
  const locale = useLocale();
  return (
    <Card className="relative z-10 py-4 md:py-5" data-testid={testId}>
      <ControlPanel
        legend={locale === 'zh' ? '图表筛选' : 'Chart Filters'}
        className="grid-cols-1 px-2 sm:px-4"
      >
        <div className="grid h-38 min-w-0 grid-cols-1 content-start gap-x-5 gap-y-1.5 sm:h-20 sm:grid-cols-[13rem_minmax(0,1fr)]">
          {context}
        </div>
        <fieldset
          disabled={disabled}
          className="grid min-w-0 grid-cols-1 grid-rows-[repeat(10,var(--row))] gap-x-4 gap-y-3 [--row:minmax(4.5rem,auto)] sm:grid-cols-2 sm:grid-rows-[repeat(5,var(--row))] md:[--row:minmax(4rem,auto)] lg:grid-cols-4 lg:grid-rows-[repeat(3,var(--row))] xl:grid-cols-5 xl:grid-rows-[repeat(2,var(--row))]"
        >
          {children}
        </fieldset>
      </ControlPanel>
    </Card>
  );
}

export function ControlGroup({
  label,
  htmlFor,
  children,
  className = '',
}: {
  label: string;
  htmlFor?: string;
  children: ReactNode;
  className?: string;
}) {
  const Group = htmlFor ? 'div' : 'fieldset';
  return (
    <Group className={`min-w-0 ${className}`}>
      {htmlFor ? (
        <Label className="mb-1.5" htmlFor={htmlFor}>
          {label}
        </Label>
      ) : (
        <legend className="mb-1.5 text-sm font-medium leading-5">{label}</legend>
      )}
      {children}
    </Group>
  );
}

export const CHART_HEIGHT = 560;
export const CHART_MARGIN = { top: 24, right: 24, bottom: 65, left: 82 };
export const CAPTION = 'h-28 overflow-y-auto [overflow-wrap:anywhere] sm:h-20';
export const NOTES =
  'mt-2 h-36 space-y-1 overflow-y-auto text-xs text-muted-foreground [overflow-wrap:anywhere] sm:h-24 lg:h-20';
// Leave room below the SVG for a two-line touch hint even when it fits in the top gutter.
// Keep the slot through collapse, pinning and an empty legend.
export const CHART_CARD =
  'relative [&_[data-slot=chart-plot]]:min-h-[600px] [&_[data-slot=chart-legend-wrapper]]:min-w-0 max-lg:[&_[data-slot=chart-legend-wrapper]]:h-64 max-lg:[&_.sidebar-legend]:h-64 max-lg:[&_.sidebar-legend]:max-h-64 lg:[&_.sidebar-legend]:h-full max-lg:[&_[data-slot=chart-details-frame]]:max-h-64 lg:[&_[data-slot=chart-legend-wrapper]]:w-92!';

export function ChartPlaceholder() {
  return (
    <Card aria-hidden="true" data-testid="collectivex-chart-placeholder">
      <div className={CAPTION} />
      <div className="h-[600px] rounded-lg bg-muted/20" />
      <div className="mt-3 h-64 lg:hidden" />
      <div className={NOTES} />
    </Card>
  );
}

export function ToggleControl<T extends string>({
  label,
  ariaLabel = label,
  groupClassName,
  ...props
}: Omit<React.ComponentProps<typeof SegmentedToggle<T>>, 'ariaLabel'> & {
  label: string;
  ariaLabel?: string;
  groupClassName?: string;
}) {
  return (
    <ControlGroup label={label} className={groupClassName}>
      <SegmentedToggle<T> role="group" size="default" ariaLabel={ariaLabel} {...props} />
    </ControlGroup>
  );
}
