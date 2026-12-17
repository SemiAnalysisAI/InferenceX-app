'use client';

import dynamic from 'next/dynamic';

// Dashboard nudges can wait until hydration. A failed chunk should never hide the dashboard.
export const LazyNudgeEngine = dynamic(
  () =>
    import('@/components/nudges/nudge-engine').then(
      (module) => module.NudgeEngine,
      () => () => null,
    ),
  { ssr: false },
);
