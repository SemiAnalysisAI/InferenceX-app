import { IntraLncCommunicationContent } from '@/components/ubenchx/trainium3/intra-lnc-communication/IntraLncCommunicationContent';
import { ubenchxMetadata } from '@/lib/routing/ubenchx-meta';

const TITLE = 'uBenchX: Trainium3 Intra-LNC Communication';
const DESCRIPTION =
  'Amazon Trainium3 at LNC=2: latency and bandwidth of sendrecv, sendrecv_compute and shared HBM between the two NeuronCores of one logical NeuronCore.';

export const metadata = ubenchxMetadata(
  TITLE,
  DESCRIPTION,
  '/ubx/trainium3/intra-lnc-communication',
  'en',
);

export default function UbenchxTrainium3IntraLncCommunicationPage() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <IntraLncCommunicationContent />
      </div>
    </main>
  );
}
