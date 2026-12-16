import { TmaContent } from '@/components/ubenchx/blackwell/tma/TmaContent';
import { ubenchxMetadata } from '@/lib/routing/ubenchx-meta';

const TITLE = 'uBenchX: Blackwell TMA';
const DESCRIPTION =
  'NVIDIA Blackwell B200 TMA 2D loads from HBM to shared memory: throughput of every configuration and latency of one load, by bytes in flight per SM.';

export const metadata = ubenchxMetadata(TITLE, DESCRIPTION, '/ubx/blackwell/tma', 'en');

export default function UbenchxBlackwellTmaPage() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <TmaContent />
      </div>
    </main>
  );
}
