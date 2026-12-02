'use client';
import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

// Ordinary routes have the station in flow. Chart routes put the open station
// after the figure, outside its export subtree and without reparenting React nodes.
export function HangarAnnex({ children, path }: { children: ReactNode; path: string }) {
  const chart = /\/(?:infx|ubx|ubenchx|benchmark|overview)(?:\/|$)/i.test(path);
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useEffect(() => {
    if (!chart) return;
    const host = document.createElement('div');
    host.className = 'uac-annex container mx-auto no-export';
    let locateTimer = 0;
    const locate = () => {
      locateTimer = 0;
      const graph = document.querySelector('svg[data-testid$="chart-svg"]');
      const target =
        graph?.closest('figure,[data-slot="card"]') ||
        document
          .querySelector('[data-testid="chart-skeleton"],[data-testid="scatter-empty-state"]')
          ?.closest('[data-slot="card"],figure') ||
        [
          ...document.querySelectorAll(
            '[data-testid="overview-desktop-matrix"],[data-testid="overview-mobile-model"],[data-testid="overview-empty-state"],[data-testid="tpc-skyline-table"],[data-testid="sm-l2-heatmap"],section[data-testid^="profile-"]:has(>svg)',
          ),
        ]
          .find((n) => n.getBoundingClientRect().width)
          ?.closest('[data-slot="card"],figure,section');
      if (!target && !host.isConnected) {
        const main = document.querySelector('main');
        if (main) {
          main.append(host);
          setSlot(host);
        }
      }
      if (target && !target.contains(host)) {
        let anchor: Element = target;
        while (anchor.nextElementSibling?.matches('.uac-chart-hud,.uac-vista,.uac-dispatch-slot')) {
          anchor = anchor.nextElementSibling;
        }
        if (host.previousElementSibling !== anchor) {
          anchor.after(host);
          setSlot(host);
        }
      }
    };
    const scheduleLocate = (delay = 48) => {
      clearTimeout(locateTimer);
      locateTimer = window.setTimeout(locate, delay);
    };
    scheduleLocate(180);
    const obs = new MutationObserver((records) => {
      if (
        !host.isConnected ||
        records.some((r) =>
          [...r.addedNodes].some(
            (n) =>
              n instanceof Element &&
              !n.closest(
                '[id$="-export"],.uac-sector,.uac-sector-under,aside,[data-testid="point-details-panel"],[data-slot="point-details-panel"],[data-sheet="true"],[data-chart-tooltip]',
              ) &&
              (n.matches(
                'figure,main,.uac-chart-hud,.uac-vista,.uac-dispatch-slot,svg[data-testid$="chart-svg"],[data-testid="overview-desktop-matrix"],[data-testid="overview-mobile-model"],[data-testid="tpc-skyline-table"],section[data-testid^="profile-"]',
              ) ||
                Boolean(
                  n.querySelector(
                    'figure,svg[data-testid$="chart-svg"],[data-testid="overview-desktop-matrix"],[data-testid="overview-mobile-model"]',
                  ),
                )),
          ),
        )
      )
        scheduleLocate(48);
    });
    obs.observe(document.body, { childList: true, subtree: true });
    return () => {
      clearTimeout(locateTimer);
      obs.disconnect();
      host.remove();
      setSlot(null);
    };
  }, [path, chart]);
  useEffect(() => {
    let clean: (() => void) | undefined,
      gone = false;
    const bootTimer = window.setTimeout(
      () => {
        void import('./plot-sector').then(({ mountSector }) => {
          if (!gone) clean = mountSector();
        });
      },
      chart ? 140 : 48,
    );
    return () => {
      gone = true;
      clearTimeout(bootTimer);
      clean?.();
    };
  }, [path, chart]);
  return chart ? (slot ? createPortal(children, slot) : null) : children;
}
