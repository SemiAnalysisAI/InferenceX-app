import { useCallback } from 'react';

import { useIsFetching, useQuery, useQueryClient } from '@tanstack/react-query';

import { expandDataset } from '@semianalysisai/inferencex-db/collectivex/compact';
import { fetchCollectiveXChangelog, fetchCollectiveXLatest } from '@/lib/api/api';
import {
  COLLECTIVEX_READER_VERSION,
  type CollectiveXVersion,
} from '@/components/collectivex/types';

export function useCollectiveXLatest(version: CollectiveXVersion) {
  return useQuery({
    queryKey: ['collectivex-latest', COLLECTIVEX_READER_VERSION, version],
    queryFn: async ({ signal }) => {
      const compact = await fetchCollectiveXLatest(version, signal);
      return compact && expandDataset(compact);
    },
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
