'use client';

import { useClientSearchParams } from '@/hooks/useClientSearch';
import { replaceClientSearch } from '@/lib/routing/client-navigation';

import { CX_CHOICES, dashboardChoice, normalizeEpAxes } from './selection';

export function useCollectiveXChoice<K extends keyof typeof CX_CHOICES>(key: K) {
  type Choice = (typeof CX_CHOICES)[K][number];
  const fallback: Choice = CX_CHOICES[key][0];
  const params = useClientSearchParams();
  const selected: Choice = dashboardChoice(params, key) ?? fallback;
  const choose = (next: Choice) => {
    if (next === selected) return;
    const search = new URLSearchParams(params);
    if (next === fallback && key !== 'cx_suite') search.delete(key);
    else search.set(key, next);
    if (key === 'cx_axis' && next === 'tokens-per-second') search.set('cx_operation', 'roundtrip');
    if (key === 'cx_operation') normalizeEpAxes(search, true);
    replaceClientSearch(search);
  };
  return [selected, choose] as const;
}
