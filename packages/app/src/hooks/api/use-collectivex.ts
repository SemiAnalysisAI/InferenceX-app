import { useCallback } from 'react';

import { useIsFetching, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';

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

const changelogKey = (version: CollectiveXVersion) =>
  ['collectivex-changelog', COLLECTIVEX_READER_VERSION, version] as const;

export function useCollectiveXChangelogFetching(version: CollectiveXVersion) {
  return useIsFetching({ queryKey: changelogKey(version) }) > 0;
}

export function useCollectiveXChangelog(version: CollectiveXVersion) {
  return useQuery({
    queryKey: changelogKey(version),
    queryFn: ({ signal }) => fetchCollectiveXChangelog(version, signal),
  });
}

export function useInvalidateCollectiveXChangelog(version: CollectiveXVersion) {
  const client = useQueryClient();
  return useCallback(
    () => client.invalidateQueries({ queryKey: changelogKey(version) }),
    [client, version],
  );
}
