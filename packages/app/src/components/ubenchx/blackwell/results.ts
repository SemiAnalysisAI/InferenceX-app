import type { Trainium3Result } from '../trainium3/dataset';
import { ASYNC_COPY_VS_TMA_RESULT } from './async-copy-vs-tma/result';
import { ASYNC_COPY_RESULT } from './async-copy/result';
import { TMA_MULTICAST_RESULT } from './tma-multicast/result';
import { TMA_RESULT } from './tma/result';
import type { BlackwellTestSlug } from './tests';

/**
 * Every Blackwell result by test slug, for the read-only API. Each view imports only its own
 * result module; this registry pulls in every data file, so no page may import it. A result has
 * the shape the Trainium3 set defined for a hardware set (`trainium3/dataset.ts`).
 */
export const BLACKWELL_RESULTS: Record<BlackwellTestSlug, Trainium3Result> = {
  'async-copy': ASYNC_COPY_RESULT,
  tma: TMA_RESULT,
  'async-copy-vs-tma': ASYNC_COPY_VS_TMA_RESULT,
  'tma-multicast': TMA_MULTICAST_RESULT,
};
