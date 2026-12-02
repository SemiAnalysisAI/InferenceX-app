import { describe, expect, it } from 'bun:test';

import {
  getBottomRightNudgeHeight,
  setBottomRightNudgeHeight,
  stackedToastBottom,
  subscribeBottomRightNudgeHeight,
} from './bottom-right-toast-stack';

describe('bottom-right toast stack', () => {
  it('notifies subscribers only when the nudge height changes', () => {
    let calls = 0;
    const unsubscribe = subscribeBottomRightNudgeHeight(() => calls++);
    setBottomRightNudgeHeight(180.4);
    setBottomRightNudgeHeight(180);
    expect(getBottomRightNudgeHeight()).toBe(180);
    expect(calls).toBe(1);
    setBottomRightNudgeHeight(0);
    unsubscribe();
    expect(calls).toBe(2);
  });

  it('lifts a toast above the nudge and leaves it alone without one', () => {
    expect(stackedToastBottom(200)).toBe('calc(1rem + 212px)');
    expect(stackedToastBottom(0)).toBeUndefined();
  });
});
