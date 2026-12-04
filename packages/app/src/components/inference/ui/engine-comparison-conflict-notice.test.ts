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
    ['en', 'vLLM & SGLang on same SKU can’t share a graph'],
    ['zh', '同一 SKU 上的 vLLM 和 SGLang 无法在同一图表中显示'],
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
      // Each `\n\n`-separated paragraph renders as its own <p>.
      const paragraphs = describeEngineComparisonConflict(
        { kind: 'blocked', attempted: 'vllm', existing: 'sglang' },
        locale,
      ).split('\n\n');
      expect(paragraphs).toHaveLength(2);
      const rendered = [...notices[0].querySelectorAll('p')].map((p) => p.textContent);
      for (const paragraph of paragraphs) expect(rendered).toContain(paragraph);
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

describe('EngineComparisonConflictNotice title', () => {
  it('keeps the generic title for conflicts other than vLLM vs SGLang', () => {
    mocked(useLocale).mockReturnValue('en');
    const container = document.createElement('div');
    const root = createRoot(container);
    act(() =>
      root.render(
        createElement(EngineComparisonConflictProvider, {
          detail: { kind: 'resolved', kept: ['vllm'], dropped: ['trt'], partial: [] },
          onDismiss: () => {},
          children: createElement(EngineComparisonConflictNotice),
        }),
      ),
    );
    const notice = document.body.querySelector('[data-testid="engine-comparison-conflict-notice"]');
    expect(notice?.textContent).toContain("Configs from different engines can't share a graph");
    expect(notice?.textContent).not.toContain('vLLM & SGLang on same SKU');
    act(() => root.unmount());
  });
});

describe('describeEngineComparisonConflict', () => {
  it.each([
    ['vllm', 'sglang'],
    ['sglang', 'vllm'],
  ])('blocks %s while %s is shown and says to remove one first', (attempted, existing) => {
    expect(describeEngineComparisonConflict({ kind: 'blocked', attempted, existing }, 'en')).toBe(
      'vLLM and SGLang take different approaches to inference, so their numbers aren’t directly comparable on the same SKU. Remove the vLLM or SGLang configs first to switch.\n\nWe tried having vLLM & SGLang on the same SKU in November 2026, but that resulted in flare-ups and folks having negative emotions. Also, we don’t want to start or be involved in vLLM vs SGLang WW3 drama.',
    );
    expect(describeEngineComparisonConflict({ kind: 'blocked', attempted, existing }, 'zh')).toBe(
      'vLLM 和 SGLang 采用不同的推理方式，因此同一 SKU 上的数据无法直接比较。请先移除 vLLM 或 SGLang 配置再切换。\n\n我们曾在 2026 年 11 月尝试将 vLLM 和 SGLang 放在同一 SKU 上，但结果引发了争执，也让大家产生了负面情绪。另外，我们也不想挑起或卷入 vLLM 与 SGLang 之间的“第三次世界大战”式争论。',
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
