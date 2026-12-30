// @test-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, mock, vi } from 'bun:test';

mock.module('@/lib/analytics/analytics', () => ({ track: vi.fn() }));

interface RecordedScene {
  onHover: (target: unknown, position: unknown) => void;
  setHighlight: ReturnType<typeof vi.fn>;
}
const scenes: RecordedScene[] = [];
// createScene3D needs WebGL, which jsdom lacks.
mock.module('./scene3d', () => ({
  createScene3D: (options: { onHover: RecordedScene['onHover'] }) => {
    const scene = {
      canvas: document.createElement('canvas'),
      setLinks: vi.fn(),
      setHighlight: vi.fn(),
      setAutoRotate: vi.fn(),
      setInset: vi.fn(),
      focus: vi.fn(),
      returnToLastView: vi.fn(),
      resetView: vi.fn(),
      nudge: vi.fn(),
      snapshot: vi.fn(),
      dispose: vi.fn(),
    };
    scenes.push({ onHover: options.onHover, setHighlight: scene.setHighlight });
    return scene;
  },
}));

import { STRINGS } from './strings';
import { Topology3D } from './Topology3D';

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  scenes.length = 0;
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function element(reducedMotion: boolean, onHover: (...args: unknown[]) => void) {
  return (
    <Topology3D
      t={STRINGS.en}
      colorMode="class"
      hidden={new Set()}
      selection={null}
      onPick={() => {}}
      onHover={onHover}
      autoRotate={false}
      zoomToSelection={false}
      inset={0}
      resetSignal={0}
      returnSignal={0}
      onViews={() => {}}
      reducedMotion={reducedMotion}
      onReady={() => {}}
      onUnavailable={() => {}}
      captureRef={{ current: null }}
    />
  );
}

describe('Topology3D', () => {
  it('drops the hover highlight and card when a reduced-motion change rebuilds the scene', () => {
    const onHover = vi.fn();
    act(() => root.render(element(false, onHover)));
    act(() => scenes[0]!.onHover({ kind: 'core', core: 3 }, { x: 10, y: 10 }));

    act(() => root.render(element(true, onHover)));

    expect(scenes).toHaveLength(2);
    const hinted = scenes[1]!.setHighlight.mock.calls.at(-1)![2];
    expect([...(hinted as { cores: Set<number> }).cores]).toEqual([]);
    expect(onHover).toHaveBeenLastCalledWith(null, null);
  });
});
