import { HbmBandwidthContent } from '@/components/ubenchx/trainium3/hbm-bandwidth/HbmBandwidthContent';
import { ubenchxMetadata } from '@/lib/routing/ubenchx-meta';

const TITLE = 'uBenchX: Trainium3 HBM Bandwidth';
const DESCRIPTION =
  'Amazon Trainium3 HBM bandwidth: DMA load and store with static, hardware and software descriptors, on one NeuronCore and on all eight at once.';

export const metadata = ubenchxMetadata(TITLE, DESCRIPTION, '/ubx/trainium3/hbm-bandwidth', 'en');

export default function UbenchxTrainium3HbmBandwidthPage() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <HbmBandwidthContent />
      </div>
    </main>
  );
}
