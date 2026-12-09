import { afterEach, beforeEach } from 'bun:test';
import { MODEL_REGISTRY, type ModelName } from '@semianalysisai/inferencex-constants';

/**
 * No registered model is feature-gated today, so tests of the model gate mark
 * one as gated for the duration of each test and restore it afterwards.
 */
export function useFeatureGatedModel(model: ModelName): void {
  let previous: boolean | undefined;
  beforeEach(() => {
    previous = MODEL_REGISTRY[model].featureGated;
    (MODEL_REGISTRY[model] as { featureGated?: boolean }).featureGated = true;
  });
  afterEach(() => {
    (MODEL_REGISTRY[model] as { featureGated?: boolean }).featureGated = previous;
  });
}
