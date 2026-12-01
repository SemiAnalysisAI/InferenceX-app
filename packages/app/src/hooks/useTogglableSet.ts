import { useCallback, useReducer, type SetStateAction } from 'react';

import { computeToggle } from '@/lib/shared/toggle-set';

export { computeToggle };

/**
 * Applies a selection update, keeping the current Set when its items are unchanged. Every chart
 * reads the selection, and effects re-derive it as data arrives: a new Set holding the same items
 * would re-render all of them for nothing.
 */
export function nextSelection(prev: Set<string>, update: SetStateAction<Set<string>>): Set<string> {
  const next = typeof update === 'function' ? update(prev) : update;
  return next.size === prev.size && [...next].every((item) => prev.has(item)) ? prev : next;
}

export function useTogglableSet() {
  const [activeSet, setActiveSet] = useReducer(nextSelection, new Set<string>());

  const toggle = useCallback((item: string, allItems: Set<string>) => {
    setActiveSet((prev) => computeToggle(prev, item, allItems));
  }, []);

  const selectAll = useCallback((allItems: Set<string>) => {
    setActiveSet(allItems);
  }, []);

  const remove = useCallback((item: string) => {
    setActiveSet((prev) => {
      const next = new Set(prev);
      next.delete(item);
      return next;
    });
  }, []);

  return { activeSet, setActiveSet, toggle, selectAll, remove };
}
