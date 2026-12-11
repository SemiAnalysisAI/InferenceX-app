import type { Locale } from '@/lib/i18n/i18n';
import { useLocale } from '@/lib/i18n/use-locale';

const STRINGS = {
  en: (points: number, pct: number) =>
    `Not drawn at ${pct}% utilization: ${points} ${points === 1 ? 'point has' : 'points have'} no valid idle window.`,
  zh: (points: number, pct: number) =>
    `服务时长占比为 ${pct}% 时未绘制 ${points} 个点：这些点缺少有效的空闲窗口。`,
} satisfies Record<Locale, (points: number, pct: number) => string>;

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
