import { hwToGpuKey } from './normalizers';

export interface RuntimeMetadata {
  kv_offloading?: string;
  kv_offload_backend?: string;
  kv_offload_backend_version?: string;
  kv_p2p_transfer?: string;
  router_name?: string;
  router_version?: string;
  spec_algorithm?: string;
  spec_draft_model?: string;
  /** Chip key of the prefill pool; set only when the two pools run on different chips. */
  prefill_hw?: string;
  /** Chip key of the decode pool; set only when the two pools run on different chips. */
  decode_hw?: string;
}

function nonEmptyString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined;
}

function componentMetadata(raw: unknown): { name?: string; version?: string } {
  const legacyName = nonEmptyString(raw);
  if (legacyName) return { name: legacyName };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const metadata = raw as Record<string, unknown>;
  return {
    name: nonEmptyString(metadata.name),
    version: nonEmptyString(metadata.version),
  };
}

export function extractRuntimeMetadata(row: Record<string, unknown>): RuntimeMetadata {
  const metadata: RuntimeMetadata = {};
  const kvOffloading = nonEmptyString(row.kv_offloading);
  if (kvOffloading) metadata.kv_offloading = kvOffloading;

  const backend = componentMetadata(row.kv_offload_backend);
  if (backend.name) {
    metadata.kv_offload_backend = backend.name;
    if (backend.version) metadata.kv_offload_backend_version = backend.version;
  }

  const transfer = nonEmptyString(row.kv_p2p_transfer);
  if (transfer) metadata.kv_p2p_transfer = transfer;

  const router = componentMetadata(row.router);
  if (router.name) {
    metadata.router_name = router.name;
    if (router.version) metadata.router_version = router.version;
  }

  const algorithm = nonEmptyString(row.spec_algorithm);
  if (algorithm) metadata.spec_algorithm = algorithm;
  const draftModel = nonEmptyString(row.spec_draft_model);
  if (draftModel) metadata.spec_draft_model = draftModel;

  // The producer names each pool's chip only for mixed-hardware runs. Both must be
  // registered chips, or the row keeps pricing every chip as its own `hw`.
  const prefillHw = hwToGpuKey(nonEmptyString(row.prefill_hw) ?? '');
  const decodeHw = hwToGpuKey(nonEmptyString(row.decode_hw) ?? '');
  if (prefillHw && decodeHw && prefillHw !== decodeHw) {
    metadata.prefill_hw = prefillHw;
    metadata.decode_hw = decodeHw;
  }

  return metadata;
}
