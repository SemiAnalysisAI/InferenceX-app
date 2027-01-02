import { ArrowRight } from 'lucide-react';

import {
  getLocalizedFrameworks,
  getOptimizationsOverview,
} from '@/lib/agentx/agentx-optimizations-zh';
import type { Locale } from '@/lib/i18n/i18n';

import { AgentXOptimizationsLink } from './agentx-optimizations-link';
import { AGENTX_ROUTE } from '@/lib/routing/dashboard-routes';

export function AgentXOptimizationsCallout({ locale }: { locale: Locale }) {
  const overview = getOptimizationsOverview(locale);
  const frameworks = getLocalizedFrameworks(locale);
  const prefix = locale === 'zh' ? '/zh' : '';

  return (
    <section
      aria-labelledby="agentx-optimizations-title"
      data-testid="agentx-optimizations-callout"
    >
      <div>
        <h2 id="agentx-optimizations-title" className="text-lg font-semibold text-foreground">
          {overview.title}
        </h2>
        <p className="mt-3 max-w-4xl text-sm leading-6 text-muted-foreground">{overview.lead}</p>

        <AgentXOptimizationsLink
          href={`${prefix}${AGENTX_ROUTE.path}/optimizations`}
          analyticsEvent="agentx_optimizations_opened"
          analyticsTarget="agentx-callout"
          data-testid="agentx-optimizations-cta"
          className="mt-1 inline-flex min-h-11 items-center gap-1 text-sm font-medium text-brand hover:underline"
        >
          {overview.ui.readMore}
          <ArrowRight className="size-4" aria-hidden="true" />
        </AgentXOptimizationsLink>

        <ul className="mt-2 grid grid-cols-2 gap-x-4 border-t border-border sm:grid-cols-3">
          {frameworks.map((framework) => (
            <li key={framework.slug}>
              <AgentXOptimizationsLink
                href={`${prefix}${AGENTX_ROUTE.path}/optimizations/${framework.slug}`}
                analyticsEvent="agentx_optimizations_framework_opened"
                analyticsTarget={framework.slug}
                data-testid="agentx-optimizations-framework-link"
                data-framework={framework.slug}
                className="flex min-h-11 items-center justify-between gap-1 text-sm font-medium text-foreground hover:text-brand hover:underline"
              >
                {framework.name}
                <ArrowRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              </AgentXOptimizationsLink>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
