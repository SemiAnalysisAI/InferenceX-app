import type { KvOffloadPools, PoolContext, PoolLogLine, PoolParser } from './types.js';

// SGLang HiCache logs one line per host pool from every scheduler rank, for example
//   [2026-12-09 16:21:59 TP0 EP0 PID1309140] Allocating kv hierarchical KV host pool: 1325056 tokens, 16.28 GB host memory, ...
//   [2026-11-16 13:13:01 TP0 EP0] Allocating 27.39 GB host memory for DSA indexer (layout=page_first_direct).
//   [2026-08-06 09:49:28 TP1] Allocating 55.19 GB host memory for hierarchical KV cache.
// A rank can own several pools (KV, draft KV, Mamba state, DSA indexer, DeepSeek V4 paged and
// state pools), and the MTP draft model can log a second line with the same wording, so every
// distinct allocation line of a rank is a pool. "GB" is 1e9 bytes. The V4 lines carry
// layers x pages x item_bytes (64 x 4358 x 149760 B = 41.77 GB), and mlock reports the 16.28 GB
// pool above as 15.16 GiB.
//
// "Load weight end" and "Tree cache initialized" give the rank roster of every worker log, so a
// rank that lost its allocation lines (crash, interleaved writes) is caught. server_args, when
// printed, gives the rank count each node log must hold and how many node logs a worker spans.

const RANK_HEADER =
  /\[(?<time>\d{4}-\d\d-\d\d \d\d:\d\d:\d\d(?:[.,]\d+)?)(?<tags>(?: [A-Z][A-Z_]*\d+)*)\] ?/g;
