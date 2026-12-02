'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Radio, Play } from 'lucide-react';
import { ART, type Copy } from './strings';
import { chartForTicket, ticketForChart } from './chart-tickets';
import { watchChartInputs } from './chart-inputs';
import { watchGuestControls } from './guest-stars';
import { mountDispatch } from './chart-dispatch';
const selectorForReplay = 'svg[data-testid="d3-chart-svg"]';
const ticketSurface = `${selectorForReplay},[data-testid="scatter-empty-state"],[data-testid="chart-empty-state"]`;
const familySurface = `${ticketSurface},svg[data-testid="waterfall-chart-svg"],[data-testid="overview-page"]`;

/** A separate sibling, never a child of D3's SVG or canvas/export surface. */
export function ChartStrips({
  copy,
  markers,
  toggle,
  cue,
  onSlot,
}: {
  copy: Copy;
  markers: boolean;
  toggle: () => void;
  cue: (chart?: SVGSVGElement) => void;
  onSlot: (node: HTMLDivElement | null) => void;
}) {
  const [mounts, setMounts] = useState<HTMLDivElement[]>([]);
  useEffect(() => {
    const stopInputs = watchChartInputs();
    let stopPickers: (() => void) | undefined;
    const hosts = new Map<Element, HTMLDivElement>();
    const selector = ticketSurface;
    let mounted = true,
      loading = false,
      removeFamily: (() => void) | undefined;
    let frame = 0;
    let idle = 0;
    const observed = new WeakSet<Element>();
    const loadFamily = () => {
      if (loading || !mounted) return;
      loading = true;
      arrival.disconnect();
      void import('./chart-family').then(({ mountFamily }) => {
        if (mounted) removeFamily = mountFamily();
      });
    };
    const arrival = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) loadFamily();
      },
      { rootMargin: '200px' },
    );
    const sync = () => {
      frame = 0;
      if (
        !stopPickers &&
        document.querySelector(`${familySurface},[data-testid="model-selector"]`)
      ) {
        const stopGuests = watchGuestControls(),
          stopDispatch = mountDispatch();
        stopPickers = () => {
          stopGuests();
          stopDispatch();
        };
      }
      if (!loading) {
        for (const el of document.querySelectorAll(familySurface)) {
          if (!observed.has(el)) {
            observed.add(el);
            arrival.observe(el);
          }
        }
        // The ticket owns stable geometry immediately. Let offscreen rails,
        // guest control observers and cutouts yield to the stock chart's
        // first layout, but bring them up promptly on an actual scroll.
        if (!idle && document.querySelector(familySurface))
          idle = window.setTimeout(loadFamily, 650);
      }
      let changed = false;
      for (const [surface, host] of hosts)
        if (!surface.isConnected || !host.isConnected || !surface.querySelector(selector)) {
          host.remove();
          hosts.delete(surface);
          ticketForChart.delete(surface);
          chartForTicket.delete(host);
          changed = true;
        }
      for (const svg of document.querySelectorAll(selector)) {
        if (svg.closest('[id$="-export"],[data-export-clone]')) continue;
        const surface = svg.closest('figure') ?? svg.closest('[data-slot="card"]');
        if (!surface?.parentElement || hosts.has(surface)) continue;
        const host = document.createElement('div');
        host.className = 'simpsons-chart-mount no-export';
        const display = surface.closest('[data-testid="inference-chart-display"]');
        // Release the painted receiver when stock data is present, not when
        // the optional, offscreen cast bundle happens to finish loading.
        if (display instanceof HTMLElement && svg instanceof SVGSVGElement)
          display.dataset.spReceived = 'yes';
        const controls =
          surface ===
          display?.querySelector(
            ':scope > .motion-stale > section:first-child > figure[data-testid="chart-figure"]',
          )
            ? display?.querySelector(':scope > section:first-child > [data-slot="card"]')
                ?.parentElement
            : null;
        if (controls) controls.prepend(host);
        else surface.before(host);
        ticketForChart.set(surface, host);
        chartForTicket.set(host, surface);
        hosts.set(surface, host);
        changed = true;
      }
      if (changed) setMounts([...hosts.values()]);
    };
    const obs = new MutationObserver((records) => {
      if (
        !frame &&
        records.some((r) =>
          [...r.addedNodes, ...r.removedNodes].some(
            (n) =>
              n instanceof Element &&
              (n.matches(`${familySurface},.simpsons-chart-mount`) ||
                n.querySelector(`${familySurface},.simpsons-chart-mount`)),
          ),
        )
      )
        frame = requestAnimationFrame(sync);
    });
    obs.observe(document.body, { subtree: true, childList: true });
    sync();
    return () => {
      mounted = false;
      stopInputs();
      stopPickers?.();
      clearTimeout(idle);
      arrival.disconnect();
      removeFamily?.();
      obs.disconnect();
      cancelAnimationFrame(frame);
      for (const host of hosts.values()) host.remove();
    };
  }, []);
  return (
    <>
      {mounts.map((host, i) =>
        createPortal(
          <>
            <div className="simpsons-chart-strip">
              {i === 0 && <div className="sp-chart-ticket-slot" ref={onSlot} />}
              <span className="simpsons-transmit">
                <Radio size={15} aria-hidden="true" />
                {copy.live}
              </span>
              <span className="simpsons-channel">{copy.chartShow}</span>
              <div className="simpsons-chart-actions">
                <button
                  type="button"
                  data-simpsons-control=""
                  className="simpsons-marker-toggle"
                  aria-pressed={markers}
                  title={copy.markers}
                  aria-label={copy.markers}
                  onClick={toggle}
                >
                  <img src={`${ART}donut.webp`} alt="" />
                </button>
                <button
                  type="button"
                  data-simpsons-control=""
                  className="simpsons-chart-cue"
                  onClick={() =>
                    cue(
                      chartForTicket.get(host)?.querySelector<SVGSVGElement>(selectorForReplay) ??
                        undefined,
                    )
                  }
                >
                  <Play size={10} fill="currentColor" aria-hidden="true" />
                  {copy.cue}
                </button>
              </div>
            </div>
          </>,
          host,
          `station-${i}`,
        ),
      )}
    </>
  );
}
