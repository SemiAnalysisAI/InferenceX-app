import { describe, expect, it } from 'bun:test';

import {
  getBottomRightToastClearance,
  setBottomRightToastClearance,
  stackedToastBottom,
  subscribeBottomRightToastClearance,
} from './bottom-right-toast-stack';

describe('bottom-right toast stack', () => {
  it('keeps the tallest clearance and notifies only on change', () => {
    const a = Symbol('a');
    const b = Symbol('b');
    let calls = 0;
    const unsubscribe = subscribeBottomRightToastClearance(() => calls++);
    setBottomRightToastClearance(a, 180.4);
    setBottomRightToastClearance(a, 180);
    setBottomRightToastClearance(b, 120);
    expect(getBottomRightToastClearance()).toBe(180);
    expect(calls).toBe(1);
    setBottomRightToastClearance(a, null);
    expect(getBottomRightToastClearance()).toBe(120);
    setBottomRightToastClearance(b, null);
    expect(getBottomRightToastClearance()).toBe(0);
    unsubscribe();
    expect(calls).toBe(3);
  });

  it('lifts a toast above the page toast and leaves it alone without one', () => {
    expect(stackedToastBottom(200)).toBe('212px');
    expect(stackedToastBottom(0)).toBeUndefined();
  });
});
