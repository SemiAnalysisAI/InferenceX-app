import { GemmContent } from '@/components/ubenchx/huawei/gemm/GemmContent';
import { ubenchxMetadata } from '@/lib/routing/ubenchx-meta';

// zh pending: the Chinese copy is written in one pass once the English is settled.
const TITLE = 'uBenchX: Ascend 950PR GEMM';
const DESCRIPTION =
  'BF16 GEMM on Huawei Ascend 950PR and seven GPUs: median and best FLOP utilization and throughput over 1,055 shapes.';

export const metadata = ubenchxMetadata(TITLE, DESCRIPTION, '/ubx/huawei/gemm', 'zh');

export default function UbenchxHuaweiGemmPageZh() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <GemmContent />
      </div>
    </main>
  );
}
