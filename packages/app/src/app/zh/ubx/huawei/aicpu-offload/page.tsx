import type { Metadata } from 'next';

import { AicpuOffloadContent } from '@/components/ubenchx/huawei/aicpu-offload/AicpuOffloadContent';
import { zhAlternates, ZH_OG_LOCALE } from '@/lib/i18n/i18n';
import { SITE_URL } from '@semianalysisai/inferencex-constants';

// zh pending: the Chinese copy is written in one pass once the English is settled.
const TITLE = 'uBenchX: Ascend 950PR AICPU vs Host CPU';
const DESCRIPTION =
  'Huawei Ascend 950PR sparse index selection and gather with the metadata steps on the AICPUs or on the host CPU: pipeline time difference by batch and capacity.';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: zhAlternates('/ubx/huawei/aicpu-offload'),
  robots: { index: false, follow: false },
  openGraph: {
    title: `${TITLE} | InferenceX`,
    description: DESCRIPTION,
    url: `${SITE_URL}/zh/ubx/huawei/aicpu-offload`,
    locale: ZH_OG_LOCALE,
  },
  twitter: { title: `${TITLE} | InferenceX`, description: DESCRIPTION },
};

export default function UbenchxHuaweiAicpuOffloadPageZh() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <AicpuOffloadContent />
      </div>
    </main>
  );
}
