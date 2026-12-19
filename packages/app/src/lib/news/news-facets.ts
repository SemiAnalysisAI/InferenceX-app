import { GPU_VENDOR_KEYS, vendorDisplayName } from '@semianalysisai/inferencex-constants';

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

const ENGINE_LOGO: Partial<Record<NewsEngine, string>> = {
  tokenspeed: LOGO.tokenspeed,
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
    .replace(/^(?:dynamo|llmd|mori|mooncake)-/u, '')
    .replace(/-disagg$/u, '');
  return Object.hasOwn(NEWS_ENGINES, family) ? (family as NewsEngine) : null;
}

// A live dashboard link can feature one chip alongside other active curves.
function featuredSystems({ href, accelerator }: NewsEntry): string[] {
  if (!accelerator || !href?.startsWith('/infx/inference/')) return [];
  const active = new URLSearchParams(href.split('?')[1]).get('i_active');
  return active?.split(',').filter((key) => key.startsWith(`${accelerator}_`)) ?? [];
}

export function newsSystems(entry: NewsEntry) {
  return entry.compare?.gpus ?? (entry.snapshot ? [entry.snapshot.system] : featuredSystems(entry));
}

export function newsFacets(entry: NewsEntry): NewsFacets {
  const engines = new Set<NewsEngine>();
  const vendors = new Set<string>();
  for (const key of newsSystems(entry)) {
    const engine = engineOf(key);
    if (engine) engines.add(engine);
    const vendor = GPU_VENDOR_KEYS[key.slice(0, key.indexOf('_'))];
    if (vendor) vendors.add(vendor);
  }
  return { engines: [...engines], vendors: [...vendors] };
}

/**
 * Model announcements keep only their own logo. Other entries about one accelerator vendor
 * show that vendor's logo, with the engine in the corner when they feature one engine.
 */
export function newsLogos(entry: NewsEntry): { src: string; badge: string | null } {
  if (entry.tag === 'new-model') return { src: entry.logo, badge: null };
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
    .map((vendor) => ({ value: vendor.toLowerCase(), label: vendorDisplayName(vendor) }));
  return { engines, vendors };
}

const MODEL_LOGO: readonly [RegExp, string][] = [
  [/^qwen/iu, LOGO.qwen],
  [/^deepseek/iu, LOGO.deepseek],
  [/^kimi/iu, LOGO.kimi],
  [/^glm/iu, LOGO.zai],
  [/^minimax/iu, LOGO.minimax],
  [/^(?:llama|muse)/iu, LOGO.meta],
  [/^gpt-oss/iu, LOGO.openai],
  [/^ergo/iu, LOGO.amazon],
];

/** Model, entry, vendor and engine logos for an entry, without repeats. */
export function newsLogoStack(entry: NewsEntry, max = 4): string[] {
  const { engines, vendors } = newsFacets(entry);
  const model = (entry.compare ?? entry.snapshot)?.model;
  const logos = [
    model && MODEL_LOGO.find(([pattern]) => pattern.test(model))?.[1],
    entry.logo,
    ...vendors.map((vendor) => VENDOR_LOGO[vendor]),
    ...engines.map((engine) => ENGINE_LOGO[engine]),
  ].filter((logo): logo is string => Boolean(logo));
  return [...new Set(logos)].slice(0, max);
}
