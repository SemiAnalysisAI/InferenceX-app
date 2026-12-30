import { FAVORITE_PRESETS } from '../../components/favorites/favorite-presets';
import { getDashboardRoute } from './dashboard-routes';
import { inferenceChartPath } from './inference-model-slug';

/** Preset links open the page of their own model, not of the featured one. */
export const INFERENCE_PRESET_REDIRECTS = FAVORITE_PRESETS.flatMap(({ id, config }) =>
  ['', '/zh'].map((locale) => ({
    source: `${locale}${getDashboardRoute('inference').path}`,
    has: [{ type: 'query' as const, key: 'preset', value: id }],
    destination: `${locale}${inferenceChartPath(config.model)}`,
    permanent: false as const,
  })),
);
