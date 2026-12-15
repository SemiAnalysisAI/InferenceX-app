import { buildDatasetFromNeutral } from '@semianalysisai/inferencex-db/collectivex/reader';
import {
  makeSwapDoc,
  swapMatrix,
  swapMeta,
} from '@semianalysisai/inferencex-db/collectivex/swap-test-fixture';
import {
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
