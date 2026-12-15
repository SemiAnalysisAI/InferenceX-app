import committed from '../../../cypress/fixtures/api/collectivex-latest.json';
import { collectiveXWorkloadKey, normalizeCollectiveXSku } from './data';
import type { EpControl } from './selection';
import { buildDataset, makeCollectiveXDataset, makeRawShard } from './test-fixture';
import type { CollectiveXDataset } from './types';

const kimi = { workload: 'kimi-k3.1-pro' };
export const asymmetric = buildDataset({
  shards: [
    makeRawShard({ ...kimi, backend: 'deepep-v26' }),
    makeRawShard({ ...kimi, precision: 'fp8' }),
    makeRawShard({ ...kimi, phase: 'prefill', backend: 'deepep-v26' }),
    makeRawShard({ ...kimi, phase: 'prefill', precision: 'fp8', backend: 'uccl-ep' }),
    makeRawShard({ ...kimi, sku: 'b200-nscale', mode: 'low-latency', precision: 'fp8' }),
    makeRawShard({ ...kimi, ep: 16, nodes: 2, phase: 'prefill', backend: 'uccl-ep' }),
    makeRawShard({ precision: 'fp8' }),
    makeRawShard({ ep: 16, nodes: 2 }),
  ],
});

export const selectionRuns: [string, CollectiveXDataset][] = [
  ['mixed', committed as CollectiveXDataset],
  ['DeepSeek only', makeCollectiveXDataset()],
  ['asymmetric', asymmetric],
];

export type EpState = Record<EpControl, string>;

// Independent of the resolver and its option lists. Every selectable combination
// has a witness row, with either a specific choice or All for each group filter.
export function measuredStates(dataset: CollectiveXDataset) {
  const states = new Map<string, EpState>();
  for (const row of dataset.series) {
    for (const mode of ['all', row.mode]) {
      for (const sku of ['all', normalizeCollectiveXSku(row.system.sku)]) {
        for (const backend of ['all', row.backend]) {
          const state = {
            cx_workload: collectiveXWorkloadKey(row),
            cx_ep: String(row.system.ep_size),
            cx_phase: row.phase,
            cx_mode: mode,
            cx_precision: row.precision,
            cx_sku: sku,
            cx_backend: backend,
          };
          states.set(JSON.stringify(state), state);
        }
      }
    }
  }
  return [...states.values()];
}
