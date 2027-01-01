import {
  bars,
  chart,
  chartSvg,
  chipTrigger,
  openFormulaNotes,
  openProfitAssumptions,
  interceptOpenRouterPricing,
  pickChip,
  revenueLabels,
  stubOpenRouter,
  suppressNudges,
} from '../support/profit-estimator';
import {
  interceptProfitData,
  PROFIT_CHANGELOG_NOTES,
  PROFIT_DATE,
  PROFIT_HISTORY_DATE,
  PROFIT_RUN_DATE,
  PROFIT_RUNS,
} from '../support/profit-fixtures';
import { interceptVrPublicationData, vrPublicationRows } from '../support/vr-publication-fixtures';

function parseCompactUsd(text: string): number {
  const match = /^(?<sign>-?)\$(?<digits>[\d.]+)(?<unit>[kMB]?)$/.exec(text.trim());
  expect(match, `compact USD "${text}"`).to.not.equal(null);
  const { sign, digits, unit } = match!.groups!;
  const scale = unit === 'B' ? 1e9 : unit === 'M' ? 1e6 : unit === 'k' ? 1e3 : 1;
  return (sign === '-' ? -1 : 1) * Number.parseFloat(digits) * scale;
}

function expectTcoCost(base: string, label: string, value: string): void {
  cy.get(`[data-testid="profit-tco-badges"] label[for="profit-custom-cost-${base}"]`).should(
    'have.text',
    label,
  );
  cy.get(`[data-testid="profit-custom-cost-${base}"]`).should('have.value', value);
}

