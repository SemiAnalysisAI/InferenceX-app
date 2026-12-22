import { TmaMulticastContent } from '@/components/ubenchx/blackwell/tma-multicast/TmaMulticastContent';
import { ubenchxMetadata } from '@/lib/routing/ubenchx-meta';

const TITLE = 'uBenchX: Blackwell TMA Multicast';
const DESCRIPTION =
  'NVIDIA Blackwell B200 TMA multicast in clusters of 2: shared memory fill throughput and L2 traffic, explicit and implicit, by bytes in flight.';

export const metadata = ubenchxMetadata(TITLE, DESCRIPTION, '/ubx/blackwell/tma-multicast', 'en');

export default function UbenchxBlackwellTmaMulticastPage() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <TmaMulticastContent />
      </div>
    </main>
  );
}
