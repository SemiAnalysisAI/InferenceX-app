// @test-environment jsdom

import React, { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';

import type { InferenceData } from '@/components/inference/types';

const mocks = { coarse: false };
mock.module('@/lib/i18n/use-locale', () => ({ useLocale: () => 'en' }));
mock.module('@/hooks/useMediaQuery', () => ({
  useIsMobileViewport: () => false,
  useIsCoarsePointer: () => mocks.coarse,
  useMediaQuery: () => false,
}));

import {
  usePowerXActivePoint,
  useSetPowerXActivePoint,
  type PowerXActivePointUpdate,
} from './powerx-surface';
import { PowerXSurfaceProvider } from './powerx-surface-provider';
import {
  CompareAtProbe,
  compareAt,
  resetCompareAt,
  setCompareAt,
} from '@/test/powerx-compare-at-probe';

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const metric = (y: number) => ({ y, roof: false });
const point = (conc: number, x: number): InferenceData =>
  ({
    id: conc,
    hwKey: 'b200_sglang',
    hw: 'B200',
    framework: 'sglang',
    model: 'dsv4pro',
    precision: 'fp8',
    conc,
    x,
    y: 10,
    date: '2026-10-23',
    measuredAvgPower: metric(700),
    itModeledWatts: metric(1000),
    utilityModeledWatts: metric(1300),
    modeledSystemPower: { status: 'supported', pue: 1.3 },
  }) as unknown as InferenceData;

const hovered = point(16, 60);
const pinned = point(8, 100);

let setter: ((update: PowerXActivePointUpdate) => void) | null = null;
function Probe() {
  const set = useSetPowerXActivePoint();
  const active = usePowerXActivePoint();
  useEffect(() => {
    setter = set;
  }, [set]);
  return (
    <output data-testid="active">{active ? `${active.source}:${active.point.conc}` : ''}</output>
  );
}

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  mocks.coarse = false;
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  act(() =>
    root.render(
      <PowerXSurfaceProvider>
        <Probe />
      </PowerXSurfaceProvider>,
    ),
  );
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  setter = null;
});

const update = (next: PowerXActivePointUpdate) => act(() => setter!(next));
const active = () => container.querySelector('[data-testid="active"]')?.textContent;

describe('PowerX active point: hover and pin', () => {
  it('keeps a pinned point through a hover and its end, until it is cleared', () => {
    update({ point: hovered, source: 'hover' });
    expect(active()).toBe('hover:16');
    update(null);
    expect(active()).toBe('');
    update({ point: pinned, source: 'pinned' });
    update({ point: hovered, source: 'hover' });
    expect(active()).toBe('pinned:8');
    update(null);
    expect(active()).toBe('pinned:8');
    update('clear');
    expect(active()).toBe('');
  });
});

// A fresh provider on a model whose sweep stops at 9 tok/s/user, below the default 80.
const reload = () => {
  act(() => root.render(null));
  act(() =>
    root.render(
      <PowerXSurfaceProvider>
        <CompareAtProbe range={[2, 9]} />
      </PowerXSurfaceProvider>,
    ),
  );
};

describe('PowerX Compare at', () => {
  it('keeps an explicit 80 through a reload, where the untouched default is clamped', () => {
    resetCompareAt();
    reload();
    expect(compareAt.value).toBe(9);
    setCompareAt(80);
    reload();
    expect(compareAt.value).toBe(80);
    resetCompareAt();
  });
});
