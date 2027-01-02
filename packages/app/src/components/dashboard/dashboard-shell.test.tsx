// @test-environment jsdom
import { describe, expect, it, mock } from 'bun:test';
import { act, createContext, createElement, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { useResultsBeforeNavigation } from './navigation-order';

const passthrough = ({ children }: { children?: ReactNode }) => children;
const Runs = createContext<{ isUnofficialRun: boolean; unavailable: boolean } | undefined>(
  undefined,
);

// The app bundles next/dynamic as the App Router build, which throws a failed chunk to the
// nearest error boundary. Plain module resolution would load the Pages Router build instead.
const appDynamic = await import('next/dist/shared/lib/app-dynamic');
mock.module('@/components/quotes/supporters-bar', () => ({
  SupportersBar: () => <aside data-testid="supporter-strip" />,
}));
mock.module('next/dynamic', () => appDynamic);
mock.module('next/navigation', () => ({ usePathname: () => '/infx/inference' }));
mock.module('@/providers/GlobalFilterContext', () => ({ GlobalFilterProvider: passthrough }));
mock.module('@/components/dashboard/tab-nav', () => ({
  TabNav: ({ footer }: { footer?: ReactNode }) => <nav>{footer}</nav>,
}));
mock.module('@/providers/unofficial-run-provider', () => ({
  UnofficialRunContext: Runs,
  UnofficialRunBanner: () => <span role="status" />,
  UnofficialRunProvider: passthrough,
}));
// The nudge engine's chunk fails to load, as a ChunkLoadError after a deploy does.
mock.module('@/components/nudges/nudge-engine', () => {
  throw new Error('ChunkLoadError: nudge-engine');
});

const { DashboardShell } = await import('./dashboard-shell');

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

function CompactResult() {
  useResultsBeforeNavigation();
  return null;
}

describe('DashboardShell', () => {
  it('keeps the dashboard when the nudge engine chunk fails to load', async () => {
    const container = document.createElement('div');
    const root = createRoot(container);
    await act(async () => {
      root.render(createElement(DashboardShell, null, createElement('p', null, 'chart')));
      // Let the rejected import settle and React render what the lazy component resolves to.
      const settled = Promise.withResolvers<void>();
      setTimeout(settled.resolve, 50);
      await settled.promise;
    });
    expect(container.querySelector('main')?.textContent).toBe('chart');
    act(() => root.unmount());
  });

  it('keeps one navigation in reading order as the summary, notices and full chart alternate', async () => {
    const container = document.createElement('div');
    const root = createRoot(container);
    const render = (compact: boolean, run?: 'active' | 'unavailable') =>
      act(() => {
        root.render(
          <Runs.Provider
            value={run && { isUnofficialRun: run === 'active', unavailable: run === 'unavailable' }}
          >
            <DashboardShell>
              {compact && <CompactResult />}
              <input aria-label="Model" />
            </DashboardShell>
          </Runs.Provider>,
        );
      });
    const checkOrder = (first: Element | null, second: Element | null) => {
      const controls = container.querySelectorAll('main nav, main input');
      expect(controls).toHaveLength(2);
      expect(controls[0]).toBe(first);
      expect(controls[1]).toBe(second);
    };
    try {
      await render(false);
      const tabs = container.querySelector('nav');
      const model = container.querySelector('input');
      checkOrder(tabs, model);
      const stripContainer = container.querySelector('main > div > :last-child');
      expect(stripContainer?.firstElementChild?.matches('[data-testid="supporter-strip"]')).toBe(
        true,
      );
      await render(true);
      checkOrder(model, tabs);
      expect(container.querySelector('main > div > :last-child')).toBe(stripContainer);
      for (const notice of ['active', 'unavailable'] as const) {
        await render(true, notice);
        checkOrder(tabs, model);
        expect(tabs?.querySelector('[role="status"]')).not.toBeNull();
      }
      await render(true);
      checkOrder(model, tabs);
      await render(false);
      checkOrder(tabs, model);
    } finally {
      act(() => root.unmount());
    }
  });
});
