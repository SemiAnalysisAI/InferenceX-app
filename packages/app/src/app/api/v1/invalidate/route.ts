import { NextResponse } from 'next/server';

import { bearerMatches } from '@/lib/api/bearer-auth';

import {
  COLLECTIVEX_CACHE_SCOPE,
  OPERATORX_CACHE_SCOPE,
  VIDEO_CACHE_SCOPE,
  purgeAll,
  purgeCollectiveX,
  purgeOperatorX,
  purgeVideo,
} from '@/lib/cache/api-cache';

import { servedContentBlobKeys } from './served-content';

export async function POST(request: Request) {
  const secret = process.env.INVALIDATE_SECRET;
  const authHeader = request.headers.get('Authorization') ?? '';
  // The shared staging deployment is already protected by Vercel. Its CI
  // caller must present the project-scoped automation bypass before Vercel
  // forwards this header to the route, so a second app secret is redundant.
  // Keep this exception branch-specific; production and every other preview
  // continue to require INVALIDATE_SECRET below.
  const isProtectedStagingRequest =
    process.env.VERCEL_ENV === 'preview' &&
    process.env.VERCEL_GIT_COMMIT_REF === 'staging' &&
    Boolean(request.headers.get('x-vercel-protection-bypass'));

  if (!isProtectedStagingRequest) {
    if (!secret) {
      return new NextResponse('INVALIDATE_SECRET is not set', { status: 500 });
    }
    if (!bearerMatches(authHeader, secret)) {
      return new NextResponse('Unauthorized', { status: 401 });
    }
  }

  // ?scope=collectivex, ?scope=operatorx or ?scope=video purges only that cache
  // scope. The default full purge covers CollectiveX but not OperatorX or video,
  // which only their own publications invalidate. ?immediate=true drops cached
  // responses outright instead of serving them once more while they refresh,
  // for corrections and retractions; a video publication must reach the next
  // read, so that scope always expires at once.
  const params = new URL(request.url).searchParams;
  const scope = params.get('scope');
  if (
    scope &&
    scope !== COLLECTIVEX_CACHE_SCOPE &&
    scope !== OPERATORX_CACHE_SCOPE &&
    scope !== VIDEO_CACHE_SCOPE
  ) {
    return NextResponse.json({ error: 'unknown scope' }, { status: 400 });
  }
  const immediateParam = params.get('immediate');
  if (immediateParam !== null && immediateParam !== 'true' && immediateParam !== 'false') {
    return NextResponse.json({ error: 'immediate must be true or false' }, { status: 400 });
  }
  const immediate = immediateParam === 'true';
  if (scope === COLLECTIVEX_CACHE_SCOPE) {
    purgeCollectiveX({ immediate });
    return NextResponse.json({ invalidated: true, scope, immediate });
  }
  if (scope === OPERATORX_CACHE_SCOPE) {
    await purgeOperatorX({ immediate });
    return NextResponse.json({ invalidated: true, scope, immediate });
  }
  if (scope === VIDEO_CACHE_SCOPE) {
    purgeVideo();
    return NextResponse.json({ invalidated: true, scope, immediate: true });
  }

  purgeAll({ immediate, servedContent: servedContentBlobKeys });
  return NextResponse.json({ invalidated: true, blobPurge: 'scheduled', immediate });
}
