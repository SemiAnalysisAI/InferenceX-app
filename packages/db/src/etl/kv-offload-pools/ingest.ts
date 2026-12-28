import fs from 'node:fs';
import readline from 'node:readline';

import type { Sql } from '../db-utils.js';
import type { ServerLogFilePath } from '../server-log-artifacts.js';
import { poolParserFor, poolResultFields } from './index.js';
import type { PoolLogLine, PoolParser } from './types.js';

interface OffloadPoint {
  id: string;
  framework: string;
  disagg: boolean;
  backend: string;
  tiers: string;
  kv_offload_dram_gb: number | null;
  kv_offload_nvme_gb: number | null;
}

async function poolLines(
  files: readonly ServerLogFilePath[],
  parser: PoolParser,
): Promise<PoolLogLine[]> {
  const pattern = new RegExp(parser.pattern);
  const lines: PoolLogLine[] = [];
  for (const file of files) {
    const input = fs.createReadStream(file.path, 'utf8');
    for await (const line of readline.createInterface({ input, crlfDelay: Infinity })) {
      if (pattern.test(line)) lines.push({ file: file.fileName, line });
    }
  }
  return lines;
}

/**
 * Record the KV offload pools the engine reserved, read from the points' own server logs, over the
 * sizes their recipe declared. Points whose logs do not settle the pools keep the declared sizes.
 */
export async function recordLoggedOffloadPools(
  sql: Sql,
  benchmarkResultIds: readonly number[],
  files: readonly ServerLogFilePath[],
): Promise<void> {
  const points = await sql<OffloadPoint[]>`
    select br.id, c.framework, c.disagg,
      br.metrics ->> 'kv_offload_backend' as backend,
      br.metrics ->> 'kv_offloading' as tiers,
      (br.metrics ->> 'kv_offload_dram_gb')::float8 as kv_offload_dram_gb,
      (br.metrics ->> 'kv_offload_nvme_gb')::float8 as kv_offload_nvme_gb
    from benchmark_results br
    join configs c on c.id = br.config_id
    where br.id = any(${[...benchmarkResultIds]}::bigint[])
      and br.benchmark_type = 'agentic_traces'
      and br.metrics ->> 'kv_offloading' in ('dram', 'nvme', 'dram-nvme')
  `;
  for (const point of points) {
    const { framework, backend, disagg } = point;
    const tiers = new Set(point.tiers.split('-') as ('dram' | 'nvme')[]);
    const parser = poolParserFor(backend);
    const pools = parser?.parse(await poolLines(files, parser), {
      framework,
      backend,
      disagg,
      tiers,
    });
    const reserved = pools ? poolResultFields(pools, tiers) : null;
    if (!reserved) {
      console.warn(
        `    [WARN] KV offload pools of point ${point.id} (${framework}, ${backend}) not readable ` +
          `from its server logs; keeping the declared sizes`,
      );
      continue;
    }
    for (const key of ['kv_offload_dram_gb', 'kv_offload_nvme_gb'] as const) {
      const declared = point[key];
      const logged = reserved[key];
      if (declared === null || logged === undefined) continue;
      if (Math.abs(logged - declared) > 0.01 * declared)
        console.warn(
          `    [WARN] ${key} of point ${point.id}: recipe declares ${declared}, engine reserved ${logged}`,
        );
    }
    await sql`
      update benchmark_results set metrics = metrics || ${sql.json(reserved)}
      where id = ${point.id}
    `;
  }
}
