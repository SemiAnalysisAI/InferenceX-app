'use client';

import { replaceClientSearch } from '@/lib/routing/client-navigation';
import { useClientSearchParams } from './useClientSearch';

/** The first option is the default and does not need a parameter. */
export function useChartChoice<T extends string>(key: string, options: readonly T[]) {
  const value = useClientSearchParams().get(key);
  const selected = options.find((option) => option === value) ?? options[0];
  const choose = (next: T) => {
    const params = new URLSearchParams(window.location.search);
    if (next === options[0] || !options.includes(next)) params.delete(key);
    else params.set(key, next);
    replaceClientSearch(params);
  };
  return [selected, choose] as const;
}
