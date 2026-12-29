/**
 * The read-only API's answer for one selection of the topology page: the two ends, the
 * measurement the panel shows for them, and the drawn links that join them.
 */
import {
  crossIndexRow,
  GPSIMD_ROW,
  measureChips,
  measureLink,
  measurePair,
  TOPOLOGY_STRUCTURE,
  topologyLinks,
  type CoreMaskRow,
  type CrossIndexRow,
  type Measurement,
} from './measure';
import {
  chipCount,
  coreCount,
  coreInfo,
  firstCoreOfChip,
  linksBetween,
  type CoreInfo,
  type TopologyLink,
} from './structure';

export const TOPOLOGY_UNITS = ['core', 'chip'] as const;
export type TopologyUnit = (typeof TOPOLOGY_UNITS)[number];

/** Ids run from 0 to one less than this. */
export const topologyEndCount = (unit: TopologyUnit) =>
  unit === 'core' ? coreCount(TOPOLOGY_STRUCTURE) : chipCount(TOPOLOGY_STRUCTURE);

type ChipInfo = Pick<CoreInfo, 'node' | 'rack' | 'slot' | 'chip' | 'chipId' | 'tray' | 'parity'>;

function chipInfo(id: number): ChipInfo {
  const { node, rack, slot, chip, chipId, tray, parity } = coreInfo(
    TOPOLOGY_STRUCTURE,
    firstCoreOfChip(id),
  );
  return { node, rack, slot, chip, chipId, tray, parity };
}

export interface TopologySelection {
  unit: TopologyUnit;
  ends: readonly [CoreInfo | ChipInfo, CoreInfo | ChipInfo];
  measurement: Measurement;
  /** The faster engine inside an SEngine, up to 128 KiB; null for every other pair. */
  gpsimd: CoreMaskRow | null;
  /** What is known of two NeuronCores with different core indices on two chips. */
  crossIndex: CrossIndexRow | null;
  /** The direct links between the ends; empty when the class has no direct path. */
  links: readonly (Pick<TopologyLink, 'id' | 'class' | 'switched'> & {
    measurement: Measurement;
  })[];
}

export function topologySelection(unit: TopologyUnit, a: number, b: number): TopologySelection {
  const measurement = unit === 'core' ? measurePair(a, b) : measureChips(a, b);
  const links =
    unit === 'core'
      ? linksBetween(topologyLinks(), a, b)
      : topologyLinks().filter(
          ({ chips }) => chips[0] === Math.min(a, b) && chips[1] === Math.max(a, b),
        );
  return {
    unit,
    ends:
      unit === 'core'
        ? [coreInfo(TOPOLOGY_STRUCTURE, a), coreInfo(TOPOLOGY_STRUCTURE, b)]
        : [chipInfo(a), chipInfo(b)],
    measurement,
    gpsimd: measurement.class.class === 'seng' ? GPSIMD_ROW : null,
    crossIndex: unit === 'core' ? crossIndexRow(a, b) : null,
    links: links.map((entry) => ({
      id: entry.id,
      class: entry.class,
      switched: entry.switched,
      measurement: measureLink(entry),
    })),
  };
}
