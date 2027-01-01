export type ApiRouteClassification =
  | 'published-read'
  | 'page-bff'
  | 'ui-artifact-read'
  | 'public-mutation'
  | 'admin'
  | 'sensitive'
  | 'documentation';

export type ApiRouteHttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'HEAD' | 'OPTIONS';

export interface BilingualReviewText {
  readonly en: string;
  readonly zh: string;
}

interface ApiRouteCatalogEntryBase {
  /** Path relative to packages/app. */
  readonly source: `src/app/api/${string}/route.ts`;
  /** App Router path normalized to an OpenAPI path template. */
  readonly path: `/api/${string}`;
  readonly method: ApiRouteHttpMethod;
  readonly sourceSha256: string;
}

export interface PublishedApiRouteCatalogEntry extends ApiRouteCatalogEntryBase {
  readonly classification: 'published-read';
  readonly operationId: string;
  readonly exclusionReason?: never;
}

export interface ExcludedApiRouteCatalogEntry extends ApiRouteCatalogEntryBase {
  readonly classification: Exclude<ApiRouteClassification, 'published-read'>;
  readonly operationId?: never;
  readonly exclusionReason: BilingualReviewText;
}

export type ApiRouteCatalogEntry = PublishedApiRouteCatalogEntry | ExcludedApiRouteCatalogEntry;

/**
 * Review ledger for every App Router HTTP handler under src/app/api.
 *
 * A route digest changing is intentionally noisy: review the handler's public
 * contract and either update the API documentation or affirm the classification
 * before replacing the digest.
 */
