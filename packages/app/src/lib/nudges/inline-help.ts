import { isZhPathname, ZH_PREFIX } from '@/lib/i18n/i18n';
import { AGENTX_ROUTE, dashboardNavTabForPathname } from '@/lib/routing/dashboard-routes';
import { isInferenceDashboardPath } from '@/lib/routing/inference-model-slug';

/** These views have inline help and a permanent link to News. Leave their data unobstructed. */
export function usesInlineHelpOnly(pathname: string): boolean {
  const path = isZhPathname(pathname) ? pathname.slice(ZH_PREFIX.length) : pathname;
  const tab = dashboardNavTabForPathname(path);
  return (
    isInferenceDashboardPath(path) ||
    tab === 'profit-estimator' ||
    tab === 'calculator' ||
    path === AGENTX_ROUTE.path ||
    path.startsWith(`${AGENTX_ROUTE.path}/`)
  );
}
