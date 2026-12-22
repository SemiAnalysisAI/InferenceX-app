import type { Trainium3Result } from './dataset';
import { HBM_BANDWIDTH_RESULT } from './hbm-bandwidth/result';
import { PSUM_SBUF_BANDWIDTH_RESULT } from './psum-sbuf-bandwidth/result';
import { SYSTOLIC_ARRAY_RESULT } from './systolic-array/result';
import { MATMUL_PERFORMANCE_RESULT } from './matmul-performance/result';
import { POWER_THROTTLING_FULL_RESULT } from './power-throttling/timelines';
import { TRANSCENDENTAL_FUNCTIONS_RESULT } from './transcendental-functions/result';
import { INTRA_LNC_COMMUNICATION_RESULT } from './intra-lnc-communication/result';
import { COLLECTIVES_RESULT } from './collectives/result';
import { TOPOLOGY_RESULT } from './topology/result';
import { HEATMAP_RESULT } from './heatmap/result';
import type { Trainium3TestSlug } from './tests';

/**
 * Every Trainium3 result by test slug, for the read-only API. Each view imports only its own
 * result module; this registry pulls in every data file, so no page may import it.
 */
export const TRAINIUM3_RESULTS: Record<Trainium3TestSlug, Trainium3Result> = {
  'hbm-bandwidth': HBM_BANDWIDTH_RESULT,
  'psum-sbuf-bandwidth': PSUM_SBUF_BANDWIDTH_RESULT,
  'systolic-array': SYSTOLIC_ARRAY_RESULT,
  'matmul-performance': MATMUL_PERFORMANCE_RESULT,
  'power-throttling': POWER_THROTTLING_FULL_RESULT,
  'transcendental-functions': TRANSCENDENTAL_FUNCTIONS_RESULT,
  'intra-lnc-communication': INTRA_LNC_COMMUNICATION_RESULT,
  collectives: COLLECTIVES_RESULT,
  topology: TOPOLOGY_RESULT,
  heatmap: HEATMAP_RESULT,
};
