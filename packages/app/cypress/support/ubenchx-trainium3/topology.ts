import { rampColor } from '@/components/ubenchx/trainium3/topology/colors';
import { TOPOLOGY_EXTRAS, topologyLinks } from '@/components/ubenchx/trainium3/topology/measure';
import { LINK_CLASSES } from '@/components/ubenchx/trainium3/topology/structure';

import { chooseOption, dismissStarModal, trainium3Path } from './common';

const ID = 'trainium3-topology';
const PANEL = `[data-testid="${ID}-panel"]`;
const LEGEND = `[data-testid="${ID}-legend"]`;
const SCHEMATIC = `[data-testid="${ID}-schematic"]`;
const HEATMAP = `[data-testid="${ID}-heatmap"]`;
const MODEL = `[data-testid="${ID}-3d"]`;
const CANVAS = `[data-testid="${ID}-canvas"]`;

const field = (name: string) => `[data-testid="${ID}-panel-${name}"]`;
const API = '/api/v1/views/ubenchx?hardware=trainium3&test=topology';
const cycles = (value: number) => Math.round(value).toLocaleString('en-US');
/** Three significant figures, as the panel prints a rate. */
const gbps = (value: number) =>
  value >= 100 ? Math.round(value).toLocaleString('en-US') : value.toFixed(value >= 10 ? 1 : 2);

interface ApiChart {
  id: string;
  series: { key: string; rows: Record<string, number & string>[] }[];
}
const drawn = (name: string) => topologyLinks().filter((entry) => entry.class === name).length;

