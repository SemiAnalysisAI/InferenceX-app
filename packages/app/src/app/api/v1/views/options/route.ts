import type { NextRequest } from 'next/server';

import { indexAvailability } from '@/lib/benchmarks/availability-index';
import { compactAvailability } from '@/lib/benchmarks/compact-availability';
import { summarizeModelHistory } from '@/lib/benchmarks/model-history-summary';
import { cachedJson } from '@/lib/cache/api-cache';
import { getCachedAvailability } from '@/lib/compare/compare-availability';
import { runViewsRoute, ViewsApiParamError } from '@/lib/views-api/errors';
import { buildOptionsPayload } from '@/lib/views-api/options-view';
import { validateParams as validateViewParams } from '@/lib/views-api/params';
import { VIEW_QUERY_PARAMS } from '@/lib/views-api/registry';

export const dynamic = 'force-dynamic';

async function modelHistories(models: readonly string[]) {
  try {
    const index = indexAvailability(compactAvailability(await getCachedAvailability()));
    return summarizeModelHistory(index, models);
  } catch (error) {
    // The registry-backed options must stay available when the database is not.
    console.warn('[views/options] model history unavailable', error);
    return null;
  }
}

/**
 * GET /api/v1/views/options
 *
 * Discovery endpoint for the views API: every option domain the other
 * `/api/v1/views/*` endpoints accept, and how much history each model has. JSON only.
 */
export function GET(request: NextRequest) {
  return runViewsRoute('options', async () => {
    validateViewParams(request.nextUrl.searchParams, VIEW_QUERY_PARAMS['options']);
    const format = request.nextUrl.searchParams.get('format');
    if (format !== null && format !== 'json') {
      throw new ViewsApiParamError('format', `Unsupported format: ${format}`, ['json']);
    }

    const payload = buildOptionsPayload();
    const histories = await modelHistories(payload.models.map((model) => model.name));
    return cachedJson(
      request,
      {
        view: 'options',
        apiVersion: 'v1',
        params: { format: 'json' },
        ...payload,
        models: payload.models.map((model) => ({
          ...model,
          history: histories?.get(model.name) ?? null,
        })),
      },
      // A failed history read must not be kept for as long as a complete response.
      histories ? undefined : { cacheControl: 'no-store' },
    );
  });
}