export const apiRouteCatalog = [
  {
    source: 'src/app/api/v1/site/route.ts',
    path: '/api/v1/site',
    method: 'GET',
    classification: 'published-read',
    operationId: 'get-site',
    sourceSha256: '1fd431ea12d0fd40587ad9cbaad07523c91e2946e524ae2c515cf0ef189c29c6',
  },
  {
    source: 'src/app/api/v1/content/route.ts',
    path: '/api/v1/content',
    method: 'GET',
    classification: 'published-read',
    operationId: 'get-content',
    sourceSha256: '693a90864a81ec845fa9d3f47483923f05665725ae46b7d7f7ea1237babb9dc0',
  },
  {
    source: 'src/app/api/v1/news/route.ts',
    path: '/api/v1/news',
    method: 'GET',
    classification: 'published-read',
    operationId: 'get-news',
    sourceSha256: '5778f689b12ea53b7f942d15a49cb1f8169a24a98f59d24e7d474b89bb3fea92',
  },
  {
    source: 'src/app/api/v1/news/[slug]/route.ts',
    path: '/api/v1/news/{slug}',
    method: 'GET',
    classification: 'published-read',
    operationId: 'get-news-detail',
    sourceSha256: 'd9352850e11b10359e1f3f047f77e3d5a0c0f80ab595149acb6fae438fd0e812',
  },
  {
    source: 'src/app/api/v1/run-pages/route.ts',
    path: '/api/v1/run-pages',
    method: 'GET',
    classification: 'published-read',
    operationId: 'get-run-pages',
    sourceSha256: 'a7be0329b67bc74b6a502de44724a8f1f0059d107c3d4378f62f7fa3e3765990',
  },
  {
    source: 'src/app/api/v1/views/agentx-catalog/route.ts',
    path: '/api/v1/views/agentx-catalog',
    method: 'GET',
    classification: 'published-read',
    operationId: 'get-agentx-catalog-view',
    sourceSha256: 'c2a7d722c3e74b65bca536efdf76553f251ddce1246977b08135a0bba97c6a6c',
  },
  {
    source: 'src/app/api/v1/views/agentx-point/route.ts',
    path: '/api/v1/views/agentx-point',
    method: 'GET',
    classification: 'published-read',
    operationId: 'get-agentx-point-view',
    sourceSha256: '2a6ecdf6f4a010022b497f3ab825bee98a993c30376fd8e11f1e98e10fb4478c',
  },
  {
    source: 'src/app/api/v1/views/model-architectures/route.ts',
    path: '/api/v1/views/model-architectures',
    method: 'GET',
    classification: 'published-read',
    operationId: 'get-model-architectures-view',
    sourceSha256: 'f9bc4c6fd4f895f36695f969e2cdf3978a9751afcb3bdf55e3a64b2eb5ba6645',
  },
  {
    source: 'src/app/api/v1/views/cache-reuse/route.ts',
    path: '/api/v1/views/cache-reuse',
    method: 'GET',
    classification: 'published-read',
    operationId: 'get-cache-reuse-view',
    sourceSha256: 'c9a6a39307a62f04f822772e1cbe492de2dbd1b27dba67006f03a84fb278da10',
  },
  {
    source: 'src/app/api/v1/views/calculator/route.ts',
    path: '/api/v1/views/calculator',
    method: 'GET',
    classification: 'published-read',
    operationId: 'get-calculator-view',
    sourceSha256: '7257827dfa8f32b7b34d6ebdd324949f26ff2297dcff8b3f3994b49deef82281',
  },
  {
    source: 'src/app/api/v1/views/collectivex/route.ts',
    path: '/api/v1/views/collectivex',
    method: 'GET',
    classification: 'published-read',
    operationId: 'get-collectivex-view',
    sourceSha256: '0bf86b5fcb343751ba4bed29b95d0a2ac29ebc821b97d9be6c449340dc5a480a',
  },
  {
    source: 'src/app/api/v1/views/compare/route.ts',
    path: '/api/v1/views/compare',
    method: 'GET',
    classification: 'published-read',
    operationId: 'get-compare-view',
    sourceSha256: 'b4ba67f66328ad149de4d117026c5727d12af2bc10380ecd4825afd559fd2a1b',
  },
  {
    source: 'src/app/api/v1/views/current-inferencex-image/route.ts',
    path: '/api/v1/views/current-inferencex-image',
    method: 'GET',
    classification: 'published-read',
    operationId: 'get-current-inferencex-image-view',
    sourceSha256: 'e2b5971f0c38581659e3f772e1b3c3e2325a36eaf50c3f3cd33b3f7234b26618',
  },
  {
    source: 'src/app/api/v1/views/evaluation/route.ts',
    path: '/api/v1/views/evaluation',
    method: 'GET',
    classification: 'published-read',
    operationId: 'get-evaluation-view',
    sourceSha256: '812649044530ee656b5d523fb2a44679ce0c27f1e85825185e06573974129d7d',
  },
  {
    source: 'src/app/api/v1/views/first-token/route.ts',
    path: '/api/v1/views/first-token',
    method: 'GET',
    classification: 'published-read',
    operationId: 'get-first-token-view',
    sourceSha256: 'a5920ea483e2c9ad551991e90272f16c807de23b2e72647e949dcab13ab353e5',
  },
  {
    source: 'src/app/api/v1/views/fleet/route.ts',
    path: '/api/v1/views/fleet',
    method: 'GET',
    classification: 'published-read',
    operationId: 'get-fleet-view',
    sourceSha256: '01fdbcd806242039bb88fa06966a3b1696490c31d0557817036a9f1b7e51e35c',
  },
  {
    source: 'src/app/api/v1/views/gpu-metrics/route.ts',
    path: '/api/v1/views/gpu-metrics',
    method: 'GET',
    classification: 'published-read',
    operationId: 'get-gpu-metrics-view',
    sourceSha256: '88576e5d5c7c1e9e04d1efcbbfed61956f1bc7436b34604e62f966ec490a021b',
  },
  {
    source: 'src/app/api/v1/views/gpu-specs/route.ts',
    path: '/api/v1/views/gpu-specs',
    method: 'GET',
    classification: 'published-read',
    operationId: 'get-gpu-specs-view',
    sourceSha256: 'b9ed4320ff243934d504223d994dbee6062ab2f31a0d786000a7d1c5f467284e',
  },
  {
    source: 'src/app/api/v1/views/powerx-rating/route.ts',
    path: '/api/v1/views/powerx-rating',
    method: 'GET',
    classification: 'published-read',
    operationId: 'get-powerx-rating-view',
    sourceSha256: '5c745eb09d7355f2dcdc09be9be187c7ae2255f18ef9dfd8b8a6a4a3c309c43e',
  },
  {
    source: 'src/app/api/v1/views/historical/route.ts',
    path: '/api/v1/views/historical',
    method: 'GET',
    classification: 'published-read',
    operationId: 'get-historical-view',
    sourceSha256: 'c3b00f10d6509cf772734afba442895ebe752c46aa17afde005731cf626621fc',
  },
  {
    source: 'src/app/api/v1/views/inference/route.ts',
    path: '/api/v1/views/inference',
    method: 'GET',
    classification: 'published-read',
    operationId: 'get-inference-view',
    sourceSha256: 'f1dc8160f50a3eb42711f8796d7bd27fe252cd2f921e86d86d2f80bd3e8af972',
  },
  {
    source: 'src/app/api/v1/views/options/route.ts',
    path: '/api/v1/views/options',
    method: 'GET',
    classification: 'published-read',
    operationId: 'get-view-options',
    // Kimi K3.1 Pro leads MODEL_OPTIONS and the inference landing route;
    // explicit-model API requirements and defaults.model remain unchanged.
    sourceSha256: 'de45abd9f144c452cbb1957d83638d3aa73be9eea01f08307915fdc45d945be9',
  },
  {
    source: 'src/app/api/v1/views/overview/route.ts',
    path: '/api/v1/views/overview',
    method: 'GET',
    classification: 'published-read',
    operationId: 'get-overview-view',
    sourceSha256: 'b75d73e47c0d61319a67b19556d64c861c423af91e381cc0356606316b5809c6',
  },
  {
    source: 'src/app/api/v1/views/profit-estimator/route.ts',
    path: '/api/v1/views/profit-estimator',
    method: 'GET',
    classification: 'published-read',
    operationId: 'get-profit-estimator-view',
    sourceSha256: 'e0e6d7316cf605e9f9d6423523028b42f6cf7f0bff6d8339a00cac02653261e2',
  },
  {
    source: 'src/app/api/v1/views/profit-estimator-per-gigawatt/route.ts',
    path: '/api/v1/views/profit-estimator-per-gigawatt',
    method: 'GET',
    classification: 'published-read',
    operationId: 'get-profit-estimator-per-gigawatt-view',
    sourceSha256: '3b513949eb51668aa52b07324d2cecc5506f8167df05464e8269446715a9c734',
  },
  {
    source: 'src/app/api/v1/views/rankings/route.ts',
    path: '/api/v1/views/rankings',
    method: 'GET',
    classification: 'published-read',
    operationId: 'get-rankings-view',
    sourceSha256: 'a7f450d44b7f49e88a4f9032d022c1a1d5e7b6ff33ca3d9bf7f1e3f5783c5502',
  },
  {
    source: 'src/app/api/v1/views/reliability/route.ts',
    path: '/api/v1/views/reliability',
    method: 'GET',
    classification: 'published-read',
    operationId: 'get-reliability-view',
    sourceSha256: '49ef61c55d9a90d33cda2bedda7dffe2c1ede9d890bebb3b7c07223cd3c8852e',
  },
  {
    source: 'src/app/api/v1/views/submissions/route.ts',
    path: '/api/v1/views/submissions',
    method: 'GET',
    classification: 'published-read',
    operationId: 'get-submissions-view',
    sourceSha256: '322e8b5d7f6f7e72091341f084027c0db07ed44988f100846f442fd6577c4dbd',
  },
  {
    source: 'src/app/api/v1/views/video/route.ts',
    path: '/api/v1/views/video',
    method: 'GET',
    classification: 'published-read',
    operationId: 'get-video-view',
    sourceSha256: '9e97fa7de34cfdb762b36c4980772f3868225c22f17707f9cc31432d1de9231d',
  },
  {
    source: 'src/app/api/v1/views/operatorx/route.ts',
    path: '/api/v1/views/operatorx',
    method: 'GET',
    classification: 'published-read',
    operationId: 'get-operatorx-view',
    sourceSha256: 'bb48ccac9aa0ae393d0bc02221104756acd0d6876b9a1e90eb277a133c493a5e',
  },
  // Agentic Workload Explorer page backend (frozen ProxyTrace snapshot).
  {
    source: 'src/app/api/v1/agentic-workload-explorer/cache/route.ts',
    path: '/api/v1/agentic-workload-explorer/cache',
    method: 'GET',
    classification: 'page-bff',
    exclusionReason: {
      en: 'Agentic Workload Explorer page backend over a frozen, anonymized ProxyTrace snapshot; response shapes follow the feature-gated pages and are not a stable public contract.',
      zh: 'Agentic Workload Explorer 页面后端，读取冻结的匿名 ProxyTrace 快照；响应结构跟随受功能开关控制的页面，不是稳定的公开契约。',
    },
    sourceSha256: '370214e2ea83499c508d1856e2c8961150aba2c20d54c8ca21b5ba24756ab2c5',
  },
  {
    source: 'src/app/api/v1/agentic-workload-explorer/cache/heatmap/route.ts',
    path: '/api/v1/agentic-workload-explorer/cache/heatmap',
    method: 'GET',
    classification: 'page-bff',
    exclusionReason: {
      en: 'Agentic Workload Explorer page backend over a frozen, anonymized ProxyTrace snapshot; response shapes follow the feature-gated pages and are not a stable public contract.',
      zh: 'Agentic Workload Explorer 页面后端，读取冻结的匿名 ProxyTrace 快照；响应结构跟随受功能开关控制的页面，不是稳定的公开契约。',
    },
    sourceSha256: '07c479c3a0ec7d1c94d1cda29a79ecdfb3eb9bb83fea7db380999423c46a978e',
  },
  {
    source: 'src/app/api/v1/agentic-workload-explorer/costs/route.ts',
    path: '/api/v1/agentic-workload-explorer/costs',
    method: 'GET',
    classification: 'page-bff',
    exclusionReason: {
      en: 'Agentic Workload Explorer page backend over a frozen, anonymized ProxyTrace snapshot; response shapes follow the feature-gated pages and are not a stable public contract.',
      zh: 'Agentic Workload Explorer 页面后端，读取冻结的匿名 ProxyTrace 快照；响应结构跟随受功能开关控制的页面，不是稳定的公开契约。',
    },
    sourceSha256: 'dc520d1902bf3a1a2a575d07ca19d6836e40e7bc12edadd05fad6c1cbc644e86',
  },
  {
    source: 'src/app/api/v1/agentic-workload-explorer/errors/route.ts',
    path: '/api/v1/agentic-workload-explorer/errors',
    method: 'GET',
    classification: 'page-bff',
    exclusionReason: {
      en: 'Agentic Workload Explorer page backend over a frozen, anonymized ProxyTrace snapshot; response shapes follow the feature-gated pages and are not a stable public contract.',
      zh: 'Agentic Workload Explorer 页面后端，读取冻结的匿名 ProxyTrace 快照；响应结构跟随受功能开关控制的页面，不是稳定的公开契约。',
    },
    sourceSha256: '005d87694eebf066477903a1eb2ca458ad8d1fd7b00a606a05b288f8fa524537',
  },
  {
    source: 'src/app/api/v1/agentic-workload-explorer/fast-mode/route.ts',
    path: '/api/v1/agentic-workload-explorer/fast-mode',
    method: 'GET',
    classification: 'page-bff',
    exclusionReason: {
      en: 'Agentic Workload Explorer page backend over a frozen, anonymized ProxyTrace snapshot; response shapes follow the feature-gated pages and are not a stable public contract.',
      zh: 'Agentic Workload Explorer 页面后端，读取冻结的匿名 ProxyTrace 快照；响应结构跟随受功能开关控制的页面，不是稳定的公开契约。',
    },
    sourceSha256: '46716a72bf3cec5e1c08caf6dda5c886e30e01010c8f422d66c2c687f1af82bc',
  },
  {
    source: 'src/app/api/v1/agentic-workload-explorer/graphs/route.ts',
    path: '/api/v1/agentic-workload-explorer/graphs',
    method: 'GET',
    classification: 'page-bff',
    exclusionReason: {
      en: 'Agentic Workload Explorer page backend over a frozen, anonymized ProxyTrace snapshot; response shapes follow the feature-gated pages and are not a stable public contract.',
      zh: 'Agentic Workload Explorer 页面后端，读取冻结的匿名 ProxyTrace 快照；响应结构跟随受功能开关控制的页面，不是稳定的公开契约。',
    },
    sourceSha256: '46abe3b1f7987e6aac38597cb9005d588c450af609c9105c8ca7766640efba09',
  },
  {
    source: 'src/app/api/v1/agentic-workload-explorer/harnesses/route.ts',
    path: '/api/v1/agentic-workload-explorer/harnesses',
    method: 'GET',
    classification: 'page-bff',
    exclusionReason: {
      en: 'Agentic Workload Explorer page backend over a frozen, anonymized ProxyTrace snapshot; response shapes follow the feature-gated pages and are not a stable public contract.',
      zh: 'Agentic Workload Explorer 页面后端，读取冻结的匿名 ProxyTrace 快照；响应结构跟随受功能开关控制的页面，不是稳定的公开契约。',
    },
    sourceSha256: '5eaa5404736bf2e67050e8c1d0eff04df3c42d36e89e3efa2f673069636c7b8d',
  },
  {
    source: 'src/app/api/v1/agentic-workload-explorer/latency/route.ts',
    path: '/api/v1/agentic-workload-explorer/latency',
    method: 'GET',
    classification: 'page-bff',
    exclusionReason: {
      en: 'Agentic Workload Explorer page backend over a frozen, anonymized ProxyTrace snapshot; response shapes follow the feature-gated pages and are not a stable public contract.',
      zh: 'Agentic Workload Explorer 页面后端，读取冻结的匿名 ProxyTrace 快照；响应结构跟随受功能开关控制的页面，不是稳定的公开契约。',
    },
    sourceSha256: '89422bfc202739688f35d19c0e5380aa81bb19d9543f8d3600c211643868552f',
  },
  {
    source: 'src/app/api/v1/agentic-workload-explorer/models/route.ts',
    path: '/api/v1/agentic-workload-explorer/models',
    method: 'GET',
    classification: 'page-bff',
    exclusionReason: {
      en: 'Agentic Workload Explorer page backend over a frozen, anonymized ProxyTrace snapshot; response shapes follow the feature-gated pages and are not a stable public contract.',
      zh: 'Agentic Workload Explorer 页面后端，读取冻结的匿名 ProxyTrace 快照；响应结构跟随受功能开关控制的页面，不是稳定的公开契约。',
    },
    sourceSha256: '965cf0517fc20ba13fe65fea9ffb4380e1a85b1039b08186d9ac39b0511a46cf',
  },
  {
    source: 'src/app/api/v1/agentic-workload-explorer/overview/route.ts',
    path: '/api/v1/agentic-workload-explorer/overview',
    method: 'GET',
    classification: 'page-bff',
    exclusionReason: {
      en: 'Agentic Workload Explorer page backend over a frozen, anonymized ProxyTrace snapshot; response shapes follow the feature-gated pages and are not a stable public contract.',
      zh: 'Agentic Workload Explorer 页面后端，读取冻结的匿名 ProxyTrace 快照；响应结构跟随受功能开关控制的页面，不是稳定的公开契约。',
    },
    sourceSha256: '43ff1d2c7db95c428569262a5a8effbb7697acdf91c3d353651b6e293dc64299',
  },
  {
    source: 'src/app/api/v1/agentic-workload-explorer/platform/route.ts',
    path: '/api/v1/agentic-workload-explorer/platform',
    method: 'GET',
    classification: 'page-bff',
    exclusionReason: {
      en: 'Agentic Workload Explorer page backend over a frozen, anonymized ProxyTrace snapshot; response shapes follow the feature-gated pages and are not a stable public contract.',
      zh: 'Agentic Workload Explorer 页面后端，读取冻结的匿名 ProxyTrace 快照；响应结构跟随受功能开关控制的页面，不是稳定的公开契约。',
    },
    sourceSha256: 'aecf2db2cfccbd990bceba07c89d92265f7f73a2ea2d36c91af10474910af29f',
  },
  {
    source: 'src/app/api/v1/agentic-workload-explorer/proxy-health/route.ts',
    path: '/api/v1/agentic-workload-explorer/proxy-health',
    method: 'GET',
    classification: 'page-bff',
    exclusionReason: {
      en: 'Agentic Workload Explorer page backend over a frozen, anonymized ProxyTrace snapshot; response shapes follow the feature-gated pages and are not a stable public contract.',
      zh: 'Agentic Workload Explorer 页面后端，读取冻结的匿名 ProxyTrace 快照；响应结构跟随受功能开关控制的页面，不是稳定的公开契约。',
    },
    sourceSha256: 'b7d543b31e29a7f902029a67034ae94fb9c913e47dd3e468673e97d40cfae4f6',
  },
  {
    source: 'src/app/api/v1/agentic-workload-explorer/requests/[id]/hash-ids/route.ts',
    path: '/api/v1/agentic-workload-explorer/requests/{id}/hash-ids',
    method: 'GET',
    classification: 'page-bff',
    exclusionReason: {
      en: 'Agentic Workload Explorer page backend over a frozen, anonymized ProxyTrace snapshot; response shapes follow the feature-gated pages and are not a stable public contract.',
      zh: 'Agentic Workload Explorer 页面后端，读取冻结的匿名 ProxyTrace 快照；响应结构跟随受功能开关控制的页面，不是稳定的公开契约。',
    },
    sourceSha256: 'd0c295e551207552e8e9cba0d015afaad2be0d224658f3388edf6d81c680ea78',
  },
  {
    source: 'src/app/api/v1/agentic-workload-explorer/rps/route.ts',
    path: '/api/v1/agentic-workload-explorer/rps',
    method: 'GET',
    classification: 'page-bff',
    exclusionReason: {
      en: 'Agentic Workload Explorer page backend over a frozen, anonymized ProxyTrace snapshot; response shapes follow the feature-gated pages and are not a stable public contract.',
      zh: 'Agentic Workload Explorer 页面后端，读取冻结的匿名 ProxyTrace 快照；响应结构跟随受功能开关控制的页面，不是稳定的公开契约。',
    },
    sourceSha256: 'c7fe747051c826efd14897da8ae11a13de2f9ad5bccc0f0fad2e3571713c2808',
  },
  {
    source: 'src/app/api/v1/agentic-workload-explorer/session-insights/route.ts',
    path: '/api/v1/agentic-workload-explorer/session-insights',
    method: 'GET',
    classification: 'page-bff',
    exclusionReason: {
      en: 'Agentic Workload Explorer page backend over a frozen, anonymized ProxyTrace snapshot; response shapes follow the feature-gated pages and are not a stable public contract.',
      zh: 'Agentic Workload Explorer 页面后端，读取冻结的匿名 ProxyTrace 快照；响应结构跟随受功能开关控制的页面，不是稳定的公开契约。',
    },
    sourceSha256: '0c8703e7d056fe13fea239ce400be49bbca8ea59e12e539fa5e49058db9c4a32',
  },
  {
    source: 'src/app/api/v1/agentic-workload-explorer/session-reuse/route.ts',
    path: '/api/v1/agentic-workload-explorer/session-reuse',
    method: 'GET',
    classification: 'page-bff',
    exclusionReason: {
      en: 'Agentic Workload Explorer page backend over a frozen, anonymized ProxyTrace snapshot; response shapes follow the feature-gated pages and are not a stable public contract.',
      zh: 'Agentic Workload Explorer 页面后端，读取冻结的匿名 ProxyTrace 快照；响应结构跟随受功能开关控制的页面，不是稳定的公开契约。',
    },
    sourceSha256: 'a18261a34726be9475a27a240bde43db5b46ae270bbb0a6b528af14f3fd472f2',
  },
  {
    source: 'src/app/api/v1/agentic-workload-explorer/sessions/route.ts',
    path: '/api/v1/agentic-workload-explorer/sessions',
    method: 'GET',
    classification: 'page-bff',
    exclusionReason: {
      en: 'Agentic Workload Explorer page backend over a frozen, anonymized ProxyTrace snapshot; response shapes follow the feature-gated pages and are not a stable public contract.',
      zh: 'Agentic Workload Explorer 页面后端，读取冻结的匿名 ProxyTrace 快照；响应结构跟随受功能开关控制的页面，不是稳定的公开契约。',
    },
    sourceSha256: 'b91dc0ffd6405d8b6602b7334644cc0f60efa24aeb684c6198595dcc717bec20',
  },
  {
    source: 'src/app/api/v1/agentic-workload-explorer/sessions/[id]/route.ts',
    path: '/api/v1/agentic-workload-explorer/sessions/{id}',
    method: 'GET',
    classification: 'page-bff',
    exclusionReason: {
      en: 'Agentic Workload Explorer page backend over a frozen, anonymized ProxyTrace snapshot; response shapes follow the feature-gated pages and are not a stable public contract.',
      zh: 'Agentic Workload Explorer 页面后端，读取冻结的匿名 ProxyTrace 快照；响应结构跟随受功能开关控制的页面，不是稳定的公开契约。',
    },
    sourceSha256: '0d2dcbacc094f0af572bb62cbc75adc27d76f11f9238ee179a90aa75c2669fd6',
  },
  {
    source: 'src/app/api/v1/agentic-workload-explorer/sessions/[id]/hash-stats/route.ts',
    path: '/api/v1/agentic-workload-explorer/sessions/{id}/hash-stats',
    method: 'GET',
    classification: 'page-bff',
    exclusionReason: {
      en: 'Agentic Workload Explorer page backend over a frozen, anonymized ProxyTrace snapshot; response shapes follow the feature-gated pages and are not a stable public contract.',
      zh: 'Agentic Workload Explorer 页面后端，读取冻结的匿名 ProxyTrace 快照；响应结构跟随受功能开关控制的页面，不是稳定的公开契约。',
    },
    sourceSha256: '420e8c77979b7736ce24645299dff889d4fe108dd3a9809c32ce03ef8d1e1db8',
  },
  {
    source: 'src/app/api/v1/agentic-workload-explorer/sessions/[id]/stats/route.ts',
    path: '/api/v1/agentic-workload-explorer/sessions/{id}/stats',
    method: 'GET',
    classification: 'page-bff',
    exclusionReason: {
      en: 'Agentic Workload Explorer page backend over a frozen, anonymized ProxyTrace snapshot; response shapes follow the feature-gated pages and are not a stable public contract.',
      zh: 'Agentic Workload Explorer 页面后端，读取冻结的匿名 ProxyTrace 快照；响应结构跟随受功能开关控制的页面，不是稳定的公开契约。',
    },
    sourceSha256: '82b7adce40b7b93e870a052a8f7bbc5f72ac59689e92adb74483c4c8f6995840',
  },
  {
    source: 'src/app/api/v1/agentic-workload-explorer/streaming/route.ts',
    path: '/api/v1/agentic-workload-explorer/streaming',
    method: 'GET',
    classification: 'page-bff',
    exclusionReason: {
      en: 'Agentic Workload Explorer page backend over a frozen, anonymized ProxyTrace snapshot; response shapes follow the feature-gated pages and are not a stable public contract.',
      zh: 'Agentic Workload Explorer 页面后端，读取冻结的匿名 ProxyTrace 快照；响应结构跟随受功能开关控制的页面，不是稳定的公开契约。',
    },
    sourceSha256: '9ee7e049d30950b8a94b86e75bcafbf63f9551d9bbcb50519e7374ded4775e30',
  },
  {
    source: 'src/app/api/v1/agentic-workload-explorer/tool-analytics/route.ts',
    path: '/api/v1/agentic-workload-explorer/tool-analytics',
    method: 'GET',
    classification: 'page-bff',
    exclusionReason: {
      en: 'Agentic Workload Explorer page backend over a frozen, anonymized ProxyTrace snapshot; response shapes follow the feature-gated pages and are not a stable public contract.',
      zh: 'Agentic Workload Explorer 页面后端，读取冻结的匿名 ProxyTrace 快照；响应结构跟随受功能开关控制的页面，不是稳定的公开契约。',
    },
    sourceSha256: '1afd518ebafefc63833779726062317685c21ef434de675a7da65f123ad60217',
  },
  {
    source: 'src/app/api/v1/agentic-workload-explorer/tool-analytics/sequences/route.ts',
    path: '/api/v1/agentic-workload-explorer/tool-analytics/sequences',
    method: 'GET',
    classification: 'page-bff',
    exclusionReason: {
      en: 'Agentic Workload Explorer page backend over a frozen, anonymized ProxyTrace snapshot; response shapes follow the feature-gated pages and are not a stable public contract.',
      zh: 'Agentic Workload Explorer 页面后端，读取冻结的匿名 ProxyTrace 快照；响应结构跟随受功能开关控制的页面，不是稳定的公开契约。',
    },
    sourceSha256: '1be4d1eaec96688c9a53bc6a6c5d80904601d92c9c40212de64d8bd2ddb47c3c',
  },
  {
    source: 'src/app/api/v1/agentic-workload-explorer/traffic/route.ts',
    path: '/api/v1/agentic-workload-explorer/traffic',
    method: 'GET',
    classification: 'page-bff',
    exclusionReason: {
      en: 'Agentic Workload Explorer page backend over a frozen, anonymized ProxyTrace snapshot; response shapes follow the feature-gated pages and are not a stable public contract.',
      zh: 'Agentic Workload Explorer 页面后端，读取冻结的匿名 ProxyTrace 快照；响应结构跟随受功能开关控制的页面，不是稳定的公开契约。',
    },
    sourceSha256: '6d628b258d8460f29ce46688920df318d9a7e2ebcc763cb9a781e1741a031081',
  },
  {
    source: 'src/app/api/v1/agentic-workload-explorer/trends/route.ts',
    path: '/api/v1/agentic-workload-explorer/trends',
    method: 'GET',
    classification: 'page-bff',
    exclusionReason: {
      en: 'Agentic Workload Explorer page backend over a frozen, anonymized ProxyTrace snapshot; response shapes follow the feature-gated pages and are not a stable public contract.',
      zh: 'Agentic Workload Explorer 页面后端，读取冻结的匿名 ProxyTrace 快照；响应结构跟随受功能开关控制的页面，不是稳定的公开契约。',
    },
    sourceSha256: '51f8b316a9963d16073bcba950c827af19b8c5c7a91c093f4a474f42e9b6085b',
  },
  {
    source: 'src/app/api/v1/agentic-workload-explorer/trends/harness-versions/route.ts',
    path: '/api/v1/agentic-workload-explorer/trends/harness-versions',
    method: 'GET',
    classification: 'page-bff',
    exclusionReason: {
      en: 'Agentic Workload Explorer page backend over a frozen, anonymized ProxyTrace snapshot; response shapes follow the feature-gated pages and are not a stable public contract.',
      zh: 'Agentic Workload Explorer 页面后端，读取冻结的匿名 ProxyTrace 快照；响应结构跟随受功能开关控制的页面，不是稳定的公开契约。',
    },
    sourceSha256: '686aab16e8e71b5f5a48eb1c63dfd331de637090e178483fd01b29eb81da03ba',
  },
  {
    source: 'src/app/api/v1/agentic-workload-explorer/web-search/route.ts',
    path: '/api/v1/agentic-workload-explorer/web-search',
    method: 'GET',
    classification: 'page-bff',
    exclusionReason: {
      en: 'Agentic Workload Explorer page backend over a frozen, anonymized ProxyTrace snapshot; response shapes follow the feature-gated pages and are not a stable public contract.',
      zh: 'Agentic Workload Explorer 页面后端，读取冻结的匿名 ProxyTrace 快照；响应结构跟随受功能开关控制的页面，不是稳定的公开契约。',
    },
    sourceSha256: '48c4e1c195df50347807518ab2adc7db259bb77400898fde705da18a433b9d65',
  },
  // End Agentic Workload Explorer page backend.
  {
    source: 'src/app/api/v1/views/ubenchx/route.ts',
    path: '/api/v1/views/ubenchx',
    method: 'GET',
    classification: 'published-read',
    operationId: 'get-ubenchx-view',
    sourceSha256: '4944a8bf2f6bcc0edf4fa60e7a94857199cca9c8375774b769333bec13e62f5e',
  },
  {
    source: 'src/app/api/v1/operatorx/runs/route.ts',
    path: '/api/v1/operatorx/runs',
    method: 'GET',
    classification: 'page-bff',
    exclusionReason: {
      en: 'OperatorX page backend; its run, result and detail shapes follow the page while it is being redesigned.',
      zh: 'OperatorX 页面后端；页面重新设计期间，其运行、结果和详情结构随页面变化。',
    },
    sourceSha256: '789408af159e6572cddf4ecb39fe315d06e5e1419d20e1a38c02ad945c7012ad',
  },
  {
    source: 'src/app/api/v1/operatorx/runs/[runId]/route.ts',
    path: '/api/v1/operatorx/runs/{runId}',
    method: 'GET',
    classification: 'page-bff',
    exclusionReason: {
      en: 'OperatorX page backend; its run, result and detail shapes follow the page while it is being redesigned.',
      zh: 'OperatorX 页面后端；页面重新设计期间，其运行、结果和详情结构随页面变化。',
    },
    sourceSha256: '77209acbbeccced6b8e4d91511aaa856da3acaa01c6e0f8515760f37d8412284',
  },
  {
    source: 'src/app/api/v1/operatorx/runs/[runId]/results/[index]/route.ts',
    path: '/api/v1/operatorx/runs/{runId}/results/{index}',
    method: 'GET',
    classification: 'page-bff',
    exclusionReason: {
      en: 'OperatorX page backend; its run, result and detail shapes follow the page while it is being redesigned.',
      zh: 'OperatorX 页面后端；页面重新设计期间，其运行、结果和详情结构随页面变化。',
    },
    sourceSha256: '7e7baae2d1560af0611e4e2f5d15fbb53b4e1acfe703e781e922e0dc244c6d61',
  },
  {
    source: 'src/app/api/v1/operatorx/compare/route.ts',
    path: '/api/v1/operatorx/compare',
    method: 'GET',
    classification: 'page-bff',
    exclusionReason: {
      en: 'OperatorX page backend; comparisons include hardware references, defaults, optional distribution quantiles and per-hardware or shared-cohort roofline median/best summaries with resolved controls.',
      zh: 'OperatorX 页面后端；对比结果包含硬件参考值和默认设置，并可按需返回分布分位数及基于各硬件自身用例或共同用例的 roofline 中位数与最佳值汇总，同时附带实际生效的参数。',
    },
    sourceSha256: 'bab422fe743d69f60b130ab0ca97643fdc8c45bba24898e2a64c96749e68a358',
  },
  {
    source: 'src/app/api/v1/operatorx/timelines/route.ts',
    path: '/api/v1/operatorx/timelines',
    method: 'GET',
    classification: 'page-bff',
    exclusionReason: {
      en: 'OperatorX page backend; serves the case drill-down kernel timelines in the page’s own compact shape.',
      zh: 'OperatorX 页面后端；以页面自身的紧凑结构提供用例详情的 kernel 时间线。',
    },
    sourceSha256: 'eaaf5647360300c025a65f5e4896ca3799aea85905a32f7e6258cea517620342',
  },

  {
    source: 'src/app/api/v1/pareto/route.ts',
    path: '/api/v1/pareto',
    method: 'GET',
    classification: 'published-read',
    operationId: 'get-pareto',
    sourceSha256: '97d069f55fb018229fbfe9afeb190af07508760c9feab32fca9cb1260046b033',
  },
  {
    source: 'src/app/api/gpu-metrics/route.ts',
    path: '/api/gpu-metrics',
    method: 'GET',
    classification: 'ui-artifact-read',
    exclusionReason: {
      en: 'PowerX raw/series=power read used by the UI and, in-process, by the public GPU metrics view: one source per run (the DB when the run has stored telemetry, otherwise its GitHub artifacts, never combined), separate host/GPU identities and adjacent CSV context timezone normalization. runId must be a positive safe integer. Stored raw reads report run-wide coverage as complete, partial or unknown inventory; missingArtifacts names wholly missing artifacts. Raw native bundles expose optional Celsius temperature when no CSV sibling exists. GET has no expected identities and reports sourceCoverage unknown. Live windows are unique by validation source, preferring CSV over bundle. Stored series=power reads serve the per-artifact output ingest precomputed when it matches the current series and linked point audits, and otherwise bucket the stored samples; both give the same response. DB failures return 503 DATABASE_UNAVAILABLE; known-incomplete stored telemetry returns 503 STORED_TELEMETRY_INCOMPLETE without trying GitHub. A run GitHub does not have returns 404 RUN_NOT_FOUND. A run whose artifact list has no telemetry artifacts, or whose telemetry archives are all expired, unreadable (corrupt archive or undecodable contents) or without series, returns 404 NO_TELEMETRY; archives over the live download cap return 422 ARTIFACT_TOO_LARGE; a failed GitHub run, listing or download read (network error or non-410 HTTP status) returns a retryable 503 GITHUB_UNAVAILABLE. Responses use no-store. This is not a stable public API.',
      zh: '供 PowerX 界面读取原始遥测或 series=power，公开 GPU 指标视图也在进程内调用：每个 run 只使用一个数据来源（遥测已入库时只读 DB，否则只读该 run 的 GitHub 产物，两者不混用），保留主机/GPU 身份，并按相邻 CSV context 规范化时区。runId 必须为正安全整数。数据库原始读取的 coverage 标明整个 run 的清单完整、部分缺失或未知，missingArtifacts 列出整体缺失的产物。没有对应 CSV 时，原生 bundle 的原始数据包含可用的 GPU 温度（摄氏度）。GET 没有预期身份清单，sourceCoverage 为 unknown。实时窗口按 validation source 去重，优先 CSV，再用 bundle。已入库 run 的 series=power 读取在入库预计算结果与当前序列及关联数据点的功耗审计一致时直接使用该结果，否则按已存样本现场分桶，两者响应相同。数据库故障返回 503 DATABASE_UNAVAILABLE；若已入库的遥测已知不完整，则返回 503 STORED_TELEMETRY_INCOMPLETE，不会转而读取 GitHub。GitHub 上不存在的运行返回 404 RUN_NOT_FOUND。产物列表中没有遥测产物，或遥测压缩包均已过期、无法读取（压缩包损坏或内容无法解析）或不含任何序列时，返回 404 NO_TELEMETRY；压缩包超过实时下载上限时返回 422 ARTIFACT_TOO_LARGE；读取 GitHub 运行、产物列表或下载失败（网络错误或 410 以外的 HTTP 状态）时返回可重试的 503 GITHUB_UNAVAILABLE。响应使用 no-store，不作为稳定公开 API。',
    },
    sourceSha256: '662c7864010491d81152e004f3b4c70ce6180db4535edebf91735e2bbd0390e9',
  },
  {
    source: 'src/app/api/gpu-metrics/route.ts',
    path: '/api/gpu-metrics',
    method: 'POST',
    classification: 'ui-artifact-read',
    exclusionReason: {
      en: 'Read-only Timeline transport with runId, series=power and optional prefix in the query; JSON sources contains 1–1000 validation basenames with RESULT_FILENAME up to 200 ASCII letters/digits/dot/underscore/hyphen, matching prefix. Invalid input returns 400; bodies over 256 KiB return 413. A requested window missing from an ingested run is not fetched from GitHub; the DB response lists it in missingSources with sourceCoverage incomplete. Coverage describes only requested identities, never whole-run/sample completeness. The GET source-selection, no-store and error guarantees also apply. UI-owned, excluded from the stable public API.',
      zh: 'Timeline 只读传输：查询参数为 runId、series=power 和可选 prefix；JSON sources 含 1–1000 个验证文件 basename，RESULT_FILENAME 最长 200 个 ASCII 字母/数字/点/下划线/连字符，且须匹配 prefix。输入错误返回 400，正文超过 256 KiB 返回 413。已入库 run 缺少的请求窗口不会从 GitHub 补齐，DB 响应会将其列入 missingSources，并把 sourceCoverage 标记为 incomplete。覆盖仅针对请求身份，不代表整次 run 或样本完整性。沿用 GET 的单一来源选择、no-store 和错误约束；属于界面接口，不纳入稳定公开 API。',
    },
    sourceSha256: '662c7864010491d81152e004f3b4c70ce6180db4535edebf91735e2bbd0390e9',
  },
  {
    source: 'src/app/api/openapi.json/route.ts',
    path: '/api/openapi.json',
    method: 'GET',
    classification: 'documentation',
    exclusionReason: {
      en: 'Documentation transport endpoint; it publishes the OpenAPI projection rather than application data.',
      zh: '文档传输端点；它发布 OpenAPI 投影，而不是应用数据。',
    },
    sourceSha256: 'c2ab5f583d679f7acb4c9d052480f6c017c134debb09d1303e420582e03b312a',
  },
  {
    source: 'src/app/api/video-runs/route.ts',
    path: '/api/video-runs',
    method: 'GET',
    classification: 'ui-artifact-read',
    exclusionReason: {
      en: 'Hidden H3 viewer transport for stored History, published artifacts and live reads of unstored runs, plus the artifact catalog of one run (run without format) that the publication workflow lists. The catalog retains withdrawn artifacts. History and live results omit them. Direct reads of withdrawn artifacts return 204. Of a published artifact, format=published returns the stored documents, format=clips only what the clip player reads of them, and format=scans the optional frame measurements, read outside the shared cache when enabled. Every GET is read-only, including format=published on a cache miss (204). History can return up to five pages in one response and serves entries from the newest History snapshot only while each record matches its index and receipt upload times. Synthetic History replay and explicit original-artifact replay with private MP4 ranges are development-only. History retains legacy indexes but labels only source-bound approval receipts as approved; default charts use those approved entries. Published History pages (keyed by first page and page count), artifact documents and clips are cached across instances under the video tag, without a GitHub read; pages whose index or approval reads failed (served with X-VideoGenX-Incomplete: 1, which the page shell and browser treat as a failed read), missing media, and media whose quality attachment could not be read (served without it) are not retained. Publication and History backfill (also when they fail after a write) and ?scope=video expire that cache at once; entries also refresh in the background after 5 minutes, and pages past the end are not retained. Clips come from the file stored at publication, or from the stored documents when there is none. Each may carry an optional previewUrl, a web playback rendition, and an optional posterUrl, a JPEG of the first decoded frame, both matched by the sealed SHA256 of the clip. They are encoded after publication, and that job then writes the file again. Without a file they come from a shared listing of rendition and poster receipts that refreshes in the background after 60 seconds, and a failed listing serves originals only, without posters. A missing receipt leaves its field absent. url stays the sealed original. Documents and clips also carry the separately stored quality of the artifact: verified per-clip PSNR pairs whose reference url is a stored copy of the public reference MP4 (with its own optional previewUrl and posterUrl), and unscored clips with their reason. format=live with run reads an unstored run: for the newest attempt of each native h3-results configuration it range-reads only the JSON documents and SHA256SUMS from the GitHub artifact ZIP, verifies them against SHA256SUMS and the manifest identity, and returns a History-shaped page whose entries are never stored, approved or given media. A failed artifact read becomes an entry error. format=live with run and artifact returns the verified documents of that current result artifact, plus the pairs and unscored clips (or qualityUnreadable when the scorer could not read it) of the trusted quality artifact of the workload of the bundle, chosen by the plan_id of its sealed workload_plan and, where the reference depends on the GPU generation, its hardware: h3-quality-<run>-<attempt> for h3-native-engine-release-v2, h3-v2-release-v2-quality-<run>-<attempt> for h3-shared-release-v2, wan22-hopper-quality-<run>-<attempt> for wan22-t2v-a14b-release-v1 on H100/H200, wan22-v2-hopper-quality-<run>-<attempt>, wan22-v2-blackwell-quality-<run>-<attempt> or wan22-v2-rubin-quality-<run>-<attempt> for wan22-t2v-a14b-720p-shared-release-v1 on H100/H200, B200/B300 or VR200 respectively, and none for any other plan or hardware; a descriptor hardware list must include the hardware of the artifact (uploaded by a video-quality.yml workflow_run or dispatch of a main commit of SemiAnalysisAI/InferenceX, verified against its SHA256SUMS and reference descriptor, and looked up from the attempt of the artifact up to the latest attempt of the run) without media URLs, or 204 when the artifact is not a current result of the run. Successful artifact reads are reused per artifact ID and digest in a process cache of 32 entries, and its quality lookup, found or not, for 5 minutes; live responses are not cached under the video tag. HTTP stays private, no-store. Metadata-only development fixtures return 204 for media and live artifacts and an empty live page. This UI contract is not a public data API.',
      zh: '供隐藏的 H3 查看器读取已存历史、已发布产物和未存储运行的实时数据，并提供发布工作流读取的单次运行产物列表（只带 run，不带 format）。产物列表保留已撤回的产物。历史和实时结果均不列出这些产物，单独读取时返回 204。对已发布产物，format=published 返回已存文档，format=clips 只返回视频播放器所需的部分，format=scans 返回可选的逐帧检查结果（启用时在共享缓存之外读取）。所有 GET 都只读，包括 format=published 未命中时返回 204。历史可在一次响应中返回最多五页，只有记录仍与索引和回执上传时间一致时才使用最新历史快照中的条目。合成历史回放及读取原始产物 MP4 字节区间的显式回放仅用于开发环境。历史保留旧索引，但只有与来源绑定的批准回执才标为 approved；默认图表只使用这些条目。已发布 History 页（按起始页与页数）、产物文档与视频数据以 video 标签跨实例缓存，读取时不调用 GitHub；索引或批准回执读取失败的页（返回时带 X-VideoGenX-Incomplete: 1，页面骨架和浏览器按读取失败处理）、缺失媒体，以及质量附件读取失败的媒体（此时不附带质量结果直接返回）都不保留。发布、历史补建（包括写入后失败的情况）或 ?scope=video 会立即使缓存失效；条目在 5 分钟后也会在后台刷新，超出末页的页不保留。视频数据取自发布时存储的文件，没有文件时由已存文档生成。每个视频可附带 previewUrl（网页播放用的转码版本）和 posterUrl（首个解码帧的 JPEG 封面），均按视频封存的 SHA256 匹配。两者都在发布之后才生成，生成后会重新写入该文件。没有文件时，两者取自共享缓存的转码与封面回执列表：列表 60 秒后会在后台刷新，读取失败时只返回原始视频，不带封面。没有回执时对应字段不出现。url 仍指向封存的原始视频。文档和视频数据还附带该产物单独存储的质量结果：经校验的逐条 PSNR 配对（参考视频 url 指向公开参考 MP4 的已存副本，并可附带自己的 previewUrl 和 posterUrl），以及未评分视频及原因。format=live 需同时提供 run，用于读取尚未存储的运行：对每个原生 h3-results 配置的最新一次尝试，只按字节区间读取 GitHub 产物 ZIP 中的 JSON 文档和 SHA256SUMS，经 SHA256SUMS 与 manifest 身份校验后，返回与 History 结构相同的页面；这些条目不会被存储或批准，也不附带媒体。单个产物读取失败时，对应条目记录错误。format=live 同时提供 run 与 artifact 时，返回该当前结果产物经校验的文档，并附上与结果包工作负载对应的可信质量产物（按封存 workload_plan 的 plan_id 选择，参考视频随 GPU 代际变化时再按硬件选择：h3-native-engine-release-v2 为 h3-quality-<run>-<attempt>，h3-shared-release-v2 为 h3-v2-release-v2-quality-<run>-<attempt>，wan22-t2v-a14b-release-v1 在 H100/H200 上为 wan22-hopper-quality-<run>-<attempt>，wan22-t2v-a14b-720p-shared-release-v1 在 H100/H200 上为 wan22-v2-hopper-quality-<run>-<attempt>、在 B200/B300 上为 wan22-v2-blackwell-quality-<run>-<attempt>、在 VR200 上为 wan22-v2-rubin-quality-<run>-<attempt>，其他计划或硬件没有；描述文件列出 hardware 时须包含该产物的硬件；由 SemiAnalysisAI/InferenceX 的 video-quality.yml 以 workflow_run 或手动触发方式在 main 分支提交上运行后上传，经其 SHA256SUMS 与参考描述文件校验，并从该产物所属尝试起查找到运行的最新尝试）中的配对和未评分视频（评分器无法读取该产物时为 qualityUnreadable），不含媒体 URL；该产物不是此运行的当前结果时返回 204。读取成功的产物按产物 ID 和摘要在服务进程内复用，最多 32 项；其质量查找结果无论有无都复用 5 分钟；live 响应不进入 video 标签缓存。HTTP 仍为 private, no-store。开发环境的纯元数据 fixture 对媒体和 live 产物请求返回 204，对 live 页面请求返回空页面。此界面契约不是公开数据 API。',
    },
    sourceSha256: '94cc02a0a3288550d52e3906bb633467d73a8b1c95fc0c047ce3f11da51bd03d',
  },
  {
    source: 'src/app/api/video-runs/route.ts',
    path: '/api/video-runs',
    method: 'POST',
    classification: 'admin',
    exclusionReason: {
      en: 'Bearer-protected mutation for one explicit H3 source/artifact, sent as runId, artifactId, mergeRunId and selectionArtifactId (both null for a republish). With a merge run ID the endpoint verifies provenance itself before the first write: the run must be a push run of merge-ingest.yml on main of public SemiAnalysisAI/InferenceX, which must also be its head repository, in progress or successful. selectionArtifactId must name an unexpired video-publication-selection artifact of that run, the one that dispatched the request, so a later rerun of Merge Ingest that uploads another selection does not change what the request is checked against; its version must be 1 and its source_run_id the requested run. Bundle names and digests come from that selection, never from the request. A run or selection that fails any of these answers 403, an artifact the selection does not name answers 409 and a failed GitHub read answers 502; none of them approves. The manifest and SHA256SUMS digests are checked once, against the downloaded ZIP before it is stored or against the copy that is already stored. The serving evidence of the bundle is validated at the same point, so a bundle that fails it answers 502 and nothing is stored or approved. It stores verified media, an immutable version 2 publication receipt carrying the merge run and selection, and a new History snapshot; authorization does not assert benchmark qualification. A request whose mergeRunId is null never stores or approves: it republishes an artifact that is already approved from storage alone, so a manual run can attach quality later, also after the GitHub copy expired, and answers 409 otherwise. It then attaches the trusted quality of the artifact once, storing each reference MP4 content-addressed after matching the SHA256 and size in the descriptor; a missing or unverifiable quality artifact never fails publication, a share that only marks the artifact unreadable is not stored, a stored attachment is never rewritten (attachments are stored per quality family, and an artifact reads only the attachment of its own family, so a result of another workload never reads an h3-quality one), and the response adds quality: the attached pair count, null when none is available yet, or failed. It then stores the clips of the artifact and answers 502 when it cannot. The response also adds selectedArtifactIds, the artifact ID of every bundle the selection names (null for a republish); the publication job fails unless it published each of them. The body {"history":"backfill"} rebuilds missing History snapshot records from already stored indexes and stores the clips of artifacts that have no file. This operator path is outside the public read API.',
      zh: '受 Bearer 密钥保护的单个 H3 来源与产物写操作，请求体包含 runId、artifactId、mergeRunId 和 selectionArtifactId（重新发布时两者都为 null）。带 merge 运行 ID 时，接口在首次写入前自行核验来源：该运行必须是公开仓库 SemiAnalysisAI/InferenceX 的 main 分支上 merge-ingest.yml 的 push 运行，head 仓库也必须是该仓库，运行仍在进行或已经成功。selectionArtifactId 必须指向该运行中未过期的 video-publication-selection 产物，即发出该请求的那份清单，因此之后重跑 Merge Ingest 再上传的清单不会改变请求的核对对象；其 version 必须为 1，source_run_id 必须为请求的运行。结果包名称和摘要都取自这份清单，不取自请求。运行或清单不满足任一条件时返回 403，清单没有列出该产物时返回 409，GitHub 读取失败时返回 502，这些情况都不批准。manifest 与 SHA256SUMS 的摘要只核对一次：存储前与下载的 ZIP 核对，或与已存副本核对。结果包的 serving 证据也在这一步校验，校验不通过时返回 502，不存储也不批准。它存储已校验媒体、记录 merge 运行与清单的不可变 version 2 发布回执和新的历史快照；授权不代表 benchmark 质量验收。mergeRunId 为 null 的请求既不存储也不批准：产物已批准时只读取存储并重新发布，手动运行因此可以在之后补附质量结果，GitHub 副本过期后也可以；产物未批准时返回 409。随后对该产物的可信质量结果只附加一次：按参考描述文件中的 SHA256 与大小核对每个参考 MP4 后按内容地址存储；缺失或无法校验的质量产物不会导致发布失败，只标记该产物无法读取的结果不会存储，已存储的质量附件不会被改写（附件按质量产物类别分别存放，产物只读取自己类别的附件，因此其他工作负载的结果不读取 h3-quality 附件），响应额外返回 quality：已附加的配对数量，暂无结果时为 null，附加失败时为 failed。随后存储该产物的视频数据，无法写入时返回 502。响应还返回 selectedArtifactIds，即清单列出的每个结果包的产物 ID（重新发布时为 null）；发布任务只有把这些产物全部发布才算成功。请求体 {"history":"backfill"} 会根据已存索引补建缺失的历史快照记录，并为缺少文件的产物存储视频数据。此运维入口不属于公开只读 API。',
    },
    sourceSha256: '94cc02a0a3288550d52e3906bb633467d73a8b1c95fc0c047ce3f11da51bd03d',
  },
  {
    source: 'src/app/api/unofficial-run/route.ts',
    path: '/api/unofficial-run',
    method: 'GET',
    classification: 'ui-artifact-read',
    exclusionReason: {
      en: 'UI-only overlay for unofficial workflow artifacts. Append-only runs also include the published curve points they extend when each shared topology keeps its image. Rows whose model or hardware has no registry entry are kept, with the raw model prefix and the raw runner base as their model and hardware identities; official ingest still skips them. Rows marked `require_power` without valid power are omitted, as ingest omits them. Development on loopback hosts may explicitly opt into local artifact files via INFERENCEX_LOCAL_ARTIFACT_DIR; production only reads the public GitHub source. Artifact availability and shape are not stable. The CDN caches completed runs for an hour, queued or in-progress runs for 30 seconds, and missing runs for five minutes; a GitHub rate limit returns an uncached 503 with Retry-After. A run GitHub does not have returns 404 RUN_NOT_FOUND. Once the artifact list is read, result artifacts listed as expired, a 410 download, or an empty list for a run older than GitHub’s 90-day artifact retention return 410 ARTIFACTS_EXPIRED; a completed run without results returns 404 NO_RESULTS and an unfinished one 404 RUN_IN_PROGRESS. An artifact list GitHub fails to return is an uncached, retryable 503 GITHUB_UNAVAILABLE, never an expiry. These bodies carry error, code and runId.',
      zh: '仅供界面叠加非官方工作流产物。append-only 运行还会包含其所扩展的已发布曲线数据点，前提是两者共有的每种拓扑都使用同一镜像。模型或硬件尚未注册的行也会保留，分别以原始模型前缀和原始 runner 名称作为模型和硬件标识；正式入库仍会跳过这些行。带 `require_power` 标记但没有有效功耗数据的数据行会被省略，与入库规则一致。开发环境通过本机地址访问时，可用 INFERENCEX_LOCAL_ARTIFACT_DIR 显式启用本地文件；生产环境仅从公开 GitHub 来源读取。产物的可用性和结构并不稳定。CDN 对已完成的运行缓存 1 小时，对排队中或进行中的运行缓存 30 秒，对不存在的运行缓存 5 分钟；触发 GitHub 速率限制时返回不缓存的 503，并附带 Retry-After。GitHub 上不存在的运行返回 404 RUN_NOT_FOUND。成功读取产物列表后，若结果产物标记为已过期、下载返回 410，或运行早于 GitHub 的 90 天产物保留期且列表为空，则返回 410 ARTIFACTS_EXPIRED；已完成但没有结果的运行返回 404 NO_RESULTS，尚未结束的运行返回 404 RUN_IN_PROGRESS。GitHub 未能返回产物列表时，返回不缓存、可重试的 503 GITHUB_UNAVAILABLE，不会报为已过期。这些响应体包含 error、code 和 runId。',
    },
    sourceSha256: 'cedea33cbe1be55d1b239ce355b6429f6bfa58ade4a426f14b9d7321714af049',
  },
  {
    source: 'src/app/api/v1/agentic-aggregates/route.ts',
    path: '/api/v1/agentic-aggregates',
    method: 'GET',
    classification: 'published-read',
    operationId: 'get-agentic-aggregates',
    sourceSha256: '6653ade4e00ef06dc1303a5b2ae9f022fcbd6d049ec2db60f885a404cd7c7b74',
  },
  {
    source: 'src/app/api/v1/availability/route.ts',
    path: '/api/v1/availability',
    method: 'GET',
    classification: 'published-read',
    operationId: 'get-availability',
    sourceSha256: '15872b372afe984136f515895cf610c7400489bbeb5cd6839278b31e39947e25',
  },
  {
    source: 'src/app/api/v1/availability/compact/route.ts',
    path: '/api/v1/availability/compact',
    method: 'GET',
    classification: 'page-bff',
    exclusionReason: {
      en: 'Dashboard filter BFF: the published availability rows, sent once per distinct line with its dates as runs over a date dictionary.',
      zh: '看板筛选专用 BFF：已发布的可用性行，每条不同的配置线只发送一次，其日期以日期字典上的区间表示。',
    },
    sourceSha256: '42e6a552cd60b31f466482638f12c5c326f208468b679f5052af6a26f1a4b73c',
  },
  {
    source: 'src/app/api/v1/benchmark-presence/route.ts',
    path: '/api/v1/benchmark-presence',
    method: 'GET',
    classification: 'page-bff',
    exclusionReason: {
      en: 'Inference chart BFF: trace and server-log presence for every benchmark point as id runs in one parameterless response, which the chart decodes into bitsets.',
      zh: '推理图表专用 BFF：以 ID 区间形式在一个无参数响应中返回所有基准点的跟踪与服务器日志可用性，图表将其解码为位集。',
    },
    sourceSha256: '0d0463bf37bd2d23e5759fd192f8ac484e816fba2d4e2de184f5c54774509fc6',
  },
  {
    source: 'src/app/api/v1/benchmark-siblings/route.ts',
    path: '/api/v1/benchmark-siblings',
    method: 'GET',
    classification: 'published-read',
    operationId: 'get-benchmark-siblings',
    sourceSha256: '845ecfe33640f17e2c4588da18035ba1f4b1517d19d08b7650e4bd968092c3c0',
  },
  {
    source: 'src/app/api/v1/benchmarks/route.ts',
    path: '/api/v1/benchmarks',
    method: 'GET',
    classification: 'published-read',
    operationId: 'list-benchmarks',
    sourceSha256: '55b411c6af9b37be4fe8d09103b401e3858a3c706577880dac857fea7daac052',
  },
  {
    source: 'src/app/api/v1/benchmarks/history/route.ts',
    path: '/api/v1/benchmarks/history',
    method: 'GET',
    classification: 'published-read',
    operationId: 'list-benchmark-history',
    sourceSha256: 'dbece0bc43e2283000f7ee6b2a2a077c3d46770015e7af855a0048f25a05475a',
  },
  {
    source: 'src/app/api/v1/benchmarks/history/trends/route.ts',
    path: '/api/v1/benchmarks/history/trends',
    method: 'GET',
    classification: 'page-bff',
    exclusionReason: {
      en: 'Historical Trends BFF: the published benchmark history rows dictionary-encoded by config and run, with only the metric keys and power fields a trend reads.',
      zh: '历史趋势页面专用 BFF：按配置和运行字典编码的已发布基准历史行，只保留趋势读取的指标键和功耗字段。',
    },
    sourceSha256: '7b7dac6ee403971f1373d473c32d55064ae10f9ef3c3bf2b73fb0cae4e0384ea',
  },
  {
    source: 'src/app/api/v1/collectivex/changelog/route.ts',
    path: '/api/v1/collectivex/changelog',
    method: 'GET',
    classification: 'published-read',
    operationId: 'list-collectivex-changelog',
    sourceSha256: 'd41f8aaeb1d99a29d88f6fc25884bd2e4accf5decc68e640dfbbd7d0fbe5ce12',
  },
  {
    source: 'src/app/api/v1/collectivex/latest/route.ts',
    path: '/api/v1/collectivex/latest',
    method: 'GET',
    classification: 'published-read',
    operationId: 'get-collectivex-latest',
    sourceSha256: '3e8d8cf71ee753f631787a9aa9ee028937e1de64dd2076cbafdefe365dbbb53d',
  },
  {
    source: 'src/app/api/v1/collectivex/runs/route.ts',
    path: '/api/v1/collectivex/runs',
    method: 'GET',
    classification: 'published-read',
    operationId: 'list-collectivex-runs',
    sourceSha256: '804ff15bad90eebd5cb7ec9b091a526bdedbf20f240e05ce295771a634eb18d3',
  },
  {
    source: 'src/app/api/v1/collectivex/runs/[runId]/route.ts',
    path: '/api/v1/collectivex/runs/{runId}',
    method: 'GET',
    classification: 'published-read',
    operationId: 'get-collectivex-run',
    sourceSha256: '6534cd114c9a41cc8c56383c70f318b159445ceef2d09c2624ba6ef7d40907c3',
  },
  {
    source: 'src/app/api/v1/datasets/route.ts',
    path: '/api/v1/datasets',
    method: 'GET',
    classification: 'published-read',
    operationId: 'list-datasets',
    sourceSha256: '64d2c2429ee908f361e6aea53d1e38be81e958e65fcde71418b8cbfadf867622',
  },
  {
    source: 'src/app/api/v1/datasets/[slug]/route.ts',
    path: '/api/v1/datasets/{slug}',
    method: 'GET',
    classification: 'published-read',
    operationId: 'get-dataset',
    sourceSha256: '513cd6ffbf459e98692e40abb5b4859b3dfccd312d22301b408e3ae469d40a6f',
  },
  {
    source: 'src/app/api/v1/datasets/[slug]/conversations/route.ts',
    path: '/api/v1/datasets/{slug}/conversations',
    method: 'GET',
    classification: 'published-read',
    operationId: 'list-dataset-conversations',
    sourceSha256: 'bfb3551eaee4df15c50c100842ef0b9a9563022587bdd8af89665a77aff5737b',
  },
  {
    source: 'src/app/api/v1/datasets/[slug]/conversations/[convId]/route.ts',
    path: '/api/v1/datasets/{slug}/conversations/{convId}',
    method: 'GET',
    classification: 'published-read',
    operationId: 'get-dataset-conversation',
    sourceSha256: 'eb2eb736572e4b61843d24411c6f5adcd120f9cfaff5c0b6bb7fc3b208dcc198',
  },
  {
    source: 'src/app/api/v1/derived-agentic-metrics/route.ts',
    path: '/api/v1/derived-agentic-metrics',
    method: 'GET',
    classification: 'published-read',
    operationId: 'get-derived-agentic-metrics',
    sourceSha256: 'c240a3b1aac4963ec6dfbc8e92ca6df5c702970a46e9cfac41bb8265725d95a1',
  },
  {
    source: 'src/app/api/v1/eval-samples-live/route.ts',
    path: '/api/v1/eval-samples-live',
    method: 'GET',
    classification: 'ui-artifact-read',
    exclusionReason: {
      en: 'UI-only evaluation sample reader backed by live workflow artifacts with an unstable artifact contract.',
      zh: '仅供界面读取由实时工作流产物支持的评测样本；该产物契约不稳定。',
    },
    sourceSha256: '1cd0b94aa255feeef9ce8d80f40da127eece26e3bd6d16de6d6eac70f779fe85',
  },
  {
    source: 'src/app/api/v1/eval-samples/route.ts',
    path: '/api/v1/eval-samples',
    method: 'GET',
    classification: 'ui-artifact-read',
    exclusionReason: {
      en: 'UI drill-down for evaluation samples; its pagination and sample payload remain page-owned.',
      zh: '用于界面下钻评测样本；其分页和样本载荷仍由页面内部使用。',
    },
    sourceSha256: '0335db97c0732373898c46050e04fc60ff2b5d5b5a3ca864eeb2c64989ba25c7',
  },
  {
    source: 'src/app/api/v1/evaluations/route.ts',
    path: '/api/v1/evaluations',
    method: 'GET',
    classification: 'published-read',
    operationId: 'list-evaluations',
    sourceSha256: 'c32ce9994910ad42b41babc60660ace8002d65ca24cc32f5bd399a37de889605',
  },
  {
    source: 'src/app/api/v1/evaluations/[evalResultId]/samples/route.ts',
    path: '/api/v1/evaluations/{evalResultId}/samples',
    method: 'GET',
    classification: 'published-read',
    operationId: 'list-evaluation-samples',
    sourceSha256: '818f5c8e09255effffad7efb04f8567706acc597f32c40cb7668bfccad1a2239',
  },
  {
    source: 'src/app/api/v1/evaluations/compact/route.ts',
    path: '/api/v1/evaluations/compact',
    method: 'GET',
    classification: 'page-bff',
    exclusionReason: {
      en: 'Evaluation dashboard BFF: the published evaluation rows dictionary-encoded by config and run, with only the metric keys the chart reads.',
      zh: '评估看板专用 BFF：按配置和运行字典编码的已发布评估行，只保留图表读取的指标键。',
    },
    sourceSha256: '1ed73ee39cfc1dc3fdec76caa0f7875098757cd31619e9883df39b98a8df8723',
  },
  {
    source: 'src/app/api/v1/feedback/route.ts',
    path: '/api/v1/feedback',
    method: 'POST',
    classification: 'public-mutation',
    exclusionReason: {
      en: 'Unauthenticated feedback submission changes stored state and is intentionally outside the published read API.',
      zh: '无需身份验证的反馈提交会更改存储状态，因此有意不纳入公开只读 API。',
    },
    sourceSha256: '4bb4351da6a074b034baaaf42d7d4c5f9ba1a648ca0622468ce3ddbb575b129d',
  },
  {
    source: 'src/app/api/v1/feedback/list/route.ts',
    path: '/api/v1/feedback/list',
    method: 'GET',
    classification: 'sensitive',
    exclusionReason: {
      en: 'Returns encrypted user feedback and request metadata for the feedback UI; ciphertext access remains sensitive.',
      zh: '为反馈界面返回加密的用户反馈和请求元数据；密文访问仍属敏感操作。',
    },
    sourceSha256: '8f5fb4a6be071000be4db58ecd89163da094e4999588ee5ecd29a9d220873211',
  },
  {
    source: 'src/app/api/v1/framework-releases/route.ts',
    path: '/api/v1/framework-releases',
    method: 'GET',
    classification: 'published-read',
    operationId: 'get-framework-releases',
    sourceSha256: '5b585e7dabfa6000f5613bcdbdd55b62f164eddeefd4744f898b54d448f168cb',
  },
  {
    source: 'src/app/api/v1/github-stars/route.ts',
    path: '/api/v1/github-stars',
    method: 'GET',
    classification: 'page-bff',
    exclusionReason: {
      en: 'Backend for the header and footer star buttons: a CDN-cached copy of the InferenceX repository star count, read with the server token so browsers do not hit the unauthenticated GitHub API rate limit. Not benchmark data.',
      zh: '页头和页脚 Star 按钮的后端：通过 CDN 缓存 InferenceX 仓库的 star 数，使用服务端 token 读取，避免浏览器触发 GitHub API 未认证请求的速率限制。不属于基准测试数据。',
    },
    sourceSha256: '39fd1fdf574d4bcf2c59f6a21663d0dcd5625bbc022ae8ac3134509b21d23ca6',
  },
  {
    source: 'src/app/api/v1/invalidate/route.ts',
    path: '/api/v1/invalidate',
    method: 'POST',
    classification: 'admin',
    exclusionReason: {
      en: 'Secret-protected cache invalidation mutation for operators; it is not a public application contract.',
      zh: '供运维人员使用的密钥保护缓存失效写操作；它不是公开应用契约。',
    },
    sourceSha256: 'bbbe348234771a709ff417dbe1545a70038d7167eb7039bdc6c69670f302e7cb',
  },
  {
    source: 'src/app/api/v1/latest-images/route.ts',
    path: '/api/v1/latest-images',
    method: 'GET',
    classification: 'published-read',
    operationId: 'get-latest-images',
    sourceSha256: '452941cec1882708509bde168c9d5a6260db2b6b83a2541bfd799ca046c01ecd',
  },
  {
    source: 'src/app/api/v1/log-availability/route.ts',
    path: '/api/v1/log-availability',
    method: 'GET',
    classification: 'published-read',
    operationId: 'get-log-availability',
    sourceSha256: '6aed139b34cef1ff8390de220c9bd12f6fcee2263c8e337946491cb7a4842570',
  },
  {
    source: 'src/app/api/v1/news/notify/route.ts',
    path: '/api/v1/news/notify',
    method: 'POST',
    classification: 'admin',
    exclusionReason: {
      en: 'Secret-protected operator action that posts new news entries to the Slack webhooks configured on the deployment; it is not a public application contract.',
      zh: '供运维人员使用的密钥保护操作，将新的动态条目推送到部署中配置的 Slack webhook；它不是公开应用契约。',
    },
    sourceSha256: '0067277ad1775f672980cdeef76ae1981d26eb94bf5761830bc9e0b0d6e035e7',
  },
  {
    source: 'src/app/api/v1/openrouter-pricing/route.ts',
    path: '/api/v1/openrouter-pricing',
    method: 'GET',
    classification: 'page-bff',
    exclusionReason: {
      en: 'Dashboard backend for the OpenRouter price source: a cached copy of third-party list prices for catalog models. The read-only views API already returns the prices it applies (priceSource=openrouter, in pricing).',
      zh: 'OpenRouter 价格来源的仪表板后端：为目录中的模型缓存第三方公开价格。只读视图 API 已在 pricing 中返回其实际使用的价格（priceSource=openrouter）。',
    },
    sourceSha256: '3d6745d60110f72dc62ed3c2e50399fb05973a6840eed325b50eb903543c783a',
  },
  {
    source: 'src/app/api/v1/overview/route.ts',
    path: '/api/v1/overview',
    method: 'GET',
    classification: 'page-bff',
    exclusionReason: {
      en: 'Page-owned BFF aggregation whose tier, comparison, row-scope, and calculator projections are coupled to the overview UI.',
      zh: '由页面拥有的 BFF 聚合；其档位、比较、行范围和计算器投影与概览界面紧密耦合。',
    },
    sourceSha256: '26b300395f5f1c64c74f92f5f3058cb3d3550927a93d2bc769a729e7922f0404',
  },
  {
    source: 'src/app/api/v1/reliability/route.ts',
    path: '/api/v1/reliability',
    method: 'GET',
    classification: 'published-read',
    operationId: 'list-reliability',
    sourceSha256: 'c22e1a91484f8cdb3c8575ee0c2f0a3a61343ea32ccfe256a53add9447f1dfec',
  },
  {
    source: 'src/app/api/v1/reliability/daily/route.ts',
    path: '/api/v1/reliability/daily',
    method: 'GET',
    classification: 'page-bff',
    exclusionReason: {
      en: 'Legacy reliability BFF retained for existing clients after the dashboard page was retired. Sums published rows per date and GPU.',
      zh: '旧版可靠性 BFF：可靠性页面下线后仍为现有客户端保留，按日期和 GPU 汇总已发布的数据行。',
    },
    sourceSha256: 'c41d0c3079d4a21c00418998c109d9ede9cd92ada886712b089f4dc0a49ea0b7',
  },
  {
    source: 'src/app/api/v1/gpu-metrics-point/route.ts',
    path: '/api/v1/gpu-metrics-point',
    method: 'GET',
    classification: 'page-bff',
    exclusionReason: {
      en: 'Point-detail BFF accepting a positive safe-integer id and returning linked PowerX telemetry series, per-GPU statistics computed from their stored samples and retained validation/audit metadata. Every read checks a live DB revision before using the Blob payload cache. Payloads are private, no-cache with an ETag derived from that revision, so a matching If-None-Match gets a 304 without loading the payload. Missing data returns a no-store 404, and database failures remain no-store errors. Re-ingest, shared-link and statistics algorithm version changes do not require manual cache purges. The CI publication verifier reads it after each telemetry ingest. Coupled to the PowerX tab implementation.',
      zh: '数据点详情 BFF；id 必须为正安全整数，返回关联的 PowerX 遥测序列、由已存样本计算的每 GPU 统计，以及保留的验证与审计元数据。每次读取先核对数据库版本再使用 Blob 缓存。数据响应为 private, no-cache，ETag 由该版本派生，匹配的 If-None-Match 不加载数据直接返回 304。数据缺失返回 no-store 的 404，数据库故障仍作为 no-store 错误返回。重新入库、共享链接及统计算法版本变化无需手动清理缓存。CI 发布校验会在每次遥测入库后读取此接口。与 PowerX 标签页实现紧密耦合。',
    },
    sourceSha256: '79441909aeb05ac68e846d11e04390985dbd37a3342f16dd8850c38ed46712da',
  },
  {
    source: 'src/app/api/v1/gpu-metrics-point/stats/route.ts',
    path: '/api/v1/gpu-metrics-point/stats',
    method: 'GET',
    classification: 'published-read',
    operationId: 'get-gpu-metrics-point-stats',
    sourceSha256: '3450cb85497d328d08ab05265a1da507967ed2d8bb7d708c34f7c91f1d2ec147',
  },
  {
    source: 'src/app/api/v1/reproduce/route.ts',
    path: '/api/v1/reproduce',
    method: 'GET',
    classification: 'published-read',
    operationId: 'get-reproduce',
    sourceSha256: '6d1ac7d09538f9998086503e454ab2f2963964365d2d0f72516bd53f95049b89',
  },
  {
    source: 'src/app/api/v1/request-chart-data/route.ts',
    path: '/api/v1/request-chart-data',
    method: 'GET',
    classification: 'page-bff',
    exclusionReason: {
      en: 'Agentic point-detail BFF with a compact dictionary-encoded request projection coupled to the chart implementation.',
      zh: '智能体数据点详情页专用 BFF；其字典编码的精简请求投影与图表实现紧密耦合。',
    },
    sourceSha256: '50b33324cbc01f721391a47b7d7c9478c01fbc54f1277060bec46f96f74112ff',
  },
  {
    source: 'src/app/api/v1/request-timeline/route.ts',
    path: '/api/v1/request-timeline',
    method: 'GET',
    classification: 'published-read',
    operationId: 'get-request-timeline',
    sourceSha256: '34c70a35e3165b12bac3b175e89601e8e68cc40a057c5c949af9cdab34c23ff3',
  },
  {
    source: 'src/app/api/v1/request-timeline-lanes/route.ts',
    path: '/api/v1/request-timeline-lanes',
    method: 'GET',
    classification: 'page-bff',
    exclusionReason: {
      en: 'Agentic point-detail BFF with the request timeline as delta-encoded columns coupled to the timeline view. The published form is /api/v1/request-timeline.',
      zh: '智能体数据点详情页专用 BFF；以差分编码的列返回请求时间线，与时间线视图紧密耦合。公开接口为 /api/v1/request-timeline。',
    },
    sourceSha256: '0ab190a4cbd58f689b7e892619e958d6b24217fc6daa929dd3c607920c0e5469',
  },
  {
    source: 'src/app/api/v1/resident-sequence-lengths/route.ts',
    path: '/api/v1/resident-sequence-lengths',
    method: 'GET',
    classification: 'ui-artifact-read',
    exclusionReason: {
      en: 'UI-only mergeable sequence-length sketches for the resident inference-chart point set.',
      zh: '仅供界面合并当前推理图表数据点的序列长度 sketch。',
    },
    sourceSha256: 'bd27eafd045fc5fca7946f62257271d18578407db963568aef7fe29a01cf384f',
  },
  {
    source: 'src/app/api/v1/sequence-lengths/route.ts',
    path: '/api/v1/sequence-lengths',
    method: 'GET',
    classification: 'published-read',
    operationId: 'get-sequence-lengths',
    sourceSha256: '8f7f377457c1b9db52de89046a99624dbb07382e1ca955473a1939e2454560eb',
  },
  {
    source: 'src/app/api/v1/server-log-files/route.ts',
    path: '/api/v1/server-log-files',
    method: 'GET',
    classification: 'published-read',
    operationId: 'get-server-log-files',
    sourceSha256: 'e2ca5903b9e90ebb5217a54d9f0a57f2f9993bd554caeb2744ea1422829bff3e',
  },
  {
    source: 'src/app/api/v1/server-log-search/route.ts',
    path: '/api/v1/server-log-search',
    method: 'GET',
    classification: 'published-read',
    operationId: 'search-server-logs',
    sourceSha256: 'a1089f6f72f4501b4e18410c36fb8bb40aa862c2ff26bc57445a14af04bd3d24',
  },
  {
    source: 'src/app/api/v1/server-log/route.ts',
    path: '/api/v1/server-log',
    method: 'GET',
    classification: 'published-read',
    operationId: 'get-server-log',
    sourceSha256: 'a734afc250d10f3766a36e38c241fc43f1eea784487f56f63e1ddd2ae255ba6f',
  },
  {
    source: 'src/app/api/v1/submissions/route.ts',
    path: '/api/v1/submissions',
    method: 'GET',
    classification: 'published-read',
    operationId: 'get-submissions',
    sourceSha256: '36a41f83f9d073d39f95a23d406d518f991b23138edbae5af589c13c9c4b2257',
  },
  {
    source: 'src/app/api/v1/tco-feed/route.ts',
    path: '/api/v1/tco-feed',
    method: 'GET',
    classification: 'published-read',
    operationId: 'get-tco-feed',
    sourceSha256: 'a59503551a35867b63e7749a5be141341251c27f6e95791dc360eadb2e2169f2',
  },
  {
    source: 'src/app/api/v1/trace-availability/route.ts',
    path: '/api/v1/trace-availability',
    method: 'GET',
    classification: 'published-read',
    operationId: 'get-trace-availability',
    sourceSha256: 'de7b17f2fe8358da90d9d3153b9292650e0254678b0b47d36afb9b53ad095778',
  },
  {
    source: 'src/app/api/v1/trace-histograms/route.ts',
    path: '/api/v1/trace-histograms',
    method: 'GET',
    classification: 'published-read',
    operationId: 'get-trace-histograms',
    sourceSha256: '5a9dae5daa27a337c011d5c6dcfd01c83bc833170a7c51d3458dfb27fcca1cbd',
  },
  {
    source: 'src/app/api/v1/trace-server-metric-source/route.ts',
    path: '/api/v1/trace-server-metric-source',
    method: 'GET',
    classification: 'page-bff',
    exclusionReason: {
      en: 'Agentic point-detail BFF that lazily returns the full time-series arrays for one UI-selected metric source.',
      zh: '智能体数据点详情页专用 BFF；按界面选择按需返回单个指标来源的完整时间序列。',
    },
    sourceSha256: 'e85f9d37b8ea06244693ce79c21ce38c9097657cd09191873de16069e2c69b80',
  },
  {
    source: 'src/app/api/v1/trace-server-metrics/route.ts',
    path: '/api/v1/trace-server-metrics',
    method: 'GET',
    classification: 'published-read',
    operationId: 'get-trace-server-metrics',
    sourceSha256: '01f9c8d51da32560c85e8458a2d28d84fd39257ac0f85eabdb581875751e98fb',
  },
  {
    source: 'src/app/api/v1/workflow-changelogs/route.ts',
    path: '/api/v1/workflow-changelogs',
    method: 'GET',
    classification: 'page-bff',
    exclusionReason: {
      en: 'Page-owned BFF that batches the comparison changelog dates for a date range into one response shaped for the GPU comparison UI.',
      zh: '由页面拥有的 BFF；将日期范围内的比较变更日志合并为一个响应，其结构与 GPU 比较界面耦合。',
    },
    sourceSha256: 'c6285e73096c3dd0eb50d5bfd1015e028e7867c0dc24cc2cd8833cc64a8a5cda',
  },
  {
    source: 'src/app/api/v1/workflow-info/route.ts',
    path: '/api/v1/workflow-info',
    method: 'GET',
    classification: 'published-read',
    operationId: 'get-workflow-info',
    sourceSha256: 'fd4ae840b4f9abdea38980aa46ec78ac54d310785c2c5316f792d6f570f52229',
  },
  {
    source: 'src/app/api/v1/workflow-info/changelogs/route.ts',
    path: '/api/v1/workflow-info/changelogs',
    method: 'GET',
    classification: 'published-read',
    operationId: 'list-workflow-changelogs',
    sourceSha256: '478b813b3fc536a6538be261ade6d3bdf30b5510fd7c034c137dc87a992c7e59',
  },
] as const satisfies readonly ApiRouteCatalogEntry[];

