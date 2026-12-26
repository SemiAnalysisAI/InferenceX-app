import { PowerThrottlingContent } from '@/components/ubenchx/rubin/power-throttling/PowerThrottlingContent';
import { ubenchxMetadata } from '@/lib/routing/ubenchx-meta';

const TITLE = 'uBenchX：Rubin 功耗降频';
const DESCRIPTION =
  'Vera Rubin NVL72 单个 tray 持续运行 tcgen05.mma 180 s 期间，各元素格式的单 GPU 张量核心 TFLOP/s，时间轴为对数刻度。';

export const metadata = ubenchxMetadata(TITLE, DESCRIPTION, '/ubx/rubin/power-throttling', 'zh');

export default function UbenchxRubinPowerThrottlingPageZh() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <PowerThrottlingContent />
      </div>
    </main>
  );
}
