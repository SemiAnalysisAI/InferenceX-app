import { NextResponse } from 'next/server';

import {
  createAdminSql,
  refreshLatestBenchmarks,
} from '@semianalysisai/inferencex-db/etl/db-utils';
import {
  persistManualHtx301Ingest,
  prepareManualHtx301Ingest,
} from '@semianalysisai/inferencex-db/manual-htx301-ingest';

import { purgeAll } from '@/lib/api-cache';
import { bearerMatches } from '@/lib/bearer-auth';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const MAX_BODY_BYTES = 1024 * 1024;

export async function POST(request: Request) {
  const secret = process.env.HTX301_INGEST_SECRET;
  const authHeader = request.headers.get('authorization') ?? '';
  if (!secret || !bearerMatches(authHeader, secret)) {
    return new NextResponse('Unauthorized', { status: 401 });
  }

  if (request.headers.get('content-type')?.split(';', 1)[0].trim() !== 'application/json') {
    return NextResponse.json({ error: 'content type must be application/json' }, { status: 415 });
  }

  const contentLength = Number(request.headers.get('content-length') ?? '0');
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    return NextResponse.json({ error: 'payload too large' }, { status: 413 });
  }

  let rawBody: string;
  try {
    rawBody = await request.text();
  } catch {
    return NextResponse.json({ error: 'invalid request body' }, { status: 400 });
  }
  if (Buffer.byteLength(rawBody, 'utf8') > MAX_BODY_BYTES) {
    return NextResponse.json({ error: 'payload too large' }, { status: 413 });
  }

  let raw: unknown;
  try {
    raw = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: 'invalid json' }, { status: 400 });
  }

  const prepared = prepareManualHtx301Ingest(raw);
  if (!prepared.ok) {
    return NextResponse.json(
      { error: 'invalid HTX301 ingest payload', detail: prepared.error },
      { status: 400 },
    );
  }

  let sql: ReturnType<typeof createAdminSql>;
  try {
    sql = createAdminSql({ max: 1, onnotice: () => {} });
  } catch (error) {
    console.error('HTX301 ingest database configuration failed:', error);
    return NextResponse.json({ error: 'ingest unavailable' }, { status: 503 });
  }

  try {
    const result = await persistManualHtx301Ingest(sql, prepared.value);
    // These run after the transaction. If either fails, the client receives a
    // retryable 500; the idempotent retry repeats both operations safely.
    await refreshLatestBenchmarks(sql);
    await purgeAll();
    return NextResponse.json(
      {
        bundle_id: result.bundleId,
        already_ingested: result.alreadyIngested,
        workflow_run_id: result.workflowRunId,
        points: result.pointCount,
      },
      { status: result.alreadyIngested ? 200 : 201 },
    );
  } catch (error) {
    console.error('HTX301 ingest failed:', error);
    return NextResponse.json({ error: 'ingest failed' }, { status: 500 });
  } finally {
    await sql.end();
  }
}

export const HTX301_INGEST_MAX_BODY_BYTES = MAX_BODY_BYTES;
