import type { RequestRecord } from '@semianalysisai/inferencex-db/etl/compute-request-timeline';

import {
  createTimelineLanesEncoder,
  decodeTimelineLanes,
  type RequestTimeline,
  type TimelineLanesWire,
} from './timeline-lanes';

export function timelineLanesWire(requests: RequestRecord[]): TimelineLanesWire {
  const encoder = createTimelineLanesEncoder(requests.length);
  for (const request of requests.toSorted((a, b) => a.start - b.start)) encoder.add(request);
  return JSON.parse([...encoder.json()].join('')) as TimelineLanesWire;
}

export const timelineOf = (requests: RequestRecord[]): RequestTimeline =>
  decodeTimelineLanes(timelineLanesWire(requests));
