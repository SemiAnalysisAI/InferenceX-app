import { gzipSync } from 'node:zlib';
import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi, mock } from 'bun:test';
import { mocked } from '@/test/helpers';

mock.module('@/lib/cache/content-blob', () => ({
  contentBlobKey: (namespace: string, sha256: string) => `${namespace}/${sha256}.json.gz`,
  contentBlobRedirect: vi.fn(),
  cachedJsonPiecesStoringContentBlob: vi.fn((_request: Request, pieces: Iterable<string>) =>
    Promise.resolve(new Response([...pieces].join(''))),
  ),
}));
mock.module('@semianalysisai/inferencex-db/connection', () => ({ getDb: () => ({}) }));
mock.module('@semianalysisai/inferencex-db/queries/request-timeline', () => ({
  getStoredRequestTimelineGz: vi.fn(),
  getRequestTimeline: vi.fn(),
}));

import type { RequestTimeline } from '@semianalysisai/inferencex-db/etl/compute-request-timeline';
import {
  getRequestTimeline,
  getStoredRequestTimelineGz,
} from '@semianalysisai/inferencex-db/queries/request-timeline';
import { timelineLanesWire } from '@/components/inference/agentic-point/timeline-test-helpers';
import { cachedJsonPiecesStoringContentBlob, contentBlobRedirect } from '@/lib/cache/content-blob';
import { GET } from './route';

const get = (query: string) =>
  GET(new NextRequest(`http://localhost/api/v1/request-timeline-lanes${query}`));

const timeline: RequestTimeline = {
  version: 6,
  startNs: 1,
  endNs: 2,
  durationS: 1,
  requests: [0, 1, 2].map((index) => ({
    cid: 'conversation',
    ri: index % 2,
    ti: index,
    wid: 'worker',
    ad: 0,
    phase: 'profiling',
    credit: index * 1000,
    start: index * 1000,
    ack: null,
    end: index * 1000 + 5000,
    ttftMs: 1,
    tpotMs: null,
    isl: 100,
    osl: 10,
    cancelled: false,
  })),
};
const KEY = 'request-timeline-v6-lanes-v1/ab12.json.gz';

function mockStored(sha256: string | null) {
  const gz = gzipSync(JSON.stringify(timeline));
  const read = vi.fn();
  const chunks = (async function* () {
    read();
    yield gz;
  })();
  mocked(getStoredRequestTimelineGz).mockResolvedValue({
    sha256,
    requestCount: timeline.requests.length,
    byteLength: gz.length,
    chunks,
  });
  return read;
}

const storedKey = () => mocked(cachedJsonPiecesStoringContentBlob).mock.calls[0]?.[2];

beforeEach(() => {
  vi.clearAllMocks();
  mocked(contentBlobRedirect).mockResolvedValue(null);
  mocked(getRequestTimeline).mockResolvedValue(null);
});

describe('request timeline lanes route', () => {
  it('redirects to the stored copy without reading the timeline', async () => {
    const read = mockStored('ab12');
    const redirect = new Response(null, { status: 307 });
    mocked(contentBlobRedirect).mockResolvedValue(redirect);
    expect(await get('?id=7')).toBe(redirect);
    expect(mocked(contentBlobRedirect).mock.calls[0]?.[1]).toBe(KEY);
    expect(read).not.toHaveBeenCalled();
  });

  it('builds the lanes from the stored timeline and stores a copy', async () => {
    mockStored('ab12');
    const response = await get('?id=7');
    expect(await response.json()).toEqual(timelineLanesWire(timeline.requests));
    expect(storedKey()).toBe(KEY);
    expect(getRequestTimeline).not.toHaveBeenCalled();
  });

  it('builds the lanes of a point without a current stored timeline, and stores nothing', async () => {
    mocked(getStoredRequestTimelineGz).mockResolvedValue(null);
    mocked(getRequestTimeline).mockResolvedValue(timeline);
    const response = await get('?id=7');
    expect(await response.json()).toEqual(timelineLanesWire(timeline.requests));
    expect(contentBlobRedirect).not.toHaveBeenCalled();
    expect(storedKey()).toBeNull();
  });

  it('answers 404 for a point without a timeline and 500 when reading fails', async () => {
    mocked(getStoredRequestTimelineGz).mockResolvedValue(null);
    const missing = await get('?id=7');
    expect(missing.status).toBe(404);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mocked(getStoredRequestTimelineGz).mockRejectedValue(new Error('boom'));
    const failing = await get('?id=7');
    expect(failing.status).toBe(500);
  });

  it.each(['', '?id=0', '?id=1.5'])(
    'rejects invalid ids before database access: %s',
    async (query) => {
      const response = await get(query);
      expect(response.status).toBe(400);
      expect(getStoredRequestTimelineGz).not.toHaveBeenCalled();
    },
  );
});
