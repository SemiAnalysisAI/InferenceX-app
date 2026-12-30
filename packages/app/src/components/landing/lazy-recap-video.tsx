'use client';

import dynamic from 'next/dynamic';

/** Rendered only inside the open dialog, so closed pages never fetch the player's chunk. */
export const LazyRecapVideo = dynamic(() => import('./recap-video'), {
  ssr: false,
  loading: () => <div className="aspect-video w-full bg-black" />,
});
