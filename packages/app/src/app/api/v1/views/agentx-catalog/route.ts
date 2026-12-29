import type { NextRequest } from 'next/server';

import { getAgenticCatalogGroups } from '@/lib/agentx/agentic-catalog';
import { cachedJson } from '@/lib/cache/api-cache';
import { runViewsRoute } from '@/lib/views-api/errors';
import { validateParams } from '@/lib/views-api/params';
import { VIEW_QUERY_PARAMS } from '@/lib/views-api/registry';

export const dynamic = 'force-dynamic';

/** The configurations with AgentX traces, grouped by model as on the drill-down index page. */
export function GET(request: NextRequest): Promise<Response> {
  return runViewsRoute('agentx-catalog', async () => {
    validateParams(request.nextUrl.searchParams, VIEW_QUERY_PARAMS['agentx-catalog']);
    const groups = await getAgenticCatalogGroups();
    return cachedJson(request, {
      view: 'agentx-catalog',
      apiVersion: 'v1',
      params: {},
      groups,
      configCount: groups.reduce((sum, group) => sum + group.cards.length, 0),
      pointCount: groups.reduce((sum, group) => sum + group.totalPoints, 0),
    });
  });
}
