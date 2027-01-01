import {
  DB_MODEL_RELEASE_NAMES,
  FW_REGISTRY,
  GPU_KEYS,
  GPU_KEYS_WITHOUT_RESULTS,
  GPU_VENDORS,
  HW_REGISTRY,
  MODEL_REGISTRY,
  MODELS_WITHOUT_RESULTS,
  PRECISION_REGISTRY,
  UNLISTED_FRAMEWORK_KEYS,
} from '@semianalysisai/inferencex-constants';

import { CAROUSEL_LABELS, CAROUSEL_ORGS } from '@/components/quotes/quotes-data';
import { isModelVisible, MODEL_OPTIONS } from '@/lib/catalog/data-mappings';

export interface FaqLink {
  readonly text: string;
  readonly href: string;
}

export interface FaqItem {
  readonly id: string;
  readonly question: string;
  readonly answer: string;
  readonly link?: FaqLink;
  readonly list?: readonly string[];
}

// Chips registered ahead of their first published results are not benchmarked hardware yet.
const benchmarkedGpuKeys = [...GPU_KEYS].filter((key) => !GPU_KEYS_WITHOUT_RESULTS.has(key));
export const BENCHMARKED_CHIP_COUNT = benchmarkedGpuKeys.length;
const gpusByVendor = benchmarkedGpuKeys.reduce<Record<string, string[]>>((groups, key) => {
  const vendor = GPU_VENDORS[key] ?? 'Other';
  (groups[vendor] ??= []).push(HW_REGISTRY[key]?.label ?? key.toUpperCase());
  return groups;
}, {});

export const GENERATED_FAQ_DATA = {
  gpuGroups: Object.entries(gpusByVendor).map(([vendor, gpus]) =>
    gpus.length === 1 && gpus[0].startsWith(`${vendor} `)
      ? gpus[0]
      : `${vendor}: ${gpus.join(', ')}`,
  ),
  modelNames: MODEL_OPTIONS.filter(
    (model) => isModelVisible(model) && !MODELS_WITHOUT_RESULTS.has(model),
  ).flatMap((model) => MODEL_REGISTRY[model].dbKeys.map((dbKey) => DB_MODEL_RELEASE_NAMES[dbKey])),
  frameworkNames: [
    ...new Set(
      Object.entries(FW_REGISTRY)
        .filter(([key]) => !UNLISTED_FRAMEWORK_KEYS.has(key))
        .map(([, { label }]) => label.replace(/[¹²³⁴⁵⁶⁷⁸⁹⁰]+$/u, '')),
    ),
  ],
  precisionNames: Object.values(PRECISION_REGISTRY).map((precision) => precision.label),
  supporterOrgs: CAROUSEL_ORGS.map((org) => CAROUSEL_LABELS[org] ?? org),
} as const;
