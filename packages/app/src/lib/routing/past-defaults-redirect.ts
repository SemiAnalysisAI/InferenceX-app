import { Model, Precision, Scenario } from '../catalog/data-mappings';
import { getDashboardRoute } from './dashboard-routes';
import { UNOFFICIAL_RUN_QUERY_KEYS } from './inference-model-redirects';
import type { UrlStateKey } from './url-state';

/**
 * Former defaults, each with the date it changed. Share links leave out options at their default,
 * so an older link means these values. AgentX replaced 8K/1K as the default on 2026-08-18, but a
 * run date from August on can be an AgentX run that a newer link pins.
 */
const PAST_DEFAULTS: readonly { key: UrlStateKey; value: string; until: string }[] = [
  { key: 'g_model', value: Model.DeepSeek_R1, until: '2026-06-08' },
  { key: 'g_model', value: Model.DeepSeek_V4_Pro, until: '2026-10-30' },
  { key: 'i_prec', value: Precision.FP4, until: '2026-06-18' },
  { key: 'i_seq', value: Scenario.EightK_OneK, until: '2026-08-01' },
  { key: 'i_metric', value: 'y_tpPerGpu', until: '2026-08-20' },
  { key: 'i_xmode', value: 'interactivity', until: '2026-10-17' },
];

const BARE_PATHS: ReadonlySet<string> = new Set(
  (['inference', 'calculator'] as const).flatMap((key) => {
    const { path } = getDashboardRoute(key);
    return [path, `/zh${path}`];
  }),
);

/**
 * An old share link with the defaults of its run date written out, or null for any other URL.
 * Today's links name the model in their path, or both the model and the scenario in the query.
 */
export function pastDefaultsRedirectUrl(url: URL): URL | null {
  const { searchParams } = url;
  const runDate = searchParams.get('g_rundate');
  if (
    !runDate ||
    !BARE_PATHS.has(url.pathname) ||
    (searchParams.has('g_model') && searchParams.has('i_seq')) ||
    UNOFFICIAL_RUN_QUERY_KEYS.some((key) => searchParams.has(key))
  ) {
    return null;
  }
  const target = new URL(url);
  for (const { key, value, until } of PAST_DEFAULTS) {
    if (runDate < until && !target.searchParams.has(key)) target.searchParams.set(key, value);
  }
  return target.searchParams.size === searchParams.size ? null : target;
}
