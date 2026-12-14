import type { Metadata } from 'next';

import { CollectivesContent } from '@/components/ubenchx/trainium3/collectives/CollectivesContent';
import { zhAlternates, ZH_OG_LOCALE } from '@/lib/i18n/i18n';
import { SITE_URL } from '@semianalysisai/inferencex-constants';

// zh pending: English placeholders below until the final translation pass.
const TITLE = 'uBenchX: Trainium3 Collectives';
const DESCRIPTION =
  'Amazon Trainium3 and Trainium3n collectives: bandwidth and latency from one chip to a four-node server.';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: zhAlternates('/ubx/trainium3/collectives'),
  robots: { index: false, follow: false },
  openGraph: {
    title: `${TITLE} | InferenceX`,
    description: DESCRIPTION,
    url: `${SITE_URL}/zh/ubx/trainium3/collectives`,
    locale: ZH_OG_LOCALE,
  },
  twitter: { title: `${TITLE} | InferenceX`, description: DESCRIPTION },
};

export default function UbenchxTrainium3CollectivesPageZh() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <CollectivesContent />
      </div>
    </main>
  );
}
