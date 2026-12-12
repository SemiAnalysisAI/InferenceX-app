import type { Metadata } from 'next';

import { MemoryBandwidthPage } from '@/components/ubenchx/trainium3/pages/MemoryBandwidthPage';
import { zhAlternates, ZH_OG_LOCALE } from '@/lib/i18n/i18n';
import { SITE_URL } from '@semianalysisai/inferencex-constants';

// zh pending: English placeholders below until the final translation pass.
const TITLE = 'uBenchX: Trainium3 Memory Bandwidth';
const DESCRIPTION =
  'AWS Trainium3 memory bandwidth: HBM load and store by DMA descriptor mode, and PSUM to SBUF copies.';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: zhAlternates('/ubx/trainium3/memory-bandwidth'),
  robots: { index: false, follow: false },
  openGraph: {
    title: `${TITLE} | InferenceX`,
    description: DESCRIPTION,
    url: `${SITE_URL}/zh/ubx/trainium3/memory-bandwidth`,
    locale: ZH_OG_LOCALE,
  },
  twitter: { title: `${TITLE} | InferenceX`, description: DESCRIPTION },
};

export default function UbenchxTrainium3MemoryBandwidthPageZh() {
  return <MemoryBandwidthPage />;
}
