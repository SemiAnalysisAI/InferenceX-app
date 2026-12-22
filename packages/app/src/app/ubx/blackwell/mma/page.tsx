import { MmaContent } from '@/components/ubenchx/blackwell/mma/MmaContent';
import { ubenchxMetadata } from '@/lib/routing/ubenchx-meta';

const TITLE = 'uBenchX: Blackwell Tensor Core MMA';
const DESCRIPTION =
  'NVIDIA Blackwell B200 5th-generation tensor core MMA: throughput, FLOP utilization and latency by N for six precisions, 1SM and 2SM, SS and TS.';

export const metadata = ubenchxMetadata(TITLE, DESCRIPTION, '/ubx/blackwell/mma', 'en');

export default function UbenchxBlackwellMmaPage() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <MmaContent />
      </div>
    </main>
  );
}