/** A wheel event as a script can send it. It cannot scroll the page, but it can be cancelled. */
const sendWheel = (target: Element, init: WheelEventInit) => {
  const view = target.ownerDocument.defaultView!;
  const event = new view.WheelEvent('wheel', { bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
};

/** A point of the page under test, in the coordinates of the browser window that holds it. */
const inBrowserWindow = (x: number, y: number) => {
  // Cypress shows the page in a frame of its own window, scaled down when it does not fit.
  const frame = window.top!.document.querySelector<HTMLIFrameElement>('iframe.aut-iframe')!;
  const box = frame.getBoundingClientRect();
  const scale = box.width / frame.offsetWidth;
  return { x: box.left + x * scale, y: box.top + y * scale };
};

/** The 3D model's own counters, written when its frame loop comes to rest. */
const modelAtRest = () =>
  cy
    .get(MODEL)
    .should('have.attr', 'data-loop', 'idle')
    .then(($model) => ({
      frames: Number($model.attr('data-frames')),
      distance: Number($model.attr('data-distance')),
    }));

/** The flat schematic stands in for the 3D model, so the tests can reach every mark in the DOM. */
const visitSchematic = (locale: 'en' | 'zh' = 'en') => {
  cy.visit(`${trainium3Path('topology', locale)}?view=2d`, dismissStarModal);
  cy.get(SCHEMATIC).should('be.visible');
};

export function topologyTests() {
  describe('Trainium3 UltraServer topology', () => {
    it('draws the whole UltraServer and reads a link and a pair of NeuronCores', () => {
      visitSchematic();
      cy.get('meta[name="robots"]').should('have.attr', 'content').and('contain', 'noindex');
      cy.get('link[rel="alternate"][hreflang="zh-CN"]')
        .invoke('attr', 'href')
        .should('include', '/zh/ubx/trainium3/topology');
      cy.get('[data-testid="ubenchx-test-select"]').should('contain', 'UltraServer Topology');
      cy.contains(
        'h2',
        'Trainium3 UltraServer topology: latency and bandwidth between any two NeuronCores',
      ).should('be.visible');
      cy.get(`[data-testid="${ID}-scene"]`).should('have.attr', 'data-view', '2d');
      cy.get(`[data-testid="${ID}-canvas"]`).should('not.exist');

      // Every node is a NeuronCore: 512 of them on 64 chips, joined by 1,088 drawn links.
      cy.get(`${SCHEMATIC} rect.trn3-core`).should('have.length', 512);
      cy.get(`${SCHEMATIC} rect.trn3-chip`).should('have.length', 64);
      cy.get(`${SCHEMATIC} path.trn3-link`).should('have.length', 1088);
      const counts = {
        seng: 256,
        r: 128,
        d2d: 128,
        tray: 64,
        'plane-node': 224,
        'plane-rack': 256,
        cable: 32,
      };
      for (const name of LINK_CLASSES) {
        expect(drawn(name)).to.equal(counts[name]);
        cy.get(`${SCHEMATIC} path.trn3-link[data-class="${name}"]`).should(
          'have.length',
          counts[name],
        );
      }
      cy.get(SCHEMATIC).should('contain', 'Rack 0').and('contain', 'Node 3');
      cy.get(SCHEMATIC).should('contain', 'switch trays (not drawn)');

      cy.get(PANEL)
        .should('have.attr', 'data-selection', 'none')
        .and('contain', 'Selection details')
        .and('contain', 'Select an element to see its details');

      // A tray link: the chip-to-chip clock and the per-chip bandwidth, as a class measurement.
      cy.get(`${SCHEMATIC} [data-link="tray:1-5"]`).click({ force: true });
      cy.get(PANEL).should('have.attr', 'data-selection', 'link:tray:1-5');
      cy.get(field('ends')).should('contain', 'Node 0, chip 0, SEngine {2,3}');
      cy.get(field('class')).should('have.attr', 'data-class', 'tray').and('contain', 'Tray link');
      cy.get(field('latency'))
        .should('contain', '5,167 cycles (4.31 µs)')
        .and('contain', 'nccom-test clock');
      cy.get(field('bandwidth'))
        .should('contain', '385 GB/s per chip, one direction')
        .and('contain', '64 MiB per NeuronCore');
      cy.get(field('budget')).should(
        'contain',
        '512 GB/s per chip; the measured rate is 75% of it',
      );
      cy.get(field('other-clock'))
        .should('contain', '6,943 cycles')
        .and('contain', 'Not comparable');
      cy.get(field('shared'))
        .should('contain', 'One measurement per offset (node XOR 0, chip XOR 1)')
        .and('contain', 'all 32 chip pairs');
      cy.get(`${SCHEMATIC} [data-raised="tray:1-5"]`).should('exist');

      // A link inside a chip is on the other clock, with the other bandwidth definition.
      cy.get(`${SCHEMATIC} [data-link="seng:0-1"]`).click({ force: true });
      cy.get(field('class')).should('contain', 'Same SEngine');
      cy.get(field('latency')).should('contain', '2,254 cycles').and('contain', 'Profiler clock');
      cy.get(field('gpsimd')).should('contain', '858 cycles');
      cy.get(field('bandwidth')).should('contain', '405 GB/s per NeuronCore pair, per direction');
      cy.get(field('budget')).should('not.exist');

      // Two NeuronCores without a direct link: the class by rule, drawn as a dashed chord.
      cy.get(field('clear')).click();
      cy.get(PANEL).should('have.attr', 'data-selection', 'none');
      cy.get(`${SCHEMATIC} [data-core="0"]`).click({ force: true });
      cy.get(PANEL)
        .should('have.attr', 'data-selection', 'core:0')
        .and('contain', 'Node 0, chip 0, NC0')
        .and('contain', 'Click a second NeuronCore to read the pair.');
      cy.get(`${SCHEMATIC} [data-core="139"]`).click({ force: true });
      cy.get(PANEL).should('have.attr', 'data-selection', 'pair:0-139');
      cy.get(field('ends')).should('contain', 'Node 1, chip 1, NC3');
      cy.get(field('class'))
        .should('have.attr', 'data-class', 'twohop-rack')
        .and('contain', 'Two hops, other node of the rack');
      cy.get(field('latency')).should('contain', '6,111 cycles');
      cy.get(field('bandwidth')).should('contain', '34.7 GB/s per chip');
      cy.get(field('efa')).should('contain', 'Yes');
      cy.get(field('other-index')).should('contain', 'not measured');
      cy.get(`[data-testid="${ID}-chord"]`).should('exist');

      // Keyboard: Esc clears, an arrow key moves a cursor whose tooltip follows it, Enter selects
      // that NeuronCore, and the tooltip leaves with the focus.
      cy.get(SCHEMATIC).focus();
      cy.get(SCHEMATIC).trigger('keydown', { key: 'Escape' });
      cy.get(PANEL).should('have.attr', 'data-selection', 'none');
      cy.get(SCHEMATIC).trigger('keydown', { key: 'ArrowRight' });
      cy.get(`[data-testid="${ID}-tooltip"]`).should('be.visible').and('contain', 'NC');
      cy.get(SCHEMATIC).trigger('keydown', { key: 'Enter' });
      cy.get(PANEL)
        .invoke('attr', 'data-selection')
        .should('match', /^core:\d+$/);
      cy.get(SCHEMATIC).blur();
      cy.get(`[data-testid="${ID}-tooltip"]`).should('not.exist');

      cy.get(`[data-testid="${ID}-sources"] a`)
        .should('have.length', 7)
        .first()
        .should('have.attr', 'href')
        .and(
          'match',
          /InferenceX\/blob\/[0-9a-f]{40}\/ubenchX\/trn3_core_membw\/results\/core-sendrecv-xseng\.json$/u,
        );
    });

    it('recolours links by value, filters classes, and selects pairs from the heatmaps', () => {
      visitSchematic();
      cy.get(LEGEND).should('have.attr', 'data-color-mode', 'class');
      cy.get(`${LEGEND} input[type="checkbox"]`).should('have.length', 7).and('be.checked');
      cy.get(`[data-testid="${ID}-legend-scales"]`).should('not.exist');

      // Latency: two one-hue scales, because the two clocks are different experiments.
      chooseOption(`${ID}-color`, 'Latency (512 B, cycles)');
      cy.get(LEGEND).should('have.attr', 'data-color-mode', 'latency');
      cy.get(`${LEGEND} [data-testid="${ID}-ramp-core_latency_cycles"]`)
        .should('contain', 'Inside a chip: cycles per 512 B exchange (profiler)')
        .and('contain', '2,000')
        .and('contain', '3,500');
      cy.get(`${LEGEND} [data-testid="${ID}-ramp-chip_latency_cycles"]`)
        .should('contain', 'Chip to chip: cycles per 512 B all_gather (nccom-test)')
        .and('contain', '7,000')
        .and('contain', 'lighter = fewer cycles');
      cy.get(LEGEND).should('contain', 'Two scales');
      const scales = TOPOLOGY_EXTRAS.heatmap_scales;
      cy.get(`${SCHEMATIC} path.trn3-links[data-class="tray"]`)
        .should('have.length', 1)
        .and(
          'have.attr',
          'stroke',
          rampColor('chip_latency_cycles', 5166.6, scales.chip_latency_cycles),
        );

      chooseOption(`${ID}-color`, 'Bandwidth (GB/s)');
      cy.get(`${LEGEND} [data-testid="${ID}-ramp-core_bandwidth_gbps"]`).should(
        'contain',
        'GB/s per NeuronCore pair, per direction, 2 MiB',
      );
      cy.get(`${LEGEND} [data-testid="${ID}-ramp-chip_bandwidth_gbps"]`)
        .should('contain', 'GB/s per chip, one direction, 64 MiB per NeuronCore')
        .and('contain', 'lighter = more GB/s');
      cy.get(`${LEGEND} [data-testid="${ID}-ramp-core_latency_cycles"]`).should('not.exist');
      cy.get(`${SCHEMATIC} path.trn3-links[data-class="tray"]`).should(
        'have.attr',
        'stroke',
        rampColor('chip_bandwidth_gbps', 385, scales.chip_bandwidth_gbps),
      );
      chooseOption(`${ID}-color`, 'Link class');
      cy.get(`[data-testid="${ID}-legend-scales"]`).should('not.exist');

      // Show: a preset, then one class from the legend.
      chooseOption(`${ID}-show`, 'Between chips only');
      cy.get(`${SCHEMATIC} path.trn3-link`).should('have.length', 64 + 224 + 256 + 32);
      cy.get(`[data-testid="${ID}-legend-seng"]`).should('not.be.checked');
      cy.get(`[data-testid="${ID}-legend-tray"]`).should('be.checked').uncheck({ force: true });
      cy.get(`${SCHEMATIC} path.trn3-link[data-class="tray"]`).should('have.length', 0);
      cy.get(`[data-testid="${ID}-show"]`).should('contain', 'Custom (legend)');
      cy.get(`[data-testid="${ID}-legend-reset"]`).click();
      cy.get(`${SCHEMATIC} path.trn3-link`).should('have.length', 1088);
      cy.get(`[data-testid="${ID}-show"]`).should('contain', 'All link classes');

      // The chip heatmap: 8 x 8 without its diagonal; a cell selects that pair of NeuronCores.
      cy.contains('h2', 'Core to core inside one chip (nisa.sendrecv)').should('be.visible');
      cy.get(HEATMAP).should('have.attr', 'data-kind', 'chip');
      cy.get(`${HEATMAP} rect.trn3-heat-cell`).should('have.length', 56);
      cy.get(`${HEATMAP} svg`)
        .should('contain', '858')
        .and('contain', 'GPSIMD')
        .and('contain', '405 GB/s');
      cy.get(`[data-testid="${ID}-heatmap-notes"]`).should(
        'contain',
        'differs from the article by up to 0.47%',
      );
      cy.get(`${HEATMAP} [data-cell="0-6"]`).click({ force: true });
      cy.get(PANEL).should('have.attr', 'data-selection', 'pair:0-6');
      cy.get(field('class'))
        .should('have.attr', 'data-class', 'diagonal')
        .and('contain', 'No direct link: 2 hops inside the chip');
      cy.get(field('latency')).should('contain', '3,142 cycles');
      cy.get(`[data-testid="${ID}-chord"]`).should('exist');

      chooseOption(`${ID}-matrix`, 'One node: 16 × 16 chips');
      cy.contains('h2', 'Chip to chip in one node (HBM all_gather)').should('be.visible');
      cy.get(`${HEATMAP} rect.trn3-heat-cell`).should('have.length', 240);
      cy.get(`[data-testid="${ID}-heatmap-notes"]`).should('contain', 'Its data is not public');
      cy.get(`[data-testid="${ID}-heatmap-scales"] [data-scale]`).should('have.length', 2);

      chooseOption(`${ID}-matrix`, 'UltraServer: 64 × 64 chips');
      cy.get(`${HEATMAP} rect.trn3-heat-cell`).should('have.length', 4032);
      cy.get(`[data-testid="${ID}-heatmap-scales"]`).should(
        'contain',
        'EFA pairs (35,990–38,321 cycles) are beyond this scale.',
      );
      // Chip 0 of node 0 with chip 0 of node 3: the rack-to-rack cable.
      cy.get(`${HEATMAP} [data-cell="0-48"]`).click({ force: true });
      cy.get(PANEL).should('have.attr', 'data-selection', 'chips:0-48');
      cy.get(field('class')).should('have.attr', 'data-class', 'cable');
      cy.get(field('latency')).should('contain', '5,497 cycles');
      cy.get(field('bandwidth')).should('contain', '100 GB/s per chip');
      cy.get(`${SCHEMATIC} [data-raised="cable:0-48"]`).should('exist');

      // Selecting a chip opens its own matrix.
      cy.get(`${SCHEMATIC} [data-chip="21"]`).click({ force: true });
      cy.get(PANEL)
        .should('have.attr', 'data-selection', 'chip:21')
        .and('contain', 'Node 1, chip 5');
      cy.get(field('both')).should('contain', '499 GB/s per chip, of a 1,024 GB/s budget');
      cy.get(HEATMAP)
        .should('have.attr', 'data-kind', 'chip')
        .and('have.attr', 'data-context', '21');
    });

    it('opens the 3D model without console errors, and falls back to the schematic', () => {
      cy.visit(trainium3Path('topology'), {
        onBeforeLoad(win) {
          dismissStarModal.onBeforeLoad(win);
          cy.stub(win.console, 'error').as('consoleError');
        },
      });
      cy.get(`[data-testid="${ID}-scene"]`).should('exist');
      cy.window().then((win) => {
        const webgl = win.document.createElement('canvas').getContext('webgl2') !== null;
        const reducedMotion = win.matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (!webgl) {
          // No WebGL 2 in this browser: the schematic stays, and the page says why.
          chooseOption(`${ID}-view`, '3D model');
          cy.get(SCHEMATIC).should('be.visible');
          cy.get(`[data-testid="${ID}-notice"]`).should('contain', 'WebGL is unavailable');
          cy.get(`[data-testid="${ID}-canvas"]`).should('not.exist');
          return;
        }
        if (reducedMotion) {
          // Reduced motion keeps the schematic until the reader asks for the model.
          cy.get(SCHEMATIC).should('be.visible');
          cy.get(`[data-testid="${ID}-notice"]`).should('contain', 'Reduced motion is requested');
          chooseOption(`${ID}-view`, '3D model');
        }
        cy.get(`[data-testid="${ID}-3d"]`, { timeout: 30000 }).should(
          'have.attr',
          'data-ready',
          'true',
        );
        cy.get(`[data-testid="${ID}-canvas"]`)
          .should('be.visible')
          .and('have.attr', 'role', 'img')
          .and(($canvas) => {
            const canvas = $canvas[0] as HTMLCanvasElement;
            expect(canvas.width).to.be.greaterThan(300);
            expect(canvas.height).to.be.greaterThan(300);
          });
        cy.get(`[data-testid="${ID}-scene"]`).should('have.attr', 'data-view', '3d');
        // Once the model is on screen the schematic is gone, and the panel is the same one.
        cy.get(SCHEMATIC).should('not.exist');
        cy.get(`[data-testid="${ID}-view"]`).should('contain', '3D model');
        // Auto-rotation never runs under reduced motion.
        cy.get(`[data-testid="${ID}-auto-rotate"]`).should(
          'have.attr',
          'aria-checked',
          String(!reducedMotion),
        );
        cy.get(`[data-testid="${ID}-instructions"]`).should('contain', 'Drag to rotate');
        cy.get(PANEL).should('contain', 'Select an element to see its details');

        // A heatmap cell selects a pair while the model is shown.
        cy.get(`${HEATMAP} [data-cell="0-1"]`).click({ force: true });
        cy.get(PANEL).should('have.attr', 'data-selection', 'pair:0-1');
        cy.get(field('class')).should('have.attr', 'data-class', 'seng');

        // The View control swaps the model for the schematic and back.
        chooseOption(`${ID}-view`, '2D schematic');
        cy.get(SCHEMATIC).should('be.visible');
        cy.get(`[data-testid="${ID}-canvas"]`).should('not.exist');
        cy.get(`[data-testid="${ID}-reset-view"]`).should('be.disabled');
        cy.get(`${SCHEMATIC} [data-raised="seng:0-1"]`).should('exist');
        chooseOption(`${ID}-view`, '3D model');
        cy.get(`[data-testid="${ID}-3d"]`, { timeout: 30000 }).should(
          'have.attr',
          'data-ready',
          'true',
        );
        cy.get(`[data-testid="${ID}-reset-view"]`).should('not.be.disabled').click();
        cy.get('@consoleError').should('not.have.been.called');
      });
    });

    it('leaves the plain wheel to the page, and draws the 3D model only when it changes', () => {
      cy.viewport(1280, 633);
      // The schematic has no wheel gesture at all: the page scrolls over it.
      visitSchematic();
      cy.get(SCHEMATIC).then(($schematic) => {
        expect(sendWheel($schematic[0], { deltaY: 120 }).defaultPrevented).to.equal(false);
        expect(sendWheel($schematic[0], { deltaY: 120, ctrlKey: true }).defaultPrevented).to.equal(
          false,
        );
      });

      cy.window().then((win) => {
        // Without WebGL 2 there is no model to test.
        if (win.document.createElement('canvas').getContext('webgl2') === null) return;
        chooseOption(`${ID}-view`, '3D model');
        cy.get(MODEL, { timeout: 30000 }).should('have.attr', 'data-ready', 'true');
        // Auto-rotate draws on purpose; everything below is about a model at rest.
        cy.get(`[data-testid="${ID}-auto-rotate"]`).then(($toggle) => {
          if ($toggle.attr('aria-checked') === 'true') cy.wrap($toggle).click();
        });
        cy.get(CANVAS).scrollIntoView({ offset: { top: -70, left: 0 } });

        // At rest the loop stops: no frame is drawn until something changes.
        modelAtRest().then((rest) => {
          // eslint-disable-next-line cypress/no-unnecessary-waiting -- the absence of frames takes time to show
          cy.wait(700);
          modelAtRest().its('frames').should('eq', rest.frames);

          // The plain wheel is not cancelled, so the page scrolls, and the camera stays put.
          cy.get(CANVAS).then(($canvas) => {
            expect(sendWheel($canvas[0], { deltaY: 300 }).defaultPrevented).to.equal(false);
          });
          cy.get(`[data-testid="${ID}-wheel-hint"]`)
            .should('be.visible')
            .and('contain', 'Hold Ctrl (⌘ on a Mac) and scroll to zoom the model');
          modelAtRest().should('deep.equal', rest);

          // Cmd + wheel is cancelled and moves the camera: up is closer, by 0.95 ** 0.9 a notch.
          cy.get(CANVAS).then(($canvas) => {
            expect(
              sendWheel($canvas[0], { deltaY: -300, metaKey: true }).defaultPrevented,
            ).to.equal(true);
          });
          cy.get(MODEL).should(($model) => {
            expect($model.attr('data-loop')).to.equal('idle');
            expect(Number($model.attr('data-distance'))).to.be.closeTo(
              rest.distance * 0.95 ** 2.7,
              0.02,
            );
            expect(Number($model.attr('data-frames'))).to.be.greaterThan(rest.frames);
          });
          // Ctrl + wheel without the key held is a trackpad pinch: its small steps count tenfold.
          cy.get(CANVAS).then(($canvas) => {
            expect(sendWheel($canvas[0], { deltaY: 30, ctrlKey: true }).defaultPrevented).to.equal(
              true,
            );
          });
          cy.get(MODEL).should(($model) => {
            expect($model.attr('data-loop')).to.equal('idle');
            expect(Number($model.attr('data-distance'))).to.be.closeTo(rest.distance, 0.02);
          });

          // The zoom buttons and the keyboard do what the wheel used to do.
          cy.get(`[data-testid="${ID}-zoom-in"]`).should('have.attr', 'aria-label', 'Zoom in');
          cy.get(`[data-testid="${ID}-zoom-in"]`).click();
          cy.get(MODEL).should(($model) => {
            expect($model.attr('data-loop')).to.equal('idle');
            expect(Number($model.attr('data-distance'))).to.be.closeTo(rest.distance * 0.85, 0.02);
          });
          cy.get(`[data-testid="${ID}-zoom-out"]`).click();
          cy.get(CANVAS).focus();
          cy.get(CANVAS).trigger('keydown', { key: '-' });
          cy.get(MODEL).should(($model) => {
            expect($model.attr('data-loop')).to.equal('idle');
            expect(Number($model.attr('data-distance'))).to.be.closeTo(
              rest.distance * 0.85 * 1.18 * 1.18,
              0.05,
            );
          });
        });

        // Off screen the model draws nothing, even when its selection changes; the change is
        // drawn when it comes back.
        cy.get(`[data-testid="${ID}-figure"]`).scrollIntoView();
        modelAtRest().then((rest) => {
          cy.scrollTo('bottom');
          cy.get(CANVAS).should(($canvas) => {
            expect($canvas[0].getBoundingClientRect().bottom).to.be.lessThan(0);
          });
          // The browser reports that the scene left the viewport a frame after the scroll.
          // eslint-disable-next-line cypress/no-unnecessary-waiting -- no element shows that report
          cy.wait(250);
          cy.get(`${HEATMAP} [data-cell="0-1"]`).click({ force: true });
          cy.get(PANEL).should('have.attr', 'data-selection', 'pair:0-1');
          // eslint-disable-next-line cypress/no-unnecessary-waiting -- the absence of frames takes time to show
          cy.wait(700);
          cy.get(MODEL)
            .should('have.attr', 'data-loop', 'idle')
            .and('have.attr', 'data-frames', String(rest.frames));
          cy.get(CANVAS).scrollIntoView({ offset: { top: -70, left: 0 } });
          cy.get(MODEL).should(($model) => {
            expect($model.attr('data-loop')).to.equal('idle');
            expect(Number($model.attr('data-frames'))).to.be.greaterThan(rest.frames);
          });
        });

        // A real wheel turn with the pointer on the model scrolls the page (Chromium only: the
        // DevTools protocol sends it through the browser's own input path).
        if (Cypress.browser.family === 'chromium') {
          cy.get(CANVAS).scrollIntoView({ offset: { top: -70, left: 0 } });
          cy.get(CANVAS).then(($canvas) => {
            const box = $canvas[0].getBoundingClientRect();
            const point = inBrowserWindow(box.left + box.width / 2, box.top + box.height / 2);
            const before = win.scrollY;
            cy.wrap(null).then(() =>
              Cypress.automation('remote:debugger:protocol', {
                command: 'Input.dispatchMouseEvent',
                params: { type: 'mouseWheel', ...point, deltaX: 0, deltaY: 240 },
              }),
            );
            cy.window()
              .its('scrollY')
              .should('be.greaterThan', before + 100);
            // Park the real pointer outside the page, so it hovers nothing in the cases that follow.
            cy.wrap(null).then(() =>
              Cypress.automation('remote:debugger:protocol', {
                command: 'Input.dispatchMouseEvent',
                params: { type: 'mouseMoved', x: 1, y: 1 },
              }),
            );
          });
        }
      });
    });

    it('shows the values of the read-only API, class by class', () => {
      visitSchematic();
      cy.request(API).then(({ body }) => {
        expect(body.params).to.deep.eq({ hardware: 'trainium3', test: 'topology' });
        const charts = body.charts as ApiChart[];
        expect(charts.map((chart) => chart.id)).to.deep.eq(['core-pairs', 'chip-pairs']);
        expect((body.tables as { id: string }[]).map((table) => table.id)).to.deep.eq([
          'classes',
          'cross-chip-core-pairs',
        ]);
        const rowsOf = (chart: string, series: string) =>
          charts.find((entry) => entry.id === chart)!.series.find((entry) => entry.key === series)!
            .rows;

        // Inside a chip: NC0 with NCb is core mask b. The panel shows that row's two values.
        const corePairs = rowsOf('core-pairs', 'dma');
        expect(corePairs).to.have.length(7);
        for (const row of corePairs) {
          cy.get(`${HEATMAP} [data-cell="0-${row.core_mask}"]`).click({ force: true });
          cy.get(PANEL).should('have.attr', 'data-selection', `pair:0-${row.core_mask}`);
          cy.get(field('class')).should('have.attr', 'data-class', row.class);
          cy.get(field('latency')).should('contain', `${cycles(row.latency_cycles)} cycles`);
          cy.get(field('bandwidth')).should(
            'contain',
            `${gbps(row.bandwidth_gbps)} GB/s per NeuronCore pair`,
          );
        }

        // Between the chips of one node: chip 0 with chip c of node 0 is chip mask c, node mask 0.
        chooseOption(`${ID}-matrix`, 'One node: 16 × 16 chips');
        const chipPairs = rowsOf('chip-pairs', 'node-mask-0');
        expect(chipPairs).to.have.length(15);
        for (const row of chipPairs) {
          cy.get(`${HEATMAP} [data-cell="0-${row.chip_mask}"]`).click({ force: true });
          cy.get(PANEL).should('have.attr', 'data-selection', `chips:0-${row.chip_mask}`);
          cy.get(field('class')).should('have.attr', 'data-class', row.class);
          cy.get(field('latency')).should('contain', `${cycles(row.latency_cycles)} cycles`);
          cy.get(field('bandwidth')).should('contain', `${gbps(row.bandwidth_gbps)} GB/s per chip`);
        }
      });
    });

    it('draws the scene on /zh', () => {
      // Chinese copy is pending the translation pass: check only that the page draws.
      visitSchematic('zh');
      cy.get(`${SCHEMATIC} rect.trn3-core`).should('have.length', 512);
      cy.get(`${SCHEMATIC} path.trn3-link`).should('have.length', 1088);
      cy.get(PANEL).should('be.visible');
      cy.get(`${HEATMAP} rect.trn3-heat-cell`).should('have.length', 56);
    });
  });
}
