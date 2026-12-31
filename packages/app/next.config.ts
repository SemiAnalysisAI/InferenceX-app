import { withPostHogConfig } from '@posthog/nextjs-config';
import type { NextConfig } from 'next';
import {
  TRAINIUM3_DEFAULT_TEST,
  TRAINIUM3_ROUTE_PREFIX,
  trainium3TestPath,
} from './src/components/ubenchx/trainium3/tests';
import { RUBIN_DEFAULT_TEST, rubinTestPath } from './src/components/ubenchx/rubin/tests';
import { allowedDevOriginsFromEnv } from './src/lib/runtime/allowed-dev-origins';
import {
  DEFAULT_INFERENCE_MODEL_SLUG,
  getDashboardRoute,
} from './src/lib/routing/dashboard-routes';
import { HISTORICAL_MODEL_ALIAS_REDIRECTS } from './src/lib/routing/historical-model-redirects';
import {
  DEFAULT_INFERENCE_REDIRECT_MISSING,
  INFERENCE_MODEL_ALIAS_REDIRECTS,
} from './src/lib/routing/inference-model-redirects';
import { INFERENCE_PRESET_REDIRECTS } from './src/lib/routing/inference-preset-redirects';
import { MODELS_WITHOUT_RESULTS_REDIRECTS } from './src/lib/routing/models-without-results-redirects';
import { UNNAMED_MODEL_REDIRECTS } from './src/lib/routing/unnamed-model-redirects';
import { VIDEO_ALIAS_REDIRECTS } from './src/lib/video/video-alias-redirects';

// Public files keep stable names across deploys, so they revalidate daily instead of being immutable.
// Each source must match files only. `/whitepaper` and `/whitepaper/<slug>` are pages, while every
// file in public/whitepaper sits in a per-paper folder, so that source requires two segments.
const PUBLIC_ASSET_CACHE_CONTROL = 'public, max-age=86400, stale-while-revalidate=604800';
const PUBLIC_ASSET_SOURCES = [
  '/images/:path+',
  '/brand/:path+',
  '/logos/:path+',
  '/decorative/:path+',
  '/videos/:path+',
  '/whitepaper/:paper/:file+',
  String.raw`/:file(favicon\.ico|favicon-32\.webp|favicon-192\.webp|apple-touch-icon\.webp|og-image\.png|promo-poster\.webp)`,
];

const LOCALE_PREFIXES = ['', '/zh'] as const;
const INFERENCE_PATH = getDashboardRoute('inference').path;

const SEO_REDIRECTS = [
  { source: '/datasets', destination: '/infx/agentx' },
  { source: '/zh/datasets', destination: '/zh/infx/agentx' },
  { source: '/cn', destination: '/zh' },
  { source: '/cn/:path+', destination: '/zh/:path+' },
  // Hero PNGs used to pick the language from `?lang=zh`; the /zh routes replace that.
  ...(
    [
      ['compare-per-dollar', 'performance-per-dollar.png'],
      ['compare-precision', 'precision-comparison.png'],
      ['compare-spec-decode', 'spec-decode-comparison.png'],
    ] as const
  ).map(([family, file]) => ({
    source: `/${family}/:slug/${file}`,
    has: [{ type: 'query' as const, key: 'lang', value: 'zh' }],
    destination: `/zh/${family}/:slug/${file}`,
  })),
  ...LOCALE_PREFIXES.flatMap((prefix) => [
    { source: `${prefix}/xvideo`, destination: `${prefix}/vgx` },
    { source: `${prefix}/xxvideo`, destination: `${prefix}/vgx` },
    // uBenchX opens on the Rubin set's first view.
    { source: `${prefix}/ubx`, destination: `${prefix}${rubinTestPath(RUBIN_DEFAULT_TEST)}` },
    { source: `${prefix}/ubx/rubin`, destination: `${prefix}${rubinTestPath(RUBIN_DEFAULT_TEST)}` },
    {
      source: `${prefix}${TRAINIUM3_ROUTE_PREFIX}`,
      destination: `${prefix}${trainium3TestPath(TRAINIUM3_DEFAULT_TEST)}`,
    },
    {
      source: `${prefix}/ubx/blackwell`,
      destination: `${prefix}/ubx/blackwell/async-copy-vs-tma`,
    },
    {
      source: `${prefix}/ubx/huawei`,
      destination: `${prefix}/ubx/huawei/concurrent-pointer-chases`,
    },
    { source: `${prefix}/run/glm-5-2-on-:chip`, destination: `${prefix}/run/glm-5-3-on-:chip` },
    {
      source: `${prefix}/rankings/fastest-gpu-for-glm-5-2`,
      destination: `${prefix}/rankings/fastest-gpu-for-glm-5-3`,
    },
    {
      source: `${prefix}/rankings/cheapest-gpu-for-glm-5-2`,
      destination: `${prefix}/rankings/cheapest-gpu-for-glm-5-3`,
    },
    {
      source: `${prefix}/rankings/fastest-gpu-for-qwen-3-5-0`,
      destination: `${prefix}/rankings/fastest-gpu-for-qwen-3-5`,
    },
    {
      source: `${prefix}/rankings/fastest-gpu-for-minimax-m3-1`,
      destination: `${prefix}/rankings/fastest-gpu-for-minimax-m31-flash`,
    },
    {
      source: `${prefix}/rankings/fastest-gpu-for-minimax-m27-0`,
      destination: `${prefix}/rankings/fastest-gpu-for-minimax-m27`,
    },
    {
      source: `${prefix}/blog/minimax-m3-agentx-b200-b300-vs-rack-scale-0`,
      destination: `${prefix}/blog/minimax-m3-agentx-b200-b300-vs-rack-scale`,
    },
    { source: `${prefix}/media`, destination: `${prefix}/quotes` },
  ]),
].map((redirect) => ({ ...redirect, permanent: true }));

