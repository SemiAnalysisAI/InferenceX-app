import type { ConfigParams } from './config-cache';
import { hwToGpuKey, parseBool, parseInt2, parseOptionalBool } from './normalizers';
import { extractRuntimeMetadata, type RuntimeMetadata } from './runtime-metadata';
import { physicalChipCount, roleChipCount } from './tpu-normalization';

export type ConfigTopology = Omit<
  ConfigParams,
  'hardware' | 'framework' | 'model' | 'precision' | 'specMethod'
>;

/** Devices an engine addresses on one chip, for chips where that is more than one. */
const DEVICES_PER_CHIP: Record<string, number> = { tpuv7: 2, trn3: 8 };

/**
 * The pool chip keys of a row that names two different registered chips and says how many
 * chips each pool has, or `{}`. Each pool needs its own evidence: an explicit positive
 * count, or a per-role TP with a positive worker count to derive it from. A deployment
 * total (`num_gpus`) alone does not say how the chips divide between the two types, and
 * mirroring it into both pools would invent a 50:50 mix and double the deployment.
 */
export function knownMixedPoolChips(
  src: Record<string, any>,
): Pick<RuntimeMetadata, 'prefill_hw' | 'decode_hw'> {
  const { prefill_hw, decode_hw } = extractRuntimeMetadata(src);
  const sized = (role: 'prefill' | 'decode') => {
    const explicit = roleChipCount(src[`num_${role}_gpu`]);
    return explicit === undefined
      ? `${role}_tp` in src && (parseInt2(src[`${role}_num_workers`]) ?? 0) > 0
      : explicit > 0;
  };
  return prefill_hw && decode_hw && sized('prefill') && sized('decode')
    ? { prefill_hw, decode_hw }
    : {};
}

/**
 * `frameworkDisagg` is the framework's own disaggregation marker. A row with known
 * mixed pools (`knownMixedPoolChips`) is disaggregated whatever the framework says: two
 * chip types cannot be one aggregated pool, so its pool sizes are kept apart instead of
 * being mirrored. A row that names prefill workers and zero decode workers is aggregated
 * whatever the framework says.
 */
