import type { Metadata } from 'next';
import Link from 'next/link';

import { FAQ_ITEMS_ZH } from '@/components/about/faq-data-zh';
import { ABOUT_CONTENT } from '@/components/about/about-content';
import { AgentXFaq } from '@/components/about/agentx-faq';
import { buildFaqJsonLd, FaqList } from '@/components/about/faq';
import { PromoVideo } from '@/components/about/promo-video';
import { JsonLd } from '@/components/seo/json-ld';
import { buttonVariants } from '@/components/ui/button';
import { Eyebrow } from '@/components/ui/eyebrow';
import { Heading } from '@/components/ui/heading';
import { IntentPrefetchLink } from '@/components/ui/intent-prefetch-link';
import {
  ARTICLE_H2_CLASS,
  ARTICLE_PAGE_CLASS,
  READING_DEK_CLASS,
  READING_LINK_CLASS,
  READING_SECTION_CLASS,
  READING_TOP_CLASS,
} from '@/components/ui/reading-layout';
import { zhAlternates, ZH_LANG_TAG } from '@/lib/i18n/i18n';
import { cn } from '@/lib/shared/utils';
import { socialMetadata } from '@/lib/seo/social-metadata';
import { SITE_URL } from '@semianalysisai/inferencex-constants';
import { CompactProofMasthead } from '@/components/redesign/compact-proof-masthead';
import { VariantOnly } from '@/components/redesign/variant-slot';

const faqJsonLd = buildFaqJsonLd(FAQ_ITEMS_ZH, ZH_LANG_TAG);

const about = ABOUT_CONTENT.zh;

export const metadata: Metadata = {
  title: '关于',
  description: about.summary,
  alternates: zhAlternates('/about'),
  ...socialMetadata({
    title: '关于 | InferenceX',
    description: about.summary,
    url: `${SITE_URL}/zh/about`,
    locale: 'zh',
  }),
};

export default function AboutPageZh() {
  return (
    <main className="relative">
      <JsonLd data={faqJsonLd} />
      <div className={cn(ARTICLE_PAGE_CLASS, READING_TOP_CLASS, 'flex flex-col gap-12')}>
        <VariantOnly>
          <CompactProofMasthead locale="zh" />
        </VariantOnly>
        <section>
          <Eyebrow as="p">{about.title}</Eyebrow>
          <Heading as="h1" level="reading" className="mt-3">
            {about.heading}
          </Heading>
          <div className="mt-4 flex flex-col gap-4 leading-reading text-foreground">
            <p className={READING_DEK_CLASS}>{about.intro}</p>
            <p>
              <strong className="font-medium text-foreground">InferenceX&trade;</strong>
              {about.description}
            </p>
            <p>
              {about.adoption}{' '}
              <IntentPrefetchLink
                href={about.articles[0].href}
                className={cn(READING_LINK_CLASS, 'whitespace-nowrap')}
              >
                {about.articles[0].label}
              </IntentPrefetchLink>
              、{' '}
              <IntentPrefetchLink
                href={about.articles[1].href}
                className={cn(READING_LINK_CLASS, 'whitespace-nowrap')}
              >
                {about.articles[1].label}
              </IntentPrefetchLink>
              。
            </p>
          </div>
        </section>

        <PromoVideo />

        <AgentXFaq locale="zh" />

        <section id="reproducibility" className={READING_SECTION_CLASS}>
          <h2 className={ARTICLE_H2_CLASS}>{about.reproducibility.title}</h2>
          <p className="mt-3 leading-reading text-foreground">{about.reproducibility.intro}</p>
          <ol className="mt-6 flex flex-col gap-4 leading-reading text-foreground">
            {about.reproducibility.steps.map((step, index) => (
              <li className="flex gap-4" key={step.title}>
                <span className="w-4 shrink-0 font-medium text-foreground tabular-nums">
                  {index + 1}
                </span>
                <div>
                  <strong className="font-medium text-foreground">{step.title}</strong> {step.body}
                </div>
              </li>
            ))}
          </ol>
          <div className="mt-6 flex flex-wrap gap-3">
            {about.reproducibility.links.map(({ href, label }) => (
              <Link
                key={href}
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                className={buttonVariants({ variant: 'outline' })}
              >
                {label}
              </Link>
            ))}
          </div>
        </section>

        <FaqList title="常见问题" items={FAQ_ITEMS_ZH} />
      </div>
    </main>
  );
}
