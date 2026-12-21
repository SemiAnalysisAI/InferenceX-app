'use client';

import { useSyncExternalStore } from 'react';

// Design changes are document navigations. A zero server snapshot keeps hydration identical.
const subscribe = () => () => {};
const server = () => 0;
const read = () => Number(document.documentElement.dataset.uiv) || 0;

export function useAtlas() {
  return useSyncExternalStore(subscribe, read, server);
}
