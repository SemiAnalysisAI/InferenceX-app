import { MatmulPerformanceContent } from '../matmul-performance/MatmulPerformanceContent';
import { PowerThrottlingContent } from '../power-throttling/PowerThrottlingContent';
import { SystolicArrayContent } from '../systolic-array/SystolicArrayContent';
import { TranscendentalFunctionsContent } from '../transcendental-functions/TranscendentalFunctionsContent';
import { Trn3Page } from '../Trn3Page';

/** Compute Throughput: the compute views of the Trainium3 set on one page. */
export function ComputeThroughputPage() {
  return (
    <Trn3Page
      page="compute-throughput"
      views={{
        'systolic-array': <SystolicArrayContent />,
        'matmul-performance': <MatmulPerformanceContent />,
        'power-throttling': <PowerThrottlingContent />,
        'transcendental-functions': <TranscendentalFunctionsContent />,
      }}
    />
  );
}
