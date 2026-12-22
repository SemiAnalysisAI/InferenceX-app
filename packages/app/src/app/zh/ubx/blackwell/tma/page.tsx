import { TmaContent } from '@/components/ubenchx/blackwell/tma/TmaContent';
import { ubenchxMetadata } from '@/lib/routing/ubenchx-meta';

// zh pending: the Chinese copy is written in one pass once the English is settled.
const TITLE = 'uBenchX: Blackwell TMA';
const DESCRIPTION =
  'NVIDIA Blackwell B200 TMA 2D tensor-map loads from HBM to shared memory, by bytes in flight per SM.';

export const metadata = ubenchxMetadata(TITLE, DESCRIPTION, '/ubx/blackwell/tma', 'zh');

export default function UbenchxBlackwellTmaPageZh() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <TmaContent />
      </div>
    </main>
  );
}
