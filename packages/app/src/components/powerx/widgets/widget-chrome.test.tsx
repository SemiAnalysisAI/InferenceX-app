// @test-environment jsdom

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it } from 'bun:test';

import { createSharedHashState } from './widget-chrome';

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const chip = createSharedHashState<string>(
  'hw',
  (value) => value,
  (raw) => raw ?? 'b200',
);

function Chip() {
  const [hardware] = chip.use();
  return <output data-testid="hw">{hardware}</output>;
}

let container: HTMLDivElement;
let root: Root;
const shown = () => container.querySelector('[data-testid="hw"]')?.textContent;

beforeEach(() => {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  window.history.replaceState(null, '', '/');
});

it('shows the chip the URL names on each visit to the page', () => {
  window.history.replaceState(null, '', '/pwx/tutorial#hw=mi355x');
  act(() => root.render(<Chip />));
  expect(shown()).toBe('mi355x');

  // A router link leaves the page and a later link opens it without a hash.
  act(() => root.render(<div />));
  window.history.pushState(null, '', '/pwx/tutorial');
  act(() => root.render(<Chip />));
  expect(shown()).toBe('b200');

  // Picking a chip there, then returning to the first visit's entry.
  act(() => chip.set('gb200'));
  expect(window.location.hash).toBe('#hw=gb200');
  act(() => root.render(<div />));
  window.history.replaceState(null, '', '/pwx/tutorial#hw=mi355x');
  act(() => root.render(<Chip />));
  expect(shown()).toBe('mi355x');
});
