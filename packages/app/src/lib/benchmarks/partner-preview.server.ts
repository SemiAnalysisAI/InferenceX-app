import { getPayloadDb } from '@semianalysisai/inferencex-db/lib/payload-db';
import { getBenchmarkModel } from '@semianalysisai/inferencex-db/queries/benchmark-model';

import { withholdsLayout } from './partner-preview';

/**
 * Whether the logs and telemetry of a point would reveal an unpublished deployment.
 * Not cached: an id read before its ingest must not stay public.
 */
export async function withholdsPointLayout(id: number): Promise<boolean> {
  const model = await getBenchmarkModel(await getPayloadDb(id), id);
  return model !== null && withholdsLayout(model);
}
