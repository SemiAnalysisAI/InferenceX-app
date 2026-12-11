import type { Locale } from '@/lib/i18n/i18n';
import { useLocale } from '@/lib/i18n/use-locale';

const STRINGS = {
  en: (points: number, pct: number) =>
    `Not drawn at ${pct}% utilization: ${points} ${points === 1 ? 'point has' : 'points have'} no valid idle window.`,
  zh: (points: number, pct: number) =>
    `服务时长占比为 ${pct}% 时未绘制 ${points} 个点：这些点缺少有效的空闲窗口。`,
} satisfies Record<Locale, (points: number, pct: number) => string>;

const CSV_STRINGS = {
  en: (pct: number, points: number) =>
    `Energy is scaled to ${pct}% utilization (Assumed): each value adds the idle power between requests.${points > 0 ? ` ${points} ${points === 1 ? 'point has' : 'points have'} no valid idle window and no value at this utilization.` : ''}`,
  zh: (pct: number, points: number) =>
    `能耗按服务时长占比 ${pct}%（假设值）换算：每个数值计入请求间隙的空闲功耗。${points > 0 ? `${points} 个点缺少有效的空闲窗口，在此服务时长占比下没有数值。` : ''}`,
} satisfies Record<Locale, (pct: number, points: number) => string>;

/** The CSV note below 100% utilization: the assumed utilization and the points it leaves without a value. */
export const utilizationCsvNote = (pct: number, points: number, locale: Locale): string =>
  CSV_STRINGS[locale](pct, points);

/** Counts the points a utilization below 100% hides because they have no idle window to scale by. */
export function UtilizationHiddenNote({ points, pct }: { points: number; pct: number }) {
  return (
    <p
      className="text-3xs leading-tight text-muted-foreground"
      data-testid="utilization-hidden-note"
    >
      {STRINGS[useLocale()](points, pct)}
    </p>
  );
}
