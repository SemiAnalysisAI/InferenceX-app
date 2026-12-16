import { engineKey, type Scrape, type ScrapeSeries } from './agentx-server-metrics/scrape';

// One observation per resolved worker. Do not infer how to combine partial
// shard copies or choose between two spellings of the same counter.
function workers(scrape: Scrape, name: string) {
  const primary = scrape.get(name);
  const alias = scrape.get(`${name}_total`);
  if (primary && alias) return;
  const rows = new Map<string, ScrapeSeries>();
  for (const row of primary ?? alias ?? []) {
    const key = engineKey(row);
    if (!row.endpoint || rows.has(key)) return;
    rows.set(key, row);
  }
  return rows;
}

function whole(value: number | undefined): value is number {
  return value !== undefined && Number.isSafeInteger(value) && value >= 0;
}

/** Aggregate workers only, after mirror selection. A longer population
 * invalidates the pair but cannot identify warmup or supply replacement sums. */
export function longerAggregateWindow(
  scrape: Scrape,
  completed: number,
  measuredPrompt: number,
  measuredGeneration: number,
  clientPrompt: number,
  clientGeneration: number,
): number | undefined {
  if (
    !whole(completed) ||
    completed === 0 ||
    !whole(measuredPrompt) ||
    !whole(measuredGeneration) ||
    !Number.isFinite(clientPrompt) ||
    !Number.isFinite(clientGeneration) ||
    clientPrompt <= 0 ||
    clientGeneration <= 0
  )
    return;
  const sglang = scrape.has('sglang:num_requests') || scrape.has('sglang:num_requests_total');
  const engine = sglang ? 'sglang:' : 'vllm:';
  const prompt = workers(scrape, `${engine}prompt_tokens`);
  const generation = workers(scrape, `${engine}generation_tokens`);
  const latency = workers(scrape, `${engine}e2e_request_latency_seconds`);
  const requests = workers(scrape, sglang ? 'sglang:num_requests' : 'vllm:request_prompt_tokens');
  const outputs = sglang ? requests : workers(scrape, 'vllm:request_generation_tokens');
  if (
    !prompt?.size ||
    !generation ||
    !latency ||
    !requests ||
    !outputs ||
    [generation, latency, requests, outputs].some((group) => group.size !== prompt.size)
  )
    return;
  let count = 0,
    input = 0,
    output = 0;
  let promptBound = true,
    generationBound = true;
  for (const [key, worker] of prompt) {
    const p = worker.stats.total;
    const g = generation.get(key)?.stats.total;
    const n = latency.get(key)?.stats.count;
    const request = requests.get(key)?.stats;
    if (!whole(p) || !whole(g) || !whole(n) || (n === 0 && (p > 0 || g > 0))) return;
    if (sglang) {
      // SGLang token histograms can include unfinished requests. The
      // completed stream instead has matching num_requests and E2E counts.
      if (request?.total !== n) return;
    } else {
      const response = outputs.get(key)?.stats;
      if (
        request?.count !== n ||
        response?.count !== n ||
        !whole(request.sum) ||
        !whole(response.sum)
      )
        return;
      promptBound &&= request.sum === p;
      generationBound &&= response.sum === g;
    }
    count += n;
    input += p;
    output += g;
  }
  if (
    !whole(count) ||
    count <= completed ||
    input !== measuredPrompt ||
    output !== measuredGeneration
  )
    return;
  if (
    (promptBound && input > Math.round(clientPrompt)) ||
    (generationBound && output > Math.round(clientGeneration))
  )
    return count;
}
