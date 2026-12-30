/** Folds the chart's long latency names into the CSV's short ones, so a plotted
 * P90 axis never repeats a lead column under a second name. */
export function canonicalLatencyHeader(header: string): string {
  return header
    .replace(/End-to-end Latency/iu, 'E2E Latency')
    .replace(/Time To First Token/iu, 'TTFT')
    .trim();
}
