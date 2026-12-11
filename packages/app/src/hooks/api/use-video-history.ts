import { queryOptions, useQuery } from '@tanstack/react-query';

/**
 * The first History read /vgx and `/api/v1/views/video` make (`VIDEO_HISTORY_MAX_PAGES` pages
 * from page 1), as video points. PowerX's video scenario charts these; a partial read fails, as
 * every History reader treats it.
 */
export function videoHistoryQueryOptions(enabled = true) {
  return queryOptions({
    queryKey: ['video-history', 'first-read'],
    queryFn: async ({ signal }) => {
      // Loaded on use: global providers mount this hook on every route, and only PowerX reads it.
      const [{ historyIncomplete }, { videoPoints }, { readHistory }] = await Promise.all([
        import('@/components/video-benchmark/history'),
        import('@/components/video-benchmark/points'),
        import('@/components/video-benchmark/use-video-points'),
      ]);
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
