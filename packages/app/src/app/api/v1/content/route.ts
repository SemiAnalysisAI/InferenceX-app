import { contentParams, publicContent } from '@/lib/api/public-content';
import { publicApiError, PUBLIC_API_ERRORS } from '@/lib/api/public-api-errors';
import { SITE_HEADERS } from '@/lib/api/site-params';
import { runViewsRoute } from '@/lib/views-api/errors';

export function GET(request: Request): Promise<Response> {
  return runViewsRoute('content', async () => {
    const params = contentParams(new URL(request.url).searchParams);
    const entries = await publicContent(params);
    if (params.path && entries.length === 0) return publicApiError(PUBLIC_API_ERRORS.notFound, 404);
    return Response.json({ params, entries }, { headers: SITE_HEADERS });
  });
}
