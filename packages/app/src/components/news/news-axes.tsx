'use client';

import { useInferenceActions } from '@/components/inference/InferenceContext';
import { ChartConfigPanel, YAxisMetricSelector } from '@/components/inference/ui/ChartControls';
import { XAxisModeSelector } from '@/components/inference/ui/XAxisModeSelector';
import { Card } from '@/components/ui/card';
import { TooltipProvider } from '@/components/ui/tooltip';
import { track } from '@/lib/analytics/analytics';

export function NewsAxes() {
  const { setSelectedYAxisMetric } = useInferenceActions();
  return (
    <section className="relative z-20">
      <Card>
        <ChartConfigPanel>
          <XAxisModeSelector showServiceStatistic={false} />
          <TooltipProvider>
            <YAxisMetricSelector
              primaryOnly
              onValueChange={(metric) => {
                setSelectedYAxisMetric(metric);
                track('news_y_axis_metric_selected', { metric });
              }}
            />
          </TooltipProvider>
        </ChartConfigPanel>
      </Card>
    </section>
  );
}
