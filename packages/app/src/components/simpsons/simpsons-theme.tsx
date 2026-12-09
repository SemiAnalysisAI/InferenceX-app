'use client';

import { lazy, Suspense, useLayoutEffect, useState } from 'react';
import { watchEntryInput } from './chart-entry-input';

// Keep the entry committed while the optional root loads. Stock controls can
// already be interactive, but neither a chart reader nor a cast is needed yet.
const SimpsonsThemeRoot = lazy(() => import('./simpsons-theme-root'));

export default function SimpsonsTheme() {
  const [armed, setArmed] = useState(false);
  useLayoutEffect(() => {
    const stop = watchEntryInput();
    setArmed(true);
    return stop;
  }, []);
  return armed ? (
    <Suspense fallback={null}>
      <SimpsonsThemeRoot />
    </Suspense>
  ) : null;
}
