import { AicpuOffloadContent } from '@/components/ubenchx/huawei/aicpu-offload/AicpuOffloadContent';
import { ubenchxMetadata } from '@/lib/routing/ubenchx-meta';

// zh pending: the Chinese copy is written in one pass once the English is settled.
const TITLE = 'uBenchX: Ascend 950PR AICPU vs Host CPU';
const DESCRIPTION =
  'Huawei Ascend 950PR sparse index selection and gather: pipeline time with metadata steps on the AICPUs or the host CPU.';

export const metadata = ubenchxMetadata(TITLE, DESCRIPTION, '/ubx/huawei/aicpu-offload', 'zh');

export default function UbenchxHuaweiAicpuOffloadPageZh() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <AicpuOffloadContent />
      </div>
    </main>
  );
}