describe('Profit Estimator per GW', () => {
  before(() => {
    stubOpenRouter();
    cy.visit('/infx/profit-estimator-per-gigawatt', { onBeforeLoad: suppressNudges });
    chart().should('exist');
    openProfitAssumptions();
  });

  beforeEach(stubOpenRouter);

  it('scales revenue with utilization but leaves TCO alone', () => {
    let revenueAt60 = 0;
    let tcoHeightAt60 = '';
    revenueLabels()
      .first()
      .invoke('text')
      .then((text) => {
        revenueAt60 = parseCompactUsd(text);
      });
    chart()
      .find('rect.bar-tco')
      .first()
      .invoke('attr', 'height')
      .then((height) => {
        tcoHeightAt60 = String(height);
      });

    openFormulaNotes();
    cy.get('[data-testid="profit-utilization-input"]').clear().type('30').blur();
    cy.get('[data-testid="profit-formula-notes"]').should('contain.text', '30% utilization');
    cy.get('[data-testid="result-context-utilization"]').should('have.text', '30%');
    revenueLabels()
      .first()
      .invoke('text')
      .should((text) => {
        expect(parseCompactUsd(text)).to.be.closeTo(revenueAt60 / 2, revenueAt60 * 0.02);
      });
    chart()
      .find('rect.bar-tco')
      .first()
      .invoke('attr', 'height')
      .should((height) => {
        expect(Number(height)).to.be.greaterThan(Number(tcoHeightAt60) * 0.6);
      });

    cy.get('[data-testid="profit-utilization-input"]').clear().type('60').blur();
    cy.get('[data-testid="profit-formula-notes"]').should('contain.text', '60% utilization');
  });

  it('clamps utilization and the license fee to 0–100 on blur', () => {
    openFormulaNotes();
    cy.get('[data-testid="profit-lab-cut-input"]').clear().type('250').blur();
    cy.get('[data-testid="profit-lab-cut-input"]').should('have.value', '100');
    cy.get('[data-testid="result-context-license-fee"]').should('have.text', '100%');
    cy.get('[data-testid="profit-formula-notes"]').should(
      'contain.text',
      'Model license fee = 100%',
    );
    cy.get('[data-testid="profit-lab-cut-input"]').clear().type('30').blur();
    cy.get('[data-testid="profit-lab-cut-input"]').should('have.value', '30');
  });

  it('uses the SKU legend as the bar filter', () => {
    bars()
      .its('length')
      .then((allBars) => {
        cy.get('[data-testid="profit-legend"] li').should('have.length.greaterThan', 1);
        cy.get('[data-testid="profit-tco-badge"]').should('have.length', 4);
        expectTcoCost('gb300', 'GB300', '2.31');
        cy.contains('[data-testid="profit-legend"] li', 'MI355X')
          .find('[data-legend-remove]')
          .click({ force: true });
        cy.get('[data-testid="profit-tco-badge"]').should('have.length', 3);
        cy.contains('[data-testid="profit-legend"] li label', 'GB300').click();
        cy.get('[data-testid="profit-legend"] [data-legend-remove]').should('not.exist');
        cy.location('search').should((search) => {
          expect(new URLSearchParams(search).get('p_visible')).to.equal('gb300_sglang');
        });
        bars().should('have.length.lessThan', allBars);
        chart()
          .find('rect.bar-tco')
          .should('have.length.lessThan', 4)
          .and('have.length.greaterThan', 0);
        cy.get('[data-testid="profit-tco-badge"]').should('have.length', 1);
        cy.get('[data-testid="profit-summary"]').should('contain.text', 'GB300');
        expectTcoCost('gb300', 'GB300', '2.31');
        cy.get('[data-testid="profit-tco-badges"]').should('not.contain.text', 'MI355X');
        cy.get('[data-testid="profit-custom-cost-mi355x"]').should('not.exist');
        cy.get('[data-testid="profit-reset-filter"]').click();
        cy.location('search').should('not.include', 'p_visible');
        bars().should('have.length', allBars);
        cy.get('[data-testid="profit-tco-badge"]').should('have.length', 4);
        cy.get('[data-testid="profit-reset-filter"]').should('be.disabled');
      });
  });

  it('lets the OpenRouter catalog or a custom price pair replace the list price', () => {
    cy.get('button#profit-price-source').click();
    cy.contains('[role="option"]', 'OpenRouter').click();
    cy.get('[data-testid="profit-selling-prices"]')
      .should('contain.text', 'Input: $0.6')
      .and('contain.text', 'Cached Input: $0.1')
      .and('contain.text', 'Output: $2.5')
      .and('contain.text', '(OpenRouter)');
    cy.get('[data-testid="profit-list-price-source"]').should('not.exist');

    cy.get('button#profit-price-source').click();
    cy.contains('[role="option"]', 'Custom $/M tok').click();
    // The closing popover refocuses its trigger after the exit animation; typing before that
    // loses the keystrokes that clear the field.
    cy.get('button#profit-price-source').should('have.focus');
    cy.get('[data-testid="profit-custom-prices"]').should('exist');
    cy.get('[data-testid="profit-input-price"]').should('have.value', '0.6');
    cy.get('[data-testid="profit-cached-price"]').should('have.value', '0.1');
    cy.get('[data-testid="profit-output-price"]').should('have.value', '2.5');
    cy.get('[data-testid="profit-output-price"]').clear().type('10').blur();
    cy.get('[data-testid="profit-selling-prices"]').should('contain.text', 'Output: $10');
    cy.get('[data-testid="profit-selling-prices"]').should('contain.text', '(custom)');

    cy.get('button#profit-price-source').click();
    cy.contains('[role="option"]', 'Moonshot list price').click();
    cy.get('[data-testid="profit-input-price"]').should('not.exist');
    cy.get('[data-testid="profit-cached-price"]').should('not.exist');
    cy.get('[data-testid="profit-selling-prices"]').should('contain.text', 'Output: $15');
  });

  it('lets a custom $/GPU/hr per chip replace the TCO tier', () => {
    cy.get('button#profit-cost').click();
    cy.get('[data-testid="cost-provider-custom"]').click();
    cy.get('button#profit-cost').should('have.focus');
    cy.get('[data-testid="result-context-cost-tier"]').should('contain.text', 'Custom');
    cy.get('[data-testid="profit-custom-costs"]').should('not.exist');
    cy.get('[data-testid="profit-tco-badge"] input').should('have.length', 4);
    cy.get('[data-testid="profit-footer"] [data-testid="tco-prices-source"]').should('not.exist');
    chart()
      .find('rect.bar-tco')
      .its('length')
      .then((tcoBarsBefore) => {
        cy.get('[data-testid="profit-custom-cost-gb300"]').should('have.value', '2.31');
        cy.get('[data-testid="profit-custom-cost-gb300"]').clear().type('9').blur();
        expectTcoCost('gb300', 'GB300', '9');
        cy.get('[data-testid="profit-custom-cost-gb300"]').clear().blur();
        chart().find('rect.bar-tco').should('have.length.lessThan', tcoBarsBefore);
        cy.get('[data-testid="profit-custom-cost-gb300"]').type('1.5').blur();
        chart().find('rect.bar-tco').should('have.length', tcoBarsBefore);
      });

    cy.get('button#profit-cost').click();
    cy.get('[data-testid="cost-provider-costh"]').click();
    expectTcoCost('gb300', 'GB300', '2.31');
    cy.get('[data-testid="profit-footer"] [data-testid="tco-prices-source"]').should(
      'contain.text',
      'TCO Model',
    );
    cy.get('[data-testid="result-context-cost-tier"]').should(
      'contain.text',
      'Owning at Large Hyperscaler Volume',
    );
  });

  it('switches to custom $/GPU/hr when a chip rate is edited', () => {
    cy.visit('/infx/profit-estimator-per-gigawatt', { onBeforeLoad: suppressNudges });
    openProfitAssumptions();
    cy.get('[data-testid="result-context-cost-tier"]').should(
      'contain.text',
      'Owning at Large Hyperscaler Volume',
    );
    expectTcoCost('mi355x', 'MI355X', '1.50');
    cy.get('[data-testid="profit-custom-cost-gb300"]').clear().type('4').blur();
    cy.get('[data-testid="result-context-cost-tier"]').should('contain.text', 'Custom');
    expectTcoCost('gb300', 'GB300', '4');
    expectTcoCost('mi355x', 'MI355X', '1.50');
    cy.get('[data-testid="profit-footer"] [data-testid="tco-prices-source"]').should('not.exist');
    cy.get('button#profit-cost').click();
    cy.get('[data-testid="cost-provider-costh"]').click();
    expectTcoCost('gb300', 'GB300', '2.31');
  });

  it('explains a missing OpenRouter listing instead of drawing an unpriced chart', () => {
    interceptProfitData();
    interceptOpenRouterPricing({ data: [] }).as('openrouter-empty');
    cy.visit('/infx/profit-estimator-per-gigawatt', { onBeforeLoad: suppressNudges });
    chart().should('exist');
    cy.get('[data-testid="profit-pricing-notice"]').should('not.exist');
    openProfitAssumptions();
    cy.get('button#profit-price-source').click();
    cy.contains('[role="option"]', 'OpenRouter').click();
    cy.get('[data-testid="profit-pricing-notice"]').should(
      'contain.text',
      'OpenRouter has no price',
    );
    chart().should('not.exist');
  });
});

