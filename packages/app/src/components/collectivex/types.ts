import type {
  CollectiveXPoint,
  CollectiveXSeries,
  CollectiveXVersion,
} from '@semianalysisai/inferencex-db/collectivex/types';

export type {
  CollectiveXComponent,
  CollectiveXCoverage,
  CollectiveXCoveragePoint,
  CollectiveXDataset,
  CollectiveXEpWorkload,
  CollectiveXKvCase,
  CollectiveXKvLatency,
  CollectiveXKvRow,
  CollectiveXMode,
  CollectiveXOperation,
  CollectiveXOutcome,
  CollectiveXPercentile,
  CollectiveXPercentiles,
  CollectiveXPhase,
  CollectiveXPoint,
  CollectiveXPrecision,
  CollectiveXRun,
  CollectiveXRunSummary,
  CollectiveXSeries,
  CollectiveXTerminalStatus,
  CollectiveXTopology,
  CollectiveXVersion,
} from '@semianalysisai/inferencex-db/collectivex/types';
export {
  COLLECTIVEX_DEFAULT_VERSION,
  COLLECTIVEX_VERSIONS,
  parseCollectiveXVersion,
} from '@semianalysisai/inferencex-db/collectivex/types';

// Separate from the stored cases.json contract. Bump both client cache keys and
// HTTP URLs when the same run must be reassembled by a newer reader.
export const COLLECTIVEX_READER_VERSION = 2;

export const collectiveXVersionLabel = (version: CollectiveXVersion): string => `V${version}`;

export type CollectiveXYAxis = 'latency' | 'tokens-per-second' | 'activation-rate' | 'payload-rate';

export interface CollectiveXChartPoint {
  seriesId: string;
  seriesLabel: string;
  colorKey: string;
  x: number;
  y: number;
  point: CollectiveXPoint;
  /** Set on a SKU-range median point: the band's extent and every contributing series. */
  range?: {
    lo: number;
    hi: number;
    libraries: number;
    members: { label: string; y: number; seriesId: string; point: CollectiveXPoint }[];
  };
}

export type CollectiveXRunSeries = CollectiveXSeries & {
  run_id: string;
  run_index: number;
  /** Full pool name when a case ID or normalized chart key is shared. */
  display_pool?: string;
};
