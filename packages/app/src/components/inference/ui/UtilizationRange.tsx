import { useState } from 'react';

import { RangeField } from '@/components/ui/range-field';
import { track } from '@/lib/analytics/analytics';
import type { Locale } from '@/lib/i18n/i18n';
import { useLocale } from '@/lib/i18n/use-locale';

import { UTILIZATION_DEFAULT, UTILIZATION_MIN } from '../utils/utilization';

export const UTILIZATION_STRINGS = {
  en: {
    label: 'Utilization (%)',
    current: (pct: number) => `Utilization ${pct}%`,
    help: 'Share of wall time the deployment serves at this load. Below 100%, energy per token or request adds the idle power between requests, based on the idle window recorded before the first request. Watts stay as measured.',
  },
  zh: {
    label: '服务时长占比（%）',
    current: (pct: number) => `服务时长占比 ${pct}%`,
    help: '部署以当前负载服务的时间占比。低于 100% 时，每 token 或每请求能耗会计入请求间隙的空闲功耗，空闲功耗依据首个请求前记录的空闲窗口得出。功耗（W）保持实测值。',
  },
} satisfies Record<Locale, { label: string; current: (pct: number) => string; help: string }>;

// Generated ticks put 20 beside the 10% minimum, where the narrow cell overlaps their labels.
const UTILIZATION_TICKS = [UTILIZATION_MIN, 25, 50, 75, UTILIZATION_DEFAULT] as const;

const trackChange = (utilization: number, how: 'slider' | 'input') =>
  track('inference_utilization_changed', { utilization, how });

/**
 * The utilization slider and number field (`i_putil`, 10–100%). A typed value commits on blur or
 * Enter, clamped to the range, so a half-typed number never redraws the chart.
 */
export function UtilizationRange({
  id,
  utilization,
  onUtilizationChange: setUtilization,
}: {
  id?: string;
  utilization: number;
  onUtilizationChange: (utilization: number) => void;
}) {
  const t = UTILIZATION_STRINGS[useLocale()];
  const [draft, setDraft] = useState<string | null>(null);
  const commitDraft = () => {
    if (draft === null) return;
    setDraft(null);
    const parsed = Math.round(Number(draft));
    if (draft.trim() === '' || !Number.isFinite(parsed)) return;
    const next = Math.min(UTILIZATION_DEFAULT, Math.max(UTILIZATION_MIN, parsed));
    if (next === utilization) return;
    setUtilization(next);
    trackChange(next, 'input');
  };
  return (
    <RangeField
      label={t.label}
      min={UTILIZATION_MIN}
      max={UTILIZATION_DEFAULT}
      value={utilization}
      onSliderChange={(next) => {
        // The slider is a new choice: a typed draft must not land on top of it.
        setDraft(null);
        setUtilization(next);
      }}
      onSliderCommit={() => trackChange(utilization, 'slider')}
      sliderTestId="utilization-slider"
      compact
      ticks={UTILIZATION_TICKS}
      input={{
        id,
        value: draft ?? String(utilization),
        min: UTILIZATION_MIN,
        max: UTILIZATION_DEFAULT,
        onChange: (event) => setDraft(event.target.value),
        onBlur: commitDraft,
        onKeyDown: (event) => {
          if (event.key === 'Enter') commitDraft();
        },
        className: 'tabular-nums',
        'data-testid': 'utilization-value',
      }}
    />
  );
}
