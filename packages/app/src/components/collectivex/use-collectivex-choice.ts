'use client';

import { useClientSearchParams } from '@/hooks/useClientSearch';
import { replaceClientParam } from '@/lib/routing/client-navigation';

import { CX_CHOICES, dashboardChoice } from './selection';

export function useCollectiveXChoice<K extends keyof typeof CX_CHOICES>(key: K) {
  type Choice = (typeof CX_CHOICES)[K][number];
  const fallback: Choice = CX_CHOICES[key][0];
  const selected: Choice = dashboardChoice(useClientSearchParams(), key) ?? fallback;
  const choose = (next: Choice) => {
    replaceClientParam(key, next === fallback ? null : next);
  };
  return [selected, choose] as const;
}
