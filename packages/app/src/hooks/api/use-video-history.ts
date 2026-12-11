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
      const { readFirstHistoryPoints } =
        await import('@/components/video-benchmark/read-first-history');
      return readFirstHistoryPoints(signal);
    },
    enabled,
    staleTime: 5 * 60_000,
  });
}

export function useVideoHistoryPoints(enabled = true) {
  return useQuery(videoHistoryQueryOptions(enabled));
}
