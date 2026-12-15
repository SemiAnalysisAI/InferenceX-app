'use client';

import { useInferenceActions } from '@/components/inference/InferenceContext';
import { ChartConfigPanel, YAxisMetricSelector } from '@/components/inference/ui/ChartControls';
import { XAxisModeSelector } from '@/components/inference/ui/XAxisModeSelector';
import { TooltipProvider } from '@/components/ui/tooltip';

export function NewsAxes() {
  const { setSelectedYAxisMetric } = useInferenceActions();
  return (
    <ChartConfigPanel>
      <XAxisModeSelector showServiceStatistic={false} />
      <TooltipProvider>
        <YAxisMetricSelector onValueChange={setSelectedYAxisMetric} />
      </TooltipProvider>
    </ChartConfigPanel>
  );
}
