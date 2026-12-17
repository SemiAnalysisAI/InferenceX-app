import { LandingNewsFeed } from '@/components/landing/latest-news';
import { LazyNudgeEngine } from '@/components/nudges/lazy-nudge-engine';
import type { Locale } from '@/lib/i18n/i18n';

// Both /infx route trees share the landing dialog, but never its promotional banners.
function InfxNewsLayout({ children, locale }: { children: React.ReactNode; locale: Locale }) {
  return (
    <>
      <LazyNudgeEngine
        scope="landing"
        onlyId="landing-news-modal"
        modalBodies={{ 'landing-news-modal': <LandingNewsFeed locale={locale} /> }}
      />
      {children}
    </>
  );
}

export function EnglishInfxLayout({ children }: { children: React.ReactNode }) {
  return <InfxNewsLayout locale="en">{children}</InfxNewsLayout>;
}

export function ChineseInfxLayout({ children }: { children: React.ReactNode }) {
  return <InfxNewsLayout locale="zh">{children}</InfxNewsLayout>;
}
