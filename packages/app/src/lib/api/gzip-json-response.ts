export const GZIP_JSON_CONTENT_TYPE = 'application/gzip';

/** `redirect=0` makes a route serve the body itself instead of redirecting to its Blob copy. */
export const REDIRECT_PARAM = 'redirect';

export function unpackJsonResponse(response: Response): Response {
  const gzipBody = response.headers.get('Content-Type')?.startsWith(GZIP_JSON_CONTENT_TYPE)
    ? response.body
    : null;
  return gzipBody ? new Response(gzipBody.pipeThrough(new DecompressionStream('gzip'))) : response;
}

export function readJsonResponse(response: Response): Promise<unknown> {
  return unpackJsonResponse(response).json();
}
