import {
  type DrafterVariant,
  isScenarioKey,
  modelDrafterVariants,
} from '@semianalysisai/inferencex-constants';

import {
  parsePowerValidityFilter,
  type PowerValidityFilter,
} from '@/lib/benchmarks/benchmark-power-validity';
import { PUBLIC_API_ERRORS, type PublicApiErrorDetail } from '@/lib/api/public-api-errors';
import { MODEL_DISPLAY_NAMES, resolveModelName } from '@/lib/catalog/model-name-resolver';

/** The 400 body for an unknown `model=` names the parameter and the canonical display names. */
export const UNKNOWN_MODEL_DETAIL: PublicApiErrorDetail = {
  param: 'model',
  allowed: MODEL_DISPLAY_NAMES,
};

/** Every 400 message `/api/v1/benchmarks` can return, in the order the route checks them. */
export const BENCHMARK_REQUEST_ERRORS = {
  unknownModel: PUBLIC_API_ERRORS.unknownModel,
  invalidDate: PUBLIC_API_ERRORS.invalidDate,
  invalidExact: 'exact must be true or false',
  invalidRunId: 'runId must be a nonzero integer run ID',
  invalidExactRun: 'exactRun must be true or false',
  exactRunWithoutRunId: 'exactRun=true requires runId',
  unknownView: 'Unknown view',
  unknownScenario: 'Unknown calculator scenario',
  unknownSequence: 'Unknown calculator sequence',
  unknownPowerValid: 'Unknown powerValid filter',
  powerValidWithCalculator: 'powerValid cannot be combined with view=calculator',
  unknownDrafter: 'Unknown engine for this model',
} as const;

export interface BenchmarkRequestParams {
  dbModelKeys: string[];
  /** YYYY-MM-DD, or undefined for the latest snapshot. */
  date: string | undefined;
  exact: boolean;
  runId: string | undefined;
  exactRun: boolean;
  view: 'calculator' | undefined;
  /** Set only for view=calculator. */
  scenario: string;
  powerValid: PowerValidityFilter | null;
  /** The drafter whose rows to keep, or null for every row. */
  drafter: DrafterVariant | null;
}

export type BenchmarkRequestParseResult =
  | { ok: true; params: BenchmarkRequestParams }
  | { ok: false; error: string; detail?: PublicApiErrorDetail };

const ISO_DATE = /^(?<year>\d{4})-(?<month>\d{2})-(?<day>\d{2})$/u;

const fail = (error: string): BenchmarkRequestParseResult => ({ ok: false, error });

/** A real calendar date Postgres accepts as `::date` (year 0001-9999). */
export function isCalendarDate(value: string): boolean {
  const groups = ISO_DATE.exec(value)?.groups;
  if (!groups) return false;
  const year = Number(groups.year);
  const month = Number(groups.month);
  const day = Number(groups.day);
  if (year < 1 || month < 1 || month > 12 || day < 1) return false;
  const lastDay = new Date(Date.UTC(2000, month, 0)).getUTCDate();
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  return day <= (month === 2 && !leap ? 28 : lastDay);
}

/**
 * Published run ID small enough to survive the query's `Number()` conversion. Results published
 * outside GitHub Actions have a negative one.
 */
export function isRunId(value: string): boolean {
  return /^-?[1-9]\d{0,15}$/u.test(value) && Number.isSafeInteger(Number(value));
}

/** `'true'`/`'false'` → boolean, absent → false, anything else → undefined. */
function parseFlag(value: string | null): boolean | undefined {
  if (value === null || value === 'false') return false;
  if (value === 'true') return true;
  return undefined;
}

/**
 * Validate `/api/v1/benchmarks` query parameters before any database call, so
 * a malformed value is a 400 instead of a Postgres cast error and a 500.
 * Unknown parameters are ignored. An empty `date=` means the latest snapshot.
 * `model` accepts every form `resolveModelName` does.
 */
export function parseBenchmarkRequest(search: URLSearchParams): BenchmarkRequestParseResult {
  const model = resolveModelName(search.get('model') ?? '');
  if (!model) {
    return {
      ok: false,
      error: BENCHMARK_REQUEST_ERRORS.unknownModel,
      detail: UNKNOWN_MODEL_DETAIL,
    };
  }
  const dbModelKeys = [...model.dbModelKeys];

  const date = search.get('date') || undefined;
  if (date !== undefined && !isCalendarDate(date))
    return fail(BENCHMARK_REQUEST_ERRORS.invalidDate);

  const exact = parseFlag(search.get('exact'));
  if (exact === undefined) return fail(BENCHMARK_REQUEST_ERRORS.invalidExact);

  const runIdParam = search.get('runId');
  if (runIdParam !== null && !isRunId(runIdParam))
    return fail(BENCHMARK_REQUEST_ERRORS.invalidRunId);
  const runId = runIdParam ?? undefined;

  const exactRun = parseFlag(search.get('exactRun'));
  if (exactRun === undefined) return fail(BENCHMARK_REQUEST_ERRORS.invalidExactRun);
  if (exactRun && runId === undefined) return fail(BENCHMARK_REQUEST_ERRORS.exactRunWithoutRunId);

  const viewParam = search.get('view');
  if (viewParam !== null && viewParam !== 'calculator') {
    return fail(BENCHMARK_REQUEST_ERRORS.unknownView);
  }
  const view = viewParam ?? undefined;

  const scenario = search.get('scenario') ?? search.get('sequence') ?? '';
  if (view === 'calculator' && !isScenarioKey(scenario)) {
    return fail(
      search.has('sequence') && !search.has('scenario')
        ? BENCHMARK_REQUEST_ERRORS.unknownSequence
        : BENCHMARK_REQUEST_ERRORS.unknownScenario,
    );
  }

  const powerValid = parsePowerValidityFilter(search.get('powerValid'));
  if (powerValid === undefined) return fail(BENCHMARK_REQUEST_ERRORS.unknownPowerValid);
  // The calculator cache stores rows already trimmed to an allowlist that
  // excludes power_valid, so post-cache filtering cannot work there.
  if (view === 'calculator' && powerValid !== null) {
    return fail(BENCHMARK_REQUEST_ERRORS.powerValidWithCalculator);
  }

  // Without `drafter` the route returns every row, as it does for any model.
  const drafterParam = search.get('engine');
  let drafter: DrafterVariant | null = null;
  if (drafterParam !== null) {
    const variants = modelDrafterVariants(model.displayName);
    drafter = variants.find((v) => v.id === drafterParam) ?? null;
    if (!drafter) {
      return {
        ok: false,
        error: BENCHMARK_REQUEST_ERRORS.unknownDrafter,
        detail: { param: 'engine', allowed: variants.map((v) => v.id) },
      };
    }
  }

  return {
    ok: true,
    params: {
      dbModelKeys,
      date,
      exact,
      runId,
      exactRun,
      view,
      scenario: view === 'calculator' ? scenario : '',
      powerValid,
      drafter,
    },
  };
}
