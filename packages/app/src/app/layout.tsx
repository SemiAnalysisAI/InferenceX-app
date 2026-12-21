import '@/lib/runtime/polyfills';
import './globals.css';

import { Suspense } from 'react';
import type { Metadata } from 'next';
import { DM_Sans } from 'next/font/google';

import { VercelAnalytics } from '@/components/analytics/vercel-analytics';
import { Footer } from '@/components/footer/footer';
import { Header } from '@/components/header/header';
import { RouteTransition } from '@/components/motion/route-transition';
import { ModelFeatureBoundary } from '@/components/model-feature-boundary';
import { JsonLd } from '@/components/seo/json-ld';
import { AutumnLeaves } from '@/components/effects/autumn-leaves';
import { UnofficialDomainNotice } from '@/components/ui/unofficial-domain-notice';
import { VariantBand } from '@/components/redesign/variant-band';
import { VariantFooter } from '@/components/redesign/variant-footer';
import { VariantHeader } from '@/components/redesign/variant-header';
import { VariantPicker } from '@/components/redesign/variant-picker';
import { UiVariantProvider } from '@/components/redesign/variant-provider';
import { readUiVariant } from '@/lib/redesign/read-variant';
import { uiVariantDataAttribute } from '@/lib/redesign/ui-variant';
import { EasterEggThemeLazy } from '@/components/effects/easter-egg-theme-lazy';
import { APP_THEMES } from '@/lib/themes/themes';
import { ThemeProvider } from '@/components/ui/theme-provider';
import {
  AUTHOR_HANDLE,
  AUTHOR_NAME,
  AUTHOR_URL,
  DESCRIPTION,
  OG_IMAGE,
  SITE_NAME,
  SITE_TITLE,
  SITE_URL,
} from '@semianalysisai/inferencex-constants';
import { QueryProvider } from '@/providers/query-provider';
import { PostHogProvider, PostHogPageView } from '@/providers/posthog-provider';
import {
  landingBannerPrepaintScript as buildLandingBannerPrepaintScript,
  landingBannerPrepaintStyle as buildLandingBannerPrepaintStyle,
  LANDING_BANNER_ENABLED,
} from '@/lib/nudges/landing-banner';
import { unofficialDomainPrepaintScript as buildUnofficialDomainPrepaintScript } from '@/lib/runtime/unofficial-domain';
import { themePrepaintScript as buildThemePrepaintScript } from '@/lib/themes/theme-prepaint';

const dm_sans = DM_Sans({
  subsets: ['latin'],
  display: 'optional',
  variable: '--font-dm-sans',
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: SITE_TITLE,
    template: `%s | ${SITE_NAME}`,
  },
  description: DESCRIPTION,
  keywords: [
    'AgentX scenario',
    'agentic inference benchmark',
    'agentic coding benchmark',
    'long context inference benchmark',
    'multi-turn inference benchmark',
    'AI inference benchmark',
    'GPU benchmark',
    'LLM benchmark',
    'inference performance',
    'NVIDIA benchmark',
    'AMD benchmark',
    'GPU performance comparison',
    'AI model benchmarks',
    'tokens per second',
    'TTFT benchmark',
    'time to first token',
    'inference latency',
    'ML inference',
    'vLLM benchmark',
    'TensorRT-LLM benchmark',
    'GPU CI/CD',
    'open source benchmark',
    AUTHOR_NAME,
    'InferenceMAX',
    SITE_NAME,
    'GB200 benchmark',
    'MI355X benchmark',
    'H100 benchmark',
    'A100 benchmark',
  ],
  authors: [{ name: AUTHOR_NAME, url: AUTHOR_URL }],
  creator: AUTHOR_NAME,
  publisher: AUTHOR_NAME,
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-video-preview': -1,
      'max-image-preview': 'large',
      'max-snippet': -1,
    },
  },
  alternates: {
    types: {
      'application/rss+xml': `${SITE_URL}/feed.xml`,
    },
  },
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: 'any' },
      { url: '/favicon-32.webp', sizes: '32x32', type: 'image/webp' },
      { url: '/favicon-192.webp', sizes: '192x192', type: 'image/webp' },
    ],
    apple: '/apple-touch-icon.webp',
  },
  openGraph: {
    title: SITE_TITLE,
    description: DESCRIPTION,
    url: SITE_URL,
    siteName: SITE_NAME,
    images: [{ url: OG_IMAGE, width: 1200, height: 630, alt: SITE_TITLE }],
    type: 'website',
    locale: 'en_US',
  },
  twitter: {
    card: 'summary_large_image',
    title: SITE_TITLE,
    description: DESCRIPTION,
    images: [OG_IMAGE],
    creator: AUTHOR_HANDLE,
    site: AUTHOR_HANDLE,
  },
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
};

