import { PowerThrottlingContent } from '@/components/ubenchx/trainium3/power-throttling/PowerThrottlingContent';
import { ubenchxMetadata } from '@/lib/routing/ubenchx-meta';

const TITLE = 'uBenchX: Trainium3 Power Throttling';
const DESCRIPTION =
  'Amazon Trainium3 Tensor Engine utilization, throttle level and throughput over time under sustained matmul: 1 chip and 1 NeuronCore, at 2.4 and 2.0 GHz.';

export const metadata = ubenchxMetadata(
  TITLE,
  DESCRIPTION,
  '/ubx/trainium3/power-throttling',
  'en',
);

export default function UbenchxTrainium3PowerThrottlingPage() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <PowerThrottlingContent />
      </div>
    </main>
  );
}
