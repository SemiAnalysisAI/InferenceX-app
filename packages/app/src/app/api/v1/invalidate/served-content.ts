import { readEachDb } from '@semianalysisai/inferencex-db/lib/payload-db';
import { getServedRequestTimelineSha256s } from '@semianalysisai/inferencex-db/queries/request-timeline';

import { contentBlobKey } from '@/lib/cache/content-blob';

import { CACHE_KEY_PREFIX, CHARTS_CACHE_KEY_PREFIX } from '../request-chart-data/route';
import { CACHE_KEY_PREFIX as LANES_CACHE_KEY_PREFIX } from '../request-timeline-lanes/route';
import { STORED_GZIP_NAMESPACE } from '../request-timeline/route';

const TIMELINE_NAMESPACES = [
  STORED_GZIP_NAMESPACE,
  LANES_CACHE_KEY_PREFIX,
  CACHE_KEY_PREFIX,
  CHARTS_CACHE_KEY_PREFIX,
];

/**
 * Keys of the content blobs that the routes can still redirect to. A correction does not make them
 * wrong, because the key holds the digest of their source, and the largest take up to 30 s each to
 * compute again.
 */
export async function servedContentBlobKeys(): Promise<ReadonlySet<string>> {
  const parts = await readEachDb(getServedRequestTimelineSha256s);
  return new Set(
    parts
      .flat()
      .flatMap((sha256) =>
        TIMELINE_NAMESPACES.map((namespace) => contentBlobKey(namespace, sha256)),
      ),
  );
}
