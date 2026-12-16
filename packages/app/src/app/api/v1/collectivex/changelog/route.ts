import { type NextRequest, NextResponse } from 'next/server';

import { parseCollectiveXVersion } from '@semianalysisai/inferencex-db/collectivex/types';
import { FIXTURES_MODE, getCollectiveXWriteDb } from '@semianalysisai/inferencex-db/connection';
import { listCollectiveXChangelog } from '@semianalysisai/inferencex-db/queries/collectivex';

import { cachedJson, collectiveXCacheTag } from '@/lib/cache/api-cache';
import { COLLECTIVEX_READER_VERSION } from '@/components/collectivex/types';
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
    const rows = await listCollectiveXChangelog(getCollectiveXWriteDb(), version);
    const selected = collectiveXChangelogForWorkload(rows, workload);
    // For reader-aware clients, null certifies that recovery ran but found no model.
    const current = request.nextUrl.searchParams.get('v') === String(COLLECTIVEX_READER_VERSION);
    const entries = current
      ? selected.map((entry) => ({
          ...entry,
          changes: entry.changes.map((change) => ({
            ...change,
            workload: change.workload ?? null,
          })),
        }))
      : selected;
    return cachedJson(request, { version, entries }, { tag: collectiveXCacheTag() });
  } catch (error) {
    console.error('Error listing the CollectiveX changelog:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
