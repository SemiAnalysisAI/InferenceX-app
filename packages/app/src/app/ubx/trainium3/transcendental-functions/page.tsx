import { TranscendentalFunctionsContent } from '@/components/ubenchx/trainium3/transcendental-functions/TranscendentalFunctionsContent';
import { ubenchxMetadata } from '@/lib/routing/ubenchx-meta';

const TITLE = 'uBenchX: Trainium3 Transcendental Functions';
const DESCRIPTION =
  'Amazon Trainium3 softmax exp and activation-function throughput on the Vector and Scalar Engines of one NeuronCore, by instruction width.';

export const metadata = ubenchxMetadata(
  TITLE,
  DESCRIPTION,
  '/ubx/trainium3/transcendental-functions',
  'en',
);

export default function UbenchxTrainium3TranscendentalFunctionsPage() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <TranscendentalFunctionsContent />
      </div>
    </main>
  );
}
