// @test-environment jsdom

import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi, mock } from 'bun:test';
import { mocked } from '@/test/helpers';

import {
  describeEngineComparisonConflict,
  EngineComparisonConflictNotice,
  EngineComparisonConflictProvider,
} from './engine-comparison-conflict-notice';
import { useLocale } from '@/lib/i18n/use-locale';
import { setBottomRightToastClearance } from '@/lib/ui/bottom-right-toast-stack';

mock.module('@/lib/i18n/use-locale', () => ({ useLocale: vi.fn(() => 'en') }));
mock.module('@/lib/analytics/analytics', () => ({ track: vi.fn() }));

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

describe('EngineComparisonConflictNotice', () => {
  it.each([
    ['en', "Configs from different engines can't share a graph"],
    ['zh', '不同引擎的配置无法共享同一图表'],
  ] as const)(
    'renders the %s title once, floating bottom right, across legends',
    (locale, title) => {
      mocked(useLocale).mockReturnValue(locale);
      const container = document.createElement('div');
      const root = createRoot(container);
      act(() =>
        root.render(
          createElement(EngineComparisonConflictProvider, {
            detail: { kind: 'blocked', attempted: 'vllm', existing: 'sglang' },
            onDismiss: () => {},
            children: [
              createElement(EngineComparisonConflictNotice, { key: 'first' }),
              createElement(EngineComparisonConflictNotice, { key: 'second' }),
            ],
          }),
        ),
      );
      // The notice is portaled to the page, not rendered inside the chart.
      expect(
        container.querySelector('[data-testid="engine-comparison-conflict-notice"]'),
      ).toBeNull();
      const notices = document.body.querySelectorAll(
        '[data-testid="engine-comparison-conflict-notice"]',
      );
      expect(notices).toHaveLength(1);
      expect(notices[0].textContent).toContain(title);
      const toast = document.body.querySelector('[data-testid="engine-comparison-conflict-toast"]');
      expect(toast?.className).toContain('fixed');
      expect(toast?.className).toContain('bottom-4');
      expect(toast?.className).toContain('right-4');
      expect((toast as HTMLElement | null)?.dataset.chartFloatingNotice).toBe('');
      // Opaque card like the other bottom-right toasts, always expanded.
      expect(notices[0].className).toContain('bg-card');
      expect(notices[0].querySelector('button[aria-expanded]')).toBeNull();
      expect(notices[0].textContent).toContain(
        describeEngineComparisonConflict(
          { kind: 'blocked', attempted: 'vllm', existing: 'sglang' },
          locale,
        ),
      );
      act(() => root.unmount());
    },
  );
});

const stackedToast = () =>
  document.body.querySelector<HTMLElement>('[data-testid="engine-comparison-conflict-toast"]');

describe('EngineComparisonConflictNotice stacking', () => {
  it('sits above the bottom-right page nudge and drops back when it closes', () => {
    mocked(useLocale).mockReturnValue('en');
    const container = document.createElement('div');
    const root = createRoot(container);
    const nudge = Symbol('nudge');
    act(() => setBottomRightToastClearance(nudge, 200));
    act(() =>
      root.render(
        createElement(EngineComparisonConflictProvider, {
          detail: { kind: 'blocked', attempted: 'vllm', existing: 'sglang' },
          onDismiss: () => {},
          children: createElement(EngineComparisonConflictNotice),
        }),
      ),
    );
    expect(stackedToast()?.style.bottom).toBe('212px');
    act(() => setBottomRightToastClearance(nudge, null));
    expect(stackedToast()?.style.bottom).toBe('');
    act(() => root.unmount());
  });
});

describe('describeEngineComparisonConflict', () => {
  it.each([
    ['vllm', 'sglang', 'vLLM', 'SGLang'],
    ['sglang', 'vllm', 'SGLang', 'vLLM'],
  ])('blocks %s while %s is shown and says to remove it first', (attempted, existing, a, e) => {
    expect(describeEngineComparisonConflict({ kind: 'blocked', attempted, existing }, 'en')).toBe(
      `${a} and ${e} use engine-specific benchmark implementations, so their numbers aren't directly comparable in this view. Remove the ${e} configs first to switch.`,
    );
    expect(describeEngineComparisonConflict({ kind: 'blocked', attempted, existing }, 'zh')).toBe(
      `${a} 和 ${e} 使用各自引擎的基准测试实现，因此在此视图中无法直接比较。请先移除 ${e} 配置再切换。`,
    );
  });

  it('preserves the fallback when the existing engine is unknown', () => {
    expect(
      describeEngineComparisonConflict(
        { kind: 'blocked', attempted: 'vllm', existing: null },
        'en',
      ),
    ).toBe(
      "vLLM can't be enabled while another engine family is active. Remove the existing configs first.",
    );
  });

  it('describes partial removal without assuming hardware scope', () => {
    const message = describeEngineComparisonConflict(
      {
        kind: 'resolved',
        kept: ['vllm'],
        dropped: [],
        partial: ['sglang'],
      },
      'en',
    );

    expect(message).toContain(
      'Disabled conflicting SGLang configs while compatible SGLang configs remain shown',
    );
    expect(message).not.toContain('SKU');
    expect(message).not.toContain('Kept SGLang');
    expect(message).not.toContain('removed SGLang');
  });

  it('preserves the whole-family resolution message', () => {
    expect(
      describeEngineComparisonConflict(
        {
          kind: 'resolved',
          kept: ['sglang'],
          dropped: ['vllm'],
          partial: [],
        },
        'en',
      ),
    ).toContain('Kept SGLang and removed vLLM configs');
  });
});
