import { useQueries, useQuery } from '@tanstack/react-query';

import {
  fetchCollectiveXChangelog,
  fetchCollectiveXRun,
  fetchCollectiveXRunList,
} from '@/lib/api/api';
import {
  COLLECTIVEX_DEFAULT_VERSION,
  COLLECTIVEX_READER_VERSION,
  type CollectiveXVersion,
} from '@/components/collectivex/types';

export function useCollectiveXRuns(version: CollectiveXVersion = COLLECTIVEX_DEFAULT_VERSION) {
  return useQuery({
    queryKey: ['collectivex-runs', version],
    queryFn: ({ signal }) => fetchCollectiveXRunList(version, signal),
  });
}

export function useCollectiveXRunDatasets(version: CollectiveXVersion, runIds: readonly string[]) {
  return useQueries({
    queries: runIds.map((runId) => ({
      queryKey: ['collectivex-run', COLLECTIVEX_READER_VERSION, version, runId],
      queryFn: ({ signal }: { signal: AbortSignal }) => fetchCollectiveXRun(version, runId, signal),
    })),
  });
}

export function useCollectiveXChangelog(version: CollectiveXVersion) {
  return useQuery({
    queryKey: ['collectivex-changelog', COLLECTIVEX_READER_VERSION, version],
    queryFn: ({ signal }) => fetchCollectiveXChangelog(version, signal),
  });
}
