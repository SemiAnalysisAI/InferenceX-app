'use client';

import { ArrowUpRight } from 'lucide-react';
import {
  InferenceProvider,
  useInferenceDisplay,
  useInferenceFilters,
} from '@/components/inference/InferenceContext';
import InferenceChartDisplay from '@/components/inference/ui/ChartDisplay';
import { defaultInferenceXAxisMode } from '@/components/inference/utils/model-defaults';
import { buttonVariants } from '@/components/ui/button';
import { READING_CAPTION_CLASS } from '@/components/ui/reading-layout';
import { SavedUrlStateContext } from '@/hooks/useUrlState';
import type { Model } from '@/lib/catalog/data-mappings';
import type { Locale } from '@/lib/i18n/i18n';
import { DEFAULT_Y_AXIS_METRIC, type UrlStateParams } from '@/lib/routing/url-state';
import { cn } from '@/lib/shared/utils';
import { GlobalFilterProvider } from '@/providers/GlobalFilterContext';
import { UnofficialRunProvider } from '@/providers/unofficial-run-provider';
import { NewsAxes } from './news-axes';

interface ChartProps {
  href: string;
  locale: Locale;
  caption: string;
  model?: Model;
}

function DashboardLink({ href, locale }: Pick<ChartProps, 'href' | 'locale'>) {
  const { selectedXAxisMode, storedYAxisMetric } = useInferenceDisplay();
  const { selectedModel } = useInferenceFilters();
  const [path, search] = href.split('?');
  const query = new URLSearchParams(search);
  if (selectedXAxisMode !== (query.get('i_xmode') ?? defaultInferenceXAxisMode(selectedModel)))
    query.set('i_xmode', selectedXAxisMode);
  if (storedYAxisMetric !== (query.get('i_metric') ?? DEFAULT_Y_AXIS_METRIC))
    query.set('i_metric', storedYAxisMetric);
  return (
    <a
      data-testid="news-dashboard-link"
      href={query.size > 0 ? `${path}?${query}` : path}
      className={cn(
        buttonVariants({ variant: 'brand', size: 'lg' }),
        'h-12 w-full text-base sm:w-auto sm:px-7',
      )}
    >
      {locale === 'zh' ? '打开完整仪表板' : 'Open full dashboard'}
      <ArrowUpRight aria-hidden />
    </a>
  );
}

export function NewsChart({ href, locale, caption, model }: ChartProps) {
  const params: UrlStateParams = Object.fromEntries(new URLSearchParams(href.split('?')[1]));
  return (
    <SavedUrlStateContext.Provider key={href} value={params}>
      <UnofficialRunProvider showBanner={false}>
        <GlobalFilterProvider initialModel={model}>
          <InferenceProvider activeTab="inference" minimalChrome quietEngineResolution>
            <figure className="min-w-0 space-y-3" data-testid="news-chart">
              <InferenceChartDisplay embedded headerLevel="card" />
              <NewsAxes />
              <figcaption className={READING_CAPTION_CLASS}>{caption}</figcaption>
            </figure>
            <div className="flex justify-center">
              <DashboardLink href={href} locale={locale} />
            </div>
          </InferenceProvider>
        </GlobalFilterProvider>
      </UnofficialRunProvider>
    </SavedUrlStateContext.Provider>
  );
}
