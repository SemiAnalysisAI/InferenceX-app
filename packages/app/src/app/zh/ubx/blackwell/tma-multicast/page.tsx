import { TmaMulticastContent } from '@/components/ubenchx/blackwell/tma-multicast/TmaMulticastContent';
import { ubenchxMetadata } from '@/lib/routing/ubenchx-meta';

// zh pending: the Chinese copy is written in one pass once the English is settled.
const TITLE = 'uBenchX: Blackwell TMA Multicast';
const DESCRIPTION =
  'NVIDIA Blackwell B200 TMA multicast in clusters of 2, by bytes in flight per SM.';

export const metadata = ubenchxMetadata(TITLE, DESCRIPTION, '/ubx/blackwell/tma-multicast', 'zh');

export default function UbenchxBlackwellTmaMulticastPageZh() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <TmaMulticastContent />
      </div>
    </main>
  );
}