const historyPanel = () => cy.get('[data-testid="profit-history-panel"]');
const axisLabels = () => chartSvg().find('.x-axis text');
const changelog = () => cy.get('[data-testid="profit-history-changelog"]');
const waitForChart = () => {
  chart().should('exist');
  bars().should('have.length.greaterThan', 0);
};
const PINNED_RUN_URL = `/infx/profit-estimator-per-gigawatt?i_gpus=gb300_sglang&i_dstart=${PROFIT_HISTORY_DATE}&i_dend=${PROFIT_DATE}&i_dates=${PROFIT_RUN_DATE}~r${PROFIT_RUNS[1].runId}`;

describe('Profit Estimator per GW — compare history', () => {
  beforeEach(stubOpenRouter);

  it('restores only known legend hardware from a link without selecting history chips', () => {
    cy.visit('/infx/profit-estimator-per-gigawatt?p_visible=b200_sglang,unknown', {
      onBeforeLoad: suppressNudges,
    });
    waitForChart();
    chart().find('rect.bar-tco').should('have.length', 1);
    openProfitAssumptions();
    cy.get('[data-testid="profit-tco-badges"]').should('contain.text', 'B200');
    cy.get('[data-testid="profit-summary"]')
      .should('contain.text', 'B200')
      .and('contain.text', 'per GW-year');
    chipTrigger().should('contain.text', 'Select Chip Config');
    cy.location('search').should((search) => {
      expect(new URLSearchParams(search).get('p_visible')).to.equal('b200_sglang');
    });
    cy.get('[data-testid="profit-reset-filter"]').click();
    chart().find('rect.bar-tco').should('have.length', 4);
    cy.location('search').should('not.include', 'p_visible');
  });

  it('offers the agentic chip configs and shows the range picker once one is chosen', () => {
    cy.visit('/infx/profit-estimator-per-gigawatt', { onBeforeLoad: suppressNudges });
    chart().should('exist');
    openProfitAssumptions();
    historyPanel().should('contain.text', 'Compare history').and('contain.text', 'Chip Config');
    cy.get('[data-testid="profit-history-date-range"]').should('not.exist');
    bars()
      .its('length')
      .then((allBars) => {
        chipTrigger().should('contain.text', 'Select Chip Config');
        chipTrigger().click({ force: true });
        cy.get('[role="option"]').should('have.length', 5).and('contain.text', 'GB300');
        cy.get('[role="option"]').should('contain.text', 'H200');
        cy.get('[role="option"]').contains('GB300').click();
        cy.get('body').type('{esc}');
        cy.get('[data-testid="profit-history-date-range"]').should('be.visible');
        bars().should('have.length', allBars);
        chipTrigger().should('contain.text', 'GB300');
        chipTrigger().click({ force: true });
        cy.get('[role="option"]').contains('GB300').click();
        cy.get('body').type('{esc}');
        cy.get('[data-testid="profit-history-date-range"]').should('not.exist');
        chipTrigger().should('contain.text', 'Select Chip Config');
      });
  });

  it('prices the chosen chips on the range endpoints next to today', () => {
    cy.visit('/infx/profit-estimator-per-gigawatt', { onBeforeLoad: suppressNudges });
    waitForChart();
    openProfitAssumptions();
    chipTrigger().click();
    cy.get('[role="option"]').contains('GB300').click();
    cy.get('[role="option"]').contains('B200').click();
    cy.get('body').type('{esc}');
    cy.contains('button', 'Select date range').click();
    cy.contains('button', 'Max Range').click();
    cy.contains('button', 'Apply').click();

    cy.contains('button', 'Jul 15, 2026').should('be.visible');
    chart().find('rect.bar-tco').should('have.length', 4);
    cy.get('[data-testid="profit-legend"] li').should('have.length', 2);
    cy.get('[data-testid="profit-history-note"]')
      .should('contain.text', 'Compare history')
      .and('contain.text', PROFIT_HISTORY_DATE);
    axisLabels().should('contain.text', PROFIT_HISTORY_DATE);
    revenueLabels().then(($labels) => {
      const revenues = [...$labels].map((el) => parseCompactUsd(el.textContent ?? ''));
      expect(revenues).to.have.length(4);
      expect(revenues[0]).to.be.lessThan(revenues[1]!);
      expect(revenues[2]).to.be.lessThan(revenues[3]!);
    });
  });

  it('hydrates the comparison from the URL and clears the range with the chips', () => {
    cy.visit(
      `/infx/profit-estimator-per-gigawatt?i_gpus=b200_sglang&i_dstart=${PROFIT_HISTORY_DATE}&i_dend=${PROFIT_DATE}`,
      { onBeforeLoad: suppressNudges },
    );
    chart().should('exist');
    openProfitAssumptions();
    chipTrigger().should('contain.text', 'B200');
    cy.contains('button', 'Jul 15, 2026').should('be.visible');
    chart().find('rect.bar-tco').should('have.length', 2);
    cy.get('[data-testid="profit-legend"] li').should('have.length', 1);

    chipTrigger().click({ force: true });
    cy.get('[role="option"]').contains('B200').click();
    cy.get('body').type('{esc}');
    cy.get('[data-testid="profit-history-date-range"]').should('not.exist');
    cy.get('[data-testid="profit-history-note"]').should('not.exist');
    chart().find('rect.bar-tco').should('have.length', 4);
    chipTrigger().should('contain.text', 'Select Chip Config');
    changelog().should('not.exist');
  });

  it('lists the Config Changelog for the chosen chips and pins a date onto the chart', () => {
    cy.visit('/infx/profit-estimator-per-gigawatt', { onBeforeLoad: suppressNudges });
    waitForChart();
    openProfitAssumptions();
    changelog().should('not.exist');
    pickChip('GB300');
    changelog()
      .contains('button', 'Config Changelog (3 dates with changes)')
      .should('have.attr', 'aria-expanded', 'true');
    changelog()
      .should('contain.text', PROFIT_CHANGELOG_NOTES[PROFIT_HISTORY_DATE])
      .and('contain.text', PROFIT_CHANGELOG_NOTES[PROFIT_DATE])
      .and('contain.text', 'Git Commit')
      .and('contain.text', 'Workflow Run')
      .and('contain.text', 'Add all to chart');
    changelog().find('span:contains("On chart")').should('have.length', 0);
    changelog()
      .contains('span', PROFIT_HISTORY_DATE)
      .parent()
      .contains('button', 'Add to chart')
      .click();
    cy.contains('button', 'Select date range').should('be.visible');
    chart().find('rect.bar-tco').should('have.length', 2);
    axisLabels().should('contain.text', PROFIT_HISTORY_DATE);
    cy.get('[data-testid="profit-history-note"]').should('contain.text', PROFIT_HISTORY_DATE);
    changelog()
      .contains('span', PROFIT_HISTORY_DATE)
      .parent()
      .contains('button', 'Remove from chart')
      .click();
    changelog().find('button:contains("Remove from chart")').should('have.length', 0);
    cy.get('[data-testid="profit-history-note"]').should('not.exist');
    chart().find('rect.bar-tco').should('have.length', 4);
  });

  it('offers each same-day run as its own numbered bar and adds them all at once', () => {
    cy.visit('/infx/profit-estimator-per-gigawatt', { onBeforeLoad: suppressNudges });
    waitForChart();
    openProfitAssumptions();
    pickChip('GB300');
    changelog()
      .should('contain.text', `${PROFIT_RUN_DATE} #1`)
      .and('contain.text', `${PROFIT_RUN_DATE} #2`)
      .and('contain.text', PROFIT_CHANGELOG_NOTES.run1)
      .and('contain.text', PROFIT_CHANGELOG_NOTES.run2);
    changelog()
      .contains('span', `${PROFIT_RUN_DATE} #1`)
      .parent()
      .contains('button', 'Add to chart')
      .click();
    changelog()
      .contains('span', `${PROFIT_RUN_DATE} #1`)
      .parent()
      .contains('button', 'Remove from chart')
      .should('exist');
    chart().find('rect.bar-tco').should('have.length', 2);
    axisLabels().should('contain.text', `${PROFIT_RUN_DATE} #1`);
    changelog().contains('button', 'Add all to chart').click();
    changelog().find('button:contains("Add to chart")').should('have.length', 0);
    chart().find('rect.bar-tco').should('have.length', 4);
    axisLabels().should('contain.text', `${PROFIT_RUN_DATE} #2`);
    revenueLabels().then(($labels) => {
      const revenues = [...$labels].map((el) => parseCompactUsd(el.textContent ?? ''));
      expect(revenues).to.have.length(4);
      expect(revenues[0]).to.be.lessThan(revenues[1]!);
      expect(revenues[1]).to.be.lessThan(revenues[2]!);
      expect(revenues[2]).to.be.lessThan(revenues[3]!);
    });
  });

  it('hydrates pinned runs from the URL and locks the range endpoints as "On chart"', () => {
    cy.visit(PINNED_RUN_URL, { onBeforeLoad: suppressNudges });
    chart().should('exist');
    chart().find('rect.bar-tco').should('have.length', 3);
    axisLabels()
      .should('contain.text', PROFIT_HISTORY_DATE)
      .and('contain.text', `${PROFIT_RUN_DATE} #2`);
    changelog().find('span:contains("On chart")').should('have.length', 2);
    changelog().find('button:contains("On chart")').should('have.length', 0);
    changelog().find('button:contains("Remove from chart")').should('have.length', 1);
    changelog()
      .contains('span', `${PROFIT_RUN_DATE} #1`)
      .parent()
      .contains('button', 'Add to chart')
      .should('exist');
  });

  it('numbers a pinned run on the axis when the changelog arrives after the bars', () => {
    const releaseChangelogs = interceptProfitData({ holdChangelogs: true });
    cy.visit(PINNED_RUN_URL, { onBeforeLoad: suppressNudges });
    chart().find('rect.bar-tco').should('have.length', 3);
    axisLabels()
      .should('contain.text', PROFIT_RUN_DATE)
      .and('not.contain.text', `${PROFIT_RUN_DATE} #`);
    cy.then(releaseChangelogs);
    changelog().should('contain.text', `${PROFIT_RUN_DATE} #2`);
    axisLabels().should('contain.text', `${PROFIT_RUN_DATE} #2`);
  });
});

