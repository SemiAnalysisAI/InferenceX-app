import type { Trainium3Result } from '../trainium3/dataset';
import { ASYNC_COPY_VS_TMA_RESULT } from './async-copy-vs-tma/result';
import { ASYNC_COPY_RESULT } from './async-copy/result';
import { CORE_MEMORY_PROFILE_RESULT } from './core-memory-profile/result';
import { MMA_IN_FLIGHT_RESULT } from './mma-in-flight/result';
import { MMA_RESULT } from './mma/result';
import { TMA_MULTICAST_RESULT } from './tma-multicast/result';
import { TMA_RESULT } from './tma/result';
import { TPC_SKYLINE_RESULT, type BlackwellTpcSkylineResult } from './tpc-skyline/result';
import type { BlackwellTestSlug } from './tests';

/**
 * Every Blackwell result by test slug, for the read-only API. Each view imports only its own
 * result module; this registry pulls in every data file, so no page may import it. A result has
 * the shape the Trainium3 set defined for a hardware set (`trainium3/dataset.ts`), except TPC
 * Skyline, which is a table and a heatmap that the app measured itself (`tpc-skyline/result.ts`).
 */
export const BLACKWELL_RESULTS: Record<
  Exclude<BlackwellTestSlug, 'tpc-skyline'>,
  Trainium3Result
> & { 'tpc-skyline': BlackwellTpcSkylineResult } = {
  'async-copy': ASYNC_COPY_RESULT,
  tma: TMA_RESULT,
  'async-copy-vs-tma': ASYNC_COPY_VS_TMA_RESULT,
  'tma-multicast': TMA_MULTICAST_RESULT,
  'mma-in-flight': MMA_IN_FLIGHT_RESULT,
  mma: MMA_RESULT,
  'tpc-skyline': TPC_SKYLINE_RESULT,
  'core-memory-profile': CORE_MEMORY_PROFILE_RESULT,
};
