import type { Metadata } from 'next';

import { PsumSbufBandwidthContent } from '@/components/ubenchx/trainium3/psum-sbuf-bandwidth/PsumSbufBandwidthContent';
import { enAlternates } from '@/lib/i18n/i18n';
import { SITE_URL } from '@semianalysisai/inferencex-constants';

const TITLE = 'uBenchX: Trainium3 PSUM and SBUF Bandwidth';
const DESCRIPTION =
  'Amazon Trainium3 PSUM to SBUF copy bandwidth in bytes per clock cycle: VectorE and ScalarE alone, both at once and combined, from 32 KiB to 2 MiB.';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: enAlternates('/ubx/trainium3/psum-sbuf-bandwidth'),
  robots: { index: false, follow: false },
  openGraph: {
    title: `${TITLE} | InferenceX`,
    description: DESCRIPTION,
    url: `${SITE_URL}/ubx/trainium3/psum-sbuf-bandwidth`,
  },
  twitter: { title: `${TITLE} | InferenceX`, description: DESCRIPTION },
};

export default function UbenchxTrainium3PsumSbufBandwidthPage() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <PsumSbufBandwidthContent />
      </div>
    </main>
  );
}
