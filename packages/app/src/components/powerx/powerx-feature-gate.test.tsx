// @test-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi, mock } from 'bun:test';

const replace = vi.fn();
mock.module('next/navigation', () => ({ useRouter: () => ({ replace }) }));
mock.module('@/lib/analytics/analytics', () => ({ track: vi.fn() }));

import { FEATURE_GATE_KEY, relockFeatureGate } from '@/lib/runtime/use-feature-gate';

import { PowerXFeatureGate, powerXLockedRedirectPath } from './powerx-feature-gate';

let container: HTMLDivElement;
let root: Root;

function renderGate(locale: 'en' | 'zh'): void {
  act(() =>
    root.render(
      createElement(PowerXFeatureGate, {
        locale,
        children: createElement('p', { 'data-testid': 'powerx' }, 'PowerX'),
      }),
    ),
  );
}

const rendered = () => container.querySelector('[data-testid="powerx"]') !== null;

beforeEach(() => {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  localStorage.clear();
  replace.mockClear();
});

describe('PowerXFeatureGate', () => {
  it('sends a locked visitor to the landing page, holding the viewport height meanwhile', () => {
    renderGate('en');
    expect(replace).toHaveBeenCalledWith('/');
    expect(rendered()).toBe(false);
    // An empty gate would pull the footer into view, then shove it down once PowerX renders.
    expect(container.querySelector('[aria-hidden="true"].min-h-svh')).not.toBeNull();
  });

  it('sends a locked Chinese visitor to the Chinese landing page', () => {
    renderGate('zh');
    expect(replace).toHaveBeenCalledWith('/zh');
    expect(rendered()).toBe(false);
  });

  it('renders PowerX once the gate is unlocked', () => {
    localStorage.setItem(FEATURE_GATE_KEY, '1');
    renderGate('en');
    expect(replace).not.toHaveBeenCalled();
    expect(rendered()).toBe(true);
  });

  it.each(['en', 'zh'] as const)('rejects a legacy unlock on the %s page', (locale) => {
    localStorage.setItem('inferencex-feature-gate', '1');
    renderGate(locale);
    expect(replace).toHaveBeenCalledWith(locale === 'zh' ? '/zh' : '/');
    expect(rendered()).toBe(false);
  });

  it('leaves PowerX when the gate is relocked on the page', () => {
    localStorage.setItem(FEATURE_GATE_KEY, '1');
    renderGate('en');
    act(() => relockFeatureGate());
    expect(replace).toHaveBeenCalledWith('/');
    expect(rendered()).toBe(false);
  });

  it('leaves PowerX when another tab relocks the gate', () => {
    localStorage.setItem(FEATURE_GATE_KEY, '1');
    renderGate('en');
    act(() => {
      localStorage.removeItem(FEATURE_GATE_KEY);
      window.dispatchEvent(
        new StorageEvent('storage', { key: FEATURE_GATE_KEY, oldValue: '1', newValue: null }),
      );
    });
    expect(replace).toHaveBeenCalledWith('/');
    expect(rendered()).toBe(false);
  });

  it('maps each locale to its landing page', () => {
    expect(powerXLockedRedirectPath('en')).toBe('/');
    expect(powerXLockedRedirectPath('zh')).toBe('/zh');
  });
});
