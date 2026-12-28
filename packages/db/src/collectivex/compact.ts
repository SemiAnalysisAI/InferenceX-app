import type {
  CollectiveXComponent,
  CollectiveXDataset,
  CollectiveXPoint,
  CollectiveXSeries,
  CollectiveXTailPercentiles,
  CollectiveXTrials,
} from './types';

/** Latency p50, p90, p95 and p99 in µs, then activation and payload bytes. */
type CompactComponent = [
  p50: number | null,
  p90: number | null,
  p95: number | null,
  p99: number | null,
  activationBytes: number | null,
  payloadBytes: number | null,
];

interface CompactPoint {
  tokens_per_rank: number;
  global_tokens: number;
  pair_period: CompactComponent | null;
  dispatch: CompactComponent | null;
  stage: CompactComponent | null;
  combine: CompactComponent | null;
  roundtrip: CompactComponent | null;
  origin: string | null;
  trials: CollectiveXTrials | null;
  /** Present only where it differs from global_tokens per round-trip latency. */
  token_rate?: CollectiveXTailPercentiles;
}

/** A dataset without the rates that follow from its latencies, bytes and token counts. */
export type CompactCollectiveXDataset = Omit<CollectiveXDataset, 'series'> & {
  series: (Omit<CollectiveXSeries, 'points'> & { points: CompactPoint[] })[];
};

function mapPercentiles(
  { p50, p90, p95, p99 }: CollectiveXTailPercentiles,
  map: (us: number) => number | null,
): CollectiveXTailPercentiles {
  const apply = (us: number | null) => (us === null ? null : map(us));
  return { p50: apply(p50), p90: apply(p90), p95: apply(p95), p99: apply(p99) };
}

function ratesFrom(bytes: number, latency: CollectiveXTailPercentiles, divisor = 1) {
  return mapPercentiles(latency, (us) => (us > 0 ? (bytes / divisor / us) * 1e-3 : null));
}

/** One operation's latencies and bytes with the rates derived from them. */
export function componentOf(
  latency: CollectiveXTailPercentiles,
  activationBytes: number | null,
  payloadBytes: number | null,
  epSize: number,
): CollectiveXComponent {
  return {
    latency_us: latency,
    activation_data_rate_gbps_at_latency_percentile:
      activationBytes === null ? null : ratesFrom(activationBytes, latency),
    payload_data_rate_gbps_at_latency_percentile:
      payloadBytes === null ? null : ratesFrom(payloadBytes, latency, Math.max(1, epSize)),
    payload_bytes: payloadBytes,
  };
}

const NO_LATENCY: CollectiveXTailPercentiles = { p50: null, p90: null, p95: null, p99: null };

/** The benchmark's own formula, operation for operation, so the results are bit-identical. */
function tokenRates(tokens: number, roundtrip: CollectiveXComponent | null) {
  return mapPercentiles(roundtrip?.latency_us ?? NO_LATENCY, (us) => tokens / (us * 1e-6));
}

function compactComponent(component: CollectiveXComponent | null): CompactComponent | null {
  if (component === null) return null;
  const { p50, p90, p95, p99 } = component.latency_us;
  const rates = component.activation_data_rate_gbps_at_latency_percentile;
  // The dataset carries no activation bytes. They are whole numbers, so rounding recovers them.
  const activationBytes = rates && Math.round((rates.p50 ?? 0) * (p50 ?? 0) * 1e3);
  return [p50, p90, p95, p99, activationBytes, component.payload_bytes];
}

function compactPoint(point: CollectiveXPoint): CompactPoint {
  const { pair_period: pair, dispatch, stage, combine, roundtrip } = point.components;
  const rate = point.roundtrip_token_rate_at_latency_percentile;
  const { p50, p90, p95, p99 } = tokenRates(point.global_tokens, roundtrip);
  const derived = rate.p50 === p50 && rate.p90 === p90 && rate.p95 === p95 && rate.p99 === p99;
  return {
    tokens_per_rank: point.tokens_per_rank,
    global_tokens: point.global_tokens,
    pair_period: compactComponent(pair),
    dispatch: compactComponent(dispatch),
    stage: compactComponent(stage),
    combine: compactComponent(combine),
    roundtrip: compactComponent(roundtrip),
    origin: pair?.origin ?? null,
    trials: pair?.trials ?? null,
    ...(derived ? {} : { token_rate: rate }),
  };
}

function expandPoint(point: CompactPoint, epSize: number): CollectiveXPoint {
  const expand = (compact: CompactComponent | null) => {
    if (compact === null) return null;
    const [p50, p90, p95, p99, activationBytes, payloadBytes] = compact;
    return componentOf({ p50, p90, p95, p99 }, activationBytes, payloadBytes, epSize);
  };
  const pair = expand(point.pair_period);
  const roundtrip = expand(point.roundtrip);
  return {
    tokens_per_rank: point.tokens_per_rank,
    global_tokens: point.global_tokens,
    components: {
      pair_period: pair && { ...pair, origin: point.origin, trials: point.trials },
      dispatch: expand(point.dispatch),
      stage: expand(point.stage),
      combine: expand(point.combine),
      roundtrip,
    },
    roundtrip_token_rate_at_latency_percentile:
      point.token_rate ?? tokenRates(point.global_tokens, roundtrip),
  };
}

/** Each measured value once. `expandDataset` restores the dataset exactly. */
export function compactDataset(dataset: CollectiveXDataset): CompactCollectiveXDataset {
  return {
    ...dataset,
    series: dataset.series.map((series) => ({
      ...series,
      points: series.points.map(compactPoint),
    })),
  };
}

export function expandDataset(compact: CompactCollectiveXDataset): CollectiveXDataset {
  return {
    ...compact,
    series: compact.series.map((series) => ({
      ...series,
      points: series.points.map((point) => expandPoint(point, series.system.ep_size)),
    })),
  };
}
