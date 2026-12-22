import { ConcurrentPointerChasesContent } from '@/components/ubenchx/huawei/concurrent-pointer-chases/ConcurrentPointerChasesContent';
import { ubenchxMetadata } from '@/lib/routing/ubenchx-meta';

const TITLE = 'uBenchX: Ascend 950PR Concurrent Pointer Chases';
const DESCRIPTION =
  'Huawei Ascend 950PR concurrent pointer chases on the Vector cores: whole-launch time per step and aggregate throughput by launched blocks.';

export const metadata = ubenchxMetadata(
  TITLE,
  DESCRIPTION,
  '/ubx/huawei/concurrent-pointer-chases',
  'en',
);

export default function UbenchxHuaweiConcurrentPointerChasesPage() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <ConcurrentPointerChasesContent />
      </div>
    </main>
  );
}
