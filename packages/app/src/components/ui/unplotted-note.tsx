import { overlayRunColor } from '@/lib/charts/overlay-run-style';
import type { Locale } from '@/lib/i18n/i18n';
import { useLocale } from '@/lib/i18n/use-locale';

const STRINGS = {
  en: { colon: ': ', separator: ', ', count: (points: number) => ` (${points})` },
  zh: { colon: '：', separator: '、', count: (points: number) => `（${points}）` },
} satisfies Record<Locale, unknown>;

export interface UnplottedChip {
  label: string;
  points: number;
  /** An unofficial run's index, which draws its swatch and appends `unofficial`. */
  overlayRunIndex?: number;
}

export interface UnplottedGroup {
  reason: string;
  /** The reason as the reader sees it. */
  label: string;
  chips: readonly UnplottedChip[];
}

/**
 * A chart notice naming the points a chart leaves out, grouped by why, so a missing point reads
 * differently from a missing benchmark. The caller writes the heading, the reason labels and the
 * optional action; this lays them out the same way on every chart.
 */
export function UnplottedNote({
  testId,
  heading,
  groups,
  unofficial,
  action,
}: {
  testId: string;
  heading: string;
  groups: readonly UnplottedGroup[];
  /** Appended to an unofficial run's chip. */
  unofficial: string;
  action?: { label: string; onClick: () => void };
}) {
  const t = STRINGS[useLocale()];
  return (
    <div data-testid={testId} className="text-xs leading-5 text-muted-foreground">
      <p>
        {heading}
        {action && (
          <>
            {' '}
            <button
              type="button"
              className="underline underline-offset-2 hover:text-foreground"
              onClick={action.onClick}
            >
              {action.label}
            </button>
          </>
        )}
      </p>
      <ul>
        {groups.map((group) => (
          <li key={group.reason} data-reason={group.reason}>
            <span className="font-medium text-foreground">{group.label}</span>
            {t.colon}
            {group.chips.map((chip, index) => (
              <span key={`${chip.label}|${chip.overlayRunIndex ?? ''}`}>
                {index > 0 && t.separator}
                {chip.overlayRunIndex !== undefined && (
                  <span
                    aria-hidden="true"
                    data-testid="unplotted-run-swatch"
                    className="mr-1 inline-block size-2 rounded-full align-middle"
                    style={{ backgroundColor: overlayRunColor(chip.overlayRunIndex) }}
                  />
                )}
                {chip.label}
                {chip.overlayRunIndex !== undefined && ` · ${unofficial}`}
                {t.count(chip.points)}
              </span>
            ))}
          </li>
        ))}
      </ul>
    </div>
  );
}
