import { Card } from '@/components/ui/card';
import { SupporterLink, SupportersStrip } from '@/components/landing/supporters-strip';
import { orgAnchorId } from '@/components/quotes/quotes-data';
import { SupporterMarquee } from '@/components/quotes/supporter-marquee';
import { analyticsPlacement } from '@/lib/analytics/placement';
import type { Locale } from '@/lib/i18n/i18n';

export function IntroSection({ locale = 'en' }: { locale?: Locale } = {}) {
  const isZh = locale === 'zh';
  const quotesPath = isZh ? '/zh/quotes' : '/quotes';
  return (
    <Card
      {...analyticsPlacement('landing_section')}
      data-testid="intro-section"
      className="py-2 md:py-3"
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
