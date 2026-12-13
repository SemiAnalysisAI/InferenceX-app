import type { Trainium3Result } from '../trainium3/dataset';
import { CORE_MEMORY_PROFILE_RESULT } from './core-memory-profile/result';
import type { HuaweiTestSlug } from './tests';

/**
 * Every Huawei result by test slug, for the read-only API. Each view imports only its own result
 * module; this registry pulls in every data file, so no page may import it. A result has the
 * shape the Trainium3 set defined for a hardware set (`trainium3/dataset.ts`).
 */
export const HUAWEI_RESULTS: Record<HuaweiTestSlug, Trainium3Result> = {
  'core-memory-profile': CORE_MEMORY_PROFILE_RESULT,
};