const nextConfig: NextConfig = {
  distDir: process.env.NEXT_DIST_DIR || '.next',
  allowedDevOrigins: allowedDevOriginsFromEnv(),
  transpilePackages: ['@semianalysisai/inferencex-constants'],
  // Lint & Format typechecks the workspace; the E2E fixture build skips the duplicate pass.
  typescript: { ignoreBuildErrors: process.env.E2E_FIXTURES === '1' },
  serverExternalPackages: ['shiki'],
  // PostHog endpoints end in a slash (`/ingest/e/`); the redirects below keep stripping it elsewhere.
  skipTrailingSlashRedirect: true,
  redirects() {
    return Promise.resolve([
      // Two rules: Vercel compiles an empty `:rest*` to a trailing slash, which loops.
      { source: '/:first((?!ingest/)[^/]+)/', destination: '/:first', permanent: true },
      {
        source: '/:first((?!ingest/)[^/]+)/:rest+/',
        destination: '/:first/:rest+',
        permanent: true,
      },
      ...SEO_REDIRECTS,
      ...INFERENCE_PRESET_REDIRECTS,
      // The featured model can change; do not permanently cache this default.
      ...LOCALE_PREFIXES.map((prefix) => ({
        source: `${prefix}${INFERENCE_PATH}`,
        destination: `${prefix}${INFERENCE_PATH}/${DEFAULT_INFERENCE_MODEL_SLUG}`,
        permanent: false,
        missing: [...DEFAULT_INFERENCE_REDIRECT_MISSING],
      })),
      ...INFERENCE_MODEL_ALIAS_REDIRECTS,
      ...HISTORICAL_MODEL_ALIAS_REDIRECTS,
      ...MODELS_WITHOUT_RESULTS_REDIRECTS,
      ...UNNAMED_MODEL_REDIRECTS,
      ...VIDEO_ALIAS_REDIRECTS,
      {
        source: '/datasets/:path*',
        destination: '/infx/agentx/:path*',
        permanent: true,
      },
      {
        source: '/zh/datasets/:path*',
        destination: '/zh/infx/agentx/:path*',
        permanent: true,
      },
      { source: '/gpu-metrics', destination: INFERENCE_PATH, permanent: true },
      { source: '/zh/gpu-metrics', destination: `/zh${INFERENCE_PATH}`, permanent: true },
    ]);
  },
  rewrites() {
    return Promise.resolve([
      {
        source: '/ingest/static/:path*',
        destination: 'https://us-assets.i.posthog.com/static/:path*',
      },
      {
        source: '/ingest/array/:path*',
        destination: 'https://us-assets.i.posthog.com/array/:path*',
      },
      { source: '/ingest/:path*', destination: 'https://us.i.posthog.com/:path*' },
    ]);
  },
  headers() {
    return Promise.resolve([
      ...PUBLIC_ASSET_SOURCES.map((source) => ({
        source,
        headers: [{ key: 'Cache-Control', value: PUBLIC_ASSET_CACHE_CONTROL }],
      })),
      {
        source: '/:path((?!zh(?:/|$)).*)',
        headers: [{ key: 'Content-Language', value: 'en' }],
      },
      { source: '/zh', headers: [{ key: 'Content-Language', value: 'zh-CN' }] },
      { source: '/zh/:path*', headers: [{ key: 'Content-Language', value: 'zh-CN' }] },
    ]);
  },
  experimental: {
    optimizePackageImports: ['lucide-react', 'd3', '@tanstack/react-query'],
    ...(process.env.GITHUB_ACTIONS === 'true' && { turbopackFileSystemCacheForBuild: true }),
  },
  images: {
    formats: ['image/webp'],
    minimumCacheTTL: 86400,
    qualities: [75, 100],
    remotePatterns: [
      { hostname: 'placehold.co' },
      { hostname: 'substack-post-media.s3.amazonaws.com' },
    ],
  },
};

const hasPostHogKeys = Boolean(
  process.env.NODE_ENV === 'production' &&
  process.env.POSTHOG_PERSONAL_API_KEY &&
  process.env.POSTHOG_PROJECT_ID,
);

export default hasPostHogKeys
  ? withPostHogConfig(nextConfig, {
      personalApiKey: process.env.POSTHOG_PERSONAL_API_KEY!,
      projectId: process.env.POSTHOG_PROJECT_ID!,
      host: process.env.NEXT_PUBLIC_POSTHOG_HOST,
      sourcemaps: {
        enabled: true,
        deleteAfterUpload: true,
      },
    })
  : nextConfig;
