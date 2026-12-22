import { apiOperations, OPENAPI_DOCUMENT_URL } from '@/lib/api/api-documentation';
import { publicPages } from '@/lib/api/public-pages';
import { siteLocale, SITE_HEADERS } from '@/lib/api/site-params';
import { runViewsRoute } from '@/lib/views-api/errors';

export function GET(request: Request): Promise<Response> {
  return runViewsRoute('site', () => {
    const locale = siteLocale(new URL(request.url).searchParams, []);
    // Project only the public documentation registry, never the internal route ledger.
    const operations = apiOperations.map(({ id, path, summary, parameters }) => ({
      id,
      path,
      summary: summary[locale],
      parameters: parameters.map(({ name }) => name),
    }));
    return Promise.resolve(
      Response.json(
        {
          params: { locale },
          openapi: OPENAPI_DOCUMENT_URL,
          pages: publicPages,
          operations,
        },
        { headers: SITE_HEADERS },
      ),
    );
  });
}
