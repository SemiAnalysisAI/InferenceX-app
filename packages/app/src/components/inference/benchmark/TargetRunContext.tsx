import { useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { ChevronDown, X } from 'lucide-react';
import { useLocale } from '@/lib/i18n/use-locale';
import type { InferenceData, InferencePricing } from '../types';
import { STRINGS } from './benchmark-copy';
import { bracket, pricingFor, type Reading } from './benchmark-data';
import type { ComparisonReadout } from './comparison-readout';
import { PointDetails } from './BenchmarkDetails';
import { TargetMeasurements } from './TargetMeasurements';
import { useReadoutColor, type ComparisonColors } from './useReadoutColor';
import sheet from './benchmark.module.css';

/** Give the comparison its own measurements without filtering or reordering the data table. */
export function TargetRunContext({
  readout: { results, target, pair },
  metric,
  memoryBasis,
  activeKeys,
  highContrastKeys,
}: InferencePricing & ComparisonColors & { readout: ComparisonReadout }) {
  const color = useReadoutColor({ activeKeys, highContrastKeys });
  const locale = useLocale();
  const t = STRINGS[locale];
  const units = pricingFor(metric, memoryBasis) === 'chip' ? t.measuredChip : t.measuredDollar;
  const [picked, setPicked] = useState<{ point: InferenceData; row: Reading } | null>(null);
  const trigger = useRef<HTMLElement | null>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const selection =
    picked &&
    results.find(
      (row) =>
        row.gpu === picked.row.gpu &&
        row.source === picked.row.source &&
        bracket(row.points, target).includes(picked.point),
    );
  // A refresh can replace the run while its sheet is open. Discard it so a
  // cache hit later cannot reopen that sheet without another explicit action.
  if (picked && !selection) setPicked(null);
  return (
    <>
      <details
        open={Boolean(pair)}
        className="group/runs mb-3 border-b"
        data-testid="benchmark-runs"
      >
        <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-3 text-sm font-semibold md:text-base [&::-webkit-details-marker]:hidden">
          <span className="flex flex-wrap items-baseline gap-x-2">
            <span>{locale === 'zh' ? '相邻实测数据' : 'Nearest measurements'}</span>
            <span className="text-xs font-normal text-muted-foreground tabular-nums md:text-sm">
              P90 {target} tok/s/user
            </span>
          </span>
          <ChevronDown aria-hidden size={17} className="text-brand group-open/runs:rotate-180" />
        </summary>
        <TargetMeasurements
          rows={results}
          speed={target}
          units={units}
          tableColor={color}
          onPoint={(item) => {
            trigger.current =
              document.activeElement instanceof HTMLElement ? document.activeElement : null;
            setPicked(item);
          }}
        />
        <Dialog.Root
          open={Boolean(selection)}
          onOpenChange={(open) => {
            if (!open) setPicked(null);
          }}
        >
          <Dialog.Portal>
            <Dialog.Overlay className={sheet.backdrop} />
            <Dialog.Content
              className={sheet.sheet}
              data-testid="benchmark-point"
              onOpenAutoFocus={(event) => {
                event.preventDefault();
                title.current?.focus({ preventScroll: true });
              }}
              onCloseAutoFocus={(event) => {
                event.preventDefault();
                trigger.current?.focus({ preventScroll: true });
              }}
            >
              <div className={sheet.sheetHead}>
                <span />
                <Dialog.Title ref={title} tabIndex={-1}>
                  {t.runDetails}
                </Dialog.Title>
                <Dialog.Close aria-label={t.close} className={sheet.round}>
                  <X size={18} />
                </Dialog.Close>
              </div>
              <div className={sheet.sheetBody}>
                <Dialog.Description className="sr-only">{picked?.row.name}</Dialog.Description>
                {picked && selection && (
                  <PointDetails point={picked.point} row={selection} units={units} />
                )}
              </div>
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
      </details>
      <h3 className="mb-2 text-sm font-semibold md:text-base">
        {locale === 'zh' ? '全部实测数据' : 'All measurements'}
      </h3>
    </>
  );
}
