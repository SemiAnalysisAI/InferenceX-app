import type { Metadata } from 'next';

import { GemmContent } from '@/components/ubenchx/huawei/gemm/GemmContent';
import { enAlternates } from '@/lib/i18n/i18n';
import { SITE_URL } from '@semianalysisai/inferencex-constants';

const TITLE = 'uBenchX: Ascend 950PR GEMM';
const DESCRIPTION =
  'BF16 GEMM on Huawei Ascend 950PR and seven GPUs: median and best FLOP utilization and throughput of stock torch.matmul over 1,055 shapes.';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: enAlternates('/ubx/huawei/gemm'),
  robots: { index: false, follow: false },
  openGraph: {
    title: `${TITLE} | InferenceX`,
    description: DESCRIPTION,
    url: `${SITE_URL}/ubx/huawei/gemm`,
  },
  twitter: { title: `${TITLE} | InferenceX`, description: DESCRIPTION },
};

export default function UbenchxHuaweiGemmPage() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <GemmContent />
      </div>
    </main>
  );
}