export type PublicApiCachePolicy = 'public-db-day' | 'framework-release-hour';

export interface StablePublicApiContract {
  readonly operationId: string;
  readonly parameters: readonly string[];
  readonly statuses: readonly `${number}`[];
  readonly auth: 'none';
  readonly cachePolicy: PublicApiCachePolicy;
  readonly errorExamples: readonly string[];
  readonly responseShapeName: string;
}

/**
 * Reviewable behavioral contract for stable public reads. This intentionally
 * records behavior rather than defining DTOs: raw query-row types remain
 * canonical in the database package.
 */
export const stablePublicApiContracts = [
  {
    operationId: 'get-availability',
    parameters: [],
    statuses: ['200', '500'],
    auth: 'none',
    cachePolicy: 'public-db-day',
    errorExamples: ['Internal server error'],
    responseShapeName: 'AvailabilityRows',
  },
  {
    operationId: 'list-benchmarks',
    parameters: [
      'model',
      'date',
      'exact',
      'runId',
      'exactRun',
      'view',
      'scenario',
      'sequence',
      'powerValid',
      'engine',
    ],
    statuses: ['200', '400', '500'],
    auth: 'none',
    cachePolicy: 'public-db-day',
    errorExamples: ['Unknown model', 'Internal server error'],
    responseShapeName: 'BenchmarkRows',
  },
  {
    operationId: 'list-benchmark-history',
    parameters: ['model', 'isl', 'osl', 'benchmarkType', 'view'],
    statuses: ['200', '400', '500'],
    auth: 'none',
    cachePolicy: 'public-db-day',
    errorExamples: ['model, isl, and osl are required', 'Internal server error'],
    responseShapeName: 'BenchmarkHistoryRows',
  },
  {
    operationId: 'get-workflow-info',
    parameters: ['date', 'benchmarkType'],
    statuses: ['200', '400', '500'],
    auth: 'none',
    cachePolicy: 'public-db-day',
    errorExamples: ['Invalid date format (YYYY-MM-DD required)', 'Internal server error'],
    responseShapeName: 'WorkflowInfo',
  },
  {
    operationId: 'list-workflow-changelogs',
    parameters: ['from', 'to', 'benchmarkType'],
    statuses: ['200', '400', '500'],
    auth: 'none',
    cachePolicy: 'public-db-day',
    errorExamples: ['Invalid date format (YYYY-MM-DD required)', 'Internal server error'],
    responseShapeName: 'WorkflowChangelogRange',
  },
  {
    operationId: 'list-evaluations',
    parameters: [],
    statuses: ['200', '500'],
    auth: 'none',
    cachePolicy: 'public-db-day',
    errorExamples: ['Internal server error'],
    responseShapeName: 'EvaluationRows',
  },
  {
    operationId: 'list-reliability',
    parameters: [],
    statuses: ['200', '500'],
    auth: 'none',
    cachePolicy: 'public-db-day',
    errorExamples: ['Internal server error'],
    responseShapeName: 'ReliabilityRows',
  },
  {
    operationId: 'get-tco-feed',
    parameters: [
      'model',
      'workloads',
      'tiers',
      'date',
      'format',
      'view',
      'weights',
      'workload_weights',
      'alpha',
    ],
    statuses: ['200', '400', '500'],
    auth: 'none',
    cachePolicy: 'public-db-day',
    errorExamples: [
      'Invalid tiers: expected comma-separated positive numbers',
      'Internal server error',
    ],
    responseShapeName: 'TcoFeed',
  },
  {
    operationId: 'get-submissions',
    parameters: [],
    statuses: ['200', '500'],
    auth: 'none',
    cachePolicy: 'public-db-day',
    errorExamples: ['Internal server error'],
    responseShapeName: 'Submissions',
  },
  {
    operationId: 'get-framework-releases',
    parameters: [],
    statuses: ['200', '500'],
    auth: 'none',
    cachePolicy: 'framework-release-hour',
    errorExamples: ['Internal server error'],
    responseShapeName: 'FrameworkReleases',
  },
  {
    operationId: 'get-latest-images',
    parameters: [],
    statuses: ['200', '500'],
    auth: 'none',
    cachePolicy: 'public-db-day',
    errorExamples: ['Internal server error'],
    responseShapeName: 'LatestImageRows',
  },
  {
    operationId: 'list-datasets',
    parameters: [],
    statuses: ['200', '500'],
    auth: 'none',
    cachePolicy: 'public-db-day',
    errorExamples: ['Internal server error'],
    responseShapeName: 'DatasetRecords',
  },
  {
    operationId: 'get-dataset',
    parameters: ['slug'],
    statuses: ['200', '404', '500'],
    auth: 'none',
    cachePolicy: 'public-db-day',
    errorExamples: ['Not found', 'Internal server error'],
    responseShapeName: 'DatasetDetail',
  },
  {
    operationId: 'list-dataset-conversations',
    parameters: ['slug', 'search', 'limit', 'offset', 'sort'],
    statuses: ['200', '400', '404', '500'],
    auth: 'none',
    cachePolicy: 'public-db-day',
    errorExamples: ['search too long', 'Not found', 'Internal server error'],
    responseShapeName: 'ConversationList',
  },
  {
    operationId: 'get-dataset-conversation',
    parameters: ['slug', 'convId'],
    statuses: ['200', '404', '500'],
    auth: 'none',
    cachePolicy: 'public-db-day',
    errorExamples: ['Not found', 'Internal server error'],
    responseShapeName: 'ConversationDetail',
  },
] as const satisfies readonly StablePublicApiContract[];

