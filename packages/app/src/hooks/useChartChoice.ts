'use client';

import { useMemo } from 'react';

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

// URLSearchParams leaves '.' unescaped, so shared links stay readable.
const CHOICE_SEPARATOR = '.';

export function parseChartChoices<T extends string>(
  raw: string | null,
  options: readonly T[],
  defaults: readonly T[],
): readonly T[] {
  if (raw === null) return defaults;
  const values = new Set(raw.split(CHOICE_SEPARATOR));
  const selected = options.filter((option) => values.has(option));
  return selected.length > 0 ? selected : defaults;
}

export function useChartChoices<T extends string>(
  key: string,
  options: readonly T[],
  defaults: readonly T[],
) {
  const raw = useClientSearchParams().get(key);
  const selected = useMemo(
    () => parseChartChoices(raw, options, defaults),
    [raw, options, defaults],
  );
  const choose = (next: readonly T[]) => {
    const value = options.filter((option) => next.includes(option));
    const isDefault =
      value.length === 0 ||
      (value.length === defaults.length && defaults.every((option) => value.includes(option)));
    replaceClientParam(key, isDefault ? null : value.join(CHOICE_SEPARATOR));
  };
  return [selected, choose] as const;
}
