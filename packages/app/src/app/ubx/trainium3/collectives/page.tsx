import { CollectivesContent } from '@/components/ubenchx/trainium3/collectives/CollectivesContent';
import { ubenchxMetadata } from '@/lib/routing/ubenchx-meta';

const TITLE = 'uBenchX: Trainium3 Collectives';
const DESCRIPTION =
  'Amazon Trainium3 and Trainium3n: all-reduce, all-gather, reduce-scatter and all-to-all bandwidth and latency from one chip to a four-node server.';

export const metadata = ubenchxMetadata(TITLE, DESCRIPTION, '/ubx/trainium3/collectives', 'en');

export default function UbenchxTrainium3CollectivesPage() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <CollectivesContent />
      </div>
    </main>
  );
}
