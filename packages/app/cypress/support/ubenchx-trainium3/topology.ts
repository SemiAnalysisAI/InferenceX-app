import {
  boundingSphere,
  HOME_DIRECTION,
  selectionPoints3D,
} from '@/components/ubenchx/trainium3/topology/camera';
import { rampColor } from '@/components/ubenchx/trainium3/topology/colors';
import { buildLayout3D } from '@/components/ubenchx/trainium3/topology/layout';
import {
  TOPOLOGY_EXTRAS,
  TOPOLOGY_STRUCTURE,
  topologyLinks,
} from '@/components/ubenchx/trainium3/topology/measure';
import { LINK_CLASSES } from '@/components/ubenchx/trainium3/topology/structure';
import type { Selection } from '@/components/ubenchx/trainium3/topology/view-model';

import { capturePngDownloads, downloadPng, inExport, type PngExport } from '../png-download';
import { chooseOption, dismissStarModal, emulateReducedMotion, trainium3Path } from './common';

const ID = 'trainium3-topology';
const PANEL = `[data-testid="${ID}-panel"]`;
const LEGEND = `[data-testid="${ID}-legend"]`;
const SCHEMATIC = `[data-testid="${ID}-schematic"]`;
const MODEL = `[data-testid="${ID}-3d"]`;
const CANVAS = `[data-testid="${ID}-canvas"]`;
const MENU = `[data-testid="${ID}-menu"]`;
const MENU_TOGGLE = `[data-testid="${ID}-menu-toggle"]`;
const SETTINGS_TOGGLE = `[data-testid="${ID}-menu-settings-toggle"]`;
const RETURN_VIEW = `[data-testid="${ID}-return-view"]`;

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

/**
 * Moves the real pointer of the test browser out of the page. Left over the page, it sends a move
 * of its own whenever the page scrolls under it, and that move ends a hover the test began.
 * Chromium only.
 */
const parkPointer = () =>
  cy.wrap(null).then(() =>
    Cypress.browser.family === 'chromium'
      ? Cypress.automation('remote:debugger:protocol', {
          command: 'Input.dispatchMouseEvent',
          params: { type: 'mouseMoved', x: 1, y: 1 },
        })
      : null,
  );

/** The 3D model's own counters, written when its frame loop comes to rest. */
const modelAtRest = () =>
  cy
    .get(MODEL)
    .should('have.attr', 'data-loop', 'idle')
    .then(($model) => ({
      frames: Number($model.attr('data-frames')),
      distance: Number($model.attr('data-distance')),
    }));

/** Opens the menu of the scene, with its view settings unfolded. */
const openSettings = () => {
  cy.get(MENU_TOGGLE).then(($toggle) => {
    if ($toggle.attr('aria-expanded') !== 'true') cy.wrap($toggle).click();
  });
  cy.get(SETTINGS_TOGGLE).then(($settings) => {
    if ($settings.attr('aria-expanded') !== 'true') cy.wrap($settings).click();
  });
  cy.get(`[data-testid="${ID}-color"]`).should('be.visible');
};

const LAYOUT_3D = buildLayout3D(TOPOLOGY_STRUCTURE);
/** Where the camera looks after it went to a selection: the middle of what the selection covers. */
const focusOf = (selection: Selection) =>
  boundingSphere(selectionPoints3D(LAYOUT_3D, selection)).center;
/** Whether the model at rest looks at a point, to the two decimals its element reports. */
const looksAt = ($model: JQuery, point: readonly number[]) => {
  expect($model.attr('data-loop')).to.equal('idle');
  const target = $model.attr('data-target')!.split(',').map(Number);
  for (const axis of [0, 1, 2]) expect(target[axis]).to.be.closeTo(point[axis], 0.02);
};

/**
 * Selects through the page's address, as a link to a selection or the Back button does. The model
 * is a canvas, so a test cannot click a mark in it; the address reaches it all the same.
 */
