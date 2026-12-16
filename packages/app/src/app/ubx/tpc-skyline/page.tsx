import { TpcSkylineContent } from '@/components/ubenchx/TpcSkylineContent';
import { ubenchxMetadata } from '@/lib/routing/ubenchx-meta';

const TITLE = 'uBenchX: TPC Skyline & SKU configurations';
const DESCRIPTION =
  'Measured NVIDIA TPC per GPC groupings alongside Huawei 950PR SKU configuration counts, clocks, memory and cache capacities.';

export const metadata = ubenchxMetadata(TITLE, DESCRIPTION, '/ubx/tpc-skyline', 'en');

export default function UbenchxTpcSkylinePage() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <TpcSkylineContent />
      </div>
    </main>
  );
}
