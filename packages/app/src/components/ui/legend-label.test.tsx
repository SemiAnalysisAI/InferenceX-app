// @test-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it } from 'bun:test';

import { LegendLabel } from './legend-label';

function render(label: string): HTMLElement {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.createElement('span');
  act(() => createRoot(container).render(<LegendLabel label={label} />));
  return container;
}

describe('LegendLabel', () => {
  it('draws the vLLM logo in place of the word', () => {
    const el = render('GB300 NVL72 (Dynamo vLLM)');
    const logo = el.querySelector('svg[data-testid="legend-vllm-logo"]');
    expect(logo?.getAttribute('aria-label')).toBe('vLLM');
    expect(logo?.querySelector('title')).toBeNull();
    expect(el.textContent).toBe('GB300 NVL72 (Dynamo vLLM)');
  });

  it('renders other labels as plain text', () => {
    const el = render('B300 (SGLang)');
    expect(el.querySelector('svg')).toBeNull();
    expect(el.textContent).toBe('B300 (SGLang)');
  });
});
