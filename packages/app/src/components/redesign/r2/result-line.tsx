'use client';

import { useInferenceDisplay, useInferenceFilters } from '@/components/inference/InferenceContext';
import { getScenarioLabel } from '@/lib/catalog/data-mappings';
import type { Locale } from '@/lib/i18n/i18n';

import { formatInteractivity, metricTabFor, useRankRows } from './rank';

/**
 * One sentence with the numbers from the data on screen: who leads on the drawn metric, by how
 * much, at which interactivity. Wraps on mobile; no ellipsis.
 */
export function ResultLine({ locale }: { locale: Locale }) {
  const { selectedYAxisMetric } = useInferenceDisplay();
  const { selectedScenario } = useInferenceFilters();
  const rows = useRankRows(selectedYAxisMetric);
  const tab = metricTabFor(selectedYAxisMetric);

  if (rows.length === 0) {
    return (
      <p data-r2="result" data-loading="true">
        {locale === 'zh' ? '正在加载实测结果…' : 'Loading measured results…'}
      </p>
    );
  }

  const leader = rows[0];
  const next = rows[1];
  const scenario = getScenarioLabel(selectedScenario, locale);
  const phrase = tab.phrase(leader.value, locale);

  if (!next) {
    return (
      <p data-r2="result">
        {locale === 'zh'
          ? `${leader.label} 在 ${scenario} 场景下达到 ${phrase}，交互性 ${formatInteractivity(leader.x, locale)}。`
          : `${leader.label} reaches ${phrase} at ${formatInteractivity(leader.x, locale)} on ${scenario}.`}
      </p>
    );
  }

  const ratio = leader.ratio ?? 1;
  return (
    <p data-r2="result">
      {locale === 'zh' ? (
        <>
          <strong>{leader.label}</strong> 在 {scenario} 场景下以{' '}
          <strong>{formatInteractivity(leader.x, locale)}</strong> 达到 <strong>{phrase}</strong>
          {ratio > 1.02 ? `，是第二名 ${next.label} 的 ${ratio.toFixed(1)} 倍` : ''}。
        </>
      ) : (
        <>
          <strong>{leader.label}</strong> reaches <strong>{phrase}</strong> at{' '}
          <strong>{formatInteractivity(leader.x, locale)}</strong> on {scenario}
          {ratio > 1.02 ? `, ${ratio.toFixed(1)}x ${next.label}.` : '.'}
        </>
      )}
    </p>
  );
}
