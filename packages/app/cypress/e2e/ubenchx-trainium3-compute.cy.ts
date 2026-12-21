import { matmulPerformanceTests } from '../support/ubenchx-trainium3/matmul-performance';
import { systolicArrayTests } from '../support/ubenchx-trainium3/systolic-array';

describe('Trainium3 microbenchmark set', () => {
  systolicArrayTests();
  matmulPerformanceTests();
});
