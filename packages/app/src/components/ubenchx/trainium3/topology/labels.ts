/** Names of NeuronCores, chips and link ends in the page language. */
import { TOPOLOGY_STRUCTURE } from './measure';
import type { TopologyStrings } from './strings';
import { coreInfo, type TopologyLink } from './structure';

export const coreLabel = (t: TopologyStrings, core: number) => {
  const info = coreInfo(TOPOLOGY_STRUCTURE, core);
  return t.coreName(info.node, info.chip, info.core);
};

/** A chip by its id across the UltraServer, 16 * node + chip. */
export const chipLabel = (t: TopologyStrings, chip: number) => t.chipName(chip >> 4, chip & 15);
export const chipShort = (t: TopologyStrings, chip: number) => t.chipShort(chip >> 4, chip & 15);

/** The two ends of a link in words: NeuronCores, SEngines or chips. */
export function linkEnds(t: TopologyStrings, entry: TopologyLink): [string, string] {
  const name = (end: number) => {
    if (entry.endKind === 'core') return coreLabel(t, end);
    if (entry.endKind === 'chip') return chipLabel(t, end);
    return `${chipLabel(t, end >> 2)}${t.listSeparator}${t.sengineName(2 * (end & 3))}`;
  };
  return [name(entry.a), name(entry.b)];
}

/** A job list such as `xchip@node1; xchip-big@node0`, with each node named in the page language. */
export const launchList = (t: TopologyStrings, value: string) =>
  value
    .split('; ')
    .map((launch) => {
      const [scope, node] = launch.split('@node');
      return t.launch(scope, t.node(Number(node)));
    })
    .join(t.listSeparator);
