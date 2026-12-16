import { MatmulPerformanceContent } from '@/components/ubenchx/trainium3/matmul-performance/MatmulPerformanceContent';
import { ubenchxMetadata } from '@/lib/routing/ubenchx-meta';

const TITLE = 'uBenchX: Trainium3 Matmul Performance';
const DESCRIPTION =
  'Amazon Trainium3 Tensor Engine matmul throughput, initiation interval and latency for BF16, FP8 double-row, MXFP8 and MXFP8 row tiling across matmul width.';

export const metadata = ubenchxMetadata(
  TITLE,
  DESCRIPTION,
  '/ubx/trainium3/matmul-performance',
  'en',
);

export default function UbenchxTrainium3MatmulPerformancePage() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <MatmulPerformanceContent />
      </div>
    </main>
  );
}
