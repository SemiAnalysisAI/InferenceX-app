import { SystolicArrayContent } from '@/components/ubenchx/trainium3/systolic-array/SystolicArrayContent';
import { ubenchxMetadata } from '@/lib/routing/ubenchx-meta';

const TITLE = 'uBenchX：Trainium3 脉动阵列模型';
const DESCRIPTION =
  '逐步演示 Amazon Trainium3 的 Tensor Engine 如何在 weight-stationary 脉动阵列上完成一次矩阵乘法。这是示意模型，并非实测数据。';

export const metadata = ubenchxMetadata(TITLE, DESCRIPTION, '/ubx/trainium3/systolic-array', 'zh');

export default function UbenchxTrainium3SystolicArrayPageZh() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <SystolicArrayContent />
      </div>
    </main>
  );
}
