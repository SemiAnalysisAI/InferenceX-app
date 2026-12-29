import { DISPLAY_MODEL_TO_DB } from '@semianalysisai/inferencex-constants';

import { POWER_TIMELINE_METRIC_KEY } from '@/components/inference/utils/powerTimeline';
import { COLLECTIVEX_DEFAULT_VERSION } from '@/components/collectivex/types';
import { benchmarksUrl, collectiveXLatestUrl, DASHBOARD_AVAILABILITY_URL } from '@/lib/api/api';
import { EARLY_FETCH_GLOBAL } from '@/lib/api/early-response';
import type { Model } from '@/lib/catalog/data-mappings';
import { PUBLIC_INFERENCE_MODEL_SLUGS } from '@/lib/routing/inference-model-slug';
import { POWERX_DEFAULT_MODEL } from '@/lib/routing/model-routes';
import { UNOFFICIAL_RUN_PARAM } from '@/lib/routing/unofficial-run-param';
import { FEATURE_GATE_KEY } from '@/lib/runtime/feature-gate-key';

/**
 * The latest-rows URL of each public model. Before availability resolves, the Inference chart
 * fetches exactly this URL for its model, and the same key serves the latest run date afterwards.
 */
const LATEST_BENCHMARKS_URLS: Readonly<Record<string, string>> = Object.fromEntries(
  PUBLIC_INFERENCE_MODEL_SLUGS.filter(({ model }) => DISPLAY_MODEL_TO_DB[model]).map(
    ({ model }) => [model, benchmarksUrl(model)],
  ),
);

export interface InferenceEarlyFetch {
  /** Fetch preloads for the document head. They start with the HTML, before any script runs. */
  preloads: string[];
  /** An inline script that hands the requests to `fetchJson` (see `takeEarlyResponse`). */
  script: string;
}

/**
 * The Inference page's first API requests, started during a document load instead of after
 * hydration. `routeModel` is the model the page's path names, or null for the bare route.
 *
 * Availability and the route model's latest rows do not depend on the query string, so they are
 * preloaded. The script claims both. When an explicit `g_model` names another public model (as
 * on the bare route), the script also requests that model's latest rows. It skips them when a
 * pinned `g_rundate` or a favorite `preset` can make the page read other rows. Any other request
 * starts after hydration as before.
 */
export function inferenceEarlyFetch(routeModel: Model | null): InferenceEarlyFetch {
  const routeLatest = routeModel ? LATEST_BENCHMARKS_URLS[routeModel] : undefined;
  const preloads = routeLatest
    ? [DASHBOARD_AVAILABILITY_URL, routeLatest]
    : [DASHBOARD_AVAILABILITY_URL];
  return documentRequests(preloads, routeModel);
}

/** Historical needs the availability index, never the Inference chart's latest rows. */
export function historicalEarlyFetch(): InferenceEarlyFetch {
  return documentRequests([DASHBOARD_AVAILABILITY_URL]);
}

/** CollectiveX shows only the latest run, whatever the query string says. */
export function collectiveXEarlyFetch(): InferenceEarlyFetch {
  return documentRequests([collectiveXLatestUrl(COLLECTIVEX_DEFAULT_VERSION)]);
}

/** PowerX must check the browser's unlock flag before either request starts. */
export function powerXEarlyFetch(): InferenceEarlyFetch {
  return documentRequests([DASHBOARD_AVAILABILITY_URL], null, {
    gateKey: FEATURE_GATE_KEY,
    defaultModel: POWERX_DEFAULT_MODEL,
  });
}

// A bare Inference route (null) still supports g_model. Historical (undefined) omits
// both the model URL map and the code that reads the query string.
function documentRequests(
  preloads: string[],
  model?: Model | null,
  powerX?: { gateKey: string; defaultModel: Model },
): InferenceEarlyFetch {
  const config = JSON.stringify(
    model === undefined
      ? { preloads }
      : { preloads, latest: LATEST_BENCHMARKS_URLS, model, powerX },
  ).replaceAll('<', String.raw`\u003c`);
  const lines = [
    '(function(c){try{',
    powerX ? 'if(localStorage.getItem(c.powerX.gateKey)!=="1")return;' : '',
    `var r=window.${EARLY_FETCH_GLOBAL}=window.${EARLY_FETCH_GLOBAL}||{};`,
    // Safari reuses a preload only for a no-cors request, and Chrome only with equal credentials.
    'function f(u){var p=fetch(u,{mode:"no-cors",credentials:"include"});p.catch(function(){});r[u]={startedAt:performance.now(),response:p}}',
    'c.preloads.forEach(f);',
  ];
  if (model !== undefined) {
    lines.push('var q=new URLSearchParams(location.search),m=q.get("g_model");');
    if (powerX) {
      // An overlay can choose its own model unless the link pins one.
      lines.push(
        'if(q.has("g_runid"))return;',
        `if(!m&&Array.from(q.keys()).some(k=>${UNOFFICIAL_RUN_PARAM}.test(k)))return;`,
        'if(!m)m=c.powerX.defaultModel;',
      );
    }
    lines.push(
      'if(m&&m!==c.model&&!q.has("g_rundate")&&!q.has("preset")&&Object.prototype.hasOwnProperty.call(c.latest,m))f(c.latest[m]);',
      // Availability can already be claimed by the shell when the page module starts.
      // Both consumers await the same decoded bodies, even if the requests are still in flight.
      ...(powerX
        ? [
            `if(q.get("i_metric")==="${POWER_TIMELINE_METRIC_KEY}"&&q.has("i_ptconc")&&r[c.latest[m]]){`,
            'function decode(e){return e.json=e.response.then(function(x){if(x.ok)return x.json()})}',
            'var b=r[c.latest[m]];Promise.all([decode(b),decode(r[c.preloads[0]])]).then(function(v){b.timeline=v},function(){})}',
          ]
        : []),
    );
  }
  lines.push(`}catch(e){}})(${config})`);
  // A head preload would bypass the browser's unlock check.
  return { preloads: powerX ? [] : preloads, script: lines.join('') };
}
