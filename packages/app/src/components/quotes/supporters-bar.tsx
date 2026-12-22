import { Card } from '@/components/ui/card';
import { SupporterLink, SupportersStrip } from '@/components/landing/supporters-strip';
import { orgAnchorId } from '@/components/quotes/quotes-data';
import { SupporterMarquee } from '@/components/quotes/supporter-marquee';
import { analyticsPlacement } from '@/lib/analytics/placement';
import { localePath, type Locale } from '@/lib/i18n/i18n';

export function SupportersBar({
  locale,
  placement,
}: {
  locale: Locale;
  placement: 'landing_section' | 'news_index' | 'inference_dashboard';
}) {
  const quotesPath = localePath('/quotes', locale);
  const landing = placement === 'landing_section';
  return (
    <Card
      {...analyticsPlacement(placement)}
      data-testid={landing ? 'intro-section' : 'supporters-bar'}
      className={landing ? 'py-2 md:py-3' : 'py-1 md:py-1'}
    >
      <SupportersStrip locale={locale}>
        <SupporterMarquee
          renderLink={(org, label, logo, copy) => (
            <SupporterLink href={`${quotesPath}#${orgAnchorId(org)}`} label={label} copy={copy}>
              {logo}
            </SupporterLink>
          )}
        />
      </SupportersStrip>
    </Card>
  );
}
