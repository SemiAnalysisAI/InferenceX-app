import type { AvailabilityRow } from '@/lib/api/api';
import { compactAvailability } from '@/lib/benchmarks/compact-availability';

import { registerScatterPointsQuery } from './scatter-points';

registerScatterPointsQuery();

// Chromium reports "ResizeObserver loop completed with undelivered notifications" when a
// ResizeObserver callback (Floating UI's autoUpdate, under every Radix popover) changes layout
// that is observed in the same frame. It is a benign notice, not a page error, and it fires
// nondeterministically when a select opens inside another popover. Ignore only that message.
Cypress.on('uncaught:exception', (error) => {
  if (/ResizeObserver loop/.test(error.message)) return false;
  return undefined;
});

let suppressLaunchModal = true;
let suppressTelemetryTutorial = true;

export function keepLaunchModal(): void {
  suppressLaunchModal = false;
}

export function keepTelemetryTutorial(): void {
  suppressTelemetryTutorial = false;
}

function skipCrossDocumentTransition(event: Event) {
  const viewTransition = (
    event as Event & {
      viewTransition?: {
        skipTransition: () => void;
        ready?: Promise<void>;
        finished?: Promise<void>;
        updateCallbackDone?: Promise<void>;
      };
    }
  ).viewTransition;
  if (!viewTransition) return;
  viewTransition.ready?.catch(() => {});
  viewTransition.finished?.catch(() => {});
  viewTransition.updateCallbackDone?.catch(() => {});
  viewTransition.skipTransition();
}

Cypress.on('window:before:load', (win) => {
  win.addEventListener('pageswap', skipCrossDocumentTransition);
  win.addEventListener('pagereveal', skipCrossDocumentTransition);
  try {
    win.localStorage.setItem('inferencex-powerx-guide-visits', '1');
    if (suppressLaunchModal) {
      win.localStorage.setItem('inferencex-m4-preview-dismissed', String(win.Date.now()));
      win.localStorage.setItem('inferencex-landing-news-modal-dismissed', String(win.Date.now()));
    }
    if (suppressTelemetryTutorial) {
      win.localStorage.setItem('inferencex-agentx-telemetry-tutorial-dismissed', '1');
    }
  } catch {}
});

/**
 * The app's queries retry a failure once, after a 1s `setTimeout`, before rendering their error.
 * Fakes the page's timeouts while `trigger` runs and advances them until `errorSelector` shows,
 * then fires the timeouts due within another second and returns the page to real timers.
 */
export function fastForwardQueryRetry(errorSelector: string, trigger: () => void): void {
  cy.clock(Date.now(), ['setTimeout', 'clearTimeout']).then((clock) => {
    trigger();
    cy.get('body').should(($body) => {
      clock.tick(200);
      expect($body.find(errorSelector).filter(':visible'), errorSelector).to.have.length.at.least(
        1,
      );
    });
    cy.then(() => {
      clock.tick(1000);
      clock.restore();
    });
  });
}

export function unlockAgenticGate(win: Window): void {
  try {
    win.localStorage.setItem('inferencex-feature-gate-konami-v1', '1');
  } catch {}
}

export function interceptDerivedAgenticMetrics(): void {
  cy.intercept('GET', '/api/v1/derived-agentic-metrics*', (request) => {
    const ids = new URL(request.url).searchParams.get('ids')?.split(',').filter(Boolean) ?? [];
    request.reply({
      body: Object.fromEntries(
        ids.map((id, index) => [
          id,
          {
            id: Number(id),
            p75_e2e_norm_intvty: 40 + index,
            p90_e2e_norm_intvty: 25 + index,
          },
        ]),
      ),
    });
  }).as('derivedAgenticMetrics');
}

function presenceRuns(ids: Iterable<number>): number[] {
  const runs: number[] = [];
  let end = 0;
  for (const id of [...new Set(ids)].toSorted((a, b) => a - b)) {
    if (id === end && runs.length > 0) runs.push(runs.pop()! + 1);
    else runs.push(id - end, 1);
    end = id + 1;
  }
  return runs;
}

export function interceptBenchmarkPresence({
  trace = [],
  log = [],
}: { trace?: Iterable<number>; log?: Iterable<number> } = {}) {
  return cy.intercept('GET', '/api/v1/benchmark-presence', {
    body: { trace: presenceRuns(trace), log: presenceRuns(log) },
  });
}

export function availabilityBody(rows: readonly AvailabilityRow[]) {
  return compactAvailability([...rows]);
}

export function expectNoPageOverflow(): void {
  cy.window().should((win) => {
    expect(win.document.body.scrollWidth, 'body scroll width').to.be.at.most(win.innerWidth);
    expect(win.document.documentElement.scrollWidth, 'document scroll width').to.be.at.most(
      win.innerWidth,
    );
  });
}

export function openXAxisMenu(): void {
  cy.get(
    '[data-testid="inference-secondary-controls"] > button, [data-testid="powerx-advanced-toggle"]',
  ).then(($toggle) => {
    if ($toggle.is(':visible') && $toggle.attr('aria-expanded') !== 'true') {
      cy.wrap($toggle).click();
    }
  });
  cy.get('[data-testid="x-axis-mode-selector"]').should('have.attr', 'data-value');
  // Centered so the sticky header cannot cover it, and on the chevron so the selected option's
  // help icon does not take the click.
  cy.get('[data-testid="x-axis-mode-selector"]').click('right', { scrollBehavior: 'center' });
}

export function selectXAxisMode(
  mode: 'interactivity' | 'e2e' | 'ttft' | 'e2e-normalized-interactivity',
  label?: string,
): void {
  openXAxisMenu();
  cy.get(`[data-testid="x-axis-mode-${mode}"]`).click();
  cy.get('[data-testid="x-axis-mode-selector"]')
    .should('have.attr', 'data-value', mode)
    .and('have.attr', 'aria-expanded', 'false');
  if (label) cy.get('[data-testid="x-axis-mode-selector"]').should('contain.text', label);
}
