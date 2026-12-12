import { track } from '@/lib/analytics/analytics';
import { UnplottedNote } from '@/components/ui/unplotted-note';
import type { Locale } from '@/lib/i18n/i18n';
import { useLocale } from '@/lib/i18n/use-locale';
import { powerBasisLabel, type PowerBasisLabelStyle } from '@/lib/power/power-basis';

import { allInMeasuredReasonLabel } from '../utils/inference-table-data';
import type { UnplottedModeledPower } from '../utils/power-chip-coverage';

const latinGap = (text: string) => (/^[A-Za-z]/u.test(text) ? ' ' : '');

const STRINGS = {
  en: {
    heading: {
      points: (points: number, boundary: string) =>
        `Not drawn: ${points} ${points === 1 ? 'point has' : 'points have'} measured GPU power but no ${boundary} estimate.`,
      lines: (points: number, boundary: string) =>
        `No ${boundary} line for ${points} ${points === 1 ? 'point' : 'points'} with measured GPU power but no estimate.`,
    },
    either: (labels: string[]) => labels.join(' or '),
    unofficial: 'unofficial',
    showTable: 'Show in table',
  },
  zh: {
    heading: {
      points: (points: number, boundary: string) =>
        `图中未绘制 ${points} 个点：已有 GPU 实测功耗，但缺少${latinGap(boundary)}${boundary}的估算值。`,
      lines: (points: number, boundary: string) =>
        `${points} 个点已有 GPU 实测功耗，但缺少估算值，不在${latinGap(boundary)}${boundary}曲线上。`,
    },
    either: (labels: string[]) =>
      labels.map((label, index) => (index > 0 ? `或${latinGap(label)}${label}` : label)).join(''),
    unofficial: '非官方',
    showTable: '在表格中查看',
  },
} satisfies Record<Locale, unknown>;

/**
 * Names the points a modeled IT or facility series leaves out and why, so a missing point
 * reads differently from a missing benchmark. `onShowTable` links to a table whose status
 * column gives the reason per row; omit it where that table or the way back is missing.
 */
export function UnplottedPowerNote({
  summary,
  labelStyle,
  onShowTable,
}: {
  summary: UnplottedModeledPower;
  labelStyle: PowerBasisLabelStyle;
  onShowTable?: () => void;
}) {
  const locale = useLocale();
  const t = STRINGS[locale];
  const groups = summary.reasons;
  const points = groups.reduce((sum, group) => sum + group.points, 0);
  const boundary = t.either(
    summary.bases.map((basis) => powerBasisLabel(basis, locale, labelStyle)),
  );
  return (
    <UnplottedNote
      testId="unplotted-power-note"
      heading={t.heading[summary.missing](points, boundary)}
      groups={groups.map((group) => ({
        ...group,
        label: allInMeasuredReasonLabel(group.reason, locale),
      }))}
      unofficial={t.unofficial}
      action={
        onShowTable && {
          label: t.showTable,
          onClick: () => {
            track('inference_unplotted_power_table_opened', {
              points,
              reasons: groups.map((group) => group.reason).join(','),
            });
            onShowTable();
          },
        }
      }
    />
  );
}
