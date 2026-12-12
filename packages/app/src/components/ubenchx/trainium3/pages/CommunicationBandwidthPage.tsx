import { CollectivesContent } from '../collectives/CollectivesContent';
import { HeatmapContent } from '../heatmap/HeatmapContent';
import { TopologyContent } from '../topology/TopologyContent';
import { Trn3Page } from '../Trn3Page';

/** Communication Bandwidth: the communication views of the Trainium3 set on one page. */
export function CommunicationBandwidthPage() {
  return (
    <Trn3Page
      page="communication-bandwidth"
      views={{
        collectives: <CollectivesContent />,
        topology: <TopologyContent />,
        heatmap: <HeatmapContent />,
      }}
    />
  );
}
