import { PsumSbufBandwidthContent } from '@/components/ubenchx/trainium3/psum-sbuf-bandwidth/PsumSbufBandwidthContent';
import { ubenchxMetadata } from '@/lib/routing/ubenchx-meta';

const TITLE = 'uBenchX：Trainium3 PSUM 与 SBUF 带宽';
const DESCRIPTION =
  'Amazon Trainium3 上 PSUM 到 SBUF 的拷贝带宽，以每个时钟周期的字节数表示：VectorE 与 ScalarE 分别单独运行、同时运行以及两者合计，拷贝大小从 32 KiB 到 2 MiB。';

export const metadata = ubenchxMetadata(
  TITLE,
  DESCRIPTION,
  '/ubx/trainium3/psum-sbuf-bandwidth',
  'zh',
);

export default function UbenchxTrainium3PsumSbufBandwidthPageZh() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <PsumSbufBandwidthContent />
      </div>
    </main>
  );
}
