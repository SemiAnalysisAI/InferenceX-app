import { replaceClientParam } from '@/lib/routing/client-navigation';
import { getProfitHardwareSeed } from '@/lib/routing/cross-tab-selection';
import { profitRouteParams } from '@/lib/routing/profit-estimator-routes';

const PARAM = 'p_visible';

export function profitVisibilitySeed(model: string) {
  const keys =
    typeof window === 'undefined'
      ? undefined
      : new URLSearchParams(window.location.search).get(PARAM)?.split(',').filter(Boolean);
  return keys?.length ? { model, keys } : getProfitHardwareSeed();
}

export function syncProfitVisibility(legendKeys: readonly string[], visible: Set<string>) {
  if (legendKeys.length === 0 || profitRouteParams(window.location.pathname) === null) return;
  const keys = legendKeys.filter((key) => visible.has(key));
  replaceClientParam(PARAM, keys.length === legendKeys.length ? null : keys.join(',') || null);
}
