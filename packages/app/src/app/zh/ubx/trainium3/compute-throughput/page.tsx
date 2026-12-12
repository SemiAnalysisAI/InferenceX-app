import type { Metadata } from 'next';

import { ComputeThroughputPage } from '@/components/ubenchx/trainium3/pages/ComputeThroughputPage';
import { zhAlternates, ZH_OG_LOCALE } from '@/lib/i18n/i18n';
import { SITE_URL } from '@semianalysisai/inferencex-constants';

// zh pending: English placeholders below until the final translation pass.
const TITLE = 'uBenchX: Trainium3 Compute Throughput';
const DESCRIPTION =
  'AWS Trainium3 compute throughput: systolic array model, matmul modes, power throttling, transcendental functions.';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: zhAlternates('/ubx/trainium3/compute-throughput'),
  robots: { index: false, follow: false },
  openGraph: {
    title: `${TITLE} | InferenceX`,
    description: DESCRIPTION,
    url: `${SITE_URL}/zh/ubx/trainium3/compute-throughput`,
    locale: ZH_OG_LOCALE,
  },
  twitter: { title: `${TITLE} | InferenceX`, description: DESCRIPTION },
};

export default function UbenchxTrainium3ComputeThroughputPageZh() {
  return <ComputeThroughputPage />;
}
