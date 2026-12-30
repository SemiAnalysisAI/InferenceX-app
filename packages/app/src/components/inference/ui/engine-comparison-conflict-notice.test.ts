// @test-environment jsdom

import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi, mock } from 'bun:test';
import { mocked } from '@/test/helpers';

import {
  describeEngineComparisonConflict,
  type EngineComparisonConflictDetail,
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

const swapped = (shown: string, hidden: string): EngineComparisonConflictDetail => ({
  kind: 'swapped',
  chip: 'GB300 NVL72',
  shown,
  hidden,
  swap: { source: 'legend', before: new Set(), after: new Set() },
});

describe('EngineComparisonConflictNotice', () => {
  it.each([
    ['en', 'Showing vLLM instead of SGLang on GB300 NVL72'],
    ['zh', 'GB300 NVL72 已从 SGLang 切换为 vLLM'],
  ] as const)(
    'renders the %s title once, floating bottom right, across legends',
    (locale, title) => {
      mocked(useLocale).mockReturnValue(locale);
      const container = document.createElement('div');
      const root = createRoot(container);
      act(() =>
        root.render(
          createElement(EngineComparisonConflictProvider, {
            detail: swapped('vllm', 'sglang'),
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
      const paragraphs = describeEngineComparisonConflict(swapped('vllm', 'sglang'), locale).split(
        '\n\n',
      );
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
          detail: swapped('vllm', 'sglang'),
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
  it('names the rule when a selection was reduced rather than swapped', () => {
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
    act(() => root.unmount());
  });
});

describe('describeEngineComparisonConflict', () => {
  it.each([
    ['vllm', 'sglang'],
    ['sglang', 'vllm'],
  ])('says why %s and %s never share a graph on one SKU', (shown, hidden) => {
    expect(describeEngineComparisonConflict(swapped(shown, hidden), 'en')).toBe(
      'vLLM & SGLang on the same SKU can’t share a graph. They take different approaches to inference, so their numbers aren’t directly comparable.\n\nWe tried having vLLM & SGLang on the same SKU in November 2026, but that resulted in flare-ups and folks having negative emotions. Also, we don’t want to start or be involved in vLLM vs SGLang WW3 drama.',
    );
    expect(describeEngineComparisonConflict(swapped(shown, hidden), 'zh')).toBe(
      '同一 SKU 上的 vLLM 和 SGLang 无法在同一图表中显示。两者采用不同的推理方式，因此数据无法直接比较。\n\n我们曾在 2026 年 11 月尝试将 vLLM 和 SGLang 放在同一 SKU 上，但结果引发了争执，也让大家产生了负面情绪。另外，我们也不想挑起或卷入 vLLM 与 SGLang 之间的“第三次世界大战”式争论。',
    );
  });

  it('names both engines of any other swap', () => {
    expect(describeEngineComparisonConflict(swapped('trt', 'vllm'), 'en')).toBe(
      "TRTLLM and vLLM use engine-specific benchmark implementations, so their numbers aren't directly comparable in this view.",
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
