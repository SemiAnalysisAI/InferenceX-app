import { MmaContent } from '@/components/ubenchx/blackwell/mma/MmaContent';
import { ubenchxMetadata } from '@/lib/routing/ubenchx-meta';

// zh pending: the Chinese copy is written in one pass once the English is settled.
const TITLE = 'uBenchX: Blackwell Tensor Core MMA';
const DESCRIPTION =
  'NVIDIA Blackwell B200 tensor core MMA: throughput, FLOP utilization and latency by N.';

export const metadata = ubenchxMetadata(TITLE, DESCRIPTION, '/ubx/blackwell/mma', 'zh');

export default function UbenchxBlackwellMmaPageZh() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <MmaContent />
      </div>
    </main>
  );
}
