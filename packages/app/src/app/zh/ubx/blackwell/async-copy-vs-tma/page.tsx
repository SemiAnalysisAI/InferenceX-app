import { AsyncCopyVsTmaContent } from '@/components/ubenchx/blackwell/async-copy-vs-tma/AsyncCopyVsTmaContent';
import { ubenchxMetadata } from '@/lib/routing/ubenchx-meta';

// zh pending: the Chinese copy is written in one pass once the English is settled.
const TITLE = 'uBenchX: Blackwell Async Copy vs. TMA';
const DESCRIPTION =
  'NVIDIA Blackwell B200 async copy (LDGSTS) against TMA loads from HBM to shared memory, by bytes in flight per SM.';

export const metadata = ubenchxMetadata(
  TITLE,
  DESCRIPTION,
  '/ubx/blackwell/async-copy-vs-tma',
  'zh',
);

export default function UbenchxBlackwellAsyncCopyVsTmaPageZh() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <AsyncCopyVsTmaContent />
      </div>
    </main>
  );
}
