import { AicpuOffloadContent } from '@/components/ubenchx/huawei/aicpu-offload/AicpuOffloadContent';
import { ubenchxMetadata } from '@/lib/routing/ubenchx-meta';

const TITLE = 'uBenchX: Ascend 950PR AICPU vs Host CPU';
const DESCRIPTION =
  'Huawei Ascend 950PR sparse index selection and gather with metadata steps on the AICPUs or the host CPU: pipeline time difference by batch and capacity.';

export const metadata = ubenchxMetadata(TITLE, DESCRIPTION, '/ubx/huawei/aicpu-offload', 'en');

export default function UbenchxHuaweiAicpuOffloadPage() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <AicpuOffloadContent />
      </div>
    </main>
  );
}
