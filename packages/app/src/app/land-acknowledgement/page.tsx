import type { Metadata } from 'next';

import { LAND_ACKNOWLEDGEMENT } from '@/components/about/land-acknowledgement';
import { Heading } from '@/components/ui/heading';
import { READING_PAGE_CLASS, READING_TOP_CLASS } from '@/components/ui/reading-layout';
import { enAlternates } from '@/lib/i18n/i18n';
import { cn } from '@/lib/shared/utils';
import { SITE_URL } from '@semianalysisai/inferencex-constants';
import { socialMetadata } from '@/lib/seo/social-metadata';

const acknowledgement = LAND_ACKNOWLEDGEMENT.en;

export const metadata: Metadata = {
  title: acknowledgement.title,
  description: acknowledgement.summary,
  alternates: enAlternates('/land-acknowledgement'),
  ...socialMetadata({
    title: 'Land Acknowledgement | InferenceX',
    description: acknowledgement.summary,
    url: `${SITE_URL}/land-acknowledgement`,
    locale: 'en',
  }),
};

export default function LandAcknowledgementPage() {
  return (
    <main data-testid="land-acknowledgement-page" className="relative">
      <div className={cn(READING_PAGE_CLASS, READING_TOP_CLASS, 'flex flex-col gap-10')}>
        <header className="max-w-3xl">
          <p className="mb-3 text-xs font-medium text-muted-foreground">{acknowledgement.title}</p>
          <Heading as="h1" level="reading">
            {acknowledgement.heading}
          </Heading>
          <p className="mt-4 max-w-measure leading-reading text-muted-foreground">
            {acknowledgement.intro}
          </p>
        </header>

        <section
          data-testid="land-acknowledgement-regions"
          className="grid gap-4 lg:grid-cols-3"
          aria-label="Regional land acknowledgements"
        >
          {acknowledgement.regions.map((entry) => (
            <article
              key={entry.region}
              data-testid={`land-acknowledgement-${entry.region
                .toLowerCase()
                .replaceAll(' ', '-')}`}
              className="rounded-xl border border-border/30 bg-card p-5"
            >
              <p className="text-xs font-medium text-muted-foreground">{entry.region}</p>
              <h2 className="mt-2 text-xl font-semibold text-foreground">{entry.peoples}</h2>
              <p className="mt-4 leading-reading text-foreground">{entry.acknowledgement}</p>
            </article>
          ))}
        </section>

        <p className="max-w-measure leading-reading text-foreground">{acknowledgement.closing}</p>
      </div>
    </main>
  );
}
