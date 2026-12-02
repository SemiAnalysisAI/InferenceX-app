// @test-environment jsdom

import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'bun:test';

import { PowerXSurfaceProvider } from './powerx-surface-provider';
import {
  CompareAtProbe,
  compareAt,
  resetCompareAt,
  setCompareAt,
} from '@/test/powerx-compare-at-probe';
import { readUrlParams } from '@/lib/routing/url-state';

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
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
  it('reads a pick outside the covered range at its edge, and leaves i_at as picked', () => {
    resetCompareAt();
    reload();
    expect(compareAt.value).toBe(9);
    setCompareAt(300);
    reload();
    expect(compareAt.value).toBe(9);
    expect(readUrlParams().i_at).toBe('300');
    resetCompareAt();
  });
});