const jsonLd = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'Organization',
      '@id': `${SITE_URL}/#organization`,
      name: AUTHOR_NAME,
      url: AUTHOR_URL,
      logo: { '@type': 'ImageObject', url: OG_IMAGE },
      sameAs: [
        `https://x.com/${AUTHOR_HANDLE.slice(1)}`,
        'https://github.com/SemiAnalysisAI',
        `https://www.youtube.com/@${AUTHOR_NAME}`,
      ],
    },
    {
      '@type': 'WebSite',
      '@id': `${SITE_URL}/#website`,
      url: SITE_URL,
      name: SITE_NAME,
      description: DESCRIPTION,
      publisher: { '@id': `${SITE_URL}/#organization` },
    },
    {
      '@type': 'SoftwareApplication',
      '@id': `${SITE_URL}/#application`,
      name: SITE_NAME,
      description:
        'InferenceX is an open-source agentic inference benchmark dashboard. It compares the AgentX long-context, multi-turn coding scenario with fixed-sequence serving across NVIDIA, AMD, and other accelerators.',
      url: SITE_URL,
      applicationCategory: 'DeveloperApplication',
      operatingSystem: 'Web',
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
      author: { '@id': `${SITE_URL}/#organization` },
    },
  ],
};

const landingBannerPrepaintScript = buildLandingBannerPrepaintScript();
const landingBannerPrepaintStyle = buildLandingBannerPrepaintStyle();
const unofficialDomainPrepaintScript = buildUnofficialDomainPrepaintScript();
const themePrepaintScript = buildThemePrepaintScript(
  (process.env.VERCEL_GIT_COMMIT_SHA ?? '').slice(0, 12),
);

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const uiVariant = await readUiVariant();
  return (
    <html lang="en" suppressHydrationWarning {...uiVariantDataAttribute(uiVariant)}>
      <body className={`${dm_sans.variable} antialiased relative min-h-screen flex flex-col`}>
        {LANDING_BANNER_ENABLED && (
          <>
            <style
              id="landing-banner-prepaint-style"
              dangerouslySetInnerHTML={{ __html: landingBannerPrepaintStyle }}
            />
            <script
              id="landing-banner-prepaint"
              suppressHydrationWarning
              dangerouslySetInnerHTML={{ __html: landingBannerPrepaintScript }}
            />
          </>
        )}
        <script
          id="unofficial-domain-prepaint"
          suppressHydrationWarning
          dangerouslySetInnerHTML={{ __html: unofficialDomainPrepaintScript }}
        />
        <script
          id="theme-prepaint"
          suppressHydrationWarning
          dangerouslySetInnerHTML={{ __html: themePrepaintScript }}
        />
        <AutumnLeaves shape="snowflake" />
        <PostHogProvider>
          <JsonLd data={jsonLd} />
          <QueryProvider>
            <ThemeProvider
              attribute="class"
              defaultTheme="light"
              themes={APP_THEMES}
              enableSystem
              disableTransitionOnChange
            >
              <PostHogPageView />
              <UiVariantProvider variant={uiVariant}>
                {uiVariant ? <VariantHeader variant={uiVariant} /> : <Header />}
                <UnofficialDomainNotice />
                <EasterEggThemeLazy />
                <div className="uiv-page grow flex flex-col">
                  {uiVariant ? <VariantBand variant={uiVariant} /> : null}
                  <ModelFeatureBoundary>
                    <RouteTransition>{children}</RouteTransition>
                  </ModelFeatureBoundary>
                </div>
                {uiVariant ? <VariantFooter variant={uiVariant} /> : <Footer />}
                {uiVariant ? (
                  <Suspense fallback={null}>
                    <VariantPicker variant={uiVariant} />
                  </Suspense>
                ) : null}
              </UiVariantProvider>
            </ThemeProvider>
          </QueryProvider>
          {process.env.VERCEL && <VercelAnalytics />}
        </PostHogProvider>
      </body>
    </html>
  );
}
