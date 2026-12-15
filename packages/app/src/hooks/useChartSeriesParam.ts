'use client';

import { useCallback, useMemo } from 'react';

import { replaceClientParam } from '@/lib/routing/client-navigation';

import { useClientSearchParams } from './useClientSearch';

function currentPage() {
  return window.location.pathname.replace(/^\/zh(?=\/)/u, '').replace(/\/$/u, '');
}

function validHidden(keys: readonly string[], values: ReadonlySet<string>) {
  const selected = new Set(keys.filter((key) => values.has(key)));
  return selected.size === keys.length ? new Set<string>() : selected;
}

export function readChartSeries(
  raw: string | null,
  keys: readonly string[],
  page: string,
  scope: string,
  legacyScope?: string,
  aliases?: ReadonlyMap<string, string | null>,
): ReadonlySet<string> {
  if (!raw || keys.length === 0) return new Set();
  try {
    const value: unknown = JSON.parse(raw);
    if (
      Array.isArray(value) &&
      value[0] === page &&
      (value[1] === scope || (legacyScope !== undefined && value[1] === legacyScope)) &&
      Array.isArray(value[2])
    ) {
      const ids = new Set(value[2].map((id) => aliases?.get(id) ?? id));
      const hidden = value[3] === 'only' ? new Set(keys.filter((key) => !ids.has(key))) : ids;
      return validHidden(keys, hidden);
    }
  } catch {}
  return new Set();
}

export function useChartSeriesParam(
  param: string,
  keys: readonly string[],
  scope = '',
  legacyScope?: string,
  aliases?: ReadonlyMap<string, string | null>,
) {
  const raw = useClientSearchParams().get(param);
  const page = typeof window === 'undefined' ? '' : currentPage();
  const hidden = useMemo(
    () => readChartSeries(raw, keys, page, scope, legacyScope, aliases),
    [raw, keys, page, scope, legacyScope, aliases],
  );
  const setHidden = useCallback(
    (next: ReadonlySet<string>) => {
      if (keys.length === 0 || currentPage() !== page) return;
      const valid = validHidden(keys, next);
      if (valid.size === 0) return replaceClientParam(param, null);
      const visible = keys.filter((key) => !valid.has(key));
      const exclude = JSON.stringify([page, scope, [...valid]]);
      const only = JSON.stringify([page, scope, visible, 'only']);
      replaceClientParam(param, only.length < exclude.length ? only : exclude);
    },
    [param, keys, page, scope],
  );
  return [hidden, setHidden] as const;
}
