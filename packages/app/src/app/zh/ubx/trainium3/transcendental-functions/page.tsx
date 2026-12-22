import { TranscendentalFunctionsContent } from '@/components/ubenchx/trainium3/transcendental-functions/TranscendentalFunctionsContent';
import { ubenchxMetadata } from '@/lib/routing/ubenchx-meta';

const TITLE = 'uBenchX：Trainium3 超越函数';
const DESCRIPTION =
  'Amazon Trainium3 单个 NeuronCore 上，Vector Engine 与 Scalar Engine 的 softmax exp 和激活函数吞吐量随指令宽度（fdim）的变化。';

export const metadata = ubenchxMetadata(
  TITLE,
  DESCRIPTION,
  '/ubx/trainium3/transcendental-functions',
  'zh',
);

export default function UbenchxTrainium3TranscendentalFunctionsPageZh() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <TranscendentalFunctionsContent />
      </div>
    </main>
  );
}
