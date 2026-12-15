'use client';

import { useInferenceActions } from '@/components/inference/InferenceContext';
import { YAxisMetricSelector } from '@/components/inference/ui/ChartControls';
import { XAxisModeSelector } from '@/components/inference/ui/XAxisModeSelector';
import { TooltipProvider } from '@/components/ui/tooltip';

export function NewsAxes() {
  const { setSelectedYAxisMetric } = useInferenceActions();
  return (
    <div className="grid min-w-0 grid-cols-1 items-start gap-3 sm:grid-cols-2">
      <XAxisModeSelector showServiceStatistic={false} />
      <TooltipProvider>
        <YAxisMetricSelector onValueChange={setSelectedYAxisMetric} />
      </TooltipProvider>
    </div>
  );
}
