import { NextResponse, type NextFetchEvent, type NextRequest, type ProxyConfig } from 'next/server';

import { EMBED_SKIN_HEADER, EMBED_THEME_HEADER, isEmbedPathname } from '@/lib/embed/embed-route';
import { captureClientRequest } from '@/lib/analytics/cli-request-analytics';
import { compareCanonicalRedirectUrl } from '@/lib/compare/compare-canonical-redirect';
import { modelRouteRedirectUrl } from '@/lib/routing/model-route-redirect';
import { pastDefaultsRedirectUrl } from '@/lib/routing/past-defaults-redirect';
import { powerXRedirectUrl } from '@/lib/routing/powerx-redirect';
import { modelRequiresFeatureGate } from '@/lib/catalog/data-mappings';
import {
  INFERENCE_MODEL_SLUGS,
  inferenceModelRouteForSelection,
} from '@/lib/routing/inference-model-slug';
import { operatorXCategoryRedirectUrl } from '@/lib/routing/operatorx-category';
import { legacyDashboardRedirectUrl } from '@/lib/routing/legacy-dashboard-redirect';
import { parseDesign, UI_COOKIE } from '@/components/redesign/registry';

const EMBED_CSP = 'frame-ancestors *';

// Next reads this statically, so it must stay a literal. Only requests with work to do run the
// proxy. That means CLI analytics on API routes (only the CLI and skill user agents are counted,
// so browser API calls skip it), embed headers, legacy Inference power links that redirect to
// PowerX, share links old enough to mean former defaults, saved gated model selections,
// model-route aliases and retired profit filters,
// legacy OperatorX `?op=` links, dashboard paths from before the `/infx` and `/opx` split, old
// `/ubenchx` paths, and
// compare share links whose slug needs canonicalizing with
// their query intact.
// A `has` query condition needs a named key, and a shared compare link can carry any parameter
// (`i_metric`, `g_rundate`, `utm_*`), so compare detail document requests always match and the
// redirect helper returns at once when the URL has no query. The scenario segment lists the
// scenarios (any case) so the social images under those paths skip it. Client RSC navigations
// follow in-app links that already use canonical slugs, so they skip the compare entry along with
// other pages and static assets.
export const config: ProxyConfig = {
  matcher: [
    {
      source: '/((?!api/|_next/|embed/|zh/embed/|.*[.][^/]+$).*)',
      has: [{ type: 'query', key: 'uiv' }],
      missing: [
        { type: 'header', key: 'rsc' },
        { type: 'header', key: 'purpose', value: 'prefetch' },
      ],
    },
    {
      source: '/api/:path*',
      has: [{ type: 'header', key: 'user-agent', value: 'inferencex-(?:cli|skill)/.*' }],
    },
    '/embed/:path*',
    '/zh/embed/:path*',
    { source: '/:locale(zh)?/infx/inference/:slug?', has: [{ type: 'query', key: 'i_metric' }] },
    { source: '/:locale(zh)?/infx/inference/:slug?', has: [{ type: 'query', key: 'i_power' }] },
    {
      source: '/:locale(zh)?/infx/inference/:slug?',
      has: [{ type: 'query', key: 'g_model', value: 'GLM-5[.]3-Flash' }],
    },
    {
      source: '/:locale(zh)?/infx/:tab(inference|calculator)',
      has: [{ type: 'query', key: 'g_rundate', value: '(?:2025-|2026-0|2026-10-[0-2]).*' }],
    },
    { source: '/:locale(zh)?/opx/:category?', has: [{ type: 'query', key: 'op' }] },
    '/:locale(zh)?/:tab(inference|profit-estimator|profit-estimator-per-gigawatt|evaluation|historical|calculator|fleet|first-token|cache-reuse|gpu-specs|submissions|current-inferencex-image|agentic-workload-explorer|agentx|operatorx|ubenchx|powerx|collectivex|video)/:path*',
    '/:locale(zh)?/infx',
    '/:locale(zh)?/infx/:tab(calculator|historical|profit-estimator|profit-estimator-per-gigawatt)/:slug(deepseek|kimi|kimi-k25|qwen|glm|glm-5|glm-5-2|minimax|minimax-m25|llama|gptoss|[^/]*[A-Z][^/]*)/:filters*',
    {
      source:
        '/:locale(zh)?/infx/:tab(profit-estimator|profit-estimator-per-gigawatt)/:slug/:filters*',
      has: [{ type: 'query', key: 'i_pctl' }],
    },
    {
      source:
        '/:locale(zh)?/infx/:tab(profit-estimator|profit-estimator-per-gigawatt)/:slug/:filters*',
      has: [{ type: 'query', key: 'percentile' }],
    },
    {
      source:
        '/:locale(zh)?/infx/:tab(profit-estimator|profit-estimator-per-gigawatt)/:slug/:filters*',
      has: [{ type: 'query', key: 'c_chmode' }],
    },
    '/:locale(zh)?/infx/:tab(profit-estimator|profit-estimator-per-gigawatt)/:slug/:filters*/:retired(percentile|cache-hit-mode)/:rest+',
    {
      source:
        '/:locale(zh)?/:family(compare|compare-per-dollar|compare-precision|compare-spec-decode)/:slug/:scenario([aA][gG][eE][nN][tT][iI][cC]|[18][kK]-[18][kK])?',
      missing: [{ type: 'header', key: 'rsc' }],
    },
  ],
};

