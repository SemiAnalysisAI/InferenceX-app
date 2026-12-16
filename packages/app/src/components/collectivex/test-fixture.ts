import { buildDatasetFromNeutral } from '@semianalysisai/inferencex-db/collectivex/reader';
import {
  makeSwapDoc,
  swapMatrix,
  swapMeta,
} from '@semianalysisai/inferencex-db/collectivex/swap-test-fixture';
import {
  buildDataset,
  makeRawShard,
  makeCollectiveXDataset,
  makeMixedWorkloadDataset,
} from '@semianalysisai/inferencex-db/collectivex/test-fixture';

export * from '@semianalysisai/inferencex-db/collectivex/test-fixture';

export function makeSwapWithPendingEp() {
  const dataset = buildDatasetFromNeutral(swapMatrix, [makeSwapDoc()], swapMeta);
  dataset.coverage = [makeCollectiveXDataset(), makeMixedWorkloadDataset()].flatMap((source) =>
    source.coverage.filter((item) => item.outcome === 'pending'),
  );
  dataset.run.requested_cases += dataset.coverage.length;
  return dataset;
}

export function makeMixedWithFailedEp() {
  const workload = 'kimi-k3.1-pro';
  return buildDataset({
    shards: [
      makeRawShard(),
      makeRawShard({ workload }),
      makeRawShard({ workload, backend: 'deepep-v26', status: 'failed' }),
    ],
  });
}
