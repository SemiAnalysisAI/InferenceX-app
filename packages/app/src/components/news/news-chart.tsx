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
import { READING_CAPTION_CLASS, READING_TEXT_CLASS } from '@/components/ui/reading-layout';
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
  summary: string;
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
      data-news-event="news_dashboard_clicked"
      href={query.size > 0 ? `${path}?${query}` : path}
      className={cn(
        buttonVariants({ size: 'lg' }),
        'float-right mb-2 ml-4 min-h-11 rounded-[0.625rem] shadow-none sm:mb-0 sm:ml-6',
        'max-sm:h-auto max-sm:whitespace-normal max-sm:has-[>svg]:px-2 max-sm:text-center',
        'max-[23rem]:order-last max-[23rem]:m-0 max-[23rem]:mt-4 max-[23rem]:w-full min-[23rem]:max-sm:w-32',
      )}
    >
      <span className="text-balance">
        {locale === 'zh' ? '打开完整仪表板' : 'Open full dashboard'}
      </span>
      <ArrowUpRight aria-hidden />
    </a>
  );
}

export function NewsChart({ href, locale, caption, summary, model }: ChartProps) {
  const params: UrlStateParams = Object.fromEntries(new URLSearchParams(href.split('?')[1]));
  return (
    <SavedUrlStateContext.Provider key={href} value={params}>
      <UnofficialRunProvider showBanner={false}>
        <GlobalFilterProvider initialModel={model}>
          <InferenceProvider activeTab="inference" minimalChrome quietEngineResolution>
            <figure className="min-w-0 space-y-4 lg:space-y-5" data-testid="news-chart">
              <InferenceChartDisplay embedded headerLevel="card" hideHeading hideLegend />
              <NewsAxes />
              <figcaption className="flow-root wrap-anywhere max-[23rem]:flex max-[23rem]:flex-col">
                <DashboardLink href={href} locale={locale} />
                {summary && (
                  <p data-testid="news-subtitle" className={READING_TEXT_CLASS}>
                    {summary}
                  </p>
                )}
                <p className={cn(READING_CAPTION_CLASS, 'mt-2 max-w-measure leading-6')}>
                  {caption}
                </p>
              </figcaption>
            </figure>
          </InferenceProvider>
        </GlobalFilterProvider>
      </UnofficialRunProvider>
    </SavedUrlStateContext.Provider>
  );
}
