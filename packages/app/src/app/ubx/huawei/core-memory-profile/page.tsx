import type { Metadata } from 'next';

import { CoreMemoryProfileContent } from '@/components/ubenchx/huawei/core-memory-profile/CoreMemoryProfileContent';
import { enAlternates } from '@/lib/i18n/i18n';
import { SITE_URL } from '@semianalysisai/inferencex-constants';

const TITLE = 'uBenchX: Ascend 950PR Core Memory-Access Profile';
const DESCRIPTION =
  'Huawei Ascend 950PR Cube and Vector core memory-access profiles in raw SYS_CNT ticks, with one active core and with concurrent launches.';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: enAlternates('/ubx/huawei/core-memory-profile'),
  robots: { index: false, follow: false },
  openGraph: {
    title: `${TITLE} | InferenceX`,
    description: DESCRIPTION,
    url: `${SITE_URL}/ubx/huawei/core-memory-profile`,
  },
  twitter: { title: `${TITLE} | InferenceX`, description: DESCRIPTION },
};

export default function UbenchxHuaweiCoreMemoryProfilePage() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <CoreMemoryProfileContent />
      </div>
    </main>
  );
}
