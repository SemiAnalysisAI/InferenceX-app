import { hicacheParser } from './hicache.js';
import { mooncakeParser } from './mooncake.js';
import { nativeOffloadParser } from './native.js';
import type { KvOffloadPools, PoolParser } from './types.js';
import { vllmOffloadParser } from './vllm.js';

const STORAGE_BACKEND = /'hicache_storage_backend': '(?<name>[^']+)'/;

/** HiCache points, whose ranks can spill their L2 host pools to an L3 storage backend. */
const hicachePointParser: PoolParser = {
  backends: ['hicache'],
  pattern: mooncakeParser.pattern,
  parse(lines, context) {
    const storage = new Set(
      lines.flatMap(({ line }) => STORAGE_BACKEND.exec(line)?.groups?.name ?? []),
    );
    if (storage.size === 0) return hicacheParser.parse(lines, context);
    // Other backends, such as the custom `dynamic` ones, have no capacity line known here.
    return storage.size === 1 && storage.has('mooncake')
      ? mooncakeParser.parse(lines, context)
      : null;
  },
};

const POOL_PARSERS: readonly PoolParser[] = [
  hicachePointParser,
  vllmOffloadParser,
  mooncakeParser,
  nativeOffloadParser,
];

export function poolParserFor(backend: string): PoolParser | null {
  return POOL_PARSERS.find((parser) => parser.backends.includes(backend)) ?? null;
}

function gb(bytes: number | null): number | null {
  return bytes !== null && Number.isFinite(bytes) && bytes > 0 ? Math.round(bytes / 1e9) : null;
}

/** Result fields in whole decimal GB, as InferenceX writes declared pool sizes. */
export function poolResultFields(
  pools: KvOffloadPools,
  tiers: ReadonlySet<'dram' | 'nvme'>,
): { kv_offload_dram_gb?: number; kv_offload_nvme_gb?: number } | null {
  const dram = gb(pools.dramBytes);
  const nvme = gb(pools.nvmeBytes);
  if (tiers.has('dram') && dram === null) return null;
  if (tiers.has('nvme') && nvme === null) return null;
  return {
    ...(dram !== null && { kv_offload_dram_gb: dram }),
    ...(tiers.has('nvme') && nvme !== null && { kv_offload_nvme_gb: nvme }),
  };
}