describe('Profit Estimator per GW — chart height follows the viewport', () => {
  beforeEach(stubOpenRouter);

  it('shrinks on a laptop-height viewport and grows back on a tall one', () => {
    cy.viewport(1280, 720);
    cy.visit('/infx/profit-estimator-per-gigawatt', { onBeforeLoad: suppressNudges });
    chart().should('exist');
    chartSvg().should('have.attr', 'height', '460');
    cy.viewport(1440, 1200);
    chartSvg().should('have.attr', 'height', '720');
    cy.viewport(1280, 600);
    chartSvg().should('have.attr', 'height', '440');
  });
});

const prompt = () => cy.get('[data-testid="profit-price-prompt"]');
const slider = () => cy.get('[data-testid="profit-target-slider"]');
const target = () => cy.get('[data-testid="profit-target-input"]');
const move = (value: string) => {
  slider().focus();
  cy.press(Cypress.Keyboard.Keys.RIGHT);
  target().should('have.value', value);
};
const visit = (page: string) => {
  cy.visit(`/infx/${page}/deepseek-v4/target/39`, { onBeforeLoad: suppressNudges });
  waitForChart();
};

describe('Measured profit throughput', { testIsolation: true }, () => {
  it('prices the qualifying 40 tok/s/user run at target 39 by default and keeps interpolation on reload', () => {
    interceptVrPublicationData();
    interceptOpenRouterPricing();
    visit('profit-estimator');
    cy.get('[data-testid="profit-measured-only"]').should('be.checked');
    cy.location('pathname').should('not.include', '/throughput-mode/');
    bars().should(($bars) => {
      interface Bar {
        __data__: {
          row: { hwKey: string; throughputPerChip: number; measuredInteractivity: number };
        };
      }
      const vr = [...$bars]
        .map((node) => (node as unknown as Bar).__data__.row)
        .find((row) => row.hwKey.startsWith('vr200'));
      expect(vr?.measuredInteractivity).to.equal(40);
      expect(vr?.throughputPerChip).to.equal(18_000);
    });
    cy.get('[data-testid="profit-measured-only"]').uncheck();
    cy.location('pathname').should('include', '/throughput-mode/interpolated');
    cy.reload();
    waitForChart();
    cy.get('[data-testid="profit-measured-only"]').should('not.be.checked');
    cy.get('[data-testid="profit-caption"]').should('contain.text', 'Interpolated throughput');
  });
});

