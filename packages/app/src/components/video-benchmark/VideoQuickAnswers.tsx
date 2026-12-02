'use client';

import { useMemo } from 'react';

import { track } from '@/lib/analytics/analytics';
import { useLocale } from '@/lib/i18n/use-locale';

import { figures, usd } from './format';
import type { CostTier } from './hardware';
import { quickAnswers, type QuickAnswerKind } from './quick-answers';
import { costTierName, type ResultsChartSeries } from './results-chart';
import { STRINGS as CHART_STRINGS, namedPrecision, seriesName } from './VideoResultsChart';

const STRINGS = {
  en: {
    perClip: 'Per clip',
    fastest: 'Fastest',
    cheapest: {
      h: 'Cheapest to own',
      r: 'Cheapest to rent',
      u: 'Cheapest at your rates',
      e: 'Lowest electricity cost',
    },
    energy: 'Lowest energy',
  },
  zh: {
    perClip: '每条视频',
    fastest: '最快',
    cheapest: { h: '自有成本最低', r: '租赁成本最低', u: '按自定义价格成本最低', e: '电费最低' },
    energy: '能耗最低',
  },
};

const WON = 'font-semibold text-foreground';

/**
 * The plotted configurations that are fastest, cheapest and lowest in energy per clip, in one
 * line under the chart title. Each plays its point on the stage, as a click on that point does.
 */
export default function VideoQuickAnswers({
  series,
  hidden,
  tier,
  colorFor,
  playing,
  onSelect,
}: {
  /** The chart's lines, hidden hardware included, so a precision is named as the chart names it. */
  series: readonly ResultsChartSeries[];
  hidden: ReadonlySet<string>;
  tier: CostTier;
  colorFor: (hardwareKey: string) => string;
  /** The point the stage plays. */
  playing: string | null;
  onSelect: (pointKey: string) => void;
}) {
  const locale = useLocale(),
    s = STRINGS[locale];
  const answers = useMemo(
    () => quickAnswers(series.filter((item) => !hidden.has(item.hardwareKey))),
    [series, hidden],
  );
  if (answers.length === 0) return null;
  const precisions = [...new Set(series.map((item) => item.precision))];
  const label = (kind: QuickAnswerKind) => (kind === 'cheapest' ? s.cheapest[tier] : s[kind]);
  return (
    <div
      className="no-export mt-2 flex flex-wrap items-baseline gap-x-5 gap-y-1 text-xs text-muted-foreground"
      data-testid="video-results-quick-answers"
    >
      <span>{s.perClip}</span>
      {answers.map(({ kinds, series: item, point, seconds, perVideo, wattHours }) => {
        const won = (kind: QuickAnswerKind) => kinds.includes(kind);
        const gpus = point.cell.point.participating;
        return (
          <button
            key={point.key}
            type="button"
            className="group/answer inline-flex flex-wrap items-baseline gap-x-1.5 text-left"
            data-testid={`video-results-quick-answer-${kinds.join('-')}`}
            aria-pressed={point.key === playing}
            onClick={() => {
              track('video_results_quick_answer_selected', {
                answer: kinds.join(','),
                gpu: item.hardwareKey,
                gpu_count: gpus,
                engine: item.engine,
              });
              onSelect(point.key);
            }}
          >
            <span title={won('cheapest') ? costTierName(tier, locale) : undefined}>
              {kinds.map(label).join(' · ')}
            </span>
            <span className="font-medium whitespace-nowrap text-foreground group-hover/answer:underline">
              <span
                aria-hidden="true"
                className="mr-1.5 inline-block size-2 rounded-full align-middle"
                style={{ background: colorFor(item.hardwareKey) }}
              />
              {seriesName(item, namedPrecision(item.precision, precisions))}
              {gpus !== null && ` · ${CHART_STRINGS[locale].gpus(gpus)}`}
            </span>
            <span className="whitespace-nowrap tabular-nums">
              <span className={won('fastest') ? WON : undefined}>{figures(seconds)} s</span>
              {perVideo !== null && (won('fastest') || won('cheapest')) && (
                <>
                  {' · '}
                  <span className={won('cheapest') ? WON : undefined}>{usd(perVideo)}</span>
                </>
              )}
              {wattHours !== null && won('energy') && (
                <>
                  {' · '}
                  <span className={WON}>{figures(wattHours)} Wh</span>
                </>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}
