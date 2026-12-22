'use client';

import type { Model } from '@/lib/catalog/data-mappings';
import { inferenceEarlyFetch } from '@/lib/prefetch/inference-early-fetch';

import { DocumentEarlyFetch } from './document-early-fetch';

export function InferenceEarlyFetch({ routeModel }: { routeModel: Model | null }) {
  return <DocumentEarlyFetch {...inferenceEarlyFetch(routeModel)} />;
}
