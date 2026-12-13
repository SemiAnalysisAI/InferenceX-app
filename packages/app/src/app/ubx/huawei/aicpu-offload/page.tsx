import type { Metadata } from 'next';

import { AicpuOffloadContent } from '@/components/ubenchx/huawei/aicpu-offload/AicpuOffloadContent';
import { enAlternates } from '@/lib/i18n/i18n';
import { SITE_URL } from '@semianalysisai/inferencex-constants';

const TITLE = 'uBenchX: Ascend 950PR AICPU vs Host CPU';
const DESCRIPTION =
  'Huawei Ascend 950PR sparse index selection and gather with the metadata steps on the AICPUs or on the host CPU: pipeline time difference by batch and capacity.';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: enAlternates('/ubx/huawei/aicpu-offload'),
  robots: { index: false, follow: false },
  openGraph: {
    title: `${TITLE} | InferenceX`,
    description: DESCRIPTION,
    url: `${SITE_URL}/ubx/huawei/aicpu-offload`,
  },
  twitter: { title: `${TITLE} | InferenceX`, description: DESCRIPTION },
};

export default function UbenchxHuaweiAicpuOffloadPage() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <AicpuOffloadContent />
      </div>
    </main>
  );
}
