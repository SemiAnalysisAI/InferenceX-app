'use client';

import dynamic from 'next/dynamic';

// Like dashboard nudges, news can wait for hydration and must not break the page on chunk failure.
export const LazyInfxNews = dynamic(
  () =>
    import('./infx-news').then(
      (module) => module.InfxNews,
      () => () => null,
    ),
  { ssr: false },
);
