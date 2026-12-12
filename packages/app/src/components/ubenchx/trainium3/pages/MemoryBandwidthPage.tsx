import { HbmBandwidthContent } from '../hbm-bandwidth/HbmBandwidthContent';
import { PsumSbufBandwidthContent } from '../psum-sbuf-bandwidth/PsumSbufBandwidthContent';
import { Trn3Page } from '../Trn3Page';

/** Memory Bandwidth: the memory views of the Trainium3 set on one page. */
export function MemoryBandwidthPage() {
  return (
    <Trn3Page
      page="memory-bandwidth"
      views={{
        'hbm-bandwidth': <HbmBandwidthContent />,
        'psum-sbuf-bandwidth': <PsumSbufBandwidthContent />,
      }}
    />
  );
}
