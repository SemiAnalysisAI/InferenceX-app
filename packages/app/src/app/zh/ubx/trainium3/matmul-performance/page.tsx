import type { Metadata } from 'next';

import { MatmulPerformanceContent } from '@/components/ubenchx/trainium3/matmul-performance/MatmulPerformanceContent';
import { zhAlternates, ZH_OG_LOCALE } from '@/lib/i18n/i18n';
import { SITE_URL } from '@semianalysisai/inferencex-constants';

const TITLE = 'uBenchX：Trainium3 Matmul 性能';
const DESCRIPTION =
  'Amazon Trainium3 Tensor Engine 的 matmul 性能：BF16、FP8 double-row、MXFP8 及其 row tiling 在不同 matmul 宽度下的吞吐量、启动间隔和延迟。';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: zhAlternates('/ubx/trainium3/matmul-performance'),
  robots: { index: false, follow: false },
  openGraph: {
    title: `${TITLE} | InferenceX`,
    description: DESCRIPTION,
    url: `${SITE_URL}/zh/ubx/trainium3/matmul-performance`,
    locale: ZH_OG_LOCALE,
  },
  twitter: { title: `${TITLE} | InferenceX`, description: DESCRIPTION },
};

export default function UbenchxTrainium3MatmulPerformancePageZh() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <MatmulPerformanceContent />
      </div>
    </main>
  );
}
