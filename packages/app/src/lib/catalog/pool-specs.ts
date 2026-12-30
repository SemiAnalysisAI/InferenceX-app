import { hasDistinctPoolChips, HW_REGISTRY } from '@semianalysisai/inferencex-constants';

import {
  hasPoolSplit,
  storedPoolChips,
  type ChipBasis,
  type ChipBasisRow,
  type ChipCounts,
} from '@/lib/benchmarks/chip-basis';

import {
  DEFAULT_TCO_BASIS,
  getGpuSpecs,
  hardwareBaseKey,
  type GpuSpecs,
  type TcoBasis,
} from './constants';

/** What a row must carry for its prefill and decode pools to be priced apart. */
export interface PoolHardware extends ChipCounts {
  hw?: string;
  chip_basis?: ChipBasis;
}

/**
 * The chip rates behind each token rate of one row: `total` prices `tput_per_gpu`,
 * `input` and `output` the per-prefill-chip and per-decode-chip rates of the pool basis.
 */
export interface PoolGpuSpecs {
  total: GpuSpecs;
  input: GpuSpecs;
  output: GpuSpecs;
}

/** Both pools' chip keys and sizes when a row's pools run on different chips, or null. */
export function mixedPoolHardware(
  row: PoolHardware,
): { prefillHw: string; decodeHw: string; prefillChips: number; decodeChips: number } | null {
  if (!hasDistinctPoolChips(row) || !hasPoolSplit(row)) return null;
  return {
    prefillHw: row.prefill_hw!,
    decodeHw: row.decode_hw!,
    prefillChips: row.num_prefill_gpu!,
    decodeChips: row.num_decode_gpu!,
  };
}

/**
 * Chip rates for a row. One chip type: `specs` for all three. Mixed pools: input at the
 * prefill chip, output at the decode chip, total at their chip-count-weighted average,
 * and that average for all three on `chip_basis: 'total'`. `specs` (the row's own `hw`)
 * are kept for the pool that runs on it; the other pool reads the registry on `tcoBasis`.
 * A tier either chip lacks is unavailable (0) for the whole row, and so is the TDP (null).
 */
export function poolGpuSpecs(
  row: PoolHardware,
  specs: GpuSpecs,
  tcoBasis: TcoBasis = DEFAULT_TCO_BASIS,
): PoolGpuSpecs {
  const mixed = mixedPoolHardware(row);
  if (!mixed) return { total: specs, input: specs, output: specs };

  const { prefillHw, decodeHw, prefillChips, decodeChips } = mixed;
  const prefill = row.hw === prefillHw ? specs : getGpuSpecs(prefillHw, tcoBasis);
  const decode = row.hw === decodeHw ? specs : getGpuSpecs(decodeHw, tcoBasis);
  const chips = prefillChips + decodeChips;
  const known = (key: 'power' | 'costh' | 'costr') => prefill[key] > 0 && decode[key] > 0;
  const average = (key: 'power' | 'costh' | 'costr') =>
    known(key) ? (prefill[key] * prefillChips + decode[key] * decodeChips) / chips : 0;
  const pool = (side: GpuSpecs): GpuSpecs => ({
    tdp: prefill.tdp === null || decode.tdp === null ? null : side.tdp,
    power: known('power') ? side.power : 0,
    costh: known('costh') ? side.costh : 0,
    costr: known('costr') ? side.costr : 0,
  });

  const total: GpuSpecs = {
    tdp:
      prefill.tdp === null || decode.tdp === null
        ? null
        : (prefill.tdp * prefillChips + decode.tdp * decodeChips) / chips,
    power: average('power'),
    costh: average('costh'),
    costr: average('costr'),
  };
  return row.chip_basis === 'total'
    ? { total, input: total, output: total }
    : { total, input: pool(prefill), output: pool(decode) };
}

/** The pool hardware fields of a stored benchmark row. */
export function benchmarkRowPoolHardware(row: ChipBasisRow): PoolHardware {
  return {
    hw: row.hardware,
    disagg: row.disagg,
    chip_basis: row.chip_basis,
    num_prefill_gpu: row.num_prefill_gpu,
    num_decode_gpu: row.num_decode_gpu,
    prefill_num_workers: row.prefill_num_workers,
    decode_num_workers: row.decode_num_workers,
    ...storedPoolChips(row.metrics),
  };
}

const costPerMillion = (costPerHour: number, tps: number) =>
  costPerHour && tps > 0 ? costPerHour / ((tps * 3600) / 1_000_000) : 0;
const perMw = (tps: number, kw: number) => (kw > 0 ? (tps * 1000) / kw : 0);

/**
 * Cost per million tokens and throughput per MW of one stored row at the given
 * throughputs, each token type on its own pool's chip; 0 where a figure is unavailable.
 * A mixed-hardware row also carries the average chip its fleet is sized on.
 */
