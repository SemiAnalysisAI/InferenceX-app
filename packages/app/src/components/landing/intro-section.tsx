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
      <Card data-testid="intro-section" className="gap-1 py-2 md:py-3">
        <p className="text-center text-sm font-semibold text-balance md:text-base">
          {HEADING[locale]}
        </p>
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
    </section>
  );
}
