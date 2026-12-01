import { at, text } from './bundle';
import { hardwareKey } from './hardware';
import { storedBundle, type StoredArtifact } from './stored';
import { tradeoffPoints } from './tradeoff';

/** Video Quality artifact name prefixes, one per reference descriptor. */
export const QUALITY_ARTIFACTS = [
  'h3-quality',
  'wan22-hopper-quality',
  'wan22-blackwell-quality',
] as const;
export type QualityArtifact = (typeof QUALITY_ARTIFACTS)[number];

/**
 * Wan2.2 references are per GPU generation: the engines draw initial noise with a CUDA generator
 * whose output differs between Hopper and Blackwell.
 */
const WAN22_GENERATIONS = new Map<string, QualityArtifact>([
  ['h100', 'wan22-hopper-quality'],
  ['h200', 'wan22-hopper-quality'],
  ['b200', 'wan22-blackwell-quality'],
  ['b300', 'wan22-blackwell-quality'],
]);

/**
 * The one hardware key the stored result's points name, or null when they name none or several.
 * A GPU name that maps to no key, such as an empty fallback, carries no hardware evidence.
 */
export function storedHardwareKey(saved: StoredArtifact): string | null {
  const keys = new Set<string>();
  try {
    for (const source of saved.sources)
      if (!source.kind)
        for (const point of tradeoffPoints({
          bundle: storedBundle(source),
          exportRun: saved.runId,
          artifact: String(saved.artifact.id),
        })) {
          const key = hardwareKey(point.hardware);
          if (key) keys.add(key);
        }
  } catch {
    return null;
  }
  return keys.size === 1 ? [...keys][0] : null;
}

/**
 * The Video Quality artifact that scores a stored result, chosen by the model its sealed manifest
 * plan ran and, for Wan2.2, its GPU generation. A Wan2.2 result reads only its generation's family,
 * never h3-quality. Null when no reference covers the result's hardware.
 */
export function qualityFamily(saved: StoredArtifact): QualityArtifact | null {
  const native = saved.sources.find((source) => !source.kind);
  const manifest = native && new Map(native.documents).get('manifest.json');
  if (
    text(at(manifest ?? null, 'workload_plan', 'model_id')) !== 'Wan-AI/Wan2.2-T2V-A14B-Diffusers'
  )
    return 'h3-quality';
  return WAN22_GENERATIONS.get(storedHardwareKey(saved) ?? '') ?? null;
}
