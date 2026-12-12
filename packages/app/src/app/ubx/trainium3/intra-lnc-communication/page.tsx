import type { Metadata } from 'next';

import { IntraLncCommunicationContent } from '@/components/ubenchx/trainium3/intra-lnc-communication/IntraLncCommunicationContent';
import { Trn3Shell } from '@/components/ubenchx/trainium3/Trn3Page';
import { enAlternates } from '@/lib/i18n/i18n';
import { SITE_URL } from '@semianalysisai/inferencex-constants';

const TITLE = 'uBenchX: Trainium3 Intra-LNC Communication';
const DESCRIPTION =
  'AWS Trainium3 at LNC=2: latency and bandwidth of sendrecv, sendrecv_compute and shared HBM between the two NeuronCores of one logical NeuronCore.';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: enAlternates('/ubx/trainium3/intra-lnc-communication'),
  robots: { index: false, follow: false },
  openGraph: {
    title: `${TITLE} | InferenceX`,
    description: DESCRIPTION,
    url: `${SITE_URL}/ubx/trainium3/intra-lnc-communication`,
  },
  twitter: { title: `${TITLE} | InferenceX`, description: DESCRIPTION },
};

export default function UbenchxTrainium3IntraLncCommunicationPage() {
  return (
    <Trn3Shell current="intra-lnc-communication">
      <IntraLncCommunicationContent />
    </Trn3Shell>
  );
}