describe('Interactivity selling price prompt', { testIsolation: true }, () => {
  const key = 'inferencex-profit-price-prompt-shown';

  beforeEach(() => {
    interceptVrPublicationData();
    interceptOpenRouterPricing();
  });

  it('validates all three prices and applies the custom rates to chip-hour revenue', () => {
    visit('profit-estimator');
    slider().focus();
    prompt().should('not.exist');
    cy.press(Cypress.Keyboard.Keys.RIGHT);
    target().should('have.value', '40');
    prompt().should('be.visible').find('input[type="number"]').should('have.length', 3);
    for (const [field, initial, invalid, price] of [
      ['input', '1.32', '', '2'],
      ['cached', '0.044', '0', '0.5'],
      ['output', '3.96', '-1', '6'],
    ] as const) {
      const input = () => cy.get(`#prompt-${field}`);
      input().should('have.value', initial).clear();
      if (invalid) input().type(invalid);
      prompt().contains('button', 'Apply prices').click();
      prompt().find('[role="alert"]').should('be.visible');
      input().should('have.focus').and('have.attr', 'aria-invalid', 'true');
      input().clear().type(price);
    }
    prompt().contains('button', 'Apply prices').click();
    prompt().should('not.exist');
    cy.get('[data-testid="profit-secondary-controls"] > button').should('contain.text', 'custom');
    openProfitAssumptions();
    cy.get('[data-testid="profit-input-price"]').should('be.visible').and('have.value', '2');
    cy.get('[data-testid="profit-cached-price"]').should('have.value', '0.5');
    cy.get('[data-testid="profit-output-price"]').should('have.value', '6');
    // At target 40 the VR fixture has 97% cache hits and 60% utilization.
    const expected = ((12_600 * (0.03 * 2 + 0.97 * 0.5) + 5_400 * 6) * 3600 * 0.6) / 1e6;
    bars().should(($bars) => {
      interface Bar {
        __data__: { row: { hwKey: string; revenue: number } };
      }
      const vr = [...$bars]
        .map((node) => (node as unknown as Bar).__data__.row)
        .find((row) => row.hwKey.startsWith('vr200'));
      expect(vr?.revenue).to.be.closeTo(expected, 0.001);
    });
    move('41');
    prompt().should('not.exist');
  });

  it('ignores numeric edits and remembers Skip across reloads and both bases', () => {
    visit('profit-estimator-per-gigawatt');
    target().clear().type('40').blur();
    slider().should('have.value', '40');
    prompt().should('not.exist');
    cy.window().should((win) => expect(win.localStorage.getItem(key)).to.equal(null));
    move('41');
    prompt().should('be.visible');
    cy.get('#prompt-output').clear().type('99');
    prompt().contains('button', 'Skip').click();
    prompt().should('not.exist');
    cy.get('[data-testid="profit-custom-prices"]').should('not.exist');
    cy.get('[data-testid="profit-selling-prices"]').should('contain.text', 'Output: $3.96');
    cy.window().should((win) => expect(win.localStorage.getItem(key)).to.equal('1'));
    cy.location('pathname').should('include', '/target/41');
    cy.reload();
    waitForChart();
    move('42');
    prompt().should('not.exist');
    visit('profit-estimator');
    move('40');
    prompt().should('not.exist');
  });
});

