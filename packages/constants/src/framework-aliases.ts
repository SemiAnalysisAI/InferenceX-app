import { MODEL_REGISTRY, type ModelName } from './models';

export interface FwEntry {
  label: string;
}

export const FW_REGISTRY: Record<string, FwEntry> = {
  atom: { label: 'ATOM¹' },
  'coreweave-vera-rubin': { label: 'Vera Rubin' },
  'dynamo-gpt-ada': { label: 'GPT-Ada' },
  'dynamo-sglang': { label: 'Dynamo SGLang' },
  'dynamo-tilert': { label: 'Dynamo TileRT' },
  'dynamo-trt': { label: 'Dynamo TRTLLM' },
  'dynamo-vllm': { label: 'Dynamo vLLM' },
  'gpt-ada': { label: 'GPT-Ada' },
  'infera-sglang': { label: 'Infera SGLang' },
  'llmd-vllm': { label: 'llm-d vLLM' },
  'mooncake-atom': { label: 'Mooncake ATOMesh¹' },
  'mori-sglang': { label: 'MoRI SGLang' },
  'vllm-disagg': { label: 'MoRI vLLM' },
  'rubin-july': { label: 'July' },
  sglang: { label: 'SGLang' },
  tilert: { label: 'TileRT' },
  teacup: { label: 'Teacup' },
  tokenspeed: { label: 'TokenSpeed' },
  trt: { label: 'TRTLLM' },
  vllm: { label: 'vLLM' },
  'vllm-omni': { label: 'vLLM-Omni' },
};

export const FRAMEWORK_KEYS = new Set(Object.keys(FW_REGISTRY));

/**
 * Registered keys that lists of tested frameworks leave out: two that name a Vera Rubin preview, not
 * a framework, and frameworks with no published results. Remove one once its results are published.
 */
export const UNLISTED_FRAMEWORK_KEYS: ReadonlySet<string> = new Set([
  'coreweave-vera-rubin',
  'rubin-july',
  'infera-sglang',
  'vllm-omni',
]);

export const SPEC_METHOD_KEYS = new Set(['mtp', 'none']);

export const FRAMEWORK_ALIASES: Record<string, { canonical: string; disagg?: boolean }> = {
  'atom-disagg': { canonical: 'mooncake-atom', disagg: true },
  'sglang-disagg': { canonical: 'mori-sglang', disagg: true },
  trtllm: { canonical: 'trt' },
  'dynamo-trtllm': { canonical: 'dynamo-trt' },
};

export const FRAMEWORK_LABELS: Record<string, string> = {
  ...Object.fromEntries(Object.entries(FW_REGISTRY).map(([k, v]) => [k, v.label])),
  ...Object.fromEntries(
    Object.entries(FRAMEWORK_ALIASES).map(([alias, { canonical }]) => [
      alias,
      FW_REGISTRY[canonical]?.label ?? canonical,
    ]),
  ),
  mtp: 'MTP',
  draft_model: 'Draft Model',
  aiperf: 'AIPerf',
};

export function resolveFrameworkPartLabel(model: string | undefined, part: string): string {
  const entry = model ? MODEL_REGISTRY[model as ModelName] : undefined;
  return (
    entry?.specMethodLabels?.[part] ??
    entry?.frameworkLabels?.[part] ??
    FRAMEWORK_LABELS[part] ??
    part.toUpperCase()
  );
}

export function resolveFrameworkAlias(fw: string): string {
  return FRAMEWORK_ALIASES[fw.toLowerCase()]?.canonical ?? fw.toLowerCase();
}

const SORTED_ALIASES = Object.entries(FRAMEWORK_ALIASES).toSorted(
  ([a], [b]) => b.length - a.length,
);

export function resolveFrameworkAliasesInString(s: string): string {
  let result = s;
  for (const [alias, { canonical }] of SORTED_ALIASES) {
    result = result.replaceAll(alias, canonical);
  }
  return result;
}
