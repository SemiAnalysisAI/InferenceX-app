import { AsyncCopyContent } from '@/components/ubenchx/blackwell/async-copy/AsyncCopyContent';
import { ubenchxMetadata } from '@/lib/routing/ubenchx-meta';

// zh pending: the Chinese copy is written in one pass once the English is settled.
const TITLE = 'uBenchX: Blackwell Asynchronous Copy (LDGSTS)';
const DESCRIPTION =
  'NVIDIA Blackwell B200 asynchronous copy (LDGSTS): throughput and latency by bytes in flight per SM.';

export const metadata = ubenchxMetadata(TITLE, DESCRIPTION, '/ubx/blackwell/async-copy', 'zh');

export default function UbenchxBlackwellAsyncCopyPageZh() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <AsyncCopyContent />
      </div>
    </main>
  );
}
