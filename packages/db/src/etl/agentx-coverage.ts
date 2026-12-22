import { normalizeEndpointRoles } from './agentx-counters';

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export function endpointRoles(row: Record<string, unknown>): Record<string, string> {
  const metadata = object(row.server_metrics_metadata);
  if (metadata.version === 1)
    return Object.fromEntries(
      normalizeEndpointRoles(Object.entries(object(metadata.endpoint_roles))),
    );

  // Older vLLM exports encode the role and URL in each engine's source id.
  const endpoints: [string, string][] = [];
  const sources = object(row.server_metrics).sources;
  if (Array.isArray(sources)) {
    for (const source of sources) {
      const { id, role } = object(source);
      if (typeof id !== 'string' || (role !== 'prefill' && role !== 'decode')) continue;
      const url = id.split('|')[1];
      if (url) endpoints.push([url, role]);
    }
  }
  return Object.fromEntries(normalizeEndpointRoles(endpoints));
}

/** Independent coverage checks, never replacements for missing server counters. */
export function clientCoverage(raw: Record<string, unknown>, metrics: Record<string, number>) {
  const tokens = object(object(raw.request_metrics).tokens);
  function count(key: string, mean: string) {
    const exact = object(tokens[key]).total;
    const n =
      typeof exact === 'number'
        ? exact
        : (metrics[mean] ?? 0) * (metrics.total_requests_completed ?? 0);
    return Number.isFinite(n) && n > 0 ? n : undefined;
  }
  return {
    clientPromptTokens: count('input', 'mean_input_tokens'),
    clientGenerationTokens: count('output_actual', 'mean_output_tokens_actual'),
    endpointRoles: endpointRoles(raw),
  };
}
