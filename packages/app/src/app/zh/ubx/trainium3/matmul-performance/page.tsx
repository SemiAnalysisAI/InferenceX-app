import { MatmulPerformanceContent } from '@/components/ubenchx/trainium3/matmul-performance/MatmulPerformanceContent';
import { ubenchxMetadata } from '@/lib/routing/ubenchx-meta';

const TITLE = 'uBenchX：Trainium3 Matmul 性能';
const DESCRIPTION =
  'Amazon Trainium3 Tensor Engine 的 matmul 性能：BF16、FP8 double-row、MXFP8 及其 row tiling 在不同 matmul 宽度下的吞吐量、启动间隔和延迟。';

export const metadata = ubenchxMetadata(
  TITLE,
  DESCRIPTION,
  '/ubx/trainium3/matmul-performance',
  'zh',
);

export default function UbenchxTrainium3MatmulPerformancePageZh() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <MatmulPerformanceContent />
      </div>
    </main>
  );
}