// At target 40 the fixture produces 12,600 input and 5,400 output tokens/s per GPU.
const vrRevenuePerHour = (rate: number) =>
  ((12_600 * ((1 - rate) * 1.32 + rate * 0.044) + 5_400 * 3.96) * 3600 * 0.6) / 1_000_000;

describe('VR publication economics', () => {
  for (const basis of ['chip-hour', 'gw-year']) {
    it(`uses roofline pricing per ${basis} even on legacy Actual links`, () => {
      interceptVrPublicationData();
      interceptOpenRouterPricing();
      const page = basis === 'chip-hour' ? 'profit-estimator' : 'profit-estimator-per-gigawatt';
      const path = `/infx/${page}/deepseek-v4/target/40`;
      const legacy = basis === 'chip-hour' ? '/cache-hit-mode/actual' : '?c_chmode=actual';
      cy.visit(path + legacy, {
        onBeforeLoad: suppressNudges,
      });
      cy.get('[data-testid="profit-target-input"]').should('have.value', '40');
      cy.location('pathname').should('eq', path);
      cy.location('search').should('eq', '');
      cy.get('[data-testid="profit-cache-hit-selector"]').should('not.exist');
      bars().should(($bars) => {
        const rows = [...$bars].map(
          (node) =>
            (
              node as unknown as {
                __data__: {
                  row: {
                    hwKey: string;
                    tco: number;
                    revenue: number;
                  };
                };
              }
            ).__data__.row,
        );
        const vr = rows.find((row) => row.hwKey.startsWith('vr200'));
        const gb = rows.find((row) => row.hwKey.startsWith('gb300'));
        expect(vr, 'VR is priced').not.to.equal(undefined);
        expect(gb, 'GB300 remains priced').not.to.equal(undefined);
        const vrHours = basis === 'chip-hour' ? 1 : (1_000_000 / 3.3) * 8760;
        const gbHours = basis === 'chip-hour' ? 1 : (1_000_000 / 2.12) * 8760;
        expect(vr!.tco).to.be.closeTo(vrHours * (basis === 'chip-hour' ? 8.5 : 3.61), 0.01);
        expect(gb!.tco).to.be.closeTo(gbHours * (basis === 'chip-hour' ? 5 : 2.31), 0.01);
        expect(vr!.revenue).to.be.closeTo(vrRevenuePerHour(0.97) * vrHours, 0.01);
      });
    });
  }

  it('falls back to the measured rate only when the trace has no roofline', () => {
    interceptVrPublicationData();
    interceptOpenRouterPricing();
    cy.intercept('GET', '/api/v1/benchmarks*', {
      body: vrPublicationRows.map(({ metrics, ...row }) => {
        const { theoretical_cache_hit_rate: _roofline, ...measured } = metrics;
        return { ...row, metrics: measured };
      }),
    });
    cy.visit('/infx/profit-estimator/deepseek-v4/target/40', { onBeforeLoad: suppressNudges });
    bars().should(($bars) => {
      interface Bar {
        __data__: { row: { hwKey: string; revenue: number } };
      }
      const vr = [...$bars]
        .map((node) => (node as unknown as Bar).__data__.row)
        .find((row) => row.hwKey.startsWith('vr200'));
      expect(vr?.revenue).to.be.closeTo(vrRevenuePerHour(0.95), 0.001);
    });
  });
});

it('keeps the latest VR snapshot in the profit estimator, matching the private preference scope', () => {
  interceptVrPublicationData(true);
  interceptOpenRouterPricing();
  cy.visit('/infx/profit-estimator/deepseek-v4/cache-hit-mode/actual', {
    onBeforeLoad: suppressNudges,
  });
  cy.get('[data-testid="profit-target-input"]').clear().type('40').blur();
  cy.get('[data-testid="profit-estimator-chart"] rect.bar').should(($bars) => {
    const rows = [...$bars].map(
      (node) =>
        (
          node as unknown as {
            __data__: {
              row: {
                hwKey: string;
                revenue: number;
                tco: number;
              };
            };
          }
        ).__data__.row,
    );
    const vr = rows.find((row) => row.hwKey.startsWith('vr200'));
    expect(vr).not.to.equal(undefined);
    // The newer snapshot has 75% of the throughput and still has a 97% roofline.
    expect(vr!.revenue).to.be.closeTo(vrRevenuePerHour(0.97) * 0.75, 0.001);
    expect(vr!.tco).to.equal(8.5);
  });
});
