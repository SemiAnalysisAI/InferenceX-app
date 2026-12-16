'use client';

import { useInferenceActions } from '@/components/inference/InferenceContext';
import { ChartConfigPanel, YAxisMetricSelector } from '@/components/inference/ui/ChartControls';
import { XAxisModeSelector } from '@/components/inference/ui/XAxisModeSelector';
import { Card } from '@/components/ui/card';
import { TooltipProvider } from '@/components/ui/tooltip';

export function NewsAxes() {
  const { setSelectedYAxisMetric } = useInferenceActions();
  return (
    <section className="relative z-20">
      <Card>
        <ChartConfigPanel>
          <XAxisModeSelector showServiceStatistic={false} />
          <TooltipProvider>
            <YAxisMetricSelector primaryOnly onValueChange={setSelectedYAxisMetric} />
          </TooltipProvider>
        </ChartConfigPanel>
      </Card>
    </section>
  );
}
