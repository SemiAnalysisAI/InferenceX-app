import { unpackJsonResponse } from '@/lib/api/gzip-json-response';

import { useByIdQuery } from './benchmark-id-query';

export interface RequestRecord {
  cid: string;
  ri?: number;
  ti: number;
  srcTrace?: string;
  srcOuter?: number;
  srcInner?: number;
  srcKind?: string;
  wid: string;
  ad: number;
  phase: string;
  credit: number;
  start: number;
  ack: number | null;
  end: number;
  ttftMs: number | null;
  tpotMs: number | null;
  isl: number | null;
  osl: number | null;
  cancelled: boolean;
}

export interface RequestTimeline {
  version: number;
  startNs: number;
  endNs: number;
  durationS: number;
  requests: RequestRecord[];
}

const REQUESTS_START = '"requests":[';
const PIECE_CHARS = 4 * 1024 * 1024;

/**
 * Parses the requests piece by piece: the largest timelines unpack to 1 GB, and Chrome cannot hold
 * a text over 512 MB.
 */
export async function readRequestTimeline(
  response: Response,
  pieceChars = PIECE_CHARS,
): Promise<RequestTimeline> {
  const requests: RequestRecord[] = [];
  const names = new Map<string, string>();
  const shareName = (name: string): string => {
    const known = names.get(name);
    if (known !== undefined) return known;
    names.set(name, name);
    return name;
  };
  const addRequests = (json: string) => {
    for (const request of JSON.parse(`[${json}]`) as RequestRecord[]) {
      request.cid = shareName(request.cid);
      request.wid = shareName(request.wid);
      if (request.srcTrace) request.srcTrace = shareName(request.srcTrace);
      requests.push(request);
    }
  };

  const reader = unpackJsonResponse(response).body!.getReader();
  const decoder = new TextDecoder();
  let head = '';
  let text = '';
  for (let read = await reader.read(); !read.done; read = await reader.read()) {
    text += decoder.decode(read.value, { stream: true });
    if (!head) {
      const start = text.indexOf(REQUESTS_START);
      if (start === -1) continue;
      head = text.slice(0, start + REQUESTS_START.length);
      text = text.slice(head.length);
    }
    if (text.length < pieceChars) continue;
    const end = text.lastIndexOf('},{') + 1;
    if (end === 0) continue;
    addRequests(text.slice(0, end));
    text = text.slice(end + 1);
  }
  const end = text.lastIndexOf('}]') + 1;
  addRequests(text.slice(0, end));
  return { ...(JSON.parse(head + text.slice(end)) as RequestTimeline), requests };
}

export function useRequestTimeline(id: number | null, enabled = false) {
  return useByIdQuery<RequestTimeline>(
    'request-timeline',
    id,
    enabled && Boolean(id),
    undefined,
    false,
    true,
    readRequestTimeline,
  );
}
