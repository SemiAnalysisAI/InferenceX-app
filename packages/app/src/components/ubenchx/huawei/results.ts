import type { Trainium3Result } from '../trainium3/dataset';
import { AICPU_OFFLOAD_RESULT } from './aicpu-offload/result';
import { CONCURRENT_POINTER_CHASES_RESULT } from './concurrent-pointer-chases/result';
import { CORE_MEMORY_PROFILE_RESULT } from './core-memory-profile/result';
import { DIE_SHARING_GROUPS_RESULT } from './die-sharing-groups/result';
import { GEMM_RESULT } from './gemm/result';
import type { HuaweiTestSlug } from './tests';

/**
 * Every Huawei result by test slug, for the read-only API. Each view imports only its own result
 * module; this registry pulls in every data file, so no page may import it. A result has the
 * shape the Trainium3 set defined for a hardware set (`trainium3/dataset.ts`).
 */
export const HUAWEI_RESULTS: Record<HuaweiTestSlug, Trainium3Result> = {
  'concurrent-pointer-chases': CONCURRENT_POINTER_CHASES_RESULT,
  'core-memory-profile': CORE_MEMORY_PROFILE_RESULT,
  'die-sharing-groups': DIE_SHARING_GROUPS_RESULT,
  gemm: GEMM_RESULT,
  'aicpu-offload': AICPU_OFFLOAD_RESULT,
};
