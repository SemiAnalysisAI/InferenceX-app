import {
  MODEL_REGISTRY,
  MODELS_WITHOUT_RESULTS,
  type ModelName,
} from '@semianalysisai/inferencex-constants';

import { getDashboardRoute } from './dashboard-routes';

interface ModelWithoutResultsRedirect {
  source: string;
  destination: string;
  permanent: false;
}

const TAB_PATHS = (['inference', 'calculator', 'historical'] as const).map(
  (tab) => getDashboardRoute(tab).path,
);

/**
 * Search engines list result pages for models that have no results, so these addresses open the
 * model's article. Temporary, because the pages come back with the first published result.
 */
export const MODELS_WITHOUT_RESULTS_REDIRECTS: readonly ModelWithoutResultsRedirect[] = [
  ...MODELS_WITHOUT_RESULTS,
].flatMap((model) => {
  const { slug } = MODEL_REGISTRY[model as ModelName];
  return ['', '/zh'].flatMap((locale) =>
    [
      ...TAB_PATHS.map((path) => `${path}/${slug}`),
      `/rankings/:kind-for-${slug}`,
      `/run/${slug}-on-:chip`,
    ].map((source) => ({
      source: `${locale}${source}`,
      destination: `${locale}/model/${slug}`,
      permanent: false as const,
    })),
  );
});
