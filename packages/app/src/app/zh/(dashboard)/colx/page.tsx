import type { Metadata } from 'next';

import CollectiveXDisplay from '@/components/collectivex/CollectiveXDisplay';
import { DocumentEarlyFetch } from '@/components/inference/document-early-fetch';
import { collectiveXEarlyFetch } from '@/lib/prefetch/inference-early-fetch';
import { tabMetadataZh } from '@/lib/routing/tab-meta-zh';

export const metadata: Metadata = tabMetadataZh('collectivex');

export default function ZhCollectiveXPage() {
  return (
    <>
      <DocumentEarlyFetch {...collectiveXEarlyFetch()} />
      <CollectiveXDisplay />
    </>
  );
}
