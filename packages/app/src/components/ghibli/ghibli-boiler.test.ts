import { describe, expect, it } from 'bun:test';
import { BATCH_STEPS, leverAfter } from './ghibli-boiler-engine';
import { tuningFor } from './ghibli-boiler-levels';
import { readBoiler, writeBoiler } from './ghibli-boiler-store';

/** The batch limit a hearth level reaches with the lever pushed all the way up. */
function topLimit(hearth: number): number {
  const cap = tuningFor({ hearth }).batchCap;
  let lever = 0;
  for (const _ of BATCH_STEPS) lever = leverAfter(lever, 1, cap);
  return Math.min(BATCH_STEPS[lever], cap);
}

describe('leverAfter', () => {
  it('gives every hearth upgrade its full batch size', () => {
    expect([0, 1, 2, 3].map(topLimit)).toEqual([32, 42, 52, 62]);
  });

  it('steps down one notch at a time', () => {
    expect(leverAfter(6, -1, 42)).toBe(5);
    expect(leverAfter(0, -1, 42)).toBe(0);
  });
});
const blocked = () => {
  throw new DOMException('blocked', 'SecurityError');
};

function stubGlobal(name: string, value: unknown): () => void {
  const previous = Object.getOwnPropertyDescriptor(globalThis, name);
  Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  return () => {
    if (previous) Object.defineProperty(globalThis, name, previous);
    else Reflect.deleteProperty(globalThis, name);
  };
}

describe('boiler save with blocked storage', () => {
  it('keeps progress in memory for the page view', () => {
    const restoreStorage = stubGlobal('localStorage', { getItem: blocked, setItem: blocked });
    const restoreWindow = stubGlobal('window', { dispatchEvent: () => true });
    try {
      writeBoiler((save) => ({ ...save, konpeito: 7 }));
      expect(readBoiler().konpeito).toBe(7);
    } finally {
      restoreStorage();
      restoreWindow();
    }
  });
});
