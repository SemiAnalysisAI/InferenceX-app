import { MmaInFlightContent } from '@/components/ubenchx/blackwell/mma-in-flight/MmaInFlightContent';
import { ubenchxMetadata } from '@/lib/routing/ubenchx-meta';

const TITLE = 'uBenchX: Blackwell MMA In-Flight Instruction Count';
const DESCRIPTION =
  'NVIDIA Blackwell B200 tensor core throughput, burst latency and FLOP utilization with 1 to 10 MMA instructions in flight, by precision and MMA mode.';

export const metadata = ubenchxMetadata(TITLE, DESCRIPTION, '/ubx/blackwell/mma-in-flight', 'en');

export default function UbenchxBlackwellMmaInFlightPage() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <MmaInFlightContent />
      </div>
    </main>
  );
}
