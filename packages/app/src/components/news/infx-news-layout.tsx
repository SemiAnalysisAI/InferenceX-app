import { NewsDialogFeed } from '@/components/news/news-dialog-feed';
import { LazyInfxNews } from '@/components/news/lazy-infx-news';
import type { Locale } from '@/lib/i18n/i18n';

// Both /infx route trees share the landing dialog, but never its promotional banners.
function InfxNewsLayout({ children, locale }: { children: React.ReactNode; locale: Locale }) {
  return (
    <>
      <LazyInfxNews locale={locale}>
        <NewsDialogFeed locale={locale} />
      </LazyInfxNews>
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
