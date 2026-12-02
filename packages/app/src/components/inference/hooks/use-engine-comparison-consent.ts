import { useCallback, useState } from 'react';

import type { Scenario } from '@/lib/catalog/data-mappings';
import type { Exclusion } from '@/lib/benchmarks/exclusion';

/**
 * Whether a reader may consent to showing vLLM and SGLang configs of one SKU together. No
 * scenario allows it: on official data the two engines never share a SKU's graph. Kimi K3.1 Pro
 * splits them into separate engine graphs instead.
 */
export function supportsEngineComparisonConsent(_scenario: Scenario): boolean {
  return false;
}

export function needsEngineComparisonConsent(
  keys: Iterable<string>,
  exclusion: Exclusion | null,
): boolean {
  if (!exclusion) return false;
  const familiesBySku = new Map<string, Set<string>>();
  for (const raw of keys) {
    const key = raw.replace(/^overlay:/u, '');
    const family = exclusion.familyOf(key);
    if (family !== 'vllm' && family !== 'sglang') continue;
    const sku = key.split('_')[0];
    const families = familiesBySku.get(sku) ?? new Set<string>();
    families.add(family);
    if (families.size === 2) return true;
    familiesBySku.set(sku, families);
  }
  return false;
}

export function useEngineComparisonConsent(scope: string) {
  const [state, setState] = useState<{
    scope: string;
    accepted: boolean;
    pending: (() => void) | null;
  }>({ scope, accepted: false, pending: null });
  if (state.scope !== scope) setState({ scope, accepted: false, pending: null });
  const accepted = state.scope === scope && state.accepted;
  const pending = state.scope === scope ? state.pending : null;

  const request = useCallback(
    (apply: () => void) => {
      setState({ scope, accepted: false, pending: apply });
    },
    [scope],
  );
  const cancel = useCallback(() => {
    setState((current) => ({ ...current, pending: null }));
  }, []);
  const confirm = useCallback(() => {
    if (!pending) return;
    setState({ scope, accepted: true, pending: null });
    pending();
  }, [scope, pending]);
  return { accepted, open: pending !== null, request, cancel, confirm };
}
