import { queryOptions, useQuery } from '@tanstack/react-query';

import { historyIncomplete } from '@/components/video-benchmark/history';
import { videoPoints } from '@/components/video-benchmark/points';
import { readHistory } from '@/components/video-benchmark/use-video-points';

/**
 * The first History read /vgx and `/api/v1/views/video` make (`VIDEO_HISTORY_MAX_PAGES` pages
 * from page 1), as video points. PowerX's video scenario charts these; a partial read fails, as
 * every History reader treats it.
 */
export function videoHistoryQueryOptions(enabled = true) {
  return queryOptions({
    queryKey: ['video-history', 'first-read'],
    queryFn: async ({ signal }) => {
      const { data, response } = await readHistory(1, signal);
      if (historyIncomplete(response)) throw new Error('Published history incomplete');
      return videoPoints([data]);
    },
    enabled,
    staleTime: 5 * 60_000,
  });
}

export function useVideoHistoryPoints(enabled = true) {
  return useQuery(videoHistoryQueryOptions(enabled));
}
