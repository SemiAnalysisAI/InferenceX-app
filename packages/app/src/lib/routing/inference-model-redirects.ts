import { getDashboardRoute } from './dashboard-routes';
import { INFERENCE_MODEL_ALIASES } from './inference-model-slug';

interface InferenceModelAliasRedirect {
  source: string;
  destination: string;
  permanent: true;
}

const { path, legacyPath } = getDashboardRoute('inference');

/**
 * Query keys that load an unofficial run overlay. The overlay picks its own model on the client,
 * so the bare URL must not redirect to the featured model's path. Next matches `key` exactly, so
 * the spellings the overlay provider accepts are listed here.
 */
export const UNOFFICIAL_RUN_QUERY_KEYS = [
  'unofficialRun',
  'unofficialRuns',
  'unofficialrun',
  'unofficialruns',
] as const;

/** A run date from when another model was the default. */
export const PAST_RUN_DATE = {
  type: 'query',
  key: 'g_rundate',
  value: '(?:2025-|2026-0|2026-10-[0-2]).*',
} as const;

/**
 * The bare-URL redirect skips queries that name a model, load an unofficial run, open a
 * measured-power view or pin a run date from when another model was the default (see
 * `pastDefaultsRedirectUrl`). Next matches each `value` against the whole query value.
 */
export const DEFAULT_INFERENCE_REDIRECT_MISSING: readonly {
  type: 'query';
  key: string;
  value?: string;
}[] = [
  { type: 'query', key: 'g_model' },
  ...UNOFFICIAL_RUN_QUERY_KEYS.map((key) => ({ type: 'query' as const, key })),
  { type: 'query', key: 'i_metric', value: 'y_measured[A-Za-z]+' },
  { type: 'query', key: 'i_power', value: '(?:.*,)?(?:certified|legacy)(?:,.*)?' },
  PAST_RUN_DATE,
];

export const INFERENCE_MODEL_ALIAS_REDIRECTS: readonly InferenceModelAliasRedirect[] =
  Object.entries(INFERENCE_MODEL_ALIASES).flatMap(([alias, canonical]) =>
    ['', '/zh'].flatMap((locale) =>
      [path, legacyPath].map((source) => ({
        source: `${locale}${source}/${alias}`,
        destination: `${locale}${path}/${canonical}`,
        permanent: true as const,
      })),
    ),
  );
