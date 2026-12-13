import { HW_REGISTRY } from '@semianalysisai/inferencex-constants';

import type { NewsEntry } from './news';

/** Engines a reader can filter news by, in display order, keyed by dashboard framework family. */
export const NEWS_ENGINES = {
  vllm: 'vLLM',
  sglang: 'SGLang',
  trt: 'TensorRT-LLM',
  tokenspeed: 'TokenSpeed',
  tilert: 'TileRT',
  atom: 'ATOM',
} as const;

export type NewsEngine = keyof typeof NEWS_ENGINES;

export interface NewsFacets {
  engines: NewsEngine[];
  vendors: string[];
}

/** `gb300_dynamo-vllm` and `b200_tilert_mtp` run vLLM and TileRT: orchestration and MTP are not engines. */
function engineOf(key: string): NewsEngine | null {
  const family = key
    .slice(key.indexOf('_') + 1)
    .replace(/_mtp$/u, '')
    .replace(/^(?:dynamo|llmd|mori)-/u, '');
  return Object.hasOwn(NEWS_ENGINES, family) ? (family as NewsEngine) : null;
}

/**
 * The engines and accelerator vendors an entry features: every system its before and after curves
 * draw, or the one system its snapshot is about (not the other chips shown beside it).
 */
export function newsFacets(entry: NewsEntry): NewsFacets {
  const keys = entry.compare?.gpus ?? (entry.snapshot ? [entry.snapshot.system] : []);
  const engines = new Set<NewsEngine>();
  const vendors = new Set<string>();
  for (const key of keys) {
    const engine = engineOf(key);
    if (engine) engines.add(engine);
    const vendor = HW_REGISTRY[key.slice(0, key.indexOf('_'))]?.vendor;
    if (vendor) vendors.add(vendor);
  }
  return { engines: [...engines], vendors: [...vendors] };
}
