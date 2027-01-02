import { at, text } from './bundle';
import { hardwareKey } from './hardware';
import { storedBundle, type StoredArtifact } from './stored';
import { tradeoffPoints } from './tradeoff';

/** Video Quality artifact name prefixes, one per reference descriptor. */
export const QUALITY_ARTIFACTS = [
  'h3-quality',
  'h3-v2-release-v2-quality',
  'wan22-hopper-quality',
  'wan22-v2-hopper-quality',
  'wan22-v2-blackwell-quality',
  'wan22-v2-gb-quality',
  'wan22-v2-rtx6000pro-quality',
  'wan22-v2-rubin-quality',
] as const;
export type QualityArtifact = (typeof QUALITY_ARTIFACTS)[number];

interface Reference {
  planId: string;
  /** GPU models covered by the reference set. */
  hardware?: readonly string[];
}

/**
 * Match the descriptors in video-quality.yml. Wan2.2 can use different initial noise
 * on GPU models of the same generation, so B200/B300 and GB200/GB300 have separate sets.
 */
const REFERENCES: Record<QualityArtifact, Reference> = {
  'h3-quality': { planId: 'h3-native-engine-release-v2' },
  'h3-v2-release-v2-quality': { planId: 'h3-shared-release-v2' },
  'wan22-hopper-quality': { planId: 'wan22-t2v-a14b-release-v1', hardware: ['h100', 'h200'] },
  'wan22-v2-hopper-quality': {
    planId: 'wan22-t2v-a14b-720p-shared-release-v1',
    hardware: ['h100', 'h200'],
  },
  'wan22-v2-blackwell-quality': {
    planId: 'wan22-t2v-a14b-720p-shared-release-v1',
    hardware: ['b200', 'b300'],
  },
  'wan22-v2-gb-quality': {
    planId: 'wan22-t2v-a14b-720p-shared-release-v1',
    hardware: ['gb200', 'gb300'],
  },
  'wan22-v2-rtx6000pro-quality': {
    planId: 'wan22-t2v-a14b-720p-shared-release-v1',
    hardware: ['rtx6000pro'],
  },
  'wan22-v2-rubin-quality': {
    planId: 'wan22-t2v-a14b-720p-shared-release-v1',
    hardware: ['vr200'],
  },
};

/**
 * The one hardware key the stored result's points name, or null when they name none or several.
 * A GPU name that maps to no key, such as an empty fallback, carries no hardware evidence.
 */
export function storedHardwareKey(saved: StoredArtifact): string | null {
  const keys = new Set<string>();
  try {
    for (const source of saved.sources)
      if (!source.kind)
        for (const point of tradeoffPoints(storedBundle(source))) {
          const key = hardwareKey(point.hardware);
          if (key) keys.add(key);
        }
  } catch {
    return null;
  }
  return keys.size === 1 ? [...keys][0] : null;
}

/**
 * The Video Quality artifact that scores a stored result, chosen by the plan_id of its sealed
 * workload_plan and, for a hardware-specific reference, its GPU model. Null when no descriptor covers
 * the plan and hardware.
 */
export function qualityFamily(saved: StoredArtifact): QualityArtifact | null {
  const native = saved.sources.find((source) => !source.kind);
  const manifest = native && new Map(native.documents).get('manifest.json');
  const planId = text(at(manifest ?? null, 'workload_plan', 'plan_id'));
  const hardware = storedHardwareKey(saved);
  return (
    QUALITY_ARTIFACTS.find((family) => {
      const reference = REFERENCES[family];
      return (
        reference.planId === planId &&
        (!reference.hardware || (hardware !== null && reference.hardware.includes(hardware)))
      );
    }) ?? null
  );
}
