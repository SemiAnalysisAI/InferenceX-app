import { replaceClientSearch } from '@/lib/routing/client-navigation';
import { getProfitHardwareSeed } from '@/lib/routing/cross-tab-selection';
import { profitRouteParams } from '@/lib/routing/profit-estimator-routes';

const PARAM = 'p_visible';

// An explicit link wins over selections carried across tabs. Intersect with the
// model's legend later, once historical rows have loaded.
export function profitVisibilitySeed(model: string) {
  const keys =
    typeof window === 'undefined'
      ? undefined
      : new URLSearchParams(window.location.search).get(PARAM)?.split(',').filter(Boolean);
  return keys?.length ? { model, keys } : getProfitHardwareSeed();
}

export function syncProfitVisibility(legendKeys: readonly string[], visible: Set<string>) {
  if (legendKeys.length === 0 || profitRouteParams(window.location.pathname) === null) return;
  const search = new URLSearchParams(window.location.search);
  const keys = legendKeys.filter((key) => visible.has(key));
  const value = keys.length === legendKeys.length ? '' : keys.join(',');
  if (search.get(PARAM) === (value || null)) return;
  if (value) search.set(PARAM, value);
  else search.delete(PARAM);
  replaceClientSearch(search);
}
