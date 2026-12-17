import type { Scrape, ScrapeSeries } from './agentx-server-metrics/scrape';

const labels = (row: ScrapeSeries) => JSON.stringify(Object.entries(row.labels).toSorted());

function positive(value: number | undefined): value is number {
  return value !== undefined && Number.isSafeInteger(value) && value > 0;
}

/**
 * Aggregate workers only, after router/mirror selection. Admissions can
 * legitimately exceed completions. Require an independent finish witness
 * on the same exporter and rank before withholding an overlong prompt.
 * This cannot identify individual requests or correct a generation total.
 */
export function admissionWindowMismatch(
  scrape: Scrape,
  completed: number,
  measuredPrompt: number,
  clientPrompt: number,
): boolean {
  if (
    !positive(completed) ||
    !positive(measuredPrompt) ||
    !Number.isFinite(clientPrompt) ||
    clientPrompt <= 0 ||
    measuredPrompt <= Math.round(clientPrompt)
  )
    return false;

  // Never sum duplicate families, ranks or ports to construct a witness.
  const counters = (name: string) => [
    ...(scrape.get(name) ?? []),
    ...(scrape.get(`${name}_total`) ?? []),
  ];
  const atom = counters('atom:prompt_tokens');
  const prompts = [...atom, ...counters('tokenspeed:prompt_tokens')];
  const prompt = prompts[0];
  if (
    prompts.length !== 1 ||
    !prompt?.endpoint ||
    prompt.endpoint.includes('***') ||
    prompt.stats.total !== measuredPrompt
  )
    return false;
  const identity = labels(prompt);
  const matching = (rows?: readonly ScrapeSeries[]) => {
    if (rows?.length !== 1) return;
    const row = rows[0];
    if (row.endpoint === prompt.endpoint && labels(row) === identity) return row.stats;
  };
  const total = (name: string) => matching(counters(name))?.total;
  if (atom.length === 1) {
    const finished = total('atom:requests_finished');
    const admitted = total('atom:prefix_cache_requests');
    const full = total('atom:prefix_cache_full_tokens');
    return (
      positive(finished) &&
      finished > completed &&
      positive(admitted) &&
      admitted >= finished &&
      positive(full) &&
      full >= measuredPrompt
    );
  }

  // The histogram sums completion_tokens, not generation_tokens.
  const done = matching(scrape.get('tokenspeed:request_completion_tokens'));
  const queued = matching(scrape.get('tokenspeed:request_queue_time_seconds'));
  return (
    positive(done?.count) &&
    done.count > completed &&
    queued?.count === done.count &&
    positive(done.sum) &&
    done.sum === total('tokenspeed:completion_tokens') &&
    total('tokenspeed:prefix_prompt_tokens') === measuredPrompt
  );
}
