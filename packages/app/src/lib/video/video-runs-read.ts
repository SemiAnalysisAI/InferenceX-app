import { NextRequest } from 'next/server';
import { SITE_URL } from '@semianalysisai/inferencex-constants';
import { GET as videoRuns } from '@/app/api/video-runs/route';
import { historyIncomplete, type VideoHistoryPage } from '@/components/video-benchmark/history';
import { ViewsUpstreamError } from '@/lib/views-api/upstream-error';

/** The read-only transport the dashboard uses, called in process. */
export function videoRunsRead(params: Record<string, string>) {
  const url = new URL('/api/video-runs', SITE_URL);
  url.search = new URLSearchParams(params).toString();
  return videoRuns(new NextRequest(url));
}

/**
 * The History page a server read returned. A partial page fails like an unreadable one, so no
 * server reader presents, seeds or scores it as the published History.
 */
export async function publishedHistoryPage(response: Response): Promise<VideoHistoryPage> {
  if (historyIncomplete(response))
    throw new ViewsUpstreamError(502, 'Published history incomplete');
  if (!response.ok) throw new ViewsUpstreamError(response.status);
  return (await response.json()) as VideoHistoryPage;
}
