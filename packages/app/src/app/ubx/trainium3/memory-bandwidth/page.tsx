import type { Metadata } from 'next';

import { MemoryBandwidthPage } from '@/components/ubenchx/trainium3/pages/MemoryBandwidthPage';
import { enAlternates } from '@/lib/i18n/i18n';
import { SITE_URL } from '@semianalysisai/inferencex-constants';

const TITLE = 'uBenchX: Trainium3 Memory Bandwidth';
const DESCRIPTION =
  'AWS Trainium3 memory bandwidth: HBM load and store by DMA descriptor mode, and PSUM to SBUF copies on the Vector and Scalar Engines.';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: enAlternates('/ubx/trainium3/memory-bandwidth'),
  robots: { index: false, follow: false },
  openGraph: {
    title: `${TITLE} | InferenceX`,
    description: DESCRIPTION,
    url: `${SITE_URL}/ubx/trainium3/memory-bandwidth`,
  },
  twitter: { title: `${TITLE} | InferenceX`, description: DESCRIPTION },
};

export default function UbenchxTrainium3MemoryBandwidthPage() {
  return <MemoryBandwidthPage />;
}
