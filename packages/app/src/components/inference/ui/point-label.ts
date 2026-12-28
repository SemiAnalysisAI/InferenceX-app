import type { InferenceData } from '@/components/inference/types';
import { getPointLabel } from '@/components/inference/utils/tooltipUtils';
import { hidesDeployment } from '@/lib/catalog/serving-image';

export function pointLabelText(
  point: InferenceData,
  showGpuCount: boolean,
  advanced: boolean,
  showConcurrency: boolean,
): string {
  return [
    showGpuCount && !hidesDeployment(point) ? `${point.physicalChips ?? point.tp}` : '',
    advanced ? getPointLabel(point) : '',
    showConcurrency ? `C=${point.conc}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}
