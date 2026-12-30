import type { Metadata } from 'next';

import CollectiveXDisplay from '@/components/collectivex/CollectiveXDisplay';
import { DocumentEarlyFetch } from '@/components/inference/document-early-fetch';
import { collectiveXEarlyFetch } from '@/lib/prefetch/inference-early-fetch';
import { tabMetadata } from '@/lib/routing/tab-meta';

export const metadata: Metadata = tabMetadata('collectivex');

export default function CollectiveXPage() {
  return (
    <>
      <DocumentEarlyFetch {...collectiveXEarlyFetch()} />
      <CollectiveXDisplay />
    </>
  );
}
