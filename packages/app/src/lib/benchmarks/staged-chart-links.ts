import {
  DB_MODEL_TO_DISPLAY,
  drafterVariantClaims,
  modelDrafterVariants,
  rowToScenario,
} from '@semianalysisai/inferencex-constants';
import type { StagedChartScope } from '@semianalysisai/inferencex-db/queries/staged-chart-links';

import { makeRunComparisonEntry } from '@/components/inference/utils/comparisonEntry';
import { buildAvailabilityHwKey } from '@/lib/charts/chart-utils';
import { getDashboardRoute } from '@/lib/routing/dashboard-routes';

export interface StagedChartLink {
  label: string;
  url: string;
}

export function buildStagedChartLinks(
  origin: string,
  runId: string,
  scopes: readonly StagedChartScope[],
): StagedChartLink[] {
  if (!/^[1-9]\d*$/u.test(runId)) throw new Error('A positive run ID is required');
  const links = new Map<string, StagedChartLink>();
  for (const scope of scopes) {
    const model = DB_MODEL_TO_DISPLAY[scope.model];
    const sequence = rowToScenario(scope);
    if (!model || !sequence) {
      throw new Error(
        `Unsupported staged chart scope: ${scope.model}/${scope.benchmark_type}/${scope.isl}/${scope.osl}`,
      );
    }
    const hardware = buildAvailabilityHwKey(
      scope.hardware,
      scope.framework,
      scope.spec_method,
      scope.disagg,
      scope.benchmark_type,
    );
    const params = new URLSearchParams({
      g_model: model,
      i_seq: sequence,
      i_prec: scope.precision,
      i_gpus: hardware,
      i_dates: makeRunComparisonEntry(scope.date, runId),
      i_linelabel: '1',
      i_xmode: 'interactivity',
      i_metric: 'y_tpPerGpu',
    });
    // A model split by engine opens on its first variant's graph, which hides the other's rows.
    const variants = modelDrafterVariants(model);
    const graph =
      variants.find((v) => drafterVariantClaims(v, scope.spec_method, scope.framework)) ??
      variants[0];
    if (graph && graph !== variants[0]) params.set('g_engine', graph.id);
    const url = `${origin.replace(/\/+$/u, '')}${getDashboardRoute('inference').path}?${params}`;
    links.set(url, {
      label: [model, graph?.label, sequence, scope.precision.toUpperCase(), hardware, scope.date]
        .filter(Boolean)
        .join(' · '),
      url,
    });
  }
  return [...links.values()].toSorted((a, b) => a.label.localeCompare(b.label));
}
