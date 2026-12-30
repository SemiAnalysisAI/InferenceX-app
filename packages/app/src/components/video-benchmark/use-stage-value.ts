'use client';

import { createContext, useContext, useSyncExternalStore } from 'react';
import { getClientSearchSnapshot, subscribeClientSearch } from '@/hooks/useClientSearch';
import { parseStage, type StageState } from './clip-stage';

/** The request's picks, so streaming and hydration never paint a different comparison. */
export const InitialStage = createContext(parseStage(''));

/**
 * One stage key of the address. A change to another key does not render the caller again, so the
 * clips are not rendered when a chart point's sheet opens, nor the chart when the prompt changes.
 */
export function useStageValue<Key extends keyof StageState>(key: Key): StageState[Key] {
  const initial = useContext(InitialStage);
  return useSyncExternalStore(
    subscribeClientSearch,
    () => parseStage(getClientSearchSnapshot())[key],
    () => initial[key],
  );
}
