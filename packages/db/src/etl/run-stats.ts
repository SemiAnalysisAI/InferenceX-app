import { GPU_KEYS } from '@semianalysisai/inferencex-constants';

interface RunStatsRow {
  hardware: string;
  nSuccess: number;
  total: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** V2 stores every Actions attempt. Older archives contain counts per hardware. */
export function parseRunStats(data: unknown): RunStatsRow[] {
  if (!isRecord(data) || ('version' in data && data.version !== 2)) return [];
  const buckets = data.version === 2 ? data.hardware : data;
  if (!isRecord(buckets)) return [];

  const rows: RunStatsRow[] = [];
  for (const [hardware, stats] of Object.entries(buckets)) {
    if (!GPU_KEYS.has(hardware)) continue;
    if (data.version === 2) {
      if (!Array.isArray(stats) || stats.some((s) => s !== null && typeof s !== 'string')) continue;
      let nSuccess = 0;
      let total = 0;
      for (const conclusion of stats) {
        // Unfinished attempts (null) count toward the total, as in legacy artifacts.
        if (conclusion === 'skipped') continue;
        total++;
        if (conclusion === 'success') nSuccess++;
      }
      rows.push({ hardware, nSuccess, total });
    } else if (
      isRecord(stats) &&
      typeof stats.n_success === 'number' &&
      typeof stats.total === 'number'
    ) {
      rows.push({ hardware, nSuccess: stats.n_success, total: stats.total });
    }
  }
  return rows;
}