export function resolveConfigTopology(
  src: Record<string, any>,
  frameworkDisagg: boolean,
): ConfigTopology {
  // Known mixed pools take the per-role path below, which sizes each pool from the same
  // evidence `knownMixedPoolChips` accepts: its explicit count, else its TP times workers.
  const mixedPools = knownMixedPoolChips(src).prefill_hw !== undefined;
  const prefillOnly =
    !mixedPools &&
    parseInt2(src.decode_num_workers) === 0 &&
    (parseInt2(src.prefill_num_workers) ?? 0) > 0;
  const disaggFromFw = mixedPools || (frameworkDisagg && !prefillOnly);
  const roleTp = (role: 'prefill' | 'decode') =>
    parseInt2(src[`${role}_tp`]) ?? (mixedPools ? parseInt2(src.tp) : undefined) ?? 1;
  const topologyMarker = parseOptionalBool(src.is_multinode);
  const isMultinode = topologyMarker === true;
  const devicesPerChip = DEVICES_PER_CHIP[hwToGpuKey(String(src.hw ?? '')) ?? ''] ?? 1;
  // EP spreads experts over the TP devices, so it only counts where TP is 1.
  const chipsPerWorker = (tp: number, ep: number, prefix = '') => {
    const size = (key: string) => physicalChipCount(src[`${prefix}${key}`]) ?? 1;
    const dwdp = size('dwdp_size');
    const devices = dwdp > 1 ? tp * dwdp : (tp > 1 ? tp : ep) * size('pp') * size('pcp_size');
    return Math.ceil(devices / devicesPerChip);
  };
  const mirroredAggregate =
    topologyMarker === false &&
    !disaggFromFw &&
    parseInt2(src.prefill_num_workers) === 1 &&
    parseInt2(src.decode_num_workers) === 1 &&
    ['tp', 'ep', 'pp', 'pcp_size'].every(
      (key) =>
        (parseInt2(src[`prefill_${key}`]) ?? 1) === (parseInt2(src[key]) ?? 1) &&
        (parseInt2(src[`decode_${key}`]) ?? 1) === (parseInt2(src[key]) ?? 1),
    ) &&
    parseBool(src.prefill_dp_attention) === parseBool(src.dp_attention) &&
    parseBool(src.decode_dp_attention) === parseBool(src.dp_attention);

  let prefillTp: number, prefillEp: number, prefillDpAttn: boolean, prefillNumWorkers: number;
  let decodeTp: number, decodeEp: number, decodeDpAttn: boolean, decodeNumWorkers: number;
  let numPrefillGpu: number, numDecodeGpu: number;

  if (('prefill_tp' in src || mixedPools) && !mirroredAggregate) {
    prefillTp = roleTp('prefill');
    prefillEp = parseInt2(src.prefill_ep) ?? 1;
    prefillDpAttn = parseBool(src.prefill_dp_attention);
    prefillNumWorkers = parseInt2(src.prefill_num_workers) ?? 0;
    decodeTp = roleTp('decode');
    decodeEp = parseInt2(src.decode_ep) ?? 1;
    decodeDpAttn = parseBool(src.decode_dp_attention);
    decodeNumWorkers = parseInt2(src.decode_num_workers) ?? 0;
    numPrefillGpu =
      roleChipCount(src.num_prefill_gpu) ??
      (disaggFromFw || (parseInt2(src.decode_num_workers) ?? 0) > 0
        ? undefined
        : physicalChipCount(src.num_gpus)) ??
      chipsPerWorker(prefillTp, prefillEp, 'prefill_') * Math.max(prefillNumWorkers, 1);
    numDecodeGpu =
      roleChipCount(src.num_decode_gpu) ??
      (disaggFromFw || (parseInt2(src.decode_num_workers) ?? 0) > 0
        ? undefined
        : physicalChipCount(src.num_gpus)) ??
      chipsPerWorker(decodeTp, decodeEp, 'decode_') * Math.max(decodeNumWorkers, 1);
  } else {
    const tp = parseInt2(src.tp) ?? 1;
    const ep = parseInt2(src.ep) ?? 1;
    const dpAttn = parseBool(src.dp_attention);
    prefillTp = tp;
    decodeTp = tp;
    prefillEp = ep;
    decodeEp = ep;
    prefillDpAttn = dpAttn;
    decodeDpAttn = dpAttn;
    prefillNumWorkers = 0;
    decodeNumWorkers = 0;
    const chips = physicalChipCount(src.num_gpus) ?? chipsPerWorker(tp, ep);
    numPrefillGpu = roleChipCount(src.num_prefill_gpu) ?? chips;
    numDecodeGpu = roleChipCount(src.num_decode_gpu) ?? chips;
  }

  const disagg = disaggFromFw || decodeNumWorkers > 0;

  if (!disagg) {
    const usePrefill =
      prefillOnly ||
      decodeTp <= 0 ||
      decodeEp <= 0 ||
      (decodeNumWorkers <= 0 && numDecodeGpu <= 0 && (prefillNumWorkers > 0 || numPrefillGpu > 0));
    const aggregate = usePrefill
      ? {
          tp: prefillTp,
          ep: prefillEp,
          dpAttn: prefillDpAttn,
          numWorkers: prefillNumWorkers,
          numGpu: numPrefillGpu,
        }
      : {
          tp: decodeTp,
          ep: decodeEp,
          dpAttn: decodeDpAttn,
          numWorkers: decodeNumWorkers,
          numGpu: numDecodeGpu,
        };
    prefillTp = aggregate.tp;
    decodeTp = aggregate.tp;
    prefillEp = aggregate.ep;
    decodeEp = aggregate.ep;
    prefillDpAttn = aggregate.dpAttn;
    decodeDpAttn = aggregate.dpAttn;
    prefillNumWorkers = aggregate.numWorkers;
    decodeNumWorkers = aggregate.numWorkers;
    numPrefillGpu = aggregate.numGpu;
    numDecodeGpu = aggregate.numGpu;
  }

  return {
    disagg,
    isMultinode,
    prefillTp,
    prefillEp,
    prefillDpAttn,
    prefillNumWorkers,
    decodeTp,
    decodeEp,
    decodeDpAttn,
    decodeNumWorkers,
    numPrefillGpu,
    numDecodeGpu,
  };
}