const selectByAddress = (key: string) =>
  cy.window().then((win) => {
    const search = new URLSearchParams(win.location.search);
    search.set('select', key);
    // The History prototype's own method: the router's wrapper would start a navigation.
    win.History.prototype.pushState.call(
      win.history,
      win.history.state,
      '',
      `${win.location.pathname}?${search}`,
    );
    win.dispatchEvent(new win.PopStateEvent('popstate'));
  });

/** The flat schematic stands in for the 3D model, so the tests can reach every mark in the DOM. */
const visitSchematic = (locale: 'en' | 'zh' = 'en') => {
  cy.visit(`${trainium3Path('topology', locale)}?view=2d`, dismissStarModal);
  cy.get(SCHEMATIC).should('be.visible');
};

const TITLE = 'Trainium3 UltraServer topology: latency and bandwidth between any two NeuronCores';
const LEGEND_LINES = [
  'Same SEngine',
  'R link',
  'D2D link',
  'Tray link',
  'Switch plane, same node',
  'Switch plane, other node',
  'Rack-to-rack cable',
];

/** Visit options that dismiss the star modal and keep a PNG export in the page for reading. */
const capturingPng = {
  onBeforeLoad(win: Cypress.AUTWindow) {
    dismissStarModal.onBeforeLoad(win);
    capturePngDownloads(win);
  },
};

/**
 * What the copy of the topology figure holds in either view. It has the title, the legend with
 * every class and the source lines, and leaves out the Menu button and the instruction line.
 */
function expectSceneExport({ root, clone, fileName }: PngExport) {
  expect(fileName).to.match(new RegExp(`^InferenceX_${ID}-\\d{13}\\.png$`, 'u'));
  expect(clone.querySelector('figcaption h2')?.textContent).to.contain(TITLE);
  const legend = clone.querySelector(LEGEND)!;
  expect(inExport(legend, root), 'legend').to.eq(true);
  for (const line of LEGEND_LINES) expect(legend.textContent).to.contain(line);
  expect(inExport(clone.querySelector(MENU_TOGGLE), root), 'Menu button').to.eq(false);
  expect(
    inExport(clone.querySelector(`[data-testid="${ID}-instructions"]`), root),
    'instructions',
  ).to.eq(false);
  expect(clone.textContent).to.contain('SemiAnalysis InferenceX™');
  expect(clone.querySelector(`[data-testid="${ID}-sources"]`)?.textContent).to.contain(
    'core-sendrecv-xseng.json',
  );
  expect(clone.querySelector('[data-testid="export-button"]')).to.eq(null);
}

/** The labels over the 3D model, each with its text and where its inline style places it. */
const labelsOf = (model: Element) =>
  [...model.querySelectorAll<HTMLElement>('[aria-hidden="true"] > span')].map((label) => [
    label.textContent,
    label.style.display,
    label.style.transform,
  ]);

/** Decodes a PNG data URL into its size and the number of distinct colours in a grid of samples. */
const readPng = (src: string) =>
  new Cypress.Promise<{ width: number; height: number; colours: number }>((resolve, reject) => {
    const image = new Image();
    image.addEventListener('error', () => reject(new Error('The frame image does not decode')));
    image.addEventListener('load', () => {
      const canvas = document.createElement('canvas');
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const context = canvas.getContext('2d')!;
      context.drawImage(image, 0, 0);
      const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
      const colours = new Set<number>();
      const step = Math.max(1, Math.floor(data.length / 4 / 20_000));
      for (let pixel = 0; pixel < data.length / 4; pixel += step) {
        const at = pixel * 4;
        colours.add((data[at] << 16) | (data[at + 1] << 8) | data[at + 2]);
      }
      resolve({ width: canvas.width, height: canvas.height, colours: colours.size });
    });
    image.src = src;
  });

