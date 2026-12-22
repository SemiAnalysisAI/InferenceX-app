// @test-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, mock, vi } from 'bun:test';

import {
  advanceTimersByTime,
  stubGlobal,
  unstubAllGlobals,
  useFakeTimers,
  useRealTimers,
  waitFor,
} from '@/test/helpers';

mock.module('@/lib/analytics/analytics', () => ({ track: vi.fn() }));
mock.module('@/lib/i18n/use-locale', () => ({ useLocale: () => 'en' }));
mock.module('../../UbenchxHub', () => ({ UbenchxHub: () => null }));
mock.module('@/components/ui/chart-buttons', () => ({ ChartButtons: () => null }));

import { INITIAL_PLAYER, SYSTOLIC_PLAY_INTERVAL_MS } from './player';
import { SYSTOLIC_ARRAY_MODELS } from './result';
import { SystolicArrayContent } from './SystolicArrayContent';

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
  useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  act(() => root.unmount());
  container.remove();
  useRealTimers();
  unstubAllGlobals();
});

const schedule = SYSTOLIC_ARRAY_MODELS[INITIAL_PLAYER.n].schedule;
const cycleAt = (step: number) => `Cycle: ${schedule[step]!.cycle}/${schedule.at(-1)!.cycle}`;
const cycle = () => container.querySelector('[data-testid="systolic-cycle"]')!.textContent;

describe('SystolicArrayContent', () => {
  it('moves one more frame for an arrow press that lands before a played frame renders', async () => {
    act(() => root.render(<SystolicArrayContent />));
    act(() => container.querySelector<HTMLButtonElement>('[data-testid="systolic-play"]')!.click());
    act(() => advanceTimersByTime(2 * SYSTOLIC_PLAY_INTERVAL_MS));
    expect(cycle()).toBe(cycleAt(2));

    // The played frame renders in a later task, as in a browser, and the key press comes first.
    globalThis.IS_REACT_ACT_ENVIRONMENT = false;
    advanceTimersByTime(SYSTOLIC_PLAY_INTERVAL_MS);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    await waitFor(() => expect(cycle()).not.toBe(cycleAt(2)), { interval: 1 });
    // React's scheduler renders the played frame in the next macrotask.
    const { promise, resolve } = Promise.withResolvers<void>();
    setImmediate(resolve);
    await promise;

    expect(cycle()).toBe(cycleAt(4));
  });
});
