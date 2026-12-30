import { type NextRequest, NextResponse } from 'next/server';

import { compactDataset } from '@semianalysisai/inferencex-db/collectivex/compact';
import {
  type CollectiveXDataset,
  parseCollectiveXVersion,
} from '@semianalysisai/inferencex-db/collectivex/types';
import { FIXTURES_MODE, getCollectiveXWriteDb } from '@semianalysisai/inferencex-db/connection';
import {
  getCollectiveXDataset,
  getCompactCollectiveXRun,
} from '@semianalysisai/inferencex-db/queries/collectivex';

import { cachedJson, collectiveXCacheTag, storedBrotliJson } from '@/lib/cache/api-cache';
import { loadFixture } from '@/lib/testing/test-fixtures';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  const version = parseCollectiveXVersion(request.nextUrl.searchParams.get('version') ?? '');
  if (!version) {
    return NextResponse.json({ error: 'Unknown version' }, { status: 400 });
  }
  // The dashboard's own encoding of the same dataset (see expandDataset).
  const compact = request.nextUrl.searchParams.get('format') === 'compact';
  if (FIXTURES_MODE) {
    const fixture = loadFixture<CollectiveXDataset>('collectivex-latest');
    return cachedJson(request, compact ? compactDataset(fixture) : fixture);
  }

  try {
    // The primary, so a response cached right after an ingest's purge is never a stale replica read.
    const db = getCollectiveXWriteDb();
    const options = { tag: collectiveXCacheTag() };
    const stored = compact ? await getCompactCollectiveXRun(db, version) : null;
    if (stored) return storedBrotliJson(request, stored, options);
    const dataset = await getCollectiveXDataset(db, version);
    if (dataset === null) return NextResponse.json({ error: 'Not found' }, { status: 404 });
    return cachedJson(request, compact ? compactDataset(dataset) : dataset, options);
  } catch (error) {
    console.error('Error fetching CollectiveX latest run:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
