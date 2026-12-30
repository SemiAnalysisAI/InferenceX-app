import { PowerThrottlingContent } from '@/components/ubenchx/rubin/power-throttling/PowerThrottlingContent';
import { ubenchxMetadata } from '@/lib/routing/ubenchx-meta';

const TITLE = 'uBenchX: Rubin Power Throttling';
const DESCRIPTION =
  'Tensor core TFLOP/s per GPU in the first 10 s of sustained tcgen05.mma on a Vera Rubin NVL72 tray, per element format. Log time axis, 0.1 s at its middle.';

export const metadata = ubenchxMetadata(TITLE, DESCRIPTION, '/ubx/rubin/power-throttling', 'en');

export default function UbenchxRubinPowerThrottlingPage() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <PowerThrottlingContent />
      </div>
    </main>
  );
}
