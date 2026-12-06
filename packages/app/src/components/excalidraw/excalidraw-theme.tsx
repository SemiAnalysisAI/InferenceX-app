'use client';

import { Suspense, lazy, useEffect, useLayoutEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import './excalidraw-theme.css';

function warmExcalidrawFonts() {
  if (typeof document === 'undefined' || !document.documentElement.classList.contains('excalidraw'))
    return;
  void document.fonts?.load("400 16px 'Excalifont'");
  void document.fonts?.load("600 13px 'Excalifont'");
  void document.fonts?.load("600 48px 'Excalifont'");
}

warmExcalidrawFonts();

const loadExcalidrawThemeRoot = () => import('./excalidraw-theme-root');
if (typeof window !== 'undefined' && document.documentElement.classList.contains('excalidraw')) {
  void loadExcalidrawThemeRoot();
}

// Keep the eager chunk-loader stub small while reserving banner height from first paint.
const ExcalidrawThemeRoot = lazy(loadExcalidrawThemeRoot);

let rootEverMounted = false;

function isChartDataPainted(): boolean {
  const svg = document.querySelector<SVGSVGElement>('[data-testid="d3-chart-svg"]');
  if (!svg) {
    return Boolean(
      document.querySelector(
        '[data-testid="scatter-empty-state"], [data-testid="chart-empty-state"]',
      ),
    );
  }
  if (
    svg.querySelector('.dot-hit-area, .visible-shape, .line-path, .roofline-path') ||
    document.querySelector('[data-testid="scatter-empty-state"], [data-testid="chart-empty-state"]')
  ) {
    return true;
  }
  const canvas = svg.querySelector<HTMLCanvasElement>('canvas');
  return Boolean(canvas && canvas.width > 0 && canvas.height > 0);
}

export default function ExcalidrawTheme() {
  const pathname = usePathname();
  const compact = pathname !== '/' && pathname !== '/zh' && pathname !== '/zh/';
  const isChart = /\/infx\/inference(?:\/|$)/.test(pathname);
  const [chartGateOpen, setChartGateOpen] = useState(() => rootEverMounted || !isChart);

  useLayoutEffect(() => {
    warmExcalidrawFonts();
    return () => {
      if (!document.documentElement.classList.contains('excalidraw')) {
        rootEverMounted = false;
      }
    };
  }, []);

  useEffect(() => {
    if (chartGateOpen) {
      rootEverMounted = true;
      return;
    }
    let settled = false;
    let raf = 0;
    let delay = 0;
    let idleId = 0;
    let observer: MutationObserver | undefined;
    const cancelIdle =
      typeof window.cancelIdleCallback === 'function'
        ? (id: number) => window.cancelIdleCallback(id)
        : (id: number) => window.clearTimeout(id);
    const requestIdle =
      typeof window.requestIdleCallback === 'function'
        ? (cb: () => void) => window.requestIdleCallback(cb, { timeout: 260 })
        : (cb: () => void) => window.setTimeout(cb, 48);

    const open = () => {
      if (settled) return;
      settled = true;
      observer?.disconnect();
      window.clearTimeout(fallback);
      // Let the stock chart paint two clean frames first, then mount in an idle slice.
      raf = requestAnimationFrame(() => {
        raf = requestAnimationFrame(() => {
          idleId = requestIdle(() => {
            delay = window.setTimeout(() => {
              if (!document.documentElement.classList.contains('excalidraw')) return;
              rootEverMounted = true;
              setChartGateOpen(true);
            }, 16);
          });
        });
      });
    };
    const fallback = window.setTimeout(open, 820);
    if (isChartDataPainted()) {
      open();
    } else {
      observer = new MutationObserver(() => {
        if (isChartDataPainted()) open();
      });
      observer.observe(document.body, { childList: true, subtree: true });
    }
    return () => {
      settled = true;
      observer?.disconnect();
      window.clearTimeout(fallback);
      window.clearTimeout(delay);
      if (idleId) cancelIdle(idleId);
      cancelAnimationFrame(raf);
    };
  }, [chartGateOpen]);

  const shell = (
    <div
      className="container mx-auto px-4 lg:px-8 excalidraw-suspense-shell"
      data-plate-replaced="true"
      data-compact={compact ? 'true' : 'false'}
      data-chart={isChart ? 'true' : 'false'}
      aria-hidden="true"
    />
  );

  if (!chartGateOpen) return shell;

  return (
    <Suspense fallback={shell}>
      <ExcalidrawThemeRoot />
    </Suspense>
  );
}
