import { UbenchxContent } from '@/components/ubenchx/UbenchxContent';
import { ubenchxMetadata } from '@/lib/routing/ubenchx-meta';

const TITLE = 'uBenchX: HBM Bandwidth';
const DESCRIPTION =
  'Device-memory copy bandwidth on NVIDIA and AMD GPUs, Huawei 950PR and Amazon Trainium3: latency, bandwidth and utilization (MBU) from 8 B to 16 GiB.';

export const metadata = ubenchxMetadata(TITLE, DESCRIPTION, '/ubx/mem-bw', 'en');

export default function UbenchxMemBwPage() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <UbenchxContent />
      </div>
    </main>
  );
}
