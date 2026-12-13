import type { Trainium3Result } from '../trainium3/dataset';
import { ASYNC_COPY_RESULT } from './async-copy/result';
import { CORE_MEMORY_PROFILE_RESULT } from './core-memory-profile/result';
import type { BlackwellTestSlug } from './tests';

/**
 * Every Blackwell result by test slug, for the read-only API. Each view imports only its own
 * result module; this registry pulls in every data file, so no page may import it. A result has
 * the shape the Trainium3 set defined for a hardware set (`trainium3/dataset.ts`).
 */
export const BLACKWELL_RESULTS: Record<BlackwellTestSlug, Trainium3Result> = {
  'async-copy': ASYNC_COPY_RESULT,
  'core-memory-profile': CORE_MEMORY_PROFILE_RESULT,
};
