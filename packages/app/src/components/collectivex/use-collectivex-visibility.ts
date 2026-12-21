import { useMemo } from 'react';

import { useChartSeriesParam } from '@/hooks/useChartSeriesParam';
import { useClientSearchParams } from '@/hooks/useClientSearch';

import { legendIds } from './selection';
import type { CollectiveXRunSeries } from './types';

export function epVisibilityKey(s: CollectiveXRunSeries) {
  const caseId = s.series_id.slice(s.series_id.indexOf(':') + 1);
  return JSON.stringify([s.system.sku, caseId, s.workload, s.routing, s.hidden, s.topk, s.experts]);
}

const withoutRun = (id: string) => id.replace(/^\d+(?=[:@]|__)/u, '');

// The dashboard follows the latest upload. Keep API IDs on the plot and
// encode only the underlying raw identities in new single-run legend links.
export function useCollectiveXVisibility(
  param: 'cx_hidden' | 'cx_range_hidden' | 'cx_swap_hidden',
  identities: ReadonlyMap<string, string>,
  {
    scope = '',
    legacyScope,
    legacy,
    singleRun = true,
  }: {
    scope?: string;
    legacyScope?: string;
    legacy?: ReadonlyMap<string, readonly string[]>;
    singleRun?: boolean;
  },
) {
  const raw = useClientSearchParams().get(param);
  const [stableKeys, legacyKeys] = useMemo(() => {
    const keys = [...identities.values()];
    // Multi-run comparisons still distinguish uploads by ID.
    if (!singleRun) return [keys, legacy] as const;
    const aliases = new Map<string, string[]>();
    if (raw) {
      // Older links include the upload id. Only ignore that prefix for a
      // single run, and expand old pool/shape groups before applying "only".
      const lookup = new Map<string, string[]>();
      for (const [id, key] of identities) lookup.set(withoutRun(id), [key]);
      for (const [id, successors] of legacy ?? []) {
        lookup.set(
          withoutRun(id),
          successors.flatMap((s) => identities.get(s) ?? []),
        );
      }
      for (const id of legendIds(raw) ?? []) {
        const match = lookup.get(withoutRun(id));
        if (match) aliases.set(id, match);
      }
    }
    return [keys, aliases] as const;
  }, [raw, identities, legacy, singleRun]);
  const [hidden, setHidden] = useChartSeriesParam(
    param,
    stableKeys,
    scope,
    legacyScope,
    legacyKeys,
  );
  const ids = useMemo(
    () => new Set([...identities].filter(([, key]) => hidden.has(key)).map(([id]) => id)),
    [hidden, identities],
  );
  const update = (next: ReadonlySet<string>) =>
    setHidden(new Set([...next].map((id) => identities.get(id)!)));
  return [ids, update] as const;
}
