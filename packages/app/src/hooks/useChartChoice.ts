'use client';

import { replaceClientParam } from '@/lib/routing/client-navigation';
import { useClientSearchParams } from './useClientSearch';

export function useChartChoice<T extends string>(key: string, options: readonly T[]) {
  const value = useClientSearchParams().get(key);
  const selected = options.find((option) => option === value) ?? options[0];
  const choose = (next: T) => {
    replaceClientParam(key, next === options[0] || !options.includes(next) ? null : next);
  };
  return [selected, choose] as const;
}