export function proxy(request: NextRequest, event: Pick<NextFetchEvent, 'waitUntil'>) {
  const selection = request.nextUrl.searchParams.get('uiv');
  if (
    process.env.VERCEL_ENV !== 'production' &&
    request.method === 'GET' &&
    !request.headers.has('rsc') &&
    request.headers.get('purpose') !== 'prefetch' &&
    !request.nextUrl.pathname.startsWith('/api/') &&
    !isEmbedPathname(request.nextUrl.pathname) &&
    (selection === '0' || parseDesign(selection))
  ) {
    // Consume the flag once. Refreshing a saved chart must not undo a later selection.
    const destination = request.nextUrl.clone();
    destination.searchParams.delete('uiv');
    const response = NextResponse.redirect(destination);
    response.headers.set('Cache-Control', 'private, no-store');
    if (selection === '0') response.cookies.delete(UI_COOKIE);
    else
      response.cookies.set(UI_COOKIE, String(selection), {
        path: '/',
        sameSite: 'lax',
        httpOnly: true,
      });
    return response;
  }
  const capture = captureClientRequest(request);
  if (capture) event.waitUntil(capture);
  const legacy = legacyDashboardRedirectUrl(request.nextUrl);
  const url = legacy ?? request.nextUrl;
  const powerX = powerXRedirectUrl(url);
  if (powerX) return NextResponse.redirect(powerX);
  const pastDefaults = pastDefaultsRedirectUrl(url);
  if (pastDefaults) return NextResponse.redirect(pastDefaults);
  const compare = compareCanonicalRedirectUrl(url);
  if (compare) return NextResponse.redirect(compare, 308);
  const operatorX = operatorXCategoryRedirectUrl(url);
  if (operatorX) return NextResponse.redirect(operatorX, 308);
  const modelRoute = modelRouteRedirectUrl(url);
  if (modelRoute) return NextResponse.redirect(modelRoute, 308);
  // A saved gated selection must be known from the pathname during SSR,
  // before a fresh client provider can mount consumers on the default model.
  // This only canonicalizes presentation routes; it is not authorization.
  const gatedModel = INFERENCE_MODEL_SLUGS.find(
    (entry) =>
      entry.model === url.searchParams.get('g_model') && modelRequiresFeatureGate(entry.model),
  );
  if (gatedModel) {
    const pathname = inferenceModelRouteForSelection(url.pathname, gatedModel.model);
    if (pathname && pathname !== url.pathname) {
      const destination = new URL(url);
      destination.pathname = pathname;
      return NextResponse.redirect(destination);
    }
  }
  if (legacy) return NextResponse.redirect(legacy, 308);
  const isEmbedRoute = isEmbedPathname(request.nextUrl.pathname);
  const requestHeaders = new Headers(request.headers);
  if (isEmbedRoute) {
    requestHeaders.set('x-inferencex-embed', '1');
    const theme = request.nextUrl.searchParams.get('theme');
    const skin = request.nextUrl.searchParams.get('skin');
    if (theme) requestHeaders.set(EMBED_THEME_HEADER, theme);
    if (skin) requestHeaders.set(EMBED_SKIN_HEADER, skin);
  }

  const response = NextResponse.next({
    request: { headers: requestHeaders },
  });

  if (isEmbedRoute) {
    response.headers.set('Content-Security-Policy', EMBED_CSP);
  }
  return response;
}
