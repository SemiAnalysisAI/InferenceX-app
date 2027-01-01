/** One server log line that a pool parser's pattern selected, and the stored log file it came from. */
export interface PoolLogLine {
  file: string;
  line: string;
}

/** What one benchmark point was configured with. */
export interface PoolContext {
  framework: string;
  backend: string;
  disagg: boolean;
  tiers: ReadonlySet<'dram' | 'nvme'>;
}

/**
 * KV offload pools one deployment allocated, summed over every rank, worker and node, in bytes.
 * A tier the point does not use is null.
 */
export interface KvOffloadPools {
  dramBytes: number | null;
  nvmeBytes: number | null;
}

export interface PoolParser {
  /** `kv_offload_backend` values this parser reads. */
  backends: readonly string[];
  /**
   * PostgreSQL ARE (`regexp_matches`, flag `g`) matching whole log lines this parser needs, written
   * without capture groups. Lines are read from every stored log file of the point.
   */
  pattern: string;
  /** The deployment's pools, or null when the logs do not settle them unambiguously. */
  parse: (lines: readonly PoolLogLine[], context: PoolContext) => KvOffloadPools | null;
}
