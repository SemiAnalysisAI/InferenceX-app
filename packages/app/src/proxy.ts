import { NextResponse, type NextFetchEvent, type NextRequest, type ProxyConfig } from 'next/server';

import { EMBED_SKIN_HEADER, EMBED_THEME_HEADER, isEmbedPathname } from '@/lib/embed/embed-route';
import { captureClientRequest } from '@/lib/analytics/cli-request-analytics';
import { compareCanonicalRedirectUrl } from '@/lib/compare/compare-canonical-redirect';
import { modelRouteRedirectUrl } from '@/lib/routing/model-route-redirect';
import { powerXRedirectUrl } from '@/lib/routing/powerx-redirect';
import { modelRequiresFeatureGate } from '@/lib/catalog/data-mappings';
import {
  INFERENCE_MODEL_SLUGS,
  inferenceModelRouteForSelection,
} from '@/lib/routing/inference-model-slug';
import { operatorXCategoryRedirectUrl } from '@/lib/routing/operatorx-category';
import { legacyDashboardRedirectUrl } from '@/lib/routing/legacy-dashboard-redirect';
import {
  isResetUiVariant,
  parseUiVariant,
  UIV_COOKIE_NAME,
  UIV_HEADER_NAME,
  UIV_QUERY_PARAM,
} from '@/lib/redesign/variants';

const EMBED_CSP = 'frame-ancestors *';
const UIV_COOKIE_MAX_AGE = 60 * 60 * 24 * 30;

function applyUiVariantCookie(response: NextResponse, rawUiv: string | null): NextResponse {
  if (isResetUiVariant(rawUiv)) {
    response.cookies.set(UIV_COOKIE_NAME, '', {
      path: '/',
      maxAge: 0,
      sameSite: 'lax',
    });
    return response;
  }
  const variant = parseUiVariant(rawUiv);
  if (variant) {
    response.cookies.set(UIV_COOKIE_NAME, variant, {
      path: '/',
      maxAge: UIV_COOKIE_MAX_AGE,
      sameSite: 'lax',
    });
  }
  return response;
}

// Next reads this statically, so it must stay a literal. Only requests with work to do run the
// proxy. That means CLI analytics on API routes (only the CLI and skill user agents are counted,
// so browser API calls skip it), embed headers, legacy Inference power links that redirect to
// PowerX, saved gated model selections, model-route aliases and retired profit filters,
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
    { source: '/:locale(zh)?/opx/:category?', has: [{ type: 'query', key: 'op' }] },
    '/:locale(zh)?/:tab(inference|profit-estimator|profit-estimator-per-gigawatt|evaluation|historical|calculator|fleet|first-token|cache-reuse|gpu-specs|submissions|ai-chart|current-inferencex-image|agentic-workload-explorer|agentx|operatorx|ubenchx|powerx|collectivex|video)/:path*',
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
    { source: '/:path*', has: [{ type: 'query', key: 'uiv' }] },
  ],
};

export function proxy(request: NextRequest, event: Pick<NextFetchEvent, 'waitUntil'>) {
  const capture = captureClientRequest(request);
  if (capture) event.waitUntil(capture);
  const rawUiv = request.nextUrl.searchParams.get(UIV_QUERY_PARAM);
  const legacy = legacyDashboardRedirectUrl(request.nextUrl);
  const url = legacy ?? request.nextUrl;
  const powerX = powerXRedirectUrl(url);
  if (powerX) return applyUiVariantCookie(NextResponse.redirect(powerX), rawUiv);
  const compare = compareCanonicalRedirectUrl(url);
  if (compare) return applyUiVariantCookie(NextResponse.redirect(compare, 308), rawUiv);
  const operatorX = operatorXCategoryRedirectUrl(url);
  if (operatorX) return applyUiVariantCookie(NextResponse.redirect(operatorX, 308), rawUiv);
  const modelRoute = modelRouteRedirectUrl(url);
  if (modelRoute) return applyUiVariantCookie(NextResponse.redirect(modelRoute, 308), rawUiv);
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
      return applyUiVariantCookie(NextResponse.redirect(destination), rawUiv);
    }
  }
  if (legacy) return applyUiVariantCookie(NextResponse.redirect(legacy, 308), rawUiv);
  const isEmbedRoute = isEmbedPathname(request.nextUrl.pathname);
  const requestHeaders = new Headers(request.headers);
  if (isEmbedRoute) {
    requestHeaders.set('x-inferencex-embed', '1');
    const theme = request.nextUrl.searchParams.get('theme');
    const skin = request.nextUrl.searchParams.get('skin');
    if (theme) requestHeaders.set(EMBED_THEME_HEADER, theme);
    if (skin) requestHeaders.set(EMBED_SKIN_HEADER, skin);
  }
  if (isResetUiVariant(rawUiv)) {
    requestHeaders.set(UIV_HEADER_NAME, '0');
  } else {
    const variant = parseUiVariant(rawUiv);
    if (variant) requestHeaders.set(UIV_HEADER_NAME, variant);
  }

  const response = NextResponse.next({
    request: { headers: requestHeaders },
  });

  if (isEmbedRoute) {
    response.headers.set('Content-Security-Policy', EMBED_CSP);
  }
  return applyUiVariantCookie(response, rawUiv);
}
