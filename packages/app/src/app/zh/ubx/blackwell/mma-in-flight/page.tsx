import { MmaInFlightContent } from '@/components/ubenchx/blackwell/mma-in-flight/MmaInFlightContent';
import { ubenchxMetadata } from '@/lib/routing/ubenchx-meta';

// zh pending: the Chinese copy is written in one pass once the English is settled.
const TITLE = 'uBenchX: Blackwell MMA In-Flight Instruction Count';
const DESCRIPTION =
  'NVIDIA Blackwell B200 tensor core throughput and latency with 1 to 10 MMA instructions in flight.';

export const metadata = ubenchxMetadata(TITLE, DESCRIPTION, '/ubx/blackwell/mma-in-flight', 'zh');

export default function UbenchxBlackwellMmaInFlightPageZh() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <MmaInFlightContent />
      </div>
    </main>
  );
}
