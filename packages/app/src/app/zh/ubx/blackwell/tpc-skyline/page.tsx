import type { Metadata } from 'next';

import { TpcSkylineContent } from '@/components/ubenchx/blackwell/tpc-skyline/TpcSkylineContent';
import { zhAlternates, ZH_OG_LOCALE } from '@/lib/i18n/i18n';
import { SITE_URL } from '@semianalysisai/inferencex-constants';

const TITLE = 'uBenchX：Blackwell TPC Skyline';
const DESCRIPTION =
  '展示 NVIDIA GPU 实测 TPC per GPC 分组，以及 Blackwell B200 各 SM 之间 L2 延迟差异的热力图，按 GPC 和 die 排列。';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: zhAlternates('/ubx/blackwell/tpc-skyline'),
  robots: { index: false, follow: false },
  openGraph: {
    title: `${TITLE} | InferenceX`,
    description: DESCRIPTION,
    url: `${SITE_URL}/zh/ubx/blackwell/tpc-skyline`,
    locale: ZH_OG_LOCALE,
  },
  twitter: { title: `${TITLE} | InferenceX`, description: DESCRIPTION },
};

export default function UbenchxBlackwellTpcSkylinePageZh() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <TpcSkylineContent />
      </div>
    </main>
  );
}
