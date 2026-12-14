'use client';

import { useCallback, useMemo } from 'react';

import { replaceClientSearch } from '@/lib/routing/client-navigation';

import { useClientSearchParams } from './useClientSearch';

function currentPage() {
  return window.location.pathname.replace(/^\/zh(?=\/)/u, '').replace(/\/$/u, '');
}

function validHidden(keys: readonly string[], values: ReadonlySet<string>) {
  const selected = new Set(keys.filter((key) => values.has(key)));
  return selected.size === keys.length ? new Set<string>() : selected;
}

/** Keep series IDs opaque: commas and slashes are part of some benchmark names. */
export function readChartSeries(
  raw: string | null,
  keys: readonly string[],
  page: string,
  scope: string,
): ReadonlySet<string> {
  if (!raw || keys.length === 0) return new Set();
  try {
    const value: unknown = JSON.parse(raw);
    if (
      Array.isArray(value) &&
      value[0] === page &&
      value[1] === scope &&
      Array.isArray(value[2])
    ) {
      const ids = new Set(value[2]);
      const hidden = value[3] === 'only' ? new Set(keys.filter((key) => !ids.has(key))) : ids;
      return validHidden(keys, hidden);
    }
  } catch {
    // An incomplete pasted URL should still show a usable chart.
  }
  return new Set();
}

export function useChartSeriesParam(param: string, keys: readonly string[], scope = '') {
  const raw = useClientSearchParams().get(param);
  const page = typeof window === 'undefined' ? '' : currentPage();
  const hidden = useMemo(() => readChartSeries(raw, keys, page, scope), [raw, keys, page, scope]);
  const setHidden = useCallback(
    (next: ReadonlySet<string>) => {
      if (keys.length === 0 || currentPage() !== page) return;
      const params = new URLSearchParams(window.location.search);
      const valid = validHidden(keys, next);
      if (valid.size > 0) {
        // Isolating one curve should not create a link containing dozens of unrelated IDs.
        const visible = keys.filter((key) => !valid.has(key));
        const exclude = JSON.stringify([page, scope, [...valid]]);
        const only = JSON.stringify([page, scope, visible, 'only']);
        params.set(param, only.length < exclude.length ? only : exclude);
      } else params.delete(param);
      replaceClientSearch(params);
    },
    [param, keys, page, scope],
  );
  return [hidden, setHidden] as const;
}
