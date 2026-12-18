import { GET as releases } from '@/app/api/v1/framework-releases/route';
import { GET as images } from '@/app/api/v1/latest-images/route';
import { mergeDistinctRows } from '@semianalysisai/inferencex-db/lib/distinct-by';
import { readEachDb } from '@semianalysisai/inferencex-db/lib/payload-db';
import { getImageAgeObservations } from '@semianalysisai/inferencex-db/queries/latest-images';
import {
  imageAgeHistory,
  imageAgeSummary,
  matchesImageFilters,
} from '@/components/latest-image/image-age';
import {
  daysSince,
  earliestSubmission,
  firstSubmissionDates,
  getActualLatestRelease,
  imageRowDisplayModel,
  imageRowScenario,
  isActiveImageRow,
  isOutdated,
  isStaleAgentx,
  resolveSelectedScenario,
  scenarioOptionsForModel,
} from '@/components/latest-image/latest-image-utils';
import type { FrameworkReleases, LatestImageRow } from '@/lib/api/api';
import { cachedJson, cachedQuery } from '@/lib/cache/api-cache';
import { runViewsRoute } from '@/lib/views-api/errors';
import {
  parseDateParam,
  parseEnumParam,
  parseFreeListParam,
  resolveModelParam,
  validateParams as validateViewParams,
} from '@/lib/views-api/params';
import { VIEW_QUERY_PARAMS } from '@/lib/views-api/registry';
import { readResponse, sourceRequest } from '@/lib/views-api/source';
import type { NextRequest } from 'next/server';
export const dynamic = 'force-dynamic';
const readHistory = cachedQuery(
  async (asOf: string) =>
    mergeDistinctRows(await readEachDb((sql) => getImageAgeObservations(sql, asOf))),
  'image-age-observations-v1',
  { blobOnly: true },
);
export function GET(request: NextRequest) {
  return runViewsRoute('current-inferencex-image', async () => {
    validateViewParams(request.nextUrl.searchParams, VIEW_QUERY_PARAMS['current-inferencex-image']);
    const s = request.nextUrl.searchParams;
    const requestedModel = s.get('model')?.trim().toLowerCase() || 'all';
    const precision = s.get('precision')?.trim().toLowerCase() || 'all';
    const spec = s.get('spec')?.trim().toLowerCase() || 'all';
    const hardware = s.get('hardware')?.trim().toLowerCase() || 'all';
    const nodeType = parseEnumParam(
      s.get('nodeType'),
      'nodeType',
      ['all', 'single', 'disagg'],
      'all',
    );
    const frameworks = parseFreeListParam(s.get('frameworks'));
    const asOf = parseDateParam(s.get('asOf'), 'asOf') ?? new Date().toISOString().slice(0, 10);
    const includeHistory =
      parseEnumParam(s.get('includeHistory'), 'includeHistory', ['true', 'false'], 'false') ===
      'true';
    const imagesResponse = await images(sourceRequest(request, '/api/v1/latest-images'));
    const releasesResponse = await releases(sourceRequest(request, '/api/v1/framework-releases'));
    const [raw, releaseData] = await Promise.all([
      readResponse<LatestImageRow[]>(imagesResponse),
      readResponse<FrameworkReleases>(releasesResponse),
    ]);
    const active = raw.filter(isActiveImageRow);
    // The image catalog also exposes new model names before they enter the registry.
    const model =
      requestedModel === 'all'
        ? 'all'
        : (active.map(imageRowDisplayModel).find((name) => name.toLowerCase() === requestedModel) ??
          resolveModelParam(requestedModel).displayName);
    const scenarios = scenarioOptionsForModel(active, model);
    const scenario = resolveSelectedScenario(
      scenarios,
      s.get('scenario') ?? s.get('sequence') ?? 'agentic-traces',
    );
    const filters = { model, precision, spec, hardware, nodeType, frameworks, sequence: scenario };
    const firstSubmitted = firstSubmissionDates(raw);
    const rows = active
      .filter((row) => matchesImageFilters(row, filters))
      .toSorted((a, b) => a.date.localeCompare(b.date))
      .map((row) => {
        const ageDays = daysSince(row.date, new Date(`${asOf}T00:00:00Z`));
        const release = getActualLatestRelease(row.framework, releaseData);
        return {
          ...row,
          displayModel: imageRowDisplayModel(row),
          scenario: imageRowScenario(row),
          sequence: imageRowScenario(row),
          ageDays,
          actualLatest: release?.tag ?? null,
          outdated: isOutdated(row.image, release, earliestSubmission(firstSubmitted, row)),
          staleAgentx: isStaleAgentx(row.benchmark_type, ageDays),
        };
      });
    const observations = includeHistory ? await readHistory(asOf) : [];
    const history = includeHistory ? imageAgeHistory(rows, observations, asOf) : undefined;
    return cachedJson(request, {
      apiVersion: 'v1',
      view: 'current-inferencex-image',
      params: { ...filters, scenario, asOf, includeHistory },
      options: { scenarios, sequences: scenarios },
      rows,
      releases: releaseData,
      ageSummary: imageAgeSummary(rows, asOf),
      ...(history ? { ageHistory: history } : {}),
      ageMethodology: {
        percentile: 'nearest-rank',
        unit: 'days',
        basis: 'last-successful-image-bearing-submission',
        cohort: 'currently-active-models-and-scenarios',
        historyDays: 90,
      },
    });
  });
}