export function gpuPointRates(
  row: ChipBasisRow,
  hwKey: string,
  tput: number,
  inputTput: number,
  outputTput: number,
  tcoBasis: TcoBasis = DEFAULT_TCO_BASIS,
) {
  const poolHardware = benchmarkRowPoolHardware(row);
  const { total, input, output } = poolGpuSpecs(
    poolHardware,
    getGpuSpecs(hwKey, tcoBasis),
    tcoBasis,
  );
  return {
    costh: costPerMillion(total.costh, tput),
    costr: costPerMillion(total.costr, tput),
    costhi: costPerMillion(input.costh, inputTput),
    costri: costPerMillion(input.costr, inputTput),
    costhOutput: costPerMillion(output.costh, outputTput),
    costrOutput: costPerMillion(output.costr, outputTput),
    tpPerMw: perMw(tput, total.power),
    inputTpPerMw: perMw(inputTput, input.power),
    outputTpPerMw: perMw(outputTput, output.power),
    ...(mixedPoolHardware(poolHardware) ? { deploymentSpecs: total } : {}),
  };
}

/** A chip's rated TDP and all-in provisioned power in W; a figure the registry lacks is null. */
function ratedWatts(specs: GpuSpecs): { tdpWatts: number | null; allInWatts: number | null } {
  return {
    tdpWatts: specs.tdp !== null && specs.tdp > 0 ? specs.tdp : null,
    allInWatts: specs.power > 0 ? specs.power * 1000 : null,
  };
}

/** Which chips of a deployment a rating describes. */
export type PoolRatingRole = 'all' | 'prefill' | 'decode';

/** The rated figures of one chip of a pool; a figure the registry lacks is null. */
export interface PoolRating {
  /** Chips in the pool, as the row records them. */
  chips: number;
  /** Rated TDP per chip, W. For `all`, the chip-count-weighted average of both pools. */
  tdpWatts: number | null;
  /** All-in provisioned power per chip, W. For `all`, the chip-count-weighted average. */
  allInWatts: number | null;
}

/**
 * Rated power of each pool of a mixed-hardware row, or null for every other row.
 * `prefill` and `decode` read their own chip on either chip basis; `all` is the
 * deployment's average chip, unknown when either chip is.
 */
export function mixedPoolRatings(row: PoolHardware): Record<PoolRatingRole, PoolRating> | null {
  const mixed = mixedPoolHardware(row);
  if (!mixed) return null;
  const { prefillHw, decodeHw, prefillChips, decodeChips } = mixed;
  const decode = getGpuSpecs(decodeHw);
  return {
    all: {
      chips: prefillChips + decodeChips,
      ...ratedWatts(poolGpuSpecs({ ...row, hw: decodeHw }, decode).total),
    },
    prefill: { chips: prefillChips, ...ratedWatts(getGpuSpecs(prefillHw)) },
    decode: { chips: decodeChips, ...ratedWatts(decode) },
  };
}

/** Two ratings that differ only by floating-point rounding of the same chip mix. */
function sameRating(a: number | null, b: number | null): boolean {
  if (a === null || b === null) return a === b;
  return Math.abs(a - b) <= 1e-9 * Math.max(Math.abs(a), Math.abs(b));
}

/**
 * The one rating per chip that describes every row of a group (a chart line, a fit).
 * Without a mixed-hardware row it is the first row's registry rating. With one, each row
 * is rated by its own deployment and a figure is null unless all rows agree.
 */
export function groupRating(rows: readonly (PoolHardware & { hwKey: string })[]): {
  tdpWatts: number | null;
  allInWatts: number | null;
} {
  if (rows.length === 0) return { tdpWatts: null, allInWatts: null };
  if (!rows.some((row) => mixedPoolHardware(row))) return ratedWatts(getGpuSpecs(rows[0].hwKey));
  const ratings = rows.map(
    (row) => mixedPoolRatings(row)?.all ?? ratedWatts(getGpuSpecs(row.hwKey)),
  );
  const agreed = (key: 'tdpWatts' | 'allInWatts') =>
    ratings.every((rating) => sameRating(rating[key], ratings[0][key])) ? ratings[0][key] : null;
  return { tdpWatts: agreed('tdpWatts'), allInWatts: agreed('allInWatts') };
}

/** Registry label of a chip key (`b200` → `B200`); the upper-cased key when unregistered. */
export function chipLabel(hwKey: string): string {
  const base = hardwareBaseKey(hwKey);
  return HW_REGISTRY[base]?.label ?? base.toUpperCase();
}

/**
 * `192 × B200 prefill + 128 × SN50 decode` for a row whose pools run on different
 * chips, or null. `words` are the localised pool names.
 */
export function mixedPoolLabel(
  row: PoolHardware,
  words: { prefill: string; decode: string },
): string | null {
  const mixed = mixedPoolHardware(row);
  if (!mixed) return null;
  return [
    `${mixed.prefillChips} × ${chipLabel(mixed.prefillHw)} ${words.prefill}`,
    `${mixed.decodeChips} × ${chipLabel(mixed.decodeHw)} ${words.decode}`,
  ].join(' + ');
}

/** `B200 + SN50` for a mixed row: the chips behind a whole-deployment figure. */
export function mixedChipsLabel(row: PoolHardware): string | null {
  const mixed = mixedPoolHardware(row);
  return mixed && `${chipLabel(mixed.prefillHw)} + ${chipLabel(mixed.decodeHw)}`;
}
