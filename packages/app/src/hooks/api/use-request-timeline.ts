import {
  decodeTimelineLanes,
  type RequestTimeline,
  type TimelineLanesWire,
} from '@/components/inference/agentic-point/timeline-lanes';
import { readJsonResponse } from '@/lib/api/gzip-json-response';

import { useByIdQuery } from './benchmark-id-query';

const readTimeline = async (response: Response): Promise<RequestTimeline> =>
  decodeTimelineLanes((await readJsonResponse(response)) as TimelineLanesWire);

export function useRequestTimeline(id: number | null, enabled = false) {
  return useByIdQuery<RequestTimeline>(
    'request-timeline-lanes',
    id,
    enabled && Boolean(id),
    undefined,
    false,
    true,
    readTimeline,
  );
}