export function topologySelectionTests() {
  describe('Trainium3 UltraServer topology', () => {
    // One case lifts the browser's reduced-motion setting; no later case may inherit that.
    afterEach(() => {
      if (Cypress.browser.family === 'chromium') emulateReducedMotion('');
    });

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

      // The controls of the view are in the scene's menu, not in the hub's chart config.
      cy.contains('legend', 'Chart config').should('not.exist');
      cy.get(MENU).should('not.exist');
      cy.get(MENU_TOGGLE).should('have.attr', 'aria-expanded', 'false').and('contain', 'Menu');
      openSettings();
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

    it('recolours links by value and filters classes', () => {
      visitSchematic();
      openSettings();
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

      // The heatmaps are a view of their own: this page is the scene alone.
      cy.get(`[data-testid="${ID}-heatmap-figure"]`).should('not.exist');
      cy.get('rect.trn3-heat-cell').should('not.exist');
    });

    it('opens on the selection its address names, and keeps the address in step', () => {
      // A link to a pair of NeuronCores: the view opens with the pair selected and its details.
      cy.visit(`${trainium3Path('topology')}?view=2d&select=pair:0-6`, dismissStarModal);
      cy.get(SCHEMATIC).should('be.visible');
      cy.get(PANEL).should('have.attr', 'data-selection', 'pair:0-6').and('be.visible');
      cy.get(field('class'))
        .should('have.attr', 'data-class', 'diagonal')
        .and('contain', 'No direct link: 2 hops inside the chip');
      cy.get(field('latency')).should('contain', '3,142 cycles');
      cy.get(`[data-testid="${ID}-chord"]`).should('exist');

      // A selection made in the scene is written to the address, beside what was there.
      cy.get(`${SCHEMATIC} [data-chip="21"]`).click({ force: true });
      cy.get(PANEL)
        .should('have.attr', 'data-selection', 'chip:21')
        .and('contain', 'Node 1, chip 5');
      cy.get(field('both')).should('contain', '499 GB/s per chip, of a 1,024 GB/s budget');
      cy.location('search').should((search) => {
        const params = new URLSearchParams(search);
        expect(params.get('select')).to.equal('chip:21');
        expect(params.get('view')).to.equal('2d');
      });
      // Clearing the selection takes it out of the address, and closes the menu it opened.
      cy.get(field('clear')).click();
      cy.get(MENU).should('not.exist');
      cy.location('search').should('equal', '?view=2d');

      // Back and Forward move between selections: chip 0 of node 0 with chip 0 of node 3 is the
      // rack-to-rack cable.
      selectByAddress('chips:0-48');
      cy.get(PANEL).should('have.attr', 'data-selection', 'chips:0-48');
      cy.get(field('class')).should('have.attr', 'data-class', 'cable');
      cy.get(field('latency')).should('contain', '5,497 cycles');
      cy.get(field('bandwidth')).should('contain', '100 GB/s per chip');
      cy.get(`${SCHEMATIC} [data-raised="cable:0-48"]`).should('exist');

      // What is not a selection of this UltraServer selects nothing: the details close.
      for (const key of ['core:512', 'pair:3-3', 'chips:0-64', 'link:nothing', 'everything']) {
        selectByAddress('core:0');
        cy.get(PANEL).should('have.attr', 'data-selection', 'core:0');
        selectByAddress(key);
        cy.get(MENU).should('not.exist');
      }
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
        openSettings();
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
        // Auto-rotation is off until the reader asks for it, and unavailable under reduced motion.
        cy.get(`[data-testid="${ID}-auto-rotate"]`)
          .should('have.attr', 'aria-checked', 'false')
          .and(reducedMotion ? 'be.disabled' : 'not.be.disabled');
        cy.get(`[data-testid="${ID}-instructions"]`).should('contain', 'Drag to rotate');
        cy.get(PANEL).should('contain', 'Select an element to see its details');

        // A selection named by the address reaches the model.
        selectByAddress('pair:0-1');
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
      // Both drawings of the schematic have a compositor layer of their own, so a repaint of the
      // page does not draw the links again. A mark under the pointer changes the second drawing
      // only: the first, with all 1,088 links, stays as it is.
      cy.get(`${SCHEMATIC} > svg`)
        .should('have.length', 2)
        .each(($svg) => {
          expect($svg).to.have.css('will-change', 'transform');
        });
      parkPointer();
      cy.get(`[data-testid="${ID}-schematic-drawing"]`).then(($drawing) => {
        const changes: MutationRecord[] = [];
        const observer = new MutationObserver((records) => changes.push(...records));
        observer.observe($drawing[0], { subtree: true, childList: true, attributes: true });
        const link = $drawing.find('path.trn3-link')[0];
        const view = link.ownerDocument.defaultView!;
        // A pointer move that arrives before the page has hydrated is lost, so the move is sent
        // again on every retry until its mark is up.
        cy.get(SCHEMATIC).should(($schematic) => {
          link.dispatchEvent(new view.PointerEvent('pointermove', { bubbles: true }));
          expect($schematic.find(`[data-raised="${link.dataset.link}"]`)).to.have.length(1);
        });
        cy.get(`${SCHEMATIC} [data-raised="${link.dataset.link}"]`).then(($raised) => {
          expect($drawing[0].contains($raised[0])).to.equal(false);
          expect([...changes, ...observer.takeRecords()]).to.have.length(0);
          observer.disconnect();
        });
      });
      cy.get(SCHEMATIC).trigger('pointerout', { force: true, scrollBehavior: false });
      cy.get(`${SCHEMATIC} [data-raised]`).should('not.exist');

      cy.window().then((win) => {
        // Without WebGL 2 there is no model to test.
        if (win.document.createElement('canvas').getContext('webgl2') === null) return;
        openSettings();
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
        // drawn when it comes back. A low window lets the page scroll the whole scene out of it.
        cy.viewport(1280, 300);
        cy.get(`[data-testid="${ID}-figure"]`).scrollIntoView();
        modelAtRest().then((rest) => {
          cy.scrollTo('bottom');
          cy.get(CANVAS).should(($canvas) => {
            expect($canvas[0].getBoundingClientRect().bottom).to.be.lessThan(0);
          });
          // The browser reports that the scene left the viewport a frame after the scroll.
          // eslint-disable-next-line cypress/no-unnecessary-waiting -- no element shows that report
          cy.wait(250);
          selectByAddress('pair:0-1');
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
        cy.viewport(1280, 633);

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
            // It hovers nothing in the cases that follow.
            parkPointer();
          });
        }
      });
    });

    it('moves the camera to a selection, returns to the last view, and keeps the menu on the left', () => {
      visitSchematic();
      // The scene takes the full width of its card; the menu lies over its left side.
      cy.get(`[data-testid="${ID}-scene"]`).then(($scene) => {
        const scene = $scene[0].getBoundingClientRect();
        const card = $scene.closest('[data-slot="card"]')[0].getBoundingClientRect();
        expect(scene.width).to.be.greaterThan(card.width - 64);
      });
      cy.get(MENU).should('not.exist');
      // A selection opens the menu on its details, with the view settings folded away.
      cy.get(`${SCHEMATIC} [data-core="0"]`).click({ force: true });
      cy.get(MENU).should('be.visible');
      cy.get(MENU_TOGGLE).should('have.attr', 'aria-expanded', 'true');
      cy.get(SETTINGS_TOGGLE).should('have.attr', 'aria-expanded', 'false');
      cy.get(PANEL).should('have.attr', 'data-selection', 'core:0').and('be.visible');
      cy.get(MENU).then(($menu) => {
        const menu = $menu[0].getBoundingClientRect();
        const scene = Cypress.$(`[data-testid="${ID}-scene"]`)[0].getBoundingClientRect();
        expect(menu.left - scene.left).to.be.lessThan(24);
        expect(menu.right).to.be.lessThan(scene.left + scene.width / 2);
        // The schematic is drawn beside the menu, not under it.
        expect(Cypress.$(SCHEMATIC)[0].getBoundingClientRect().left).to.be.at.least(menu.right);
      });
      // Clearing the selection closes a menu that the selection opened.
      cy.get(field('clear')).click();
      cy.get(MENU).should('not.exist');
      // A menu the reader opened stays, with its settings unfolded.
      cy.get(MENU_TOGGLE).click();
      cy.get(SETTINGS_TOGGLE).should('have.attr', 'aria-expanded', 'true');
      cy.get(`${SCHEMATIC} [data-core="0"]`).click({ force: true });
      cy.get(field('clear')).click();
      cy.get(MENU).should('be.visible');
      // The camera controls act on the 3D model only.
      cy.get(RETURN_VIEW).should('be.disabled').and('contain', 'Return to last view');
      cy.get(`[data-testid="${ID}-zoom-to-selection"]`).should('be.disabled');

      cy.window().then((win) => {
        // Without WebGL 2 there is no camera to test.
        if (win.document.createElement('canvas').getContext('webgl2') === null) return;
        chooseOption(`${ID}-view`, '3D model');
        cy.get(MODEL, { timeout: 30000 }).should('have.attr', 'data-ready', 'true');
        cy.get(`[data-testid="${ID}-zoom-to-selection"]`).should(
          'have.attr',
          'aria-checked',
          'true',
        );
        cy.get(RETURN_VIEW).should('be.disabled');

        cy.get(MODEL)
          .should('have.attr', 'data-loop', 'idle')
          .then(($home) => {
            const home = {
              distance: Number($home.attr('data-distance')),
              target: $home.attr('data-target')!.split(',').map(Number),
            };
            expect($home.attr('data-views')).to.equal('0');
            // The home view looks from the front, a little to the side and well above, also
            // after the open menu made the scene fit itself again beside it.
            const [homeX, homeY, homeZ] = HOME_DIRECTION;
            expect(Number($home.attr('data-azimuth'))).to.be.closeTo(
              Math.atan2(homeX, homeZ),
              0.01,
            );
            expect(Number($home.attr('data-polar'))).to.be.closeTo(
              Math.acos(homeY / Math.hypot(homeX, homeY, homeZ)),
              0.01,
            );
            // From there the boards show their tops: the camera is more than 30° above them.
            expect(Number($home.attr('data-polar'))).to.be.lessThan(Math.PI / 3);

            // A pair of NeuronCores: the camera goes to the two and comes close.
            const first: Selection = { kind: 'pair', a: 0, b: 1 };
            selectByAddress('pair:0-1');
            cy.get(PANEL).should('have.attr', 'data-selection', 'pair:0-1');
            cy.get(MODEL).should(($model) => {
              looksAt($model, focusOf(first));
              expect(Number($model.attr('data-distance'))).to.be.lessThan(home.distance / 3);
              expect($model.attr('data-views')).to.equal('1');
            });
            cy.get(RETURN_VIEW).should('not.be.disabled');

            // A second selection is a second view to return through.
            const second: Selection = { kind: 'pair', a: 0, b: 6 };
            selectByAddress('pair:0-6');
            cy.get(MODEL).should(($model) => {
              looksAt($model, focusOf(second));
              expect($model.attr('data-views')).to.equal('2');
            });

            // Return to last view walks back: the first selection's view, then the overview.
            cy.get(RETURN_VIEW).click();
            cy.get(MODEL).should(($model) => {
              looksAt($model, focusOf(first));
              expect($model.attr('data-views')).to.equal('1');
            });
            // The selection stays; only the camera went back.
            cy.get(PANEL).should('have.attr', 'data-selection', 'pair:0-6');
            cy.get(RETURN_VIEW).click();
            cy.get(MODEL).should(($model) => {
              looksAt($model, home.target);
              expect(Number($model.attr('data-distance'))).to.be.closeTo(home.distance, 0.02);
              expect($model.attr('data-views')).to.equal('0');
            });
            cy.get(RETURN_VIEW).should('be.disabled');

            // With "Zoom to selection" off, a selection leaves the camera where it is.
            cy.get(SETTINGS_TOGGLE).then(($settings) => {
              if ($settings.attr('aria-expanded') !== 'true') cy.wrap($settings).click();
            });
            cy.get(`[data-testid="${ID}-zoom-to-selection"]`).click();
            cy.get(`[data-testid="${ID}-zoom-to-selection"]`).should(
              'have.attr',
              'aria-checked',
              'false',
            );
            selectByAddress('pair:0-3');
            cy.get(PANEL).should('have.attr', 'data-selection', 'pair:0-3');
            // However far the menu's contents are scrolled, the camera buttons stay at its top.
            cy.get(MENU).scrollTo('bottom', { ensureScrollable: false });
            cy.get(MENU).then(($menu) => {
              const menu = $menu[0].getBoundingClientRect();
              const button = Cypress.$(RETURN_VIEW)[0].getBoundingClientRect();
              expect($menu[0].scrollTop).to.be.greaterThan(0);
              expect(button.top).to.be.at.least(menu.top);
              expect(button.bottom).to.be.lessThan(menu.top + 60);
            });
            // eslint-disable-next-line cypress/no-unnecessary-waiting -- a camera that stays put shows nothing to wait for
            cy.wait(500);
            cy.get(MODEL).should(($model) => {
              looksAt($model, home.target);
              expect(Number($model.attr('data-distance'))).to.be.closeTo(home.distance, 0.02);
              expect($model.attr('data-views')).to.equal('0');
            });

            // Switched on again, the next selection moves the camera; Reset view forgets the way back.
            cy.get(`[data-testid="${ID}-zoom-to-selection"]`).click();
            selectByAddress('pair:0-1');
            cy.get(MODEL).should(($model) => {
              looksAt($model, focusOf(first));
              expect($model.attr('data-views')).to.equal('1');
            });
            cy.get(`[data-testid="${ID}-reset-view"]`).click();
            cy.get(MODEL).should(($model) => {
              looksAt($model, home.target);
              expect(Number($model.attr('data-distance'))).to.be.closeTo(home.distance, 0.02);
              expect($model.attr('data-views')).to.equal('0');
            });
            cy.get(RETURN_VIEW).should('be.disabled');
          });
      });
    });
  });
}

