import type { Metadata } from 'next';

import { ConcurrentPointerChasesContent } from '@/components/ubenchx/huawei/concurrent-pointer-chases/ConcurrentPointerChasesContent';
import { zhAlternates, ZH_OG_LOCALE } from '@/lib/i18n/i18n';
import { SITE_URL } from '@semianalysisai/inferencex-constants';

// zh pending: the Chinese copy is written in one pass once the English is settled.
const TITLE = 'uBenchX: Ascend 950PR Concurrent Pointer Chases';
const DESCRIPTION =
  'Huawei Ascend 950PR concurrent pointer chases on the Vector cores: whole-launch time per step and aggregate throughput by launched blocks, with the 56 Vector cores of the SKU marked.';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: zhAlternates('/ubx/huawei/concurrent-pointer-chases'),
  robots: { index: false, follow: false },
  openGraph: {
    title: `${TITLE} | InferenceX`,
    description: DESCRIPTION,
    url: `${SITE_URL}/zh/ubx/huawei/concurrent-pointer-chases`,
    locale: ZH_OG_LOCALE,
  },
  twitter: { title: `${TITLE} | InferenceX`, description: DESCRIPTION },
};

export default function UbenchxHuaweiConcurrentPointerChasesPageZh() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <ConcurrentPointerChasesContent />
      </div>
    </main>
  );
}
