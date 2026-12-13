import type { Metadata } from 'next';

import { DieSharingGroupsContent } from '@/components/ubenchx/huawei/die-sharing-groups/DieSharingGroupsContent';
import { zhAlternates, ZH_OG_LOCALE } from '@/lib/i18n/i18n';
import { SITE_URL } from '@semianalysisai/inferencex-constants';

// zh pending: the Chinese copy is written in one pass once the English is settled.
const TITLE = 'uBenchX: Ascend 950PR Die Sharing Groups';
const DESCRIPTION =
  'Huawei Ascend 950PR die sharing groups: the subsystems of the two AI dies by sharing group, each with its Cube core and two Vector cores. Positions are schematic.';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: zhAlternates('/ubx/huawei/die-sharing-groups'),
  robots: { index: false, follow: false },
  openGraph: {
    title: `${TITLE} | InferenceX`,
    description: DESCRIPTION,
    url: `${SITE_URL}/zh/ubx/huawei/die-sharing-groups`,
    locale: ZH_OG_LOCALE,
  },
  twitter: { title: `${TITLE} | InferenceX`, description: DESCRIPTION },
};

export default function UbenchxHuaweiDieSharingGroupsPageZh() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <DieSharingGroupsContent />
      </div>
    </main>
  );
}
