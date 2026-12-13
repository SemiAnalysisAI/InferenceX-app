import { DocumentEarlyFetch } from '@/components/inference/document-early-fetch';
import { historicalEarlyFetch } from '@/lib/prefetch/inference-early-fetch';

// Generate the availability-only script on the server; the browser doesn't need the model map.
export function HistoricalEarlyFetch() {
  return <DocumentEarlyFetch {...historicalEarlyFetch()} />;
}
