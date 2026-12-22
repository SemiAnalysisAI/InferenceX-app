import { PsumSbufBandwidthContent } from '@/components/ubenchx/trainium3/psum-sbuf-bandwidth/PsumSbufBandwidthContent';
import { ubenchxMetadata } from '@/lib/routing/ubenchx-meta';

const TITLE = 'uBenchX: Trainium3 PSUM and SBUF Bandwidth';
const DESCRIPTION =
  'Amazon Trainium3 PSUM to SBUF copy bandwidth in bytes per clock cycle: VectorE and ScalarE alone, both at once and combined, from 32 KiB to 2 MiB.';

export const metadata = ubenchxMetadata(
  TITLE,
  DESCRIPTION,
  '/ubx/trainium3/psum-sbuf-bandwidth',
  'en',
);

export default function UbenchxTrainium3PsumSbufBandwidthPage() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <PsumSbufBandwidthContent />
      </div>
    </main>
  );
}
