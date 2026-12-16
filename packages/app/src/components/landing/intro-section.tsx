import { Card } from '@/components/ui/card';
import { SupporterLink, SupportersStrip } from '@/components/landing/supporters-strip';
import { orgAnchorId } from '@/components/quotes/quotes-data';
import { SupporterMarquee } from '@/components/quotes/supporter-marquee';
import { analyticsPlacement } from '@/lib/analytics/placement';
import type { Locale } from '@/lib/i18n/i18n';

const HEADING = {
  en: 'Open-Source Continuous AI Accelerator System Benchmark Trusted by GigaWatt Token Factories',
  zh: 'InferenceX 提供持续更新的开源 AI 加速器系统基准测试，已获得吉瓦级 token 工厂运营方的信赖',
} as const;

export function IntroSection({ locale = 'en' }: { locale?: Locale } = {}) {
  const isZh = locale === 'zh';
  const quotesPath = isZh ? '/zh/quotes' : '/quotes';
  return (
    <section {...analyticsPlacement('landing_section')}>
      <Card data-testid="intro-section">
        <h2 className="mb-4 text-center text-lg font-semibold text-balance">{HEADING[locale]}</h2>
        <SupportersStrip
          moreHref={quotesPath}
          moreLabel={isZh ? '查看全部评价与支持者' : undefined}
        >
          <SupporterMarquee
            renderLink={(org, label, logo, copy) => (
              <SupporterLink href={`${quotesPath}#${orgAnchorId(org)}`} label={label} copy={copy}>
                {logo}
              </SupporterLink>
            )}
          />
        </SupportersStrip>
      </Card>
    </section>
  );
}