export interface ApiContractSourceDigest {
  /** Path relative to packages/app. */
  readonly source: string;
  readonly sourceSha256: string;
  /** The API documentation area that must be reviewed when this source changes. */
  readonly reviewArea: BilingualReviewText;
}

/**
 * Shared sources that can change published parameters or response shapes without
 * touching a route module. Digest changes require an explicit documentation review.
 */
export const apiContractSourceDigests = [
  {
    source: 'src/lib/api/public-pages.ts',
    sourceSha256: '8b24faa61c304488a8bacb8ecaa9f476121eb7e54672c92c11e2a689c160e416',
    reviewArea: {
      en: 'Page patterns and their published GET paths.',
      zh: '页面路径模板及其对应的公开 GET 接口。',
    },
  },
  {
    source: 'src/lib/api/site-params.ts',
    sourceSha256: '9b9b72ce71a83b482828a8bd5ac625f058af6d738233ae801a227ad83fd8ce58',
    reviewArea: {
      en: 'Site query validation and cache lifetime.',
      zh: '站点查询参数校验和缓存有效期。',
    },
  },
  {
    source: 'src/lib/api/public-content.ts',
    sourceSha256: '88214c7eeef71089813ae7a79e5a255f64b87fb3dfaf3490e58d4728e26dcd3c',
    reviewArea: {
      en: 'Public content fields, selectors and visibility.',
      zh: '公开内容的字段、筛选参数和可见范围。',
    },
  },
  {
    source: 'src/lib/api/public-guides.ts',
    sourceSha256: 'f5d9c39df993d2fec4712dd0fbe3695c7696fb6de04ae18c787e31c69c74c670',
    reviewArea: {
      en: 'Public guide text, figures and measured versus illustrative results.',
      zh: '公开指南的正文、图表，以及实测结果与示例数据的区分。',
    },
  },
  {
    source: 'src/lib/blog/blog.ts',
    sourceSha256: '2d0b727c89263d2daa1f764d98fa69771543aff3ac9ee19aa25b3217ad5aec6f',
    reviewArea: {
      en: 'Publication gate and locale pairing for blog articles.',
      zh: '博客文章的发布条件与中英文版本对应关系。',
    },
  },
  {
    source: 'src/lib/hardware/hardware.ts',
    sourceSha256: 'd838004ec211b55d2a46f187af24a3e40024d4f43174a273fcb01ee9d23d94e5',
    reviewArea: {
      en: 'Hardware results metadata and publication gate.',
      zh: '硬件测试结果的元数据及发布条件。',
    },
  },
  {
    source: 'src/lib/content/glossary-search.ts',
    sourceSha256: '324502cebb8a20d77c9e39523a32d645bc3767049e6f61d83efcfa38b2f8e454',
    reviewArea: {
      en: 'Glossary query, category and initial matching.',
      zh: '术语表搜索及类别、首字母筛选。',
    },
  },
  {
    source: 'src/lib/news/news-facets.ts',
    sourceSha256: 'a5dbdf6df32cb7ef155f0d4850b4c214868e1fdb5acfb6e827c74dc5570f2825',
    reviewArea: {
      en: 'News engine and vendor filters, displayed logos and badges.',
      zh: '动态页的推理引擎与厂商筛选项，以及主图标和角标。',
    },
  },
  {
    source: 'src/lib/news/news-selection.ts',
    sourceSha256: '78798c59295213e3aade4f3e972d03bb9f58fc5f0cc9c595b9911027fa2a97c0',
    reviewArea: {
      en: 'Resolution of news selections from share URLs.',
      zh: '动态页分享链接中筛选参数的解析规则。',
    },
  },
  {
    source: 'src/lib/live-seo/run-pages.ts',
    sourceSha256: '523d4f1c3c14c3e26c092080f13c3c65299d2f8f98a7c5bd0356a248a791858d',
    reviewArea: {
      en: 'Model and chip pairing, canonical run page slugs.',
      zh: '模型与芯片的组合以及运行结果页的规范 slug。',
    },
  },
  {
    source: 'src/lib/live-seo/run-rankings-data.server.ts',
    sourceSha256: 'a1dd193e83b4c53435563382daa403bc6e4319a4278a8a6f70270bcc2986da5d',
    reviewArea: {
      en: 'Available model and GPU pairs, scenario selection and run measurements.',
      zh: '有实测结果的模型与 GPU 组合、场景选择及测试数据。',
    },
  },
  {
    source: 'src/lib/video/reference-psnr-summary.ts',
    sourceSha256: '3457d567d3bf9651aaebd4b1a1ef3abb319e8c908a18aa912e2855eae5b505c3',
    reviewArea: {
      en: 'Published quality guide PSNR summary calculations.',
      zh: '视频质量指南中实测 PSNR 的汇总方法。',
    },
  },
  {
    source: 'src/lib/video/quality-tradeoff.ts',
    sourceSha256: '0184244a2665377251390dbd3c705456c21bb251ab3dfc82a33a6865495faf36',
    reviewArea: {
      en: 'Illustrative video quality tradeoff metrics and defaults.',
      zh: '视频质量权衡示例的指标和默认选项。',
    },
  },
  {
    source: '../constants/src/framework-aliases.ts',
    sourceSha256: '329a0c7876655c8e7c2a6022dd83734ce49bf7eb6e5a98058dafe390d806ce86',
    reviewArea: {
      en: 'Shared engine labels, family classification and dashboard/read-only view filter parity.',
      zh: '共享引擎标签、系列分类，以及仪表板与只读视图的筛选一致性。',
    },
  },
  {
    source: 'src/lib/catalog/framework-family.ts',
    sourceSha256: '8720fbb931453e16882584f846148b29688d07fbf296c2c829c286d638abfec5',
    reviewArea: {
      en: 'Shared engine labels, family classification and dashboard/read-only view filter parity.',
      zh: '共享引擎标签、系列分类，以及仪表板与只读视图的筛选一致性。',
    },
  },
  {
    source: 'src/components/collectivex/selection.ts',
    sourceSha256: '55c3ae26d2f1e657969a89d64b38c1c6833fe47a329599bc34abcb863a767725',
    reviewArea: {
      en: 'CollectiveX EP model selection, filter defaults and available options.',
      zh: 'CollectiveX 的 EP 模型选择、筛选默认值及可用选项。',
    },
  },
  {
    source: 'src/components/collectivex/data.ts',
    sourceSha256: '9f8804ea22ccb38aadecf68b6eda8467c0b26a00ff4a3939ff3b4ff0c4e44530',
    reviewArea: {
      en: 'CollectiveX EP series, range bands, labels and fits.',
      zh: 'CollectiveX 的 EP 序列、范围带、标签及拟合结果。',
    },
  },
  {
    source: 'src/components/collectivex/known-support.ts',
    sourceSha256: '470e3b59b491f633963e28b8b3e76839999665601bd1cf1cdf5913bf98a134b8',
    reviewArea: {
      en: 'CollectiveX curated EP models and kernel support tables.',
      zh: 'CollectiveX 支持矩阵的可选 EP 模型及各项 Kernel 的支持情况。',
    },
  },
  {
    source: 'src/components/collectivex/swap-data.ts',
    sourceSha256: 'b22c0bf37f466d1b9fe5f0a76e8359209c11209902d01ede2c6affb7b9588a9d',
    reviewArea: {
      en: 'CollectiveX swap series labels, ranges and nominal rooflines.',
      zh: 'CollectiveX 块交换序列标签、范围和标称硬件带宽参考线。',
    },
  },
  {
    source: 'src/components/collectivex/types.ts',
    sourceSha256: '688f4a4225f8ff02f825a323c7ecab4373a83147cf01a7a4b696873b0d42be2d',
    reviewArea: {
      en: 'CollectiveX projected series identities and pool labels.',
      zh: 'CollectiveX 视图中的序列标识与 GPU 池标签。',
    },
  },
  {
    source: 'src/components/inference/utils/quickFilters.ts',
    sourceSha256: '61cbab21bf27159b16e1f2b29bc5077bd3a2b13d531b8622633cab069be1a37a',
    reviewArea: {
      en: 'Shared engine labels, family classification and dashboard/read-only view filter parity.',
      zh: '共享引擎标签、系列分类，以及仪表板与只读视图的筛选一致性。',
    },
  },
  {
    source: 'src/components/ubenchx/ubenchx-transform.ts',
    sourceSha256: '72da600ee0395aeedf06ed978292f1ddc6378b7feab6719ba3cfaa994622424e',
    reviewArea: {
      en: 'uBenchX Huawei and Trainium3 measurement units, protocol metadata and shared UI/API calculations.',
      zh: 'uBenchX Huawei 与 Trainium3 测量单位、协议元数据及界面与 API 共用的计算。',
    },
  },
  {
    source: 'src/components/ubenchx/ubenchx-data.ts',
    sourceSha256: 'a424797f6da5433461f4468dbd843a28bdf10f60b9f6a19a7f3f8c6b3aff1393',
    reviewArea: {
      en: 'uBenchX Huawei and Trainium3 measurement units, protocol metadata and shared UI/API calculations.',
      zh: 'uBenchX Huawei 与 Trainium3 测量单位、协议元数据及界面与 API 共用的计算。',
    },
  },

  {
    source: 'src/components/ubenchx/trainium3/results.ts',
    sourceSha256: 'c06a1a4ba92fbb484422cfcbbbd029e4c29b2b40b4348353083f1dfed5617602',
    reviewArea: {
      en: 'The Trainium3 microbenchmark results the uBenchX API serves for hardware=trainium3, one per test.',
      zh: 'uBenchX API 在 hardware=trainium3 时返回的 Trainium3 微基准测试结果，每个测试一项。',
    },
  },
  {
    source: 'src/components/ubenchx/blackwell/results.ts',
    sourceSha256: 'ce45bc42759ca307f266698476bb9046b3e8fb7946fcbb76a2283baafc19a630',
    reviewArea: {
      en: 'The Blackwell microbenchmark results the uBenchX API serves for hardware=blackwell, one per test.',
      zh: 'uBenchX API 在 hardware=blackwell 时返回的 Blackwell 微基准测试结果，每个测试一项。',
    },
  },
  {
    source: 'src/components/ubenchx/rubin/results.ts',
    sourceSha256: 'cdc8580eb54a3f0895a14c95b7d8d86b5ee81f360a26f5d974f079582c85ce14',
    reviewArea: {
      en: 'The Rubin microbenchmark results the uBenchX API serves for hardware=rubin, one per test.',
      zh: 'uBenchX API 在 hardware=rubin 时返回的 Rubin 微基准测试结果，每个测试一项。',
    },
  },
  {
    source: 'src/components/ubenchx/huawei/results.ts',
    sourceSha256: '44861cf3f945b3fd2c9bf556d79fac4d45635277205f105b7d83dd25660ad00c',
    reviewArea: {
      en: 'The Ascend 950PR microbenchmark results the uBenchX API serves for hardware=huawei, one per test.',
      zh: 'uBenchX API 在 hardware=huawei 时返回的 Ascend 950PR 微基准测试结果，每个测试一项。',
    },
  },
  {
    source: 'src/components/ubenchx/trainium3/dataset.ts',
    sourceSha256: 'f73771b7aa0ea3557e16eb1e6079a424234352eb5333f39ff00701362bb528b3',
    reviewArea: {
      en: 'Shape of a Trainium3 microbenchmark result (metadata, charts, tables, extras) shared by the pages and the API.',
      zh: 'Trainium3 微基准测试结果的结构（metadata、charts、tables、extras），页面与 API 共用。',
    },
  },
  {
    source: 'src/components/ubenchx/huawei-sku-configurations.ts',
    sourceSha256: 'b1ef962920ae1127aba42421eb47411df26935bc600de2723a09754d482f0c85',
    reviewArea: {
      en: 'Huawei SKU configuration transcription, source provenance and UI/API filtering.',
      zh: 'Huawei SKU 配置转录、来源信息及界面与 API 筛选。',
    },
  },

  {
    source: 'src/components/ubenchx/core-memory-profiles.ts',
    sourceSha256: '1122155f941b4889fd1fd3c7deb60733635251df364212fa9a58c338675fe8b6',
    reviewArea: {
      en: 'uBenchX Huawei measurement units, protocol metadata and shared UI/API calculations.',
      zh: 'uBenchX Huawei 测量单位、协议元数据及界面与 API 共用的计算。',
    },
  },
  {
    source: 'src/components/ubenchx/huawei/core-memory-profile/result.ts',
    sourceSha256: '5009857d3e15c58f85b2c3ea12961400ce3ae81cd2d8c267afbd926845124414',
    reviewArea: {
      en: 'uBenchX Huawei measurement units, protocol metadata and shared UI/API calculations.',
      zh: 'uBenchX Huawei 测量单位、协议元数据及界面与 API 共用的计算。',
    },
  },

  {
    source: 'src/lib/catalog/gpu-specs.ts',
    sourceSha256: '1c4b7681caff0b8ece737bf3520b068aaeabe74c38f5261acebacc13eb05cfe5',
    reviewArea: {
      en: 'GPU specifications shared by chip pages, GPU charts and the public GPU specs view; review NIC rates, unknown topology, ranking values and units.',
      zh: '芯片页、GPU 图表及公开 GPU 规格视图共用的数据；审核网卡速率、未指定的拓扑、排名数值及单位。',
    },
  },
  {
    source: 'src/lib/catalog/model-architectures.ts',
    sourceSha256: 'b70020f3ca528f3ef01f3e55421801fdf059fd08033c9cf79eac79831b8bfebb',
    reviewArea: {
      en: 'Model architecture facts shared by model pages, diagrams and the public architecture catalog; preserve exact dimensions, parameter accounting, source URLs and optional fields.',
      zh: '模型页、架构图和公开架构目录共用的规格；保留精确维度、参数量口径、来源链接及可选字段。',
    },
  },
  {
    source: '../db/src/operatorx/visualization.ts',
    sourceSha256: '219682fee3ecc82f24301310e4d32e05fb7e644ca757d0412ac018f64656f510',
    reviewArea: {
      en: 'OperatorX workload-resolved chart defaults and shared shape grouping used by UI and comparison API.',
      zh: 'OperatorX 按工作负载确定的图表默认值及形状分组，由 UI 与对比 API 共用。',
    },
  },
  {
    source: '../db/src/operatorx/compare.ts',
    sourceSha256: 'fbbca3b1de44e1fa045f0b34fe6c92396ad781aeeb2a4222cd8bc8eb34584c1e',
    reviewArea: {
      en: 'OperatorX page-owned comparison: workload filtering and optional hardware normalization references; excluded from published OpenAPI.',
      zh: 'OperatorX 页面专属对比：workload 筛选及可选的硬件归一化参考值；不纳入公开 OpenAPI。',
    },
  },
  {
    source: 'src/lib/operatorx/roofline-summary.ts',
    sourceSha256: '3de17956e01ad89e1890140b35a8e7bbfc069e9e60fc22d09b45f121f050aeee',
    reviewArea: {
      en: 'OperatorX per-hardware and shared compute-bound cohorts, median/best throughput, precision and normalized values shared by the roofline bars and API.',
      zh: 'OperatorX 的各硬件自身及共同计算受限用例、吞吐量中位数与最佳值、精度及归一化数值，由 roofline 柱状图与 API 共用。',
    },
  },
  {
    source: 'src/lib/operatorx/distribution-view.ts',
    sourceSha256: 'de9f2203e99753f955922170aead6906fd6df7c389e96baf249ab6b0d8dda8aa',
    reviewArea: {
      en: 'OperatorX distribution metric, normalization, matching, hardware filters, and quantiles shared by UI and page-owned API.',
      zh: 'OperatorX 分布图的指标、归一化、匹配用例、硬件筛选和分位数，由 UI 与页面专属 API 共用。',
    },
  },
  {
    source: 'src/lib/operatorx/model-breakdown.ts',
    sourceSha256: 'd6f6474ef801092d26ec83717735aea78e5fe357078c3c406450c3326dbc7b70',
    reviewArea: {
      en: 'OperatorX view=model assembly: split, precision and size defaults, per-GPU medians, size sweeps and fold keys, built from the functions the model page calls.',
      zh: 'OperatorX view=model 的组装逻辑：切分、精度与尺寸默认值，各 GPU 中位数、全尺寸扫描及折叠键，均调用模型页所用的函数。',
    },
  },
  {
    source: 'src/components/operatorx/model-view/resolve.ts',
    sourceSha256: '3f73ddb0af4f79925505a96fcf31ef0f6efa551e9342181bfb7da8ca7cfde4df',
    reviewArea: {
      en: 'OperatorX model page splits, precisions, size bins, slot cases and shape families shared by UI and view=model.',
      zh: 'OperatorX 模型页的切分、精度、尺寸分桶、算子用例及形状分组，由 UI 与 view=model 共用。',
    },
  },
  {
    source: 'src/components/operatorx/compare/advantage.ts',
    sourceSha256: '4c1ad02c0067289e192dc2d9b1e0cd96adf636360b7f47311cd75add08ab0ffe',
    reviewArea: {
      en: 'OperatorX geometric-mean advantage over a baseline and its precision or size groups, shared by the chart and view=compare.',
      zh: 'OperatorX 相对基线的几何平均优势及按精度或尺寸的分组，由图表与 view=compare 共用。',
    },
  },
  {
    source: 'src/components/operatorx/compare/roofline-bound.ts',
    sourceSha256: '552d9fd5864375c2abb8e7dac5d2a5a98f95374e73d345077fdd1acd9cfd09bf',
    reviewArea: {
      en: 'OperatorX roofline time by compute, memory and link, ridge share and effective FLOP/byte shared by the roofline chart and view rows.',
      zh: 'OperatorX 按算力、内存和互联拆分的 roofline 时间、拐点占比及有效 FLOP/byte，由 roofline 图与视图数据行共用。',
    },
  },
  {
    source: 'src/lib/operatorx/kernel-times.ts',
    sourceSha256: '40895a9a0e8daff83e9540a16c7dfe78777090fb9b83417b3621743c8dd768e1',
    reviewArea: {
      en: 'OperatorX per-kernel time and share, read from the replay for complete split traces, shared by the case detail and view=timeline.',
      zh: 'OperatorX 各内核的耗时与占比，完整的切分追踪取自回放，由用例详情与 view=timeline 共用。',
    },
  },
  {
    source: 'src/lib/operatorx/service.ts',
    sourceSha256: '27f1e3d9c51aa7ba90e61189abe0694b1ef966bb6a45640ccf63b03c3e959dd9',
    reviewArea: {
      en: 'OperatorX bulk compact reads, revision-keyed shared Blob comparisons and their single-workload or single-model scopes, raw fallback, partial/revision/unknown-name cache exclusion and bounded timeline reads.',
      zh: 'OperatorX 批量精简读取、按 revision 共享的 Blob 对比缓存及其单个工作负载或模型的数据、原始数据回退、部分失败、revision 变更或名称未知时不缓存，以及时间线限流并行读取规则。',
    },
  },
  {
    source: '../db/src/operatorx/comparison-cache.ts',
    sourceSha256: '830ad5b7466ea1def07e1b4ba32842eb079e485cd1e8c0372c5358d9fe29a96e',
    reviewArea: {
      en: 'Versioned ingest-time OperatorX projections and newest-first merge preserving statuses, source ordering and timeline provenance.',
      zh: 'OperatorX 写入时生成的版本化对比数据及最新优先合并规则，保留状态、来源顺序和时间线归属。',
    },
  },
  {
    source: '../db/src/queries/operatorx.ts',
    sourceSha256: '5b4d7391d005d9da3ff5bfbf629e909ac1df09b4de2cee88d3a5656777298aa0',
    reviewArea: {
      en: 'OperatorX raw and compact reads, atomic projection writes and revision-guarded backfill.',
      zh: 'OperatorX 原始及精简数据读取、事务内写入和按 revision 校验的 backfill。',
    },
  },
  {
    source: '../db/src/operatorx/hardware.ts',
    sourceSha256: 'b21086382cdb3b7b84715ab629a2f47699906c00f158bbcbdacdf60a9b25c504',
    reviewArea: {
      en: 'OperatorX Ascend reference values, provenance and assumed bandwidth shared with UI normalization.',
      zh: 'OperatorX Ascend 参考值、来源及假定带宽，与 UI 归一化共用。',
    },
  },

  {
    source: 'src/app/api/gpu-metrics/artifact-selection.ts',
    sourceSha256: 'e92ccb4d5f3706ae063b23652cb9898616820c16589745057eac43dceb96771c',
    reviewArea: {
      en: 'Live telemetry artifact prefix and requested-source selection; queries/gpu-metrics.ts hand-copies the rules in SQL for stored reads.',
      zh: '实时遥测的产物前缀及请求 source 选择规则；queries/gpu-metrics.ts 在 SQL 中为数据库读取手工复刻同一规则。',
    },
  },
  {
    source: '../db/src/queries/gpu-metrics-coverage.ts',
    sourceSha256: '7582534ab355487c6a88bd80e0dcb389595aa27f1bc58b73a566fc6a26ef5593',
    reviewArea: {
      en: 'Run-wide stored telemetry coverage: complete, partial or unknown inventory and entirely missing artifact names.',
      zh: '已存遥测在整个 run 的覆盖范围：清单完整、部分缺失或未知，以及整体缺失的产物名称。',
    },
  },
  {
    source: '../db/src/queries/gpu-metrics.ts',
    sourceSha256: 'edccaa7ce2419352fb19afebc8b563f82c51ab8cb24feda8e037dd7796a02915',
    reviewArea: {
      en: 'Stored PowerX telemetry reads: latest attempt, prefix and requested-source scoping, GPU metrics view artifact selection, point lookups, run inventory coverage, missing metric readings and per-GPU statistics computed from complete stored samples.',
      zh: '数据库 PowerX 遥测读取：最新 attempt、前缀与请求 source 范围、GPU 指标视图的产物选择、单点查询、run 清单覆盖范围、缺失指标读数，以及基于完整已存样本计算的每 GPU 统计。',
    },
  },
  {
    source: '../db/src/queries/gpu-power-series.ts',
    sourceSha256: '4274993bb21954da1d4c78d6f9176e194bb645565ad335c242d5174258817450',
    reviewArea: {
      en: 'Precomputed PowerX timeline series: per-artifact rows keyed by series identity, linked point audits and transform version; any mismatch or incomplete artifact falls back to the stored samples.',
      zh: '预计算 PowerX 时间线序列：按产物存储，键值包含序列身份、关联数据点的功耗审计和转换版本；任一不匹配或产物不完整时回退到已存样本。',
    },
  },
  {
    source: '../db/src/power-series/power-audit-cut.ts',
    sourceSha256: '45517588063eb65ad9dd04e14132a1e9b6aed7646f5bb533a0c848802718a27c',
    reviewArea: {
      en: 'Timeline validation-window cuts shared by live artifacts and precomputed series: window padding, strict nested AgentX result identity and device identity semantics.',
      zh: '实时产物与预计算序列共用的 Timeline 验证窗口截取：窗口留白、严格匹配的嵌套 AgentX result 身份及设备身份语义。',
    },
  },
  {
    source: 'src/app/api/gpu-metrics/github-telemetry.ts',
    sourceSha256: 'b6e21b5a6e3b73d2a850516517cb3c47f922465fb034aea87a5895f1d8f99d8e',
    reviewArea: {
      en: 'Live PowerX artifact selection with ingest-matching CSV precedence for equal suffixes, download bounds, per-artifact failure isolation, CSV context normalization and bundle decoding.',
      zh: 'PowerX 实时产物选择沿用 ingest 的同后缀 CSV 优先规则、下载限制、单产物故障隔离、CSV context 规范化及 bundle 解码。',
    },
  },
  {
    source: 'src/components/calculator/profit-power.ts',
    sourceSha256: '24369e447a75c0b37bc443d143468d203abb55439f290b8b33e06e3dcc988299',
    reviewArea: {
      en: 'Power-valid curve selection at fixed targets, compatible power bases, paired throughput and provisioned fallback shared by Profit UI and API.',
      zh: '利润界面与 API 共用的有效功耗曲线选择、固定目标值、功耗口径兼容性、配对吞吐量与预配估算回退。',
    },
  },
  {
    source: 'src/components/inference/utils/inference-table-data.ts',
    sourceSha256: '9218907c288a35da933591b0a9e87571c1dcadd2194e3cd2662269843636dd99',
    reviewArea: {
      en: 'All in Measured and IT (no PUE) table eligibility, nullable values and unavailable reasons shared by UI, CSV and public views.',
      zh: '界面、CSV 和公开视图共用的整体实测与 IT（不含 PUE）表格行筛选、可空数值与不可用原因。',
    },
  },
  {
    source: 'src/components/inference/utils/resolveXAxisField.ts',
    sourceSha256: 'bf8535be2ff3077f7822c76447edeced2d6c7496aaaa6762b4c13d9fc5f608c1',
    reviewArea: {
      en: 'Shared service-axis resolution: fixed-sequence mean/median, reciprocal mean TPOT, and AgentX percentile isolation.',
      zh: '共用服务轴解析：固定长度工作负载 mean/median、mean TPOT 的倒数，以及 AgentX 独立的分位数选择。',
    },
  },
  {
    source: 'src/components/inference/utils/equal-service-comparison.ts',
    sourceSha256: '7fd3cb4e05b112c3f73c431002b4507e0e228a345af7572a84dbd8886f5f940f',
    reviewArea: {
      en: 'Source-scoped equal-service interpolation, comparator-relative changes, endpoint provenance, prefill share projection and role points.',
      zh: '按完整来源限定的同等服务插值、相对基准变化、端点来源、prefill 占比视图以及各角色数据点。',
    },
  },
  {
    source: 'src/components/inference/utils/matched-concurrency.ts',
    sourceSha256: 'db81deeff9e6ff64f607b71751d18acc59626f43fecbe037145e3a55c4fe959f',
    reviewArea: {
      en: 'Same-concurrency pairing of two exact sources: missing and conflicting observations, signed comparator-relative changes, no interpolation.',
      zh: '两个完整来源在相同并发下的配对：缺失与冲突观测、相对基准的带符号变化，不做插值。',
    },
  },
  {
    source: 'src/components/inference/utils/power-fit.ts',
    sourceSha256: '6f9809ba6471a727730a86e69704c749417939d8671654be3523845882f0012e',
    reviewArea: {
      en: 'Per-source least-squares power fit on output per allocated GPU: intercept, marginal J/token, R², fitted range and registry TDP.',
      zh: '按来源对每个已分配 GPU 的输出做最小二乘功耗拟合：截距、边际 J/token、R²、拟合范围与注册表 TDP。',
    },
  },
  {
    source: 'src/components/inference/utils/power-breakdown.ts',
    sourceSha256: '79d726b4ee18cdd65f5695489e5807b25c37669d4c24b58da531b4f2150b53b5',
    reviewArea: {
      en: 'Per-point system power breakdown: measured GPU and CPU-socket parts, then the modeled CPU, memory, NIC, NVSwitch, storage, PCIe/misc, fan, PSU-loss, scale-out network and PUE overhead parts, summing to All in Measured W/GPU; the IT (no PUE) boundary is the same stack without the facility part.',
      zh: '逐点系统功耗构成：实测 GPU 与 CPU 插槽部分，以及建模的 CPU、内存、网卡、NVSwitch、存储、PCIe 及其他、风扇、电源损耗、横向扩展网络与 PUE 开销部分，合计等于 All in Measured W/GPU；IT（不含 PUE）边界即去掉数据中心开销后的同一堆叠。',
    },
  },
  {
    source: 'src/components/inference/utils/role-energy.ts',
    sourceSha256: '48e9aff8084dc53b41028a7e7e293643f972c1d45f351c0604ff43c4578493f0',
    reviewArea: {
      en: 'Validated prefill/decode energy reconstruction and shares on a common output-token denominator.',
      zh: '使用统一 output token 分母的已验证 prefill/decode 能耗重建与占比。',
    },
  },
  {
    source: 'src/lib/benchmarks/benchmark-transform.ts',
    sourceSha256: 'fbe97af73490128b651b741a016f29d8be468bec69d1f0e0754f0cc1b1fae201',
    reviewArea: {
      en: 'Raw benchmark means and derived reciprocal mean-TPOT interactivity used by Dashboard and read-only views.',
      zh: '仪表板和只读视图共用的原始 benchmark 均值与 mean TPOT 倒数形式的 interactivity。',
    },
  },
  {
    source: '../db/src/etl/power-audit-validations.ts',
    sourceSha256: '6c8c95124932a3ea9500c1e57c5ad018885376b736ce037194f900b440dde636',
    reviewArea: {
      en: 'Shared legacy and nested AgentX validation identity normalization for artifact and stored Timeline windows.',
      zh: '产物与数据库 Timeline 窗口共用的 legacy 和嵌套 AgentX validation 身份规范化。',
    },
  },
  {
    source: 'src/components/gpu-power/power-audit-bundle.ts',
    sourceSha256: '56bfe14a8e854726f93e19a07cee1bc59b3582300d5a5c8afd2885310a779a52',
    reviewArea: {
      en: 'Artifact Timeline validation windows, strict nested AgentX result identity, adjacent context selection, timezone normalization and device identity semantics.',
      zh: '产物 Timeline 验证窗口、严格匹配的嵌套 AgentX result 身份、相邻 context 选择、时区规范化及设备身份语义。',
    },
  },
  {
    source: 'src/components/gpu-power/stored-gpu-stats.ts',
    sourceSha256: '77e9f6ad6eef5f3c30899a9a24d04b0d85b64b0293bea9c38964a9680a55e289',
    reviewArea: {
      en: 'Full-record GPU metric mappings for stored statistics, metrics without readings, and stored/live statistics parity.',
      zh: '数据库统计的全记录 GPU 指标映射、无读数指标的处理，以及数据库统计与实时产物统计的一致性。',
    },
  },
  {
    source: 'src/components/gpu-power/types.ts',
    sourceSha256: '1331be9fda2533c0c12196e04f8c216fba924fc75ea90401944e043dba4c66c9',
    reviewArea: {
      en: 'GPU telemetry units, missing values, timestamp deduplication, and full-record live statistics definitions.',
      zh: 'GPU 遥测单位、缺失值、时间戳去重，以及实时产物全记录统计的定义。',
    },
  },
  {
    source: 'src/components/calculator/profit-estimator.ts',
    sourceSha256: '2f4caf4a0425a4a386c2fbdb4468ef04a39aa8c523539f4926a4d89bd87a30d2',
    reviewArea: {
      en: 'Shared profit-estimator defaults and calculation parity, including model-specific target assumptions.',
      zh: '利润估算器的共享默认值与计算一致性，包括各模型的目标假设。',
    },
  },
  {
    source: 'src/components/video-benchmark/results.ts',
    sourceSha256: 'bf1fc0c32cce5ab82ef1acc5d8ce0a0d2688b3b46925e0ff8b9fe091ff7cfd52',
    reviewArea: {
      en: 'Shared VideoGenX results selectors, sample admission and dual GPU cost bases.',
      zh: 'VideoGenX 结果页共用的筛选、样本准入及两种 GPU 成本口径。',
    },
  },
  {
    source: 'src/components/video-benchmark/deadline-choices.ts',
    sourceSha256: '21903b75fcfed3d42be25bd6a0fe3bed421e3417d41100509dceaecd938ea275',
    reviewArea: {
      en: 'VideoGenX deployment eligibility and rankings by observed delivery time and cost per video under a deadline.',
      zh: 'VideoGenX 按交付时限筛选部署，并按实测交付耗时与单条视频成本排序。',
    },
  },
  {
    source: 'src/components/video-benchmark/results-chart.ts',
    sourceSha256: '99a84d8854a99a258e052c38d556c23846bfd795ea80f9c2f06360fe81962da4',
    reviewArea: {
      en: 'VideoGenX results chart axes, accepted r_x/r_y metric keys, GPU basis and deployment detail key.',
      zh: 'VideoGenX 结果图表的坐标轴、r_x/r_y 可接受的指标键、GPU 口径及部署详情键。',
    },
  },
  {
    source: 'src/components/video-benchmark/results-csv.ts',
    sourceSha256: '00d9e72b269c4eecf1306c82c7052b82ad289545b98d16df2c08663ac59f283c',
    reviewArea: {
      en: 'VideoGenX overview CSV identities, selected cells, units, missing values and dual GPU cost bases.',
      zh: 'VideoGenX overview CSV 的身份、所选数据点、单位、缺失值与两种 GPU 成本口径。',
    },
  },
  {
    source: 'src/components/video-benchmark/workload-size.ts',
    sourceSha256: 'b332f5f6bd62e0436e2e329408831d9c05ec0e390e8ed51747854984c5c3ee65',
    reviewArea: {
      en: 'VideoGenX per-clip workload size: latent tokens, DiT forwards and estimated DiT FLOPs per model.',
      zh: 'VideoGenX 每条视频的 workload 规模：各模型的 latent token 数、DiT 前向次数与估算 DiT 计算量。',
    },
  },
  {
    source: 'src/components/video-benchmark/replay.ts',
    sourceSha256: '2f895c22518ccdc442491b9088ed458e418a7cdf77ae847fc847a02ee341bb52',
    reviewArea: {
      en: 'Verified offline VideoGenX ZIP reader shared with development replay, without publication approval.',
      zh: 'VideoGenX 离线 ZIP 校验读取器与开发回放共用，不授予发布批准。',
    },
  },
  {
    source: 'src/components/video-benchmark/visual-checks.ts',
    sourceSha256: 'c8ad2658dfd17b3f442a70afb820aae45d98945fa7a97429681ed06164a092f2',
    reviewArea: {
      en: 'Public frame measurements and first occurrence times.',
      zh: '公开逐帧测量与首次出现时间。',
    },
  },
  {
    source: 'src/lib/video/video-visual.ts',
    sourceSha256: '60d09c0fa497edf6fcb7f5944801453475d8f602a79264130f5f97718c7f7bf9',
    reviewArea: {
      en: 'Optional visual checks for an approved original.',
      zh: '已批准原片的可选视觉检查。',
    },
  },
  {
    source: '../db/src/queries/video-visual.ts',
    sourceSha256: '747b26023c6c0e1f30bb49c192ee3eb684c2b193010e42bf0af44e2d9f51183e',
    reviewArea: {
      en: 'Public reads select only unmetered frame scans.',
      zh: '公开查询只读取不产生模型调用的逐帧检查。',
    },
  },
  {
    source: 'src/lib/video/video-read-cache.ts',
    sourceSha256: '131e0d9a1cde4a163a7d854d268062b364e0e1584678a4e194f42820c08b1518',
    reviewArea: {
      en: 'VideoGenX published History, artifact documents with their stored quality, stored clips and the derived-media (rendition and poster) listing, cached across instances under the video tag; the listing key is versioned by its value shape. Frame scans are read on every request.',
      zh: 'VideoGenX 已发布 History、含已存质量结果的产物文档、已存视频数据及派生媒体（转码版本与封面）回执列表以 video 标签跨实例共享的缓存；列表缓存键随值结构变化而升级版本。逐帧检查结果在每次请求时读取。',
    },
  },
  {
    source: 'src/lib/video/video-runs-read.ts',
    sourceSha256: 'a4b73726ad91091e1f589540c8a51488df0d450a9720f624a010407269efaccf',
    reviewArea: {
      en: 'Server reads of published VideoGenX History through the in-process transport: a partial History page fails with 502, and a failed read keeps the upstream status.',
      zh: '服务端在进程内调用传输接口读取已发布的 VideoGenX History：History 页不完整时返回 502，读取失败时沿用上游状态码。',
    },
  },
  {
    source: 'src/lib/video/video-renditions.ts',
    sourceSha256: 'ff6a5bf145a19fe37f2735f555c2a20f266d9b353f187eabf40f339c18e4b4c0',
    reviewArea: {
      en: 'VideoGenX derived media profiles (web playback rendition and first-frame poster), their receipts keyed by the sealed source SHA256, and the read-time previewUrl and posterUrl on published media and stored reference clips; url and PSNR keep the sealed original.',
      zh: 'VideoGenX 派生媒体配置（网页播放转码版本与首帧封面）、按封存原始视频 SHA256 记录的回执，以及读取时附加到已发布媒体和已存参考视频的 previewUrl 与 posterUrl；url 和 PSNR 仍使用封存的原始视频。',
    },
  },
  {
    source: 'src/lib/video/video-live-run.ts',
    sourceSha256: 'b4c31c990a6e47484db6a2a9b002f5fac8a8c89b509cdcb6cf7865893e8797ee',
    reviewArea: {
      en: 'VideoGenX live read of an unstored run or one of its result artifacts: native result artifact selection, verified documents only, never stored, approved or given media.',
      zh: 'VideoGenX 实时读取未存储的运行或其中单个结果产物：选择原生结果产物，只读取经校验的文档，不存储、不批准，也不附带媒体。',
    },
  },
  {
    source: 'src/lib/video/video-replay.ts',
    sourceSha256: '26ee93db1c9237b88ed13371fede8c5ab7aa59d2d82bf0727355992be8faf510',
    reviewArea: {
      en: 'Development-only original artifact replay, exact source media membership and private byte-range delivery.',
      zh: '仅开发环境使用的原始产物回放、精确来源媒体匹配及私有字节区间读取。',
    },
  },
  {
    source: 'src/components/video-benchmark/results-evidence.ts',
    sourceSha256: '98ec0ddf46241a55a998eb72a4efba3aded693bd020c05992a9c04371d5847f3',
    reviewArea: {
      en: 'Sealed video completion, client timing and valid power metadata; absent measurements remain null.',
      zh: '封印视频的完成数、客户端计时及有效功率元数据；缺失测量保留 null。',
    },
  },
  {
    source: 'src/components/video-benchmark/power-telemetry.ts',
    sourceSha256: 'eee1cb5589a55f6fbf971fd1f00db84095dea04b81a8199e625ceb9d3ae8ed48',
    reviewArea: {
      en: 'Per-GPU video power telemetry and per-chip statistics over the measurement window; invalid power and total-only traces return none.',
      zh: '测量窗口内的视频单 GPU 功率遥测与单芯片统计；功率无效或只记录总功率时不返回数据。',
    },
  },
  {
    source: 'src/lib/power/video-powerx.ts',
    sourceSha256: '3d8cecb31bc58555b70f74d603befdce94872521760aedad5bf2bde80b3a2596',
    reviewArea: {
      en: 'VideoGenX measured GPU power as PowerX rows (view=powerx): /vgx charted cells with one engine per GPU, kJ per clip, W per GPU, % of TDP, IT and facility power and kJ per clip modeled from the chassis model at an assumed fixed-seq-len state, and headroom from the observed peak; invalid power keeps its row with null measurements, and the P90 and token-unit gaps are named.',
      zh: 'VideoGenX 实测 GPU 功率作为 PowerX 数据行（view=powerx）：沿用 /vgx 绘制的数据点，每种 GPU 一个引擎，给出每条视频 kJ、每 GPU 瓦数、TDP 占比，按假定的 fixed-seq-len 运行状态由机箱模型估算的 IT 与数据中心功耗及每条视频能耗，以及按观测峰值计算的余量；功率无效时保留该行、实测值为 null，并说明 P90 与 token 单位不可用的原因。',
    },
  },
  {
    source: 'src/lib/power/video-powerx-axis.ts',
    sourceSha256: '16b89e67be04f501d85827a534d8a890e18ab2b93152e091d120d498ea21e2fc',
    reviewArea: {
      en: 'PowerX video x-axis options (P50 clip time, videos per GPU-hour, GPUs per deployment) and the P90 statistic and token units a video row names as unavailable, with their reasons.',
      zh: 'PowerX 视频场景的 X 轴选项（单条视频耗时 P50、每 GPU 小时视频数、每部署 GPU 数），以及视频数据行标为不可用的 P90 统计量与 token 单位及其原因。',
    },
  },
  {
    source: 'src/components/video-benchmark/reference-quality.ts',
    sourceSha256: '7e9ae672c0c3749b61363ee0c00f50685890c9aa308401af1434ac73f86aee41',
    reviewArea: {
      en: 'Per-clip reference identity bound to the public reference descriptor (H3 fairness or Wan2.2 reference block, and the hardware a per-generation descriptor covers), Video Quality SHA256SUMS and descriptor seals, decoded all-frame PSNR, exact equality, missing, incompatible, unscored and unreadable states, and safe public diagnostics.',
      zh: '绑定公开参考描述文件（H3 的 fairness 或 Wan2.2 的 reference 块，以及按 GPU 代际区分的描述文件所覆盖的硬件）的逐条视频参考身份、Video Quality 产物的 SHA256SUMS 与描述文件封印、解码全帧 PSNR、完全一致、缺失、不兼容、未评分与无法读取状态，以及安全的公开诊断字段。',
    },
  },
  {
    source: 'src/components/video-benchmark/results-clips.ts',
    sourceSha256: '42e02fe0e7ea8bc709a9bf9cdb60b401d20c9a4cf776da927cad928f1c8b976e',
    reviewArea: {
      en: 'Exact candidate/reference pairing, unscored reasons and per-clip quality projection shared by Results and the overview and compare APIs, including PSNR without media for an unstored named run. Also each clip’s public URL and file checks (approved runs only), every measured request, and the clip pairs of two deployments.',
      zh: 'Results 与 overview、compare API 共用的精确候选/参考配对、未评分原因及逐条质量投影，包括未存储的指定运行在无媒体时的 PSNR；以及每条视频的公开 URL 与文件检查（仅限已批准的运行）、全部测量请求和两个部署的视频配对。',
    },
  },
  {
    source: 'src/components/video-benchmark/artifact-clips.ts',
    sourceSha256: '6ba554bb1a1bfbd2f52398c9378c473fba19a5ff5aa7de3a1e1f6fbbf2f2b1dc',
    reviewArea: {
      en: 'The clips stored for a published artifact, by point, and the comparison side that Results and the overview API read from them.',
      zh: '按数据点存储的已发布产物视频数据，以及 Results 与 overview API 由其读取的对比一侧。',
    },
  },
  {
    source: 'src/lib/video/video-clips-store.ts',
    sourceSha256: '3d0d1722728d0a4d35b6bfb656b1a6395bbcaa2e179918b5bbe544208f3b59b7',
    reviewArea: {
      en: 'Clips files written at publication, after the renditions and by the backfill; reads use the newest file of the current projection.',
      zh: '在发布时、转码完成后和补建时写入的视频数据文件；读取时使用当前投影版本的最新文件。',
    },
  },
  {
    source: 'src/components/video-benchmark/stored.ts',
    sourceSha256: '0128e3f48c164b5f0cd7a8131d674c1c1432062b62f4e5931f6b805990258756',
    reviewArea: {
      en: 'Original stored artifact identity, optional read-time playback previewUrl and first-frame posterUrl, and the separately stored, independently verified quality attachment (pairs, unscored clips, unreadable flag) merged at read time without approval promotion.',
      zh: '原始已存储产物身份、读取时附加的可选播放 previewUrl 与首帧封面 posterUrl，以及单独存储、独立校验并在读取时合并的质量附件（配对、未评分视频、无法读取标记），不提升发布批准状态。',
    },
  },
  {
    source: 'src/lib/video/video-quality.ts',
    sourceSha256: 'e4c102faae5c350a3dbbe64bac1f99feda3ca555c4b4919c9a8bd379ceb7cfd1',
    reviewArea: {
      en: 'Trusted quality artifact lookup by the workload of the bundle (the family quality-family.ts picks; video-quality.yml from a main commit, across attempts), a 5-minute live lookup cache, one-time quality attachment per family with descriptor-verified reference MP4 storage, and a development-only quality replay reader; private filesystem paths stay local.',
      zh: '按结果包工作负载查找可信质量产物（产物类别由 quality-family.ts 选择；main 分支提交上的 video-quality.yml，可跨尝试）、5 分钟的 live 查找缓存、按产物类别一次性附加质量结果并存储经参考描述文件校验的参考 MP4，以及仅开发环境使用的质量回放读取器；本机路径仅保留在本地。',
    },
  },
  {
    source: 'src/components/video-benchmark/quality-family.ts',
    sourceSha256: '65e99a83b4b736636c87128809d12835015a0444b05a333d74f4358d98cf8702',
    reviewArea: {
      en: 'Which Video Quality artifact scores a stored result: one family per reference descriptor, chosen by the plan_id of the sealed workload_plan and, for a per-GPU-generation Wan2.2 descriptor, the hardware key of the result; none for a plan or hardware no descriptor covers.',
      zh: '决定由哪个 Video Quality 产物为已存结果评分：每个参考描述文件对应一个产物类别，按封存 workload_plan 的 plan_id 选择；按 GPU 代际区分的 Wan2.2 描述文件再按结果的硬件 key 选择；没有描述文件覆盖的计划或硬件没有。',
    },
  },
  {
    source: 'src/components/video-benchmark/tradeoff.ts',
    sourceSha256: 'f6773b9bff08e651b0c116cd74dc8a9e9a73aff1b4a0d3ffbd4a640bc0c225d8',
    reviewArea: {
      en: 'Video source metrics and GPU allocation evidence shared by history and API projections.',
      zh: '历史与 API 投影共用的视频来源指标及 GPU 分配证据。',
    },
  },
  {
    source: 'src/components/video-benchmark/history.ts',
    sourceSha256: 'b2ea6dd478fc634bf9e633b45cafda086582c4ae152a52842acdfac2deea742c',
    reviewArea: {
      en: 'VideoGenX public dashboard selectors, source identity and shared numerical projection.',
      zh: 'VideoGenX 公开仪表板的选择项、来源身份与共享数值投影。',
    },
  },
  {
    source: 'src/components/video-benchmark/metrics.ts',
    sourceSha256: '36d8f4f8ddbc392924da82f64f3665837d9fedfe6ea5a74523e2194588925787',
    reviewArea: {
      en: 'VideoGenX public dashboard selectors, source identity and shared numerical projection.',
      zh: 'VideoGenX 公开仪表板的选择项、来源身份与共享数值投影。',
    },
  },
  {
    source: 'src/components/video-benchmark/points.ts',
    sourceSha256: 'a9197c58232ebfb314fd652b7436575a040cee6c1aa979d6e916972ddd826313',
    reviewArea: {
      en: 'VideoGenX public dashboard selectors, source identity and shared numerical projection.',
      zh: 'VideoGenX 公开仪表板的选择项、来源身份与共享数值投影。',
    },
  },
  {
    source: 'src/components/video-benchmark/preview-points.ts',
    sourceSha256: '97c923d1e67c785a62720cccd8da854b6d20e97dcb185ffa173839fb0545df8f',
    reviewArea: {
      en: 'VideoGenX InferenceX Official Preview points and the rule that joins them to approved History.',
      zh: 'VideoGenX 的 InferenceX 官方预览数据点，以及把它们并入已批准 History 的规则。',
    },
  },
  {
    source: 'src/components/video-benchmark/previews/registry.ts',
    sourceSha256: '1a945bc897d10debfe34cf86a920f74276018e72a0b617d654539b4b37adc20f',
    reviewArea: {
      en: 'Which reviewed VideoGenX vendor previews are approved to join /api/v1/views/video.',
      zh: '哪些已审核的 VideoGenX 厂商预览获准加入 /api/v1/views/video。',
    },
  },
  {
    source: 'src/components/video-benchmark/deployment.ts',
    sourceSha256: 'e95575669011ea914b4eedf8cec2b46a0cfa660deea0b0c483bdb5ddf04d077b',
    reviewArea: {
      en: 'VideoGenX public dashboard selectors, source identity and shared numerical projection.',
      zh: 'VideoGenX 公开仪表板的选择项、来源身份与共享数值投影。',
    },
  },
  {
    source: 'src/components/video-benchmark/compare.ts',
    sourceSha256: '46093a3918c78385f11cdfeca8f59daed973bdb0537714ef41511e71da571819',
    reviewArea: {
      en: 'VideoGenX public dashboard selectors, source identity and shared numerical projection.',
      zh: 'VideoGenX 公开仪表板的选择项、来源身份与共享数值投影。',
    },
  },

  {
    source: 'src/lib/views-api/upstream-error.ts',
    sourceSha256: 'fca5b0de57254325f6185d60e8c800fdb7a12ef87593ff79c2c8c3de741007c6',
    reviewArea: {
      en: 'Dashboard read-only selector and calculation parity.',
      zh: '仪表板只读接口的选择项与计算一致性。',
    },
  },

  {
    source: 'src/components/gpu-power/chart-data.ts',
    sourceSha256: '438cb43b5a57169275a3ea1012fa5a25ed8d3195432790d1ecf6774c3cfa12cd',
    reviewArea: {
      en: 'Dashboard read-only selector and calculation parity.',
      zh: '仪表板只读接口的选择项与计算一致性。',
    },
  },

  {
    source: 'src/components/evaluation/date-resolution.ts',
    sourceSha256: '1490c0d5148487bcce2f940fcc3337ec79df3e4e82ad416f404cb207a4be1f4a',
    reviewArea: {
      en: 'Dashboard read-only selector and calculation parity.',
      zh: '仪表板只读接口的选择项与计算一致性。',
    },
  },

  {
    source: 'src/components/reliability/aggregate.ts',
    sourceSha256: '59575a34ea8c79e128d2c7322f8789538db07002ba93069a14781c21775f74f8',
    reviewArea: {
      en: 'Dashboard read-only selector and calculation parity.',
      zh: '仪表板只读接口的选择项与计算一致性。',
    },
  },

  {
    source: 'src/components/inference/hooks/interpolated-trend-core.ts',
    sourceSha256: 'a078ae1344bfa559288875d14e22ad8decc0f9f70f340b47e77ee30fa3c95897',
    reviewArea: {
      en: 'Dashboard read-only selector and calculation parity.',
      zh: '仪表板只读接口的选择项与计算一致性。',
    },
  },

  {
    source: 'src/components/inference/hooks/chart-data-core.ts',
    sourceSha256: '7eb8b70398cdd11d17f8d0f39cefac806cbd7d0142b8ddd6a1a5416123113ee5',
    reviewArea: {
      en: 'Dashboard read-only selector and calculation parity.',
      zh: '仪表板只读接口的选择项与计算一致性。',
    },
  },

  {
    source: 'src/components/calculator/power-ranking.ts',
    sourceSha256: '73baa910ef486df30237222a1280658a87bae544592fd700782eb6308efa6ca8',
    reviewArea: {
      en: 'Dashboard read-only selector and calculation parity.',
      zh: '仪表板只读接口的选择项与计算一致性。',
    },
  },

  {
    source: 'src/components/calculator/throughput-data.ts',
    sourceSha256: '483977f951466a4f2e2307711f12303ef0581cbf06fbddb65f74cd1f8cc2032a',
    reviewArea: {
      en: 'Dashboard read-only selector and calculation parity.',
      zh: '仪表板只读接口的选择项与计算一致性。',
    },
  },

  {
    source: 'src/lib/views-api/errors.ts',
    sourceSha256: 'fd9cca3d312b128806c46cb4c220f5b69086a1784eebd4173b350a2004b9f653',
    reviewArea: {
      en: 'Dashboard read-only selector and calculation parity.',
      zh: '仪表板只读接口的选择项与计算一致性。',
    },
  },

  {
    source: 'src/lib/views-api/calculator-extensions.ts',
    sourceSha256: '151a4c285a564ac28e7293c4ff9db7122f5cdd5be86ae097177145671c9af043',
    reviewArea: {
      en: 'Dashboard read-only selector and calculation parity.',
      zh: '仪表板只读接口的选择项与计算一致性。',
    },
  },

  {
    source: 'src/lib/views-api/source.ts',
    sourceSha256: '9f0e0d133c1360d244bd41af7660437ac33c469f3ac35407b0fa9fd9da499e1b',
    reviewArea: {
      en: 'Dashboard read-only selector and calculation parity.',
      zh: '仪表板只读接口的选择项与计算一致性。',
    },
  },

  {
    source: 'src/components/inference/utils/model-defaults.ts',
    sourceSha256: '52c0340105b9a8a1317f78cbfe0edd02066805e99b271d0611a00cf99ea55bd6',
    reviewArea: {
      en: 'Inference model-specific axis and hardware defaults.',
      zh: '推理视图的模型特定坐标轴和硬件默认值。',
    },
  },

  {
    source: 'src/components/inference/utils/system-readings.ts',
    sourceSha256: '89847a90da681c91d6df601639fd549bf9a51da721e3f71ea200d2065cea59bf',
    reviewArea: {
      en: 'Chart interpolation and per-source GPU ranking at a selected speed.',
      zh: '图表插值及指定速度下各数据来源的 GPU 排名。',
    },
  },
  {
    source: 'src/lib/views-api/curve-readings.ts',
    sourceSha256: '165b745af4ea67e4a1e000707a627a32e31006060433fec76c2339939d4b0e5b',
    reviewArea: {
      en: 'Curve readings, baseline ratios and ranks returned by the inference view.',
      zh: '推理视图返回的曲线读数、相对基准的比值和名次。',
    },
  },
  {
    source: 'src/lib/views-api/series.ts',
    sourceSha256: '39bbf0480889cb743b72b7b2784362502bed74166d373618f24908d22b80e01d',
    reviewArea: {
      en: 'Dashboard read-only selector and calculation parity.',
      zh: '仪表板只读接口的选择项与计算一致性。',
    },
  },
  {
    source: 'src/lib/api/workflow-changelog-range.ts',
    sourceSha256: 'a30d3082740ee0ace4ac7265f2dd4ae19924d688d0653f7ddccf936386debd04',
    reviewArea: {
      en: 'Workflow changelog date range shared by the comparison markers and workflow-info/changelogs.',
      zh: '比较图表变更标记与 workflow-info/changelogs 共用的工作流变更记录日期范围读取。',
    },
  },
  {
    source: 'src/lib/benchmarks/memory-basis.ts',
    sourceSha256: 'b649b91f5bb07c6a9fe638b4fbb3d6d35f850d09d51297a85bc225da2bba4faa',
    reviewArea: {
      en: 'Host memory basis (provisioned or by-use) owning-cost repricing shared by the inference chart and views/inference.',
      zh: '推理图表与 views/inference 共用的主机内存口径（provisioned 或 by-use）自有成本重新计价。',
    },
  },

  {
    source: 'src/lib/views-api/registry.ts',
    sourceSha256: '6d0b488a2a961140f545c239485364f7ceb552018e9f67f64230cdf0b91f48bc',
    reviewArea: {
      en: 'Dashboard read-only selector and calculation parity.',
      zh: '仪表板只读接口的选择项与计算一致性。',
    },
  },

  {
    source: 'src/lib/views-api/params.ts',
    sourceSha256: 'b9a200bd280e573e1b688d331b4f0ae4bc1dacac62da4bd6f8fc96d6a21e7bf4',
    reviewArea: {
      en: 'Dashboard read-only selector and calculation parity.',
      zh: '仪表板只读接口的选择项与计算一致性。',
    },
  },

  {
    source: 'src/lib/api/pareto-api.ts',
    sourceSha256: '91ea6bd3c542232c6f719d20c0f7e9e3cf736171f80d51c27f6a15647ca0c229',
    reviewArea: {
      en: 'Pareto selectors, validation, source scope, missing-axis counts and boundary observations.',
      zh: 'Pareto 选择条件、验证、来源范围、缺失坐标计数和边界观测值。',
    },
  },
  {
    source: 'src/lib/charts/pareto-frontier.ts',
    sourceSha256: '03a09b631f9dd933d21189e684ea729259e9a228274d55b1da65d2af102a9a4a',
    reviewArea: {
      en: 'Shared chart/API dominance directions, tie handling and boundary ordering.',
      zh: '图表与 API 共用的支配方向、同坐标处理和边界排序。',
    },
  },
  {
    source: 'src/lib/cache/api-cache.ts',
    sourceSha256: 'cbf46a13d564ecd372e234d87e4ab423d7c43f17a1c46a478292c2b875e91c0d',
    reviewArea: {
      en: 'Public CDN tags, cache lifetimes, Blob key dimensions, and purge behavior.',
      zh: '公开 CDN 标签、缓存时长、Blob 键维度和清除行为。',
    },
  },
  {
    source: 'src/lib/benchmarks/benchmark-request-params.ts',
    sourceSha256: '35ae6b872183cacbb2861957f25e46533bebfa103bb673c6db2307dfed7d1c42',
    reviewArea: {
      en: '/api/v1/benchmarks query validation and 400 messages.',
      zh: '/api/v1/benchmarks 查询参数校验与 400 错误信息。',
    },
  },
  {
    source: 'src/lib/cache/blob-cache.ts',
    sourceSha256: '302fa8b03eb89ff217cb683692d1bd96ac5fccede07dda5d1f4c8992a2f3d132',
    reviewArea: {
      en: 'Blob cache read, write, prefix migration, and purge behavior.',
      zh: 'Blob 缓存读取、写入、前缀迁移和清除行为。',
    },
  },
  {
    source: 'src/lib/benchmarks/benchmarks-endpoint.server.ts',
    sourceSha256: '5e76f7fbacb84cee059c79ba1042cc878608161434f17aacce20a9042ddced33',
    reviewArea: {
      en: 'Benchmarks endpoint parameter validation, date/run/view selection, calculator trimming, power validity filtering and cache keys shared by the route, views and pareto.',
      zh: '基准端点的参数校验、日期/运行/视图选择、计算器裁剪、功耗有效性过滤，以及路由、视图和 pareto 共用的缓存键。',
    },
  },
  {
    source: 'src/lib/benchmarks/benchmark-api-row.ts',
    sourceSha256: 'c31bba21949f57f8e0ad45c5b326af6f501b47d02d7188771f623a891b3d0eeb',
    reviewArea: {
      en: 'Additive /api/v1/benchmarks and Pareto row fields: P90 headline, AgentX metric order, run metadata, parallelism and topology labels.',
      zh: '/api/v1/benchmarks 与 Pareto 数据行的新增字段：P90 headline、AgentX 指标顺序、运行元数据、并行与拓扑标签。',
    },
  },
  {
    source: 'src/lib/api/cached-read-route.ts',
    sourceSha256: 'd403f7cca0930dd32f0563f78caa19cd4250c3f298e5bcb4d60185868b663404',
    reviewArea: {
      en: 'Shared parameterless cached-read fixture, response, and public-error behavior.',
      zh: '共享无参数缓存读取的夹具、响应和公开错误行为。',
    },
  },
  {
    source: 'src/lib/api/bearer-auth.ts',
    sourceSha256: 'f9bb8619b6b9c3017fa780a8956aa7584fdd54d89f86f8335c295077cab71f4d',
    reviewArea: {
      en: 'Byte-safe constant-time Bearer credential comparison used by administration routes.',
      zh: '管理路由使用的字节安全恒定时间 Bearer 凭据比较。',
    },
  },
  {
    source: 'src/lib/api/public-api-errors.ts',
    sourceSha256: 'd21e0deefcaf439c660a808e9bf5c57d44b7ebfddd9d3f3d756e0c66bba8e04c',
    reviewArea: {
      en: 'Canonical public JSON error strings shared by handlers and OpenAPI examples.',
      zh: '处理程序与 OpenAPI 示例共享的规范公开 JSON 错误字符串。',
    },
  },
  {
    source: 'src/lib/catalog/model-name-resolver.ts',
    sourceSha256: '51ef2cc94b76b44fa27666669f98ecf02297f6e046ce4812665f62b3fc117411',
    reviewArea: {
      en: 'Accepted model= forms (display names, DB keys, slugs, legacy names) for the benchmark reads and the views API.',
      zh: '基准读取接口与视图 API 接受的 model= 形式（展示名称、DB 键、slug、旧名称）。',
    },
  },
  {
    source: 'src/lib/calculator/openrouter-pricing.ts',
    sourceSha256: '709bca15c5a89b1566a2a22db0e7bac6928baf106eb07e1f9e1d4ea7a2a3cec1',
    reviewArea: {
      en: 'OpenRouter price conversion shared by the dashboard and priceSource=openrouter in the views API.',
      zh: '仪表板与视图 API 中 priceSource=openrouter 共用的 OpenRouter 价格换算。',
    },
  },
  {
    source: 'src/lib/evaluation/eval-sample-params.ts',
    sourceSha256: '60073c6a3dcd7b4e16d2024606a2c7f457c35d127d89afaf361d382e198e88b9',
    reviewArea: {
      en: 'Shared stored/live evaluation sample filter and pagination behavior.',
      zh: '存储与实时评测样本共享的筛选和分页行为。',
    },
  },
  {
    source: 'src/lib/submissions/submissions-types.ts',
    sourceSha256: '1665a6a65f061184458997069b3222c9243b993f12573d83b0d10e571046a4bc',
    reviewArea: {
      en: 'Submission response topology and canonical database row type exports.',
      zh: '提交响应拓扑和规范数据库行类型导出。',
    },
  },
  {
    source: 'src/lib/benchmarks/benchmark-id.ts',
    sourceSha256: '3b536955cbcbcc2e57c4893c8ef5b3f298f4c1a5ead24b0981ce41ed5008b0a3',
    reviewArea: {
      en: 'Client-side persisted benchmark identifier recognition.',
      zh: '客户端持久化基准标识符识别。',
    },
  },
  {
    source: 'src/lib/benchmarks/benchmark-presence.ts',
    sourceSha256: '7e9ac9210cdbe5e910dd9f3aa66b18c7de424adfa70bd74d83cc472092a6d33a',
    reviewArea: {
      en: 'Trace and log availability ID-keyed boolean response built from presence runs.',
      zh: '由可用性 ID 区间构建的跟踪与日志可用性按 ID 索引的布尔响应。',
    },
  },
  {
    source: 'src/app/api/v1/id-routes.ts',
    sourceSha256: '4e4ba48759ce29206d6dc95f461526bd2e6856a3a9ea681c49a1a4f3365d40e7',
    reviewArea: {
      en: 'Shared positive safe-integer single-ID and ID-list validation, status codes, and error payloads for diagnostic reads.',
      zh: '诊断读取共享的正安全整数单 ID 与 ID 列表校验、状态码和错误载荷。',
    },
  },
  {
    source: 'src/lib/api/api.ts',
    // CollectiveX dataset and changelog reads use the documented v=2 cache
    // revision. A stale changelog triggers a reload that bypasses the early fetch.
    sourceSha256: '01710b3a987437cf9f86cfde78e2e84c4fd7a594ef396d7539c558ef6eca339b',
    reviewArea: {
      en: 'Public API client parameter serialization and TypeScript response contracts.',
      zh: '公开 API 客户端的参数序列化和 TypeScript 响应契约。',
    },
  },
  {
    source: 'src/lib/overview/overview-data.ts',
    // Reviewed for the DeepSeek-V4.1-Flash addition (InferenceX#2961): the
    // model joins OVERVIEW_MODEL_SCENARIOS as AgentX-only. Curated scenario
    // data, no parameter or OverviewPageData shape change, so the docs stand.
    // Muse uses the existing AgentX scenario and response shape.
    // Reviewed for the MiniMax-M3.1-Flash addition (InferenceX#4426): the model
    // joins OVERVIEW_MODEL_SCENARIOS as AgentX-only. No parameter or response
    // shape change, so the docs stand.
    // GLM-5.3-Flash adds an AgentX-only row without changing the response shape.
    // Kimi-K3.1-Pro (InferenceX#4803) joins OVERVIEW_MODEL_SCENARIOS as
    // AgentX-only. No parameter or response shape change, so the docs stand.
    // buildOverviewModelSummaries reads /rankings tiers, including ones outside
    // OVERVIEW_TIERS. The Overview BFF parameters and response shape are unchanged.
    // Default controls are 100 tok/s/user and 30d; API docs and skills match.
    // Disaggregated rows now read the stored per-deployed-GPU tput_per_gpu without
    // a second decode ÷ total rescale. costPerMtok values change; parameters,
    // response shape and the documented cost formula are unchanged.
    // Ergo (InferenceX#5545) joins OVERVIEW_MODEL_SCENARIOS as AgentX-only. No
    // parameter or response shape change, so the docs stand.
    // GLM-5.4 (InferenceX#5977) joins OVERVIEW_MODEL_SCENARIOS as AgentX-only. No
    // parameter or response shape change, so the docs stand.
    // MiniMax M4 joins OVERVIEW_MODEL_SCENARIOS as AgentX-only. No parameter or
    // response shape change, so the docs stand.
    sourceSha256: '1e5aec514022ccf9c114917b80087d9f72c94c72ac9be3fa3f23e652f8603384',
    reviewArea: {
      en: 'Overview BFF tier, engine, comparison-window, reference, and model-scope parameters plus the OverviewPageData response shape.',
      zh: '概览 BFF 的档位、引擎、对比时间窗口、参考硬件和模型范围参数，以及 OverviewPageData 响应结构。',
    },
  },
  {
    source: 'src/lib/calculator/tco-feed.ts',
    sourceSha256: '52d95a0c867513e6f6e3aaace4d066e69a28495ac593b89821b7b81d7475861a',
    reviewArea: {
      en: 'TCO workload, tier, score, point, and CSV/JSON response semantics.',
      zh: 'TCO 负载、档位、评分、数据点以及 CSV/JSON 响应语义。',
    },
  },
  {
    source: '../constants/src/models.ts',
    // Reviewed for DrafterVariant.nonStandardized: views/options now returns it on
    // each engines entry (documented in views-api/docs/options.ts). No name, alias or
    // parameter enum changes.
    // Reviewed again for the release-date corrections: values inside
    // MODEL_RELEASE_DATES only. No published model name, alias, or parameter enum
    // is touched, and no endpoint exposes a release date, so the docs stand.
    // Reviewed for the Qwen3.8-27B addition (InferenceX#3260): two new DB keys
    // and display names plus their release dates. No published parameter enum
    // or endpoint changes, so the docs stand.
    // Reviewed for the GLM-5.3 DB key (InferenceX#3330): one new key, `glm5.3`,
    // mapped to the existing GLM-5.2 display name (as glm5.1 -> GLM-5). No
    // published parameter enum or endpoint changes, so the docs stand.
    // Muse-Spark-Open / musespark added; API docs and AgentX cookbook updated.
    // Reviewed for the MiniMax-M3.1-Flash addition (InferenceX#4426): one new DB
    // key, `minimaxm31flash`, with its own display name and release date. The
    // AgentX cookbook documents the model; no endpoint or parameter shape changes.
    // GLM-5.3-Flash / glm5.3flash is separate from GLM-5.2/5.3; the API
    // model documentation and AgentX cookbook describe the publication boundary.
    // Reviewed for the Kimi-K3.1-Pro addition (InferenceX#4803): one new DB key,
    // `kimik3.1`, with its own display name and release date. No endpoint or
    // parameter shape changes, so the docs stand.
    // Reviewed for the Qwen3.5 deprecation (InferenceX#5316): category only. The
    // options API description and skill reference describe the retirement; names,
    // aliases and parameter enums are unchanged.
    // Reviewed for routing Kimi-K3.1-Pro's TokenSpeed rows by spec method: the
    // engine parameter descriptions and skill reference say which TokenSpeed rows
    // each engine keeps; names, aliases and parameter enums are unchanged.
    // Reviewed for the Amazon Ergo addition (InferenceX#5545): one new DB key,
    // `ergo`, with its own display name, slug and release date. No endpoint or
    // parameter shape changes; the AgentX skill reference names the model.
    // Reviewed for the GLM-5.4 addition (InferenceX#5977): one new DB key,
    // `glm5.4`, with its own display name, slug and release date, separate from
    // GLM-5.2/5.3. No endpoint or parameter shape changes; the AgentX skill
    // reference names the model.
    // Reviewed for the MiniMax M4 addition: one new DB key, `minimaxm4`, with its
    // own display name and slug and no release date yet. No endpoint or parameter
    // shape changes; the AgentX skill reference names the model.
    // Reviewed for `frameworkLabels`: display names only, framework keys are unchanged.
    // Reviewed for `MODELS_WITHOUT_RESULTS`: an explicit views/rankings request for one of these
    // models returns no entries, as it has no ranking page. Names, aliases and enums are unchanged.
    sourceSha256: '0f7e3581d5d2a1b4f9bfc357a89c9c60cf47542878c9ce8598b5ebd7d1cd2aaa',
    reviewArea: {
      en: 'Published benchmark and TCO model names, aliases, and parameter enums.',
      zh: '已发布基准与 TCO 模型名称、别名和参数枚举。',
    },
  },
  {
    source: '../constants/src/scenarios.ts',
    sourceSha256: 'e2ba406912a3ba9a96f9e34227a02511aa39c31fae6ef472fb4f9281342c5aa7',
    reviewArea: {
      en: 'Published scenario values, their URL-segment aliases, and ISL/OSL mappings.',
      zh: '已发布的场景取值、对应的 URL 路径段别名，以及 ISL/OSL 映射。',
    },
  },
  {
    source: '../constants/src/precision-keys.ts',
    sourceSha256: 'a7d23a7fd29a62608a600e4d999da7d3f7c2fafd48ddd5a9fb70f3916ce618e8',
    reviewArea: {
      en: 'Published precision values, labels, and the precisions compare views report.',
      zh: '已发布的精度取值、标签，以及对比视图返回的精度。',
    },
  },
  {
    source: 'src/lib/views-api/options-view.ts',
    sourceSha256: 'e896125259f083662aa6ce8777dc16434f72092803479d6fbe5f3b0d3d59b423',
    reviewArea: {
      en: 'The /api/v1/views/options payload and the API reference example taken from it.',
      zh: '/api/v1/views/options 的响应内容，以及取自该响应的 API 参考文档示例。',
    },
  },
  {
    source: '../db/src/collectivex/changelog.ts',
    sourceSha256: 'aa1a10e1b35133df8020cbd9ca2a8f08cb41a7a18e0c99c91787121fb5f86f37',
    reviewArea: {
      en: 'CollectiveX changelog case identity and before/after comparisons.',
      zh: 'CollectiveX 变更记录中的用例标识和变更前后对比。',
    },
  },
  {
    source: '../db/src/collectivex/compact.ts',
    sourceSha256: '17ceb355efe0b3def370b9a76fd75a97f003fe8e772649194f91673202f2ae34',
    reviewArea: {
      en: 'CollectiveX derived rates and the stored form that dataset responses are restored from.',
      zh: 'CollectiveX 推导速率的计算，以及数据集响应所还原自的存储格式。',
    },
  },
  {
    source: '../db/src/collectivex/reader.ts',
    sourceSha256: '547f1ce10451408a1647a6ff74e4de852ff524f4695702fba6c2aaf523c7f78f',
    reviewArea: {
      en: 'CollectiveX workload identity and coverage by GPU pool and case ID.',
      zh: 'CollectiveX 按 GPU 池和用例 ID 核对的工作负载信息及覆盖情况。',
    },
  },
  {
    source: '../db/src/collectivex/types.ts',
    sourceSha256: '3ef3828c9379803dfc7371d3c50d407380c7332dbd66cc6207715aea225272a6',
    reviewArea: {
      en: 'CollectiveX version negotiation and versioned dataset/run response types.',
      zh: 'CollectiveX 版本协商以及带版本的数据集与运行响应类型。',
    },
  },
  {
    source: '../db/src/etl/compute-request-timeline.ts',
    // Reviewed for gzip request-timeline storage (migration 017): only the
    // module comment changed to name request_timeline_gz. Same version,
    // record fields and timing semantics, so the docs stand.
    sourceSha256: '01a1cb2448ae599cc5802af9a014468982d70a8d7be53ff57d2fc37eaacc49b7',
    reviewArea: {
      en: 'Request timeline contract version, replay identity, source provenance, and event timing semantics.',
      zh: '请求时间线契约版本、重放标识、来源溯源和事件计时语义。',
    },
  },
  {
    source: '../db/src/etl/compute-chart-series.ts',
    // Version 26 splits the vLLM external KV transfer band by tier; 27 drops idle tiers.
    // Version 28 adds TokenSpeed Host KV usage.
    // Version 24 is readable with both summary formats. The response projection
    // distinguishes pooled work from role-scoped service and frontend counts.
    // The pooled flag stays on the internal computation result for backfill only.
    sourceSha256: 'ee2f86123870c68f1cf8d81136f350111aaf5a0c476462cad11e17552559371d',
    reviewArea: {
      en: 'Server metric chart version, supported engine metrics, source identity, and missing-data semantics.',
      zh: '服务器指标图表版本、支持的引擎指标、来源标识以及缺失数据语义。',
    },
  },
  {
    source: '../db/src/queries/agentic-aggregates.ts',
    // Percentile keys, nullability and the response shape were reviewed and are unchanged.
    sourceSha256: '7263a6a7024ebed798f106edf90bcd535e66172014cf86a6ae07f6d92bc3614b',
    reviewArea: {
      en: 'Agentic aggregate percentile keys, nullability, and ID-keyed response shape.',
      zh: '智能体汇总百分位字段、可空性和按 ID 索引的响应结构。',
    },
  },
  {
    source: '../db/src/queries/benchmark-presence.ts',
    sourceSha256: '64d4eb7e7f14bf0c52167d18c581c6790458cf4b396f7445abe4c1506bb8e6bc',
    reviewArea: {
      en: 'Which benchmark IDs count as having a stored trace or a linked server log.',
      zh: '哪些基准 ID 被视为拥有已存储的跟踪或已关联的服务器日志。',
    },
  },
  {
    source: '../db/src/queries/benchmark-siblings.ts',
    sourceSha256: '4bd68d4c0477abd7d1353859bee002a27300596f3fd3207307931fca7f6f83da',
    reviewArea: {
      en: 'Benchmark sibling SKU metadata and sibling navigation row shape.',
      zh: '基准同组 SKU 元数据和同组导航行结构。',
    },
  },
  {
    source: '../db/src/queries/benchmarks.ts',
    sourceSha256: '5cbc1e02e8f7a861fb43bc74160de6fb575c4ee44b569ff67a5e479b9cc7070d',
    reviewArea: {
      en: 'Benchmark row fields and latest, exact-run, history, and TCO query semantics.',
      zh: '基准行字段以及最新、精确运行、历史和 TCO 查询语义。',
    },
  },
  {
    source: '../db/src/queries/collectivex.ts',
    sourceSha256: '012c0accc309c1ec01e962452177cabf7e08ef6b1cfbe09e66d493d1ca7c1656',
    reviewArea: {
      en: 'CollectiveX dataset projection, run summaries, coverage, series, and latest-run ordering.',
      zh: 'CollectiveX 数据集投影、运行汇总、覆盖范围、序列和最新运行排序。',
    },
  },
  {
    source: '../db/src/queries/datasets.ts',
    sourceSha256: '34aba7d420ce651b6f04269a73466c3635d36a1a8c7eb63ae8e0f6b9e43b8685',
    reviewArea: {
      en: 'Dataset registry, detail, conversation index, pagination, and conversation structure responses.',
      zh: '数据集目录、详情、会话索引、分页和会话结构响应。',
    },
  },
  {
    source: '../db/src/queries/evaluations.ts',
    sourceSha256: 'fa3f247767b607a554f8e2db0e470eab1aaf22bab6a973ad3d724cb2f2b0b5fd',
    reviewArea: {
      en: 'Evaluation aggregate result fields, provenance, metrics, and latest-attempt selection.',
      zh: '评测汇总结果字段、来源、指标和最新尝试选择。',
    },
  },
  {
    source: '../db/src/queries/eval-samples.ts',
    sourceSha256: 'e782fe5c1e6786767e1ec20985b0435616e24d719eddd19ffc9019e6afb5de9c',
    reviewArea: {
      en: 'Evaluation sample page fields, docId ordering, filter counts and docId offset lookup.',
      zh: '评估样本分页字段、按 docId 排序、过滤计数以及 docId 偏移查找。',
    },
  },
  {
    source: '../db/src/queries/latest-images.ts',
    sourceSha256: 'ea8a86775f1fd406ee1c33a636bb304e4ab886a809e1ba25e5fdae5a0af52318',
    reviewArea: {
      en: 'Latest runtime image row fields and per-configuration selection.',
      zh: '最新运行时镜像行字段和按配置选择逻辑。',
    },
  },
  {
    source: '../db/src/queries/reliability.ts',
    sourceSha256: '9bd9ef9189b0ade3c703471a3461eb561e59ede6686a12a286d1ead0a115d476',
    reviewArea: {
      en: 'Reliability success/total count fields and grouping semantics.',
      zh: '可靠性成功数/总数的字段和分组语义。',
    },
  },
  {
    source: '../db/src/queries/request-timeline.ts',
    // Reviewed for gzip request-timeline storage (migration 017): the reader
    // prefers request_timeline_gz and falls back to legacy JSONB, and logs a
    // stored timeline it cannot read. It returns the same RequestTimeline
    // document; current stored gzip can also stream directly with unchanged
    // CDN headers, bypassing the parsed-object Blob cache to bound memory.
    sourceSha256: '402af0015e52ec3909de1d7af62a46c1b7f91cbc7239260cbffa1a521cf3bf35',
    reviewArea: {
      en: 'Request timeline metadata, request event records, units, and nullable timings.',
      zh: '请求时间线元数据、请求事件记录、单位和可空计时字段。',
    },
  },
  {
    source: '../db/src/queries/server-logs.ts',
    sourceSha256: 'fead36e0c8e39cb48b5e4121e9d3a728aee7604eaa6b357dbe7ad2ec6060b5d0',
    reviewArea: {
      en: 'Log filename discovery, size-capped selected-file reads, bounded chunk metadata, budgeted complete-file search, availability, and legacy-schema fallback.',
      zh: '日志文件名发现、有大小上限的指定文件读取、有界分块元数据、有扫描预算的完整文件搜索、可用性以及旧版 schema 回退行为。',
    },
  },
  {
    source: '../db/src/queries/submissions.ts',
    sourceSha256: '31f258d3f519b366d0cfcfab7e10c2be70b5e50c059ad445b4d9b065182eaa20',
    reviewArea: {
      en: 'Submission summary and daily hardware volume row fields.',
      zh: '提交汇总和每日硬件提交量行字段。',
    },
  },
  {
    source: '../db/src/queries/trace-histograms.ts',
    // Reviewed for gzip request-timeline storage (migration 017): gzip rows
    // stream the same ISL/OSL arrays in Node. Unreadable points are now logged
    // and, as before, omitted. The ID-keyed response shape is unchanged, so
    // the docs stand.
    sourceSha256: '3b33efba5a8a471dd491a050e2755f47156c16239adb05ad02a81ea492459182',
    reviewArea: {
      en: 'Trace histogram input/output token arrays and ID-keyed response shape.',
      zh: '跟踪直方图输入/输出 token 数组和按 ID 索引的响应结构。',
    },
  },
  {
    source: '../db/src/queries/trace-server-metrics.ts',
    sourceSha256: 'fd9e8def06ed2c34716dd9042f673c50615d38d22ed885397a7fd9f020ae98e4',
    reviewArea: {
      en: 'Trace server metric metadata, time-series groups, source labels, and units.',
      zh: '跟踪服务器指标元数据、时间序列分组、来源标签和单位。',
    },
  },
  {
    source: '../db/src/queries/workflow-info.ts',
    sourceSha256: '15cb9dd033efe6d62cf29d674e13c6001c6c11c84a95fd99c43cf5a9656e89c6',
    reviewArea: {
      en: 'Availability rows plus workflow runs, changelogs, configurations, and run coverage responses.',
      zh: '可用配置行以及工作流运行、变更记录、配置和运行覆盖响应。',
    },
  },
] as const satisfies readonly ApiContractSourceDigest[];
