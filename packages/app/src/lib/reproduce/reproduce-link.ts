import type { InferenceData } from '@/components/inference/types';
import { isPersistedBenchmarkId } from '@/lib/benchmarks/benchmark-id';
import { getHardwareKey } from '@/lib/charts/chart-utils';

import type { ReproducePayload } from './reproduce-payload';

export type ReproduceTab = 'command' | 'config' | 'environment';

const ID_PARAM = 'reproduce';
const TAB_PARAM = 'reproduce_tab';
const TABS: readonly ReproduceTab[] = ['command', 'config', 'environment'];

export interface ReproduceLink {
  id: number;
  tab: ReproduceTab;
}

/** The reproduce drawer a URL asks to open, if it names a stored result. */
export function parseReproduceLink(search: string): ReproduceLink | null {
  const params = new URLSearchParams(search);
  const id = Number(params.get(ID_PARAM));
  if (!Number.isInteger(id) || !isPersistedBenchmarkId(id)) return null;
  const tab = params.get(TAB_PARAM) as ReproduceTab | null;
  return { id, tab: tab && TABS.includes(tab) ? tab : 'command' };
}

/** `href` with the drawer's parameters set, or removed when `link` is null. */
export function withReproduceLink(href: string, link: ReproduceLink | null): string {
  const url = new URL(href);
  url.searchParams.delete(ID_PARAM);
  url.searchParams.delete(TAB_PARAM);
  if (link) {
    url.searchParams.set(ID_PARAM, String(link.id));
    if (link.tab !== 'command') url.searchParams.set(TAB_PARAM, link.tab);
  }
  return url.toString();
}

let linkOwner: object | null = null;

/**
 * Keep the address bar on the open drawer without adding a history entry. `owner` names the
 * drawer writing; clearing (`link` null) only applies while that drawer was the last to write,
 * so a drawer closing after another opened cannot wipe the newer one's link.
 */
export function replaceReproduceLink(link: ReproduceLink | null, owner: object): void {
  if (link === null) {
    if (linkOwner !== owner) return;
    linkOwner = null;
  } else {
    linkOwner = owner;
  }
  writeReproduceLink(link);
}

/** Drop a shared link from the address bar when it closes without a drawer having taken it over. */
export function dropUnclaimedReproduceLink(): void {
  if (linkOwner === null) writeReproduceLink(null);
}

function writeReproduceLink(link: ReproduceLink | null): void {
  const next = withReproduceLink(window.location.href, link);
  if (next !== window.location.href) window.history.replaceState(window.history.state, '', next);
}

/**
 * A chart point rebuilt from the stored config, for a linked drawer whose point is not on the
 * charts being shown. It carries what the drawer reads; the metrics are not needed.
 */
export function pointFromReproducePayload(payload: ReproducePayload): InferenceData {
  const { config } = payload;
  const topology = config.topology;
  const roles =
    'prefill' in topology
      ? {
          num_prefill_gpu: topology.prefill.gpus,
          prefill_num_workers: topology.prefill.workers,
          prefill_tp: topology.prefill.tp,
          prefill_ep: topology.prefill.ep,
          prefill_pp: topology.prefill.pp,
          prefill_dp_attention: topology.prefill.dp_attention,
          prefill_dcp_size: topology.prefill.dcp_size,
          prefill_pcp_size: topology.prefill.pcp_size,
          prefill_dwdp_size: topology.prefill.dwdp_size,
          num_decode_gpu: topology.decode.gpus,
          decode_num_workers: topology.decode.workers,
          decode_tp: topology.decode.tp,
          decode_ep: topology.decode.ep,
          decode_pp: topology.decode.pp,
          decode_dp_attention: topology.decode.dp_attention,
          decode_dcp_size: topology.decode.dcp_size,
          decode_pcp_size: topology.decode.pcp_size,
        }
      : {
          decode_tp: topology.tp,
          decode_ep: topology.ep,
          decode_pp: topology.pp,
          dp: topology.dp,
          decode_dp_attention: topology.dp_attention,
          decode_dcp_size: topology.dcp_size,
          decode_pcp_size: topology.pcp_size,
        };
  const hw = config.hardware ?? '';
  return {
    ...config,
    ...roles,
    id: payload.id,
    hw,
    hwKey: getHardwareKey({
      hw,
      framework: config.framework ?? '',
      disagg: config.disagg,
      benchmark_type: config.benchmark_type ?? '',
      spec_decoding: config.spec_decoding,
    } as never),
    physicalChips: config.physical_chips,
    precision: config.precision ?? '',
    run_url: payload.run.run_url ?? config.run_url,
  } as unknown as InferenceData;
}

/** Fired when a drawer opens from a chart or table, so a pending or open linked drawer yields. */
export const REPRODUCE_OPENED_EVENT = 'inferencex:reproduce-opened';
