import { Model } from '../catalog/data-mappings';
import { FEATURED_MODEL_PAGES, getDashboardRoute } from './dashboard-routes';
import { PAST_RUN_DATE, UNOFFICIAL_RUN_QUERY_KEYS } from './inference-model-redirects';

/** The options that links to these pages carry. Next needs each query key by name. */
const LINK_KEYS = ['c_ivmin', 'e_bench', 'g_rundate', 'i_prec', 'i_seq'] as const;

/**
 * Share links name their model, except those from before 2026-12-31, which left out the default of
 * that time. The proxy adds the older defaults to calculator links (see `pastDefaultsRedirectUrl`),
 * and bare Inference links have their own rules.
 */
export const UNNAMED_MODEL_REDIRECTS = FEATURED_MODEL_PAGES.filter(
  (page) => page !== 'inference',
).flatMap((page) =>
  ['', '/zh'].flatMap((locale) => {
    const source = `${locale}${getDashboardRoute(page).path}`;
    return LINK_KEYS.map((key) => ({
      source,
      destination: `${source}?g_model=${Model.DeepSeek_V4_Pro}`,
      permanent: false,
      has: [{ type: 'query' as const, key }],
      missing: [
        { type: 'query' as const, key: 'g_model' },
        ...UNOFFICIAL_RUN_QUERY_KEYS.map((name) => ({ type: 'query' as const, key: name })),
        ...(page === 'calculator' ? [PAST_RUN_DATE] : []),
      ],
    }));
  }),
);
