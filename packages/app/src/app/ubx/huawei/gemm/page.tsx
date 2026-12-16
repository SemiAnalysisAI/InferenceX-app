import { GemmContent } from '@/components/ubenchx/huawei/gemm/GemmContent';
import { ubenchxMetadata } from '@/lib/routing/ubenchx-meta';

const TITLE = 'uBenchX: Ascend 950PR GEMM';
const DESCRIPTION =
  'BF16 GEMM on Huawei Ascend 950PR and seven GPUs: median and best FLOP utilization and throughput of stock torch.matmul over 1,055 shapes.';

export const metadata = ubenchxMetadata(TITLE, DESCRIPTION, '/ubx/huawei/gemm', 'en');

export default function UbenchxHuaweiGemmPage() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <GemmContent />
      </div>
    </main>
  );
}
