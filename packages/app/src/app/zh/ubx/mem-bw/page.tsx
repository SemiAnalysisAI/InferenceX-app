import { UbenchxContent } from '@/components/ubenchx/UbenchxContent';
import { ubenchxMetadata } from '@/lib/routing/ubenchx-meta';

const TITLE = 'uBenchX：HBM 带宽';
const DESCRIPTION =
  '在 NVIDIA 和 AMD GPU、Huawei 950PR 及 Amazon Trainium3 上测量显存拷贝带宽的微基准测试：展示从 8 B 到 16 GiB 各消息大小下的延迟、带宽和显存带宽利用率（MBU）。';

export const metadata = ubenchxMetadata(TITLE, DESCRIPTION, '/ubx/mem-bw', 'zh');

export default function UbenchxMemBwPageZh() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <UbenchxContent />
      </div>
    </main>
  );
}
