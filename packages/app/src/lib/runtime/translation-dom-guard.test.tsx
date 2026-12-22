// @test-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it } from 'bun:test';

import { installTranslationDomGuard } from './translation-dom-guard';

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// Chrome translate swaps each text node for a <font> holding the translation.
function translate(root: Node) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const texts: Text[] = [];
  while (walker.nextNode()) texts.push(walker.currentNode as Text);
  for (const text of texts) {
    const font = document.createElement('font');
    font.textContent = `[${text.data}]`;
    text.replaceWith(font);
  }
}

function Label({ step }: { step: number }) {
  return (
    <p>
      {step === 0 && 'first'}
      {step === 0 ? 'ready' : <b>done</b>}
    </p>
  );
}

it('keeps rendering after page translation detaches the text nodes React owns', () => {
  installTranslationDomGuard();
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  act(() => root.render(<Label step={0} />));
  translate(container);

  expect(() => act(() => root.render(<Label step={1} />))).not.toThrow();
  expect(container.querySelector('b')?.textContent).toBe('done');
  act(() => root.unmount());
  container.remove();
});

function Badge({ on }: { on: boolean }) {
  return (
    <p>
      {on && <b>new</b>}
      {'label'}
    </p>
  );
}

it('skips inserting before a text node that page translation has replaced', () => {
  installTranslationDomGuard();
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  act(() => root.render(<Badge on={false} />));
  translate(container);

  expect(() => act(() => root.render(<Badge on />))).not.toThrow();
  expect(container.textContent).toBe('[label]');
  act(() => root.unmount());
  container.remove();
});
