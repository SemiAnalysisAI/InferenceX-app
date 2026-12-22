import { useQuery } from '@tanstack/react-query';

import { ApiRequestError } from '@/lib/api/api-request-error';
import type { PowerxRatingView } from '@/lib/power/rating-share';

/** The cross-model Draw vs Rating view for a scenario, with any unofficial runs pooled per run. */
export function usePowerxRating(sequence: string, runIds: readonly string[], enabled: boolean) {
  const params = new URLSearchParams({ sequence });
  if (runIds.length > 0) params.set('unofficialrun', runIds.join(','));
  const url = `/api/v1/views/powerx-rating?${params}`;
  return useQuery({
    queryKey: ['powerx-rating', sequence, runIds.join(',')],
    queryFn: async ({ signal }) => {
      const response = await fetch(url, { signal });
      const body = await response.json().catch(() => null);
      if (!response.ok)
        throw new ApiRequestError(
          body?.error ?? `PowerX rating request failed (${response.status})`,
          response.status,
          url,
        );
      return body as PowerxRatingView;
    },
    enabled,
    staleTime: 5 * 60_000,
  });
}
