import type { NextRequest } from 'next/server';

import { API_BASE_URL } from '@/lib/api/api-documentation-base';
import { withholdsLayout } from '@/lib/benchmarks/partner-preview';
import { getPayloadDb } from '@semianalysisai/inferencex-db/lib/payload-db';
import { getReproduceSource } from '@semianalysisai/inferencex-db/queries/reproduce';

import { cachedQuery } from '@/lib/cache/api-cache';
import { buildAgentDeployInstructions } from '@/lib/reproduce/agent-deploy-instructions';
import { canReproduce } from '@/lib/reproduce/gpu-vendor';
import { buildLaunchCommand } from '@/lib/reproduce/launch-command';
import { buildReproduceEnvironment } from '@/lib/reproduce/reproduce-environment';
import { pointFromReproducePayload } from '@/lib/reproduce/reproduce-link';
import { buildReproducePayload, type ReproducePayload } from '@/lib/reproduce/reproduce-payload';
import { runViewsRoute } from '@/lib/views-api/errors';
import { parseBoolParam } from '@/lib/views-api/params';

import { idQueryRoute } from '../id-routes';

export const dynamic = 'force-dynamic';

const getCachedReproduce = cachedQuery(async (id: number): Promise<ReproducePayload | null> => {
  const source = await getReproduceSource(await getPayloadDb(id), id);
  return source && !withholdsLayout(source.row.model) ? buildReproducePayload(id, source) : null;
}, 'reproduce-v2');

/** What the dashboard's Reproduce drawer shows; null where it offers no drawer. */
function drawerFields(payload: ReproducePayload, prompt: boolean) {
  const point = pointFromReproducePayload(payload);
  if (!canReproduce(point)) {
    return { command: null, environment: null, ...(prompt ? { prompt: null } : {}) };
  }
  const command = buildLaunchCommand(payload.logs, point.image ?? null);
  return {
    command,
    environment: buildReproduceEnvironment(point, payload),
    ...(prompt
      ? {
          prompt: buildAgentDeployInstructions({ point, payload, command, origin: API_BASE_URL }),
        }
      : {}),
  };
}

const reader = (prompt: boolean) =>
  idQueryRoute({
    logLabel: 'reproduce record',
    fetch: async (id) => {
      const payload = await getCachedReproduce(id);
      return payload && { ...payload, ...drawerFields(payload, prompt) };
    },
  });

/**
 * GET /api/v1/reproduce?id=N[&prompt=1]. Stored config, producing run, launch facts from the
 * point's logs, and the launch command and environment derived from them.
 */
export function GET(request: NextRequest): Promise<Response> {
  return runViewsRoute('reproduce', () => {
    const prompt = parseBoolParam(request.nextUrl.searchParams.get('prompt'), 'prompt', false);
    return reader(prompt)(request);
  });
}
