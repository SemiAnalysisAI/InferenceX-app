import { AsyncCopyContent } from '@/components/ubenchx/blackwell/async-copy/AsyncCopyContent';
import { ubenchxMetadata } from '@/lib/routing/ubenchx-meta';

const TITLE = 'uBenchX: Blackwell Asynchronous Copy (LDGSTS)';
const DESCRIPTION =
  'NVIDIA Blackwell B200 asynchronous copy (LDGSTS) from HBM to shared memory: throughput and latency by bytes in flight, FlashInfer MHA and MLA sweeps.';

export const metadata = ubenchxMetadata(TITLE, DESCRIPTION, '/ubx/blackwell/async-copy', 'en');

export default function UbenchxBlackwellAsyncCopyPage() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <AsyncCopyContent />
      </div>
    </main>
  );
}
