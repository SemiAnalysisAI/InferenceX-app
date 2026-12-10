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

const engines = (el: HTMLElement) =>
  [...el.querySelectorAll<SVGElement>('svg[data-testid="legend-engine-logo"]')].map(
    (logo) => logo.dataset.engine,
  );

describe('LegendLabel', () => {
  it('draws engine logos in place of their names', () => {
    const el = render('MI355X (MoRI SGLang)');
    expect(engines(el)).toEqual(['MoRI', 'SGLang']);
    const logo = el.querySelector('svg[data-engine="SGLang"]');
    expect(logo?.getAttribute('aria-label')).toBe('SGLang');
    expect(logo?.querySelector('title')).toBeNull();
    expect(el.textContent).toBe('MI355X (MoRI SGLang)');
  });

  it('draws the Dynamo mark before the word', () => {
    const el = render('GB300 NVL72 (Dynamo vLLM)');
    expect(engines(el)).toEqual(['Dynamo', 'vLLM']);
    expect(el.querySelector('svg[data-engine="Dynamo"]')?.getAttribute('aria-hidden')).toBe('true');
    expect(el.textContent).toBe('GB300 NVL72 (Dynamo vLLM)');
  });

  it('renders TRTLLM and ATOM labels as plain text', () => {
    for (const label of ['B300 (TRTLLM)', 'MI355X (ATOM¹)', 'MI355X (Mooncake ATOMesh¹)']) {
      const el = render(label);
      expect(el.querySelector('svg')).toBeNull();
      expect(el.textContent).toBe(label);
    }
  });
});