export function topologyRenderingTests() {
  describe('Trainium3 UltraServer topology', () => {
    // One case lifts the browser's reduced-motion setting; no later case may inherit that.
    afterEach(() => {
      if (Cypress.browser.family === 'chromium') emulateReducedMotion('');
    });

    it('draws the node over a selection see-through in the 3D model', () => {
      cy.visit(`${trainium3Path('topology')}?view=2d`, dismissStarModal);
      cy.window().then((win) => {
        // Without WebGL 2 there is no model to test.
        if (win.document.createElement('canvas').getContext('webgl2') === null) return;
        openSettings();
        chooseOption(`${ID}-view`, '3D model');
        cy.get(MODEL, { timeout: 30000 }).should('have.attr', 'data-ready', 'true');
        // Nothing is selected: every node is solid.
        cy.get(MODEL).should('have.attr', 'data-faded', '');
        // Rack 0 holds node 0 under node 1. A chip of node 0: node 1 stands over it.
        selectByAddress('chip:5');
        cy.get(PANEL).should('have.attr', 'data-selection', 'chip:5');
        cy.get(MODEL).should('have.attr', 'data-faded', '1');
        // A NeuronCore of node 1 itself: nothing stands over the top node.
        selectByAddress('core:139');
        cy.get(MODEL).should('have.attr', 'data-faded', '');
        // Rack 1 holds node 3 under node 2.
        selectByAddress('core:400');
        cy.get(MODEL).should('have.attr', 'data-faded', '2');
        // A pair with one NeuronCore in each node of rack 0: node 1 stands over the lower one,
        // and goes see-through around its own selected NeuronCore.
        selectByAddress('pair:0-139');
        cy.get(MODEL).should('have.attr', 'data-faded', '1');
        // A cable between the two bottom nodes: both top nodes go see-through.
        selectByAddress('link:cable:0-48');
        cy.get(MODEL).should('have.attr', 'data-faded', '1,2');
        // Clearing the selection brings them back.
        cy.get(field('clear')).click();
        cy.get(MODEL).should('have.attr', 'data-faded', '');
      });
    });

    it('keeps the 3D model at rest until auto-rotate is switched on', () => {
      // Chromium only: the DevTools protocol lifts the reduced-motion setting of the test browser.
      if (Cypress.browser.family !== 'chromium') return;
      emulateReducedMotion('no-preference');
      cy.visit(trainium3Path('topology'), dismissStarModal);
      cy.get(`[data-testid="${ID}-scene"]`).should('exist');
      cy.window().then((win) => {
        if (win.document.createElement('canvas').getContext('webgl2') === null) return;
        // Without reduced motion the model is the default view, and it does not turn by itself.
        cy.get(MODEL, { timeout: 30000 }).should('have.attr', 'data-ready', 'true');
        cy.get(CANVAS).scrollIntoView({ offset: { top: -70, left: 0 } });
        openSettings();
        cy.get(`[data-testid="${ID}-auto-rotate"]`)
          .should('have.attr', 'aria-checked', 'false')
          .and('not.be.disabled');
        modelAtRest().then((rest) => {
          // eslint-disable-next-line cypress/no-unnecessary-waiting -- the absence of frames takes time to show
          cy.wait(700);
          modelAtRest().its('frames').should('eq', rest.frames);

          // Switched on, it draws frame after frame; switched off, it comes to rest again.
          cy.get(`[data-testid="${ID}-auto-rotate"]`).click();
          cy.get(MODEL).should('have.attr', 'data-loop', 'running');
          // eslint-disable-next-line cypress/no-unnecessary-waiting -- lets the model turn for a moment
          cy.wait(600);
          cy.get(MODEL).should('have.attr', 'data-loop', 'running');
          cy.get(`[data-testid="${ID}-auto-rotate"]`).click();
          modelAtRest()
            .its('frames')
            .should('be.greaterThan', rest.frames + 5);
        });
      });
    });

    it('downloads the schematic as a PNG with its selection, without the menu', () => {
      cy.visit(`${trainium3Path('topology')}?view=2d&select=pair:0-6`, capturingPng);
      cy.get(SCHEMATIC).should('be.visible');
      cy.get(MENU).should('be.visible');
      cy.get(PANEL).should('have.attr', 'data-selection', 'pair:0-6');
      cy.get(`${SCHEMATIC} [data-testid="${ID}-chord"]`).should('exist');
      downloadPng(ID, (exported) => {
        expectSceneExport(exported);
        const { root, clone } = exported;
        const schematic = clone.querySelector(SCHEMATIC)!;
        expect(inExport(schematic, root), 'schematic').to.eq(true);
        expect(schematic.querySelectorAll('rect.trn3-core')).to.have.length(512);
        expect(schematic.querySelectorAll('path.trn3-link')).to.have.length(1088);
        // The selected pair stays marked, with its chord between the two NeuronCores.
        expect(schematic.querySelector(`[data-testid="${ID}-chord"]`)).not.to.eq(null);
        expect(inExport(clone.querySelector(MENU), root), 'menu').to.eq(false);
        expect(clone.querySelector(CANVAS)).to.eq(null);
      });
    });

    it('downloads the 3D model as a PNG of the frame on screen', () => {
      // Only Chromium lets the DevTools protocol lift the reduced-motion setting of the browser.
      if (Cypress.browser.family !== 'chromium') return;
      emulateReducedMotion('no-preference');
      cy.visit(trainium3Path('topology'), capturingPng);
      cy.get(`[data-testid="${ID}-scene"]`).should('exist');
      cy.window().then((win) => {
        // Without WebGL 2 there is no model to export.
        if (win.document.createElement('canvas').getContext('webgl2') === null) return;
        cy.get(MODEL).should('exist');
        cy.get(MODEL).should('have.attr', 'data-ready', 'true');
        cy.get(`[data-testid="${ID}-scene"]`).should('have.attr', 'data-view', '3d');
        // Turned away from the opening view, so the frame is the reader's and not a default one.
        cy.get(CANVAS).focus();
        cy.get(CANVAS).trigger('keydown', { key: 'ArrowLeft' });
        cy.get(CANVAS).trigger('keydown', { key: '+' });
        modelAtRest();
        let frame = '';
        let size = { width: 0, height: 0 };
        downloadPng(ID, (exported) => {
          expectSceneExport(exported);
          const { root, clone } = exported;
          // A cloned canvas is blank, so the copy shows an image of the frame in its place.
          expect(inExport(clone.querySelector(CANVAS), root), 'canvas').to.eq(false);
          const image = clone.querySelector<HTMLImageElement>(`${MODEL} img`)!;
          expect(inExport(image, root), 'frame image').to.eq(true);
          expect(image.src).to.match(/^data:image\/png;base64,/u);
          frame = image.src;
          const canvas = win.document.querySelector<HTMLCanvasElement>(CANVAS)!;
          size = { width: canvas.width, height: canvas.height };
          // The labels of racks and nodes stand over the frame where they stand on screen.
          const shown = labelsOf(win.document.querySelector(MODEL)!);
          expect(shown.filter(([, display]) => display !== 'none')).to.have.length.greaterThan(0);
          expect(labelsOf(clone.querySelector(MODEL)!)).to.deep.eq(shown);
          expect(
            inExport(clone.querySelector(`[data-testid="${ID}-zoom-in"]`), root),
            'zoom buttons',
          ).to.eq(false);
        });
        cy.wrap(null)
          .then(() => readPng(frame))
          .then((decoded) => {
            // The whole canvas is drawn, where a blank or cleared frame has one colour.
            expect([decoded.width, decoded.height]).to.deep.eq([size.width, size.height]);
            expect(decoded.colours).to.be.greaterThan(50);
          });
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
          // One NeuronCore and then another make a pair.
          cy.get(`${SCHEMATIC} [data-core="0"]`).click({ force: true });
          cy.get(PANEL).should('have.attr', 'data-selection', 'core:0');
          cy.get(`${SCHEMATIC} [data-core="${row.core_mask}"]`).click({ force: true });
          cy.get(PANEL).should('have.attr', 'data-selection', `pair:0-${row.core_mask}`);
          cy.get(field('class')).should('have.attr', 'data-class', row.class);
          cy.get(field('latency')).should('contain', `${cycles(row.latency_cycles)} cycles`);
          cy.get(field('bandwidth')).should(
            'contain',
            `${gbps(row.bandwidth_gbps)} GB/s per NeuronCore pair`,
          );
        }

        // Between the chips of one node: chip 0 with chip c of node 0 is chip mask c, node mask 0.
        const chipPairs = rowsOf('chip-pairs', 'node-mask-0');
        expect(chipPairs).to.have.length(15);
        for (const row of chipPairs) {
          selectByAddress(`chips:0-${row.chip_mask}`);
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
      cy.get(MENU_TOGGLE).click();
      cy.get(PANEL).should('be.visible');
    });
  });
}
