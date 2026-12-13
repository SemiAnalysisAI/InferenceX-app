import { HW_REGISTRY } from '@semianalysisai/inferencex-constants';

import { LOGO } from './entries/logos';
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

// TokenSpeed has only a wordmark, which no corner mark can show.
const ENGINE_LOGO: Partial<Record<NewsEngine, string>> = {
  vllm: LOGO.vllm,
  sglang: LOGO.sglang,
  tilert: LOGO.tilert,
};

const VENDOR_LOGO: Record<string, string> = {
  NVIDIA: LOGO.nvidia,
  AMD: LOGO.amd,
  Google: LOGO.google,
  AWS: LOGO.amazon,
  OpenAI: LOGO.openai,
};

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

/**
 * The marks an entry shows. A new model shows its maker's logo with the accelerator of its first
 * results in the corner. An entry about one accelerator vendor shows that vendor's logo, with the
 * engine in the corner when it features one engine. Any other entry keeps its own logo.
 */
export function newsLogos(entry: NewsEntry): { src: string; badge: string | null } {
  if (entry.tag === 'new-model') {
    const vendor = entry.accelerator && HW_REGISTRY[entry.accelerator]?.vendor;
    return { src: entry.logo, badge: (vendor && VENDOR_LOGO[vendor]) || null };
  }
  const { engines, vendors } = newsFacets(entry);
  const vendor = vendors.length === 1 ? VENDOR_LOGO[vendors[0]] : undefined;
  if (!vendor) return { src: entry.logo, badge: null };
  return { src: vendor, badge: (engines.length === 1 && ENGINE_LOGO[engines[0]]) || null };
}

export function newsFilterOptions(entries: readonly { facets: NewsFacets }[]) {
  const engines = Object.entries(NEWS_ENGINES)
    .filter(([engine]) =>
      entries.some(({ facets }) => (facets.engines as string[]).includes(engine)),
    )
    .map(([value, label]) => ({ value, label }));
  const vendors = [...new Set(entries.flatMap(({ facets }) => facets.vendors))]
    .toSorted()
    .map((vendor) => ({ value: vendor.toLowerCase(), label: vendor }));
  return { engines, vendors };
}