const POOL_SIZE = /(?<gb>\d+(?:\.\d+)?) GB host memory/;
/** Pool identity, the wording up to the size plus what the pool is for, numbers masked. */
const POOL_LABEL = /^Allocating .*?GB host memory(?: for [^(,:]+)?/;
const TREE_FLAG = /\b(?:hierarchical|hicache_attached)=(?<flag>True|False)\b/;
/** `<node>_prefill_w0.out` (srt-slurm, dynamo) or `prefill_<node>.log` (mori). */
const WORKER_FILE =
  /_(?<slurm>(?:prefill|decode|agg)_w\d+)\.out$|^(?<mori>prefill|decode)_[^/]+\.log$/;

interface Rank {
  pids: Set<string>;
  /** Allocation messages keyed by timestamp, rank and message, so copies of one log collapse. */
  pools: Map<string, string>;
  tree: Set<boolean>;
}

interface Topology {
  localRanks: number;
  nnodes: number;
  nodeRank: number;
}

interface WorkerLog {
  worker: string | null;
  ranks: Map<string, Rank>;
  topologies: Set<string>;
}

function rankOf(log: WorkerLog, tag: string, pids: readonly string[]): Rank {
  let rank = log.ranks.get(tag);
  if (!rank) {
    rank = { pids: new Set(), pools: new Map(), tree: new Set() };
    log.ranks.set(tag, rank);
  }
  for (const pid of pids) rank.pids.add(pid);
  return rank;
}

/** Topology of one `server_args={...}` line, or null when a field is missing. */
function topologyOf(line: string): Topology | null {
  const field = (name: string) =>
    line.match(new RegExp(`'${name}': (?<value>\\w+)`))?.groups?.value;
  const [tp, pp, dp, nnodes, nodeRank] = [
    'tp_size',
    'pp_size',
    'dp_size',
    'nnodes',
    'node_rank',
  ].map((name) => Number(field(name)));
  const dpAttention = field('enable_dp_attention');
  if (![tp, pp, dp, nnodes, nodeRank].every(Number.isInteger) || nnodes < 1) return null;
  if (dpAttention !== 'True' && dpAttention !== 'False') return null;
  // Without DP attention every DP replica runs its own TP x PP schedulers.
  const ranks = tp * pp * (dpAttention === 'True' ? 1 : dp);
  if (ranks % nnodes !== 0) return null;
  return { localRanks: ranks / nnodes, nnodes, nodeRank };
}

/**
 * Adds one stored file to its worker log. False when an allocation line repeats inside the file
 * (a duplicated handler or restart the logs cannot tell apart from a second pool) or cannot be
 * tied to a rank.
 */
function readFile(lines: readonly string[], into: WorkerLog): boolean {
  const seen = new Set<string>();
  // dynamo prints the args it builds before SGLang finalizes them, and the two prints can disagree
  // on dp_size and DP attention, so the last print is the one the ranks ran with.
  let topology: string | undefined;
  for (const line of lines) {
    if (line.includes('server_args={')) {
      const parsed = topologyOf(line);
      topology = parsed ? JSON.stringify(parsed) : 'unreadable';
      continue;
    }
    // Interleaved writes can glue two records together, the last header owns the message.
    const header = [...line.matchAll(RANK_HEADER)].at(-1);
    if (!header) {
      if (POOL_SIZE.test(line) && line.includes('Allocating ')) return false;
      continue;
    }
    const message = line.slice(header.index + header[0].length).trimEnd();
    const tokens = header.groups!.tags.split(' ').filter(Boolean);
    const tag = tokens.filter((token) => !token.startsWith('PID')).join(' ');
    const pids = tokens.filter((token) => token.startsWith('PID'));
    if (message.startsWith('Allocating ') && POOL_SIZE.test(message)) {
      const key = `${header.groups!.time}|${tag}|${message}`;
      if (seen.has(key)) return false;
      seen.add(key);
      rankOf(into, tag, pids).pools.set(key, message);
    } else if (message.startsWith('Tree cache initialized')) {
      const flag = message.match(TREE_FLAG)?.groups?.flag;
      const rank = rankOf(into, tag, pids);
      if (flag) rank.tree.add(flag === 'True');
    } else if (message.startsWith('Load weight end')) {
      rankOf(into, tag, pids);
    }
  }
  if (topology !== undefined) into.topologies.add(topology);
  return true;
}

/** Decimal GB text (`16.28`) to whole bytes without float error. */
function gbToBytes(gb: string): number {
  const [whole, fraction = ''] = gb.split('.');
  return Number(whole) * 1e9 + Number(fraction.padEnd(9, '0').slice(0, 9));
}

/** Bytes one worker log allocated over its ranks, or null when the ranks do not settle it. */
function logBytes(log: WorkerLog): number | null {
  let bytes = 0;
  let poolSet: string | null = null;
  for (const rank of log.ranks.values()) {
    // A rank seen under two PIDs restarted, and its allocations would count twice.
    if (rank.pids.size > 1 || rank.tree.size > 1) return null;
    const hicache = rank.tree.size === 1 ? [...rank.tree][0] : null;
    if (rank.pools.size === 0) {
      // Decode workers of disaggregated runs usually run without HiCache and say so.
      if (hicache === false) continue;
      return null;
    }
    if (hicache === false) return null;
    const messages = [...rank.pools.values()];
    // The same pool logged again at another time is a re-initialization, not a second pool.
    if (new Set(messages).size !== messages.length) return null;
    // Every rank of a worker builds the same pools, so a gap means a lost or mangled line.
    const labels = messages
      .map((message) =>
        message
          .match(POOL_LABEL)![0]
          .replaceAll(/\d+(?:\.\d+)?/g, '#')
          .trimEnd(),
      )
      .sort()
      .join('\n');
    if (poolSet !== null && labels !== poolSet) return null;
    poolSet = labels;
    for (const message of messages) bytes += gbToBytes(message.match(POOL_SIZE)!.groups!.gb);
  }
  return bytes;
}

/** The L2 host pools alone. `poolParserFor` settles any L3 storage backend behind them. */
export const hicacheParser: Omit<PoolParser, 'backends'> = {
  pattern: String.raw`GB host memory|Load weight end|Tree cache initialized|server_args=\{`,
  parse(lines: readonly PoolLogLine[], context: PoolContext): KvOffloadPools | null {
    if (context.tiers.has('nvme')) return null;

    const byPath = new Map<string, string[]>();
    for (const { file, line } of lines) {
      const list = byPath.get(file);
      if (list) list.push(line);
      else byPath.set(file, [line]);
    }
    // Copies of one log (logs/x.out next to x.out) share a basename and merge line by line.
    const logs = new Map<string, WorkerLog>();
    for (const [path, fileLines] of byPath) {
      const base = path.slice(path.lastIndexOf('/') + 1);
      let log = logs.get(base);
      if (!log) {
        const match = base.match(WORKER_FILE);
        log = {
          worker: match ? (match.groups!.slurm ?? match.groups!.mori) : null,
          ranks: new Map(),
          topologies: new Set(),
        };
        logs.set(base, log);
      }
      if (!readFile(fileLines, log)) return null;
    }

    let total = 0;
    const nodesByWorker = new Map<string, Topology[]>();
    for (const log of logs.values()) {
      if (log.ranks.size === 0) continue;
      const bytes = logBytes(log);
      if (bytes === null) return null;
      if (bytes === 0) continue;
      // Rank lines outside a worker log are an echo (or an unknown layout) that would double count.
      if (log.worker === null || log.topologies.size > 1 || log.topologies.has('unreadable'))
        return null;
      total += bytes;
      const [topology] = log.topologies;
      if (topology === undefined) continue;
      const node = JSON.parse(topology) as Topology;
      if (log.ranks.size !== node.localRanks) return null;
      const nodes = nodesByWorker.get(log.worker);
      if (nodes) nodes.push(node);
      else nodesByWorker.set(log.worker, [node]);
    }
    // A multi-node worker needs the log of every node, each node rank equally often (several
    // single-node mori workers share the `prefill` key).
    for (const nodes of nodesByWorker.values()) {
      const span = nodes[0].nnodes;
      if (nodes.some((node) => node.nnodes !== span)) return null;
      for (let nodeRank = 0; nodeRank < span; nodeRank++) {
        const count = nodes.filter((node) => node.nodeRank === nodeRank).length;
        if (count !== nodes.length / span) return null;
      }
    }
    return total > 0 ? { dramBytes: total, nvmeBytes: null } : null;
  },
};
