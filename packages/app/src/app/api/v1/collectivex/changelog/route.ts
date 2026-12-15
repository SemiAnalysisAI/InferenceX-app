import { type NextRequest, NextResponse } from 'next/server';

import { parseCollectiveXVersion } from '@semianalysisai/inferencex-db/collectivex/types';
import { FIXTURES_MODE, getCollectiveXWriteDb } from '@semianalysisai/inferencex-db/connection';
import { listCollectiveXChangelog } from '@semianalysisai/inferencex-db/queries/collectivex';

import { cachedJson, collectiveXCacheTag } from '@/lib/cache/api-cache';
import { collectiveXChangelogForWorkload } from '@/components/collectivex/data';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  const version = parseCollectiveXVersion(request.nextUrl.searchParams.get('version') ?? '');
  if (!version) {
    return NextResponse.json({ error: 'Unknown version' }, { status: 400 });
  }
  const workload = request.nextUrl.searchParams.get('workload');
  if (workload !== null && !workload.trim()) {
    return NextResponse.json({ error: 'Empty workload' }, { status: 400 });
  }
  if (FIXTURES_MODE) return cachedJson(request, { version, entries: [] });

  try {
    const entries = await listCollectiveXChangelog(getCollectiveXWriteDb(), version);
    return cachedJson(
      request,
      { version, entries: collectiveXChangelogForWorkload(entries, workload) },
      { tag: collectiveXCacheTag() },
    );
  } catch (error) {
    console.error('Error listing the CollectiveX changelog:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
