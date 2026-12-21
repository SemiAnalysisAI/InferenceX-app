import { describe, expect, it } from 'bun:test';

import { reconcileRememberingHidden } from '@/hooks/useChartContext';
import { computeToggle } from '@/lib/shared/toggle-set';

describe('reconcileRememberingHidden after another write of the same keys', () => {
  it('forgets the hidden keys when the reader picks a set equal to the last result', () => {
    const withoutB = new Set(['a']);
    const last = reconcileRememberingHidden(new Set(['a', 'b']), null, withoutB, true);
    expect(last).toEqual({ selection: new Set(['a']), hidden: new Set(['b']) });

    const readerPick = new Set(['a']);
    const back = reconcileRememberingHidden(readerPick, last, new Set(['a', 'b']), true);
    expect(back.selection).toEqual(new Set(['a']));
  });

  it('forgets the hidden keys when the reader toggles back to every key after a reset to all', () => {
    const items = new Set(['a', 'b']);
    // None of the picks has data, so the selection resets to every key and remembers the picks.
    const last = reconcileRememberingHidden(new Set(['x']), null, items, true);
    expect(last.hidden).toEqual(new Set(['x']));

    const isolated = computeToggle(last.selection, 'a', items);
    const readerPick = computeToggle(isolated, 'a', items);
    expect(readerPick).toEqual(items);

    const back = reconcileRememberingHidden(readerPick, last, new Set(['a', 'b', 'x']), true);
    expect(back.selection).toEqual(new Set(['a', 'b']));
  });
});
