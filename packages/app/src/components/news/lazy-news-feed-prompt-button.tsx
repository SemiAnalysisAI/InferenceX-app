'use client';

import dynamic from 'next/dynamic';

// The subscription prompt is only needed when the idle news dialog actually opens.
export const LazyNewsFeedPromptButton = dynamic(
  () => import('./news-feed-prompt-button').then((module) => module.NewsFeedPromptButton),
  { ssr: false, loading: () => <span /> },
);
