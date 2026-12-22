import { SystolicArrayContent } from '@/components/ubenchx/trainium3/systolic-array/SystolicArrayContent';
import { ubenchxMetadata } from '@/lib/routing/ubenchx-meta';

const TITLE = 'uBenchX: Trainium3 Systolic Array Model';
const DESCRIPTION =
  'Step through how the Amazon Trainium3 Tensor Engine multiplies matrices on a weight-stationary systolic array. An explanatory model, not a measurement.';

export const metadata = ubenchxMetadata(TITLE, DESCRIPTION, '/ubx/trainium3/systolic-array', 'en');

export default function UbenchxTrainium3SystolicArrayPage() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <SystolicArrayContent />
      </div>
    </main>
  );
}
