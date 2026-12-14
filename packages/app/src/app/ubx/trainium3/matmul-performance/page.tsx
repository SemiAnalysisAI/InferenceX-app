import type { Metadata } from 'next';

import { MatmulPerformanceContent } from '@/components/ubenchx/trainium3/matmul-performance/MatmulPerformanceContent';
import { enAlternates } from '@/lib/i18n/i18n';
import { SITE_URL } from '@semianalysisai/inferencex-constants';

const TITLE = 'uBenchX: Trainium3 Matmul Performance';
const DESCRIPTION =
  'Amazon Trainium3 Tensor Engine matmul throughput, initiation interval and latency for BF16, FP8 double-row, MXFP8 and MXFP8 row tiling across matmul width.';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: enAlternates('/ubx/trainium3/matmul-performance'),
  robots: { index: false, follow: false },
  openGraph: {
    title: `${TITLE} | InferenceX`,
    description: DESCRIPTION,
    url: `${SITE_URL}/ubx/trainium3/matmul-performance`,
  },
  twitter: { title: `${TITLE} | InferenceX`, description: DESCRIPTION },
};

export default function UbenchxTrainium3MatmulPerformancePage() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <MatmulPerformanceContent />
      </div>
    </main>
  );
}
