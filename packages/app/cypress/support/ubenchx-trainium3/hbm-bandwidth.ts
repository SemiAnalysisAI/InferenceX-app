import { HBM_BANDWIDTH_RESULT } from '@/components/ubenchx/trainium3/hbm-bandwidth/result';

import {
  chartPoint,
  chartPoints,
  chooseOption,
  dismissStarModal,
  expectSelected,
  legendLabel,
  openMultiSelect,
  toggleMultiSelectOption,
  trainium3Path,
} from './common';

const CHART = 'trainium3-hbm-bandwidth';
const TOOLTIP = `[data-chart-tooltip="${CHART}"]`;
const API = '/api/v1/views/ubenchx?hardware=trainium3&test=hbm-bandwidth';

type Direction = 'load' | 'store';
type Metric = 'bandwidth_gbps' | 'mbu_pct';
type Scope = 'one-neuroncore' | 'full-chip';

const SCOPES: Scope[] = ['one-neuroncore', 'full-chip'];
const SCOPE_NAME: Record<Scope, string> = {
  'one-neuroncore': '1 NeuronCore',
  'full-chip': '1 chip',
};
const MODES = ['static', 'hwdge', 'swdge'];
const MODE_NAME = ['Static descriptors', 'Hardware DGE', 'Software DGE'];
/** The legend of a scope selection: per descriptor mode, 1 NeuronCore before 1 chip. */
const legend = (scopes: Scope[]) =>
  MODE_NAME.flatMap((mode) =>
    SCOPES.filter((scope) => scopes.includes(scope)).map(
      (scope) => `${mode} (${SCOPE_NAME[scope]})`,
    ),
  );
const seriesKeys = (scope: Scope, direction: Direction) =>
  MODES.map((mode) => `${scope}/${direction}_${mode}`);

const BANDWIDTH = 'Bandwidth (GB/s)';
const MBU = 'Memory bandwidth utilization (MBU)';
const HINT = 'Both scopes selected: the Y-axis is MBU only.';

/** Partial captures of one direction in the result module, over the given scopes. */
const flaggedRows = (direction: Direction, scopes: Scope[] = SCOPES) =>
  HBM_BANDWIDTH_RESULT.charts
    .filter((chart) => scopes.includes(chart.id as Scope))
    .flatMap((chart) =>
      chart.series
        .filter((series) => series.dimensions.direction === direction)
        .flatMap((series) => series.rows.filter((row) => (row.captured_fraction as number) < 1)),
    ).length;

const references = () => cy.get(`#${CHART} g.trn3-reference`);
const reference = (key: string) => `#${CHART} g.trn3-reference[data-reference="${key}"]`;
const datum = <T>(element: Element) => (element as unknown as { __data__: T }).__data__;

/** The largest number printed on the y axis. */
const largestYTick = ($ticks: JQuery<HTMLElement>) =>
  Math.max(...[...$ticks].map((tick) => Number(tick.textContent!.replaceAll(',', ''))));
const yTicks = () => cy.get(`#${CHART} g.y-axis g.tick text`);

const SCOPE_CONTROL = 'trainium3-hbm-scope';
const SCOPE_OPTION: Record<Scope, string> = {
  'one-neuroncore': 'NeuronCore',
  'full-chip': 'Chip (8× NeuronCores)',
};
const scopeOption = (scope: Scope) => `[data-testid="${SCOPE_CONTROL}-${scope}"]`;
/** Adds or removes one scope in the Scope dropdown. */
const toggleScope = (scope: Scope) => toggleMultiSelectOption(SCOPE_CONTROL, scope);
/** The Scope dropdown shows one chip per selected scope, in option order. */
const expectScopes = (selected: Scope[]) =>
  expectSelected(
    SCOPE_CONTROL,
    SCOPES.filter((scope) => selected.includes(scope)).map((scope) => SCOPE_OPTION[scope]),
  );

/** The choices the Y-axis select offers, and the one it shows. */
function expectMetricOptions(shown: string, offered: string[]) {
  cy.get('[data-testid="trainium3-hbm-metric"]').should('contain', shown).click();
  cy.get('[role="option"]').should(($options) => {
    expect([...$options].map((option) => option.textContent?.trim())).to.deep.eq(offered);
  });
  cy.get('body').type('{esc}');
  cy.get('[role="option"]').should('not.exist');
}

interface ApiChart {
  id: string;
  references: { key: string; value: number }[];
  series: {
    key: string;
    dimensions: { direction: string };
    rows: Record<string, number>[];
  }[];
}

/**
 * Every drawn point is a row of the read-only API, value for value: the selected scopes are the
 * API's charts of the same id, and a scope that is not selected draws nothing.
 */
function expectApiParity(direction: Direction, metric: Metric, scopes: Scope[]) {
  cy.request(API).then(({ body }) => {
    expect(body.params).to.deep.eq({ hardware: 'trainium3', test: 'hbm-bandwidth' });
    const charts = body.charts as ApiChart[];
    expect(charts.map((chart) => chart.id)).to.deep.eq(SCOPES);
    for (const chart of charts) {
      const series = chart.series.filter((entry) => entry.dimensions.direction === direction);
      expect(series.map((entry) => entry.key)).to.deep.eq(
        MODES.map((mode) => `${direction}_${mode}`),
      );
      const drawn = scopes.includes(chart.id as Scope);
      for (const entry of series)
        chartPoints(CHART, `${chart.id}/${entry.key}`).should(($points) => {
          const points = [...$points]
            .map((point) => datum<{ x: number; y: number }>(point))
            .toSorted((a, b) => a.x - b.x)
            .map(({ x, y }) => [x, y]);
          expect(points).to.deep.eq(
            drawn ? entry.rows.map((row) => [row.transfer_bytes, row[metric]]) : [],
          );
        });
      if (metric === 'bandwidth_gbps' && drawn)
        cy.get(reference(chart.references[0].key)).should(($line) => {
          expect(datum<{ value: number }>($line[0]).value).to.eq(chart.references[0].value);
        });
    }
  });
}

export function hbmBandwidthTests() {
  describe('Trainium3 HBM bandwidth', () => {
    it('draws load for 1 NeuronCore in GB/s, as the read-only API serves it', () => {
      cy.visit(trainium3Path('hbm-bandwidth'), dismissStarModal);
      cy.get('meta[name="robots"]').should('have.attr', 'content').and('contain', 'noindex');
      cy.get('link[rel="alternate"][hreflang="zh-CN"]')
        .invoke('attr', 'href')
        .should('include', '/zh/ubx/trainium3/hbm-bandwidth');

      // Three controls: two single-choice dropdowns and a multi-select dropdown for the scope,
      // which shows a chip per selected scope and lists both scopes when opened.
      cy.get('[data-testid="trainium3-hbm-access"]').should('contain', 'Load (HBM → SBUF)');
      cy.get(`label[for="${SCOPE_CONTROL}"]`).should('have.text', 'Scope');
      expectScopes(['one-neuroncore']);
      openMultiSelect(SCOPE_CONTROL);
      cy.get('[role="listbox"]').should('have.attr', 'aria-multiselectable', 'true');
      cy.get('[role="option"]').should(($options) => {
        expect([...$options].map((option) => option.textContent?.trim())).to.deep.eq([
          'NeuronCore',
          'Chip (8× NeuronCores)',
        ]);
        expect([...$options].map((option) => option.getAttribute('aria-selected'))).to.deep.eq([
          'true',
          'false',
        ]);
      });
      // The only selected scope cannot be removed: the graph never goes empty.
      cy.get(scopeOption('one-neuroncore')).should('be.disabled');
      cy.get('[data-slot="select-summary"]').should('contain', 'Minimum: 1');
      cy.get('body').type('{esc}');
      cy.get('[role="option"]').should('not.exist');
      expectScopes(['one-neuroncore']);
      cy.get('[data-testid="trainium3-hbm-scope-hint"]').should('not.exist');
      expectMetricOptions(BANDWIDTH, [BANDWIDTH, MBU]);

      cy.contains('h2', 'HBM bandwidth by DMA descriptor mode: load (HBM → SBUF), 1 NeuronCore')
        .should('be.visible')
        .and('contain', '1 NeuronCore 2026-11-04')
        .and('not.contain', '1 chip');
      cy.get('[data-testid="chart-legend"] li label').should(($labels) => {
        expect([...$labels].map((label) => label.textContent?.trim())).to.deep.eq(
          legend(['one-neuroncore']),
        );
      });
      // One scope alone is drawn solid.
      cy.get(`#${CHART} path[data-line-key="one-neuroncore/load_swdge"]`).should(
        'have.attr',
        'stroke-dasharray',
        'none',
      );

      chartPoints(CHART).should('have.length', 21);
      expectApiParity('load', 'bandwidth_gbps', ['one-neuroncore']);
      references().should('have.length', 1).and('have.text', '1 NeuronCore’s share: 612.5 GB/s');
      // The axis ends just above the 612.5 GB/s reference.
      yTicks().should(($ticks) => expect(largestYTick($ticks)).to.be.within(600, 999));
      cy.get(`#${CHART} circle.trn3-flag`).should('have.length', 0);

      cy.get('[data-testid="trainium3-hbm-bandwidth-notes"]')
        .should('contain', 'each byte counted once')
        .and('contain', 'The lines are 1 NeuronCore running alone')
        .and('contain', 'Add Chip under Scope')
        .and('contain', 'one eighth (612.5 GB/s) of the 4.9 TB/s AWS gives for 1 chip')
        .and('not.contain', 'ringed');
      cy.contains('a', 'HBM copy bandwidth').should('have.attr', 'href', '/ubx/mem-bw');
      cy.get('[data-testid="trainium3-hbm-bandwidth-sources"] a')
        .should('have.length', 2)
        .first()
        .should('have.attr', 'href')
        .and(
          'match',
          /InferenceX\/blob\/[0-9a-f]{40}\/ubenchX\/trn3_dma_bw\/results\/trn3_48xlarge_rev2_2026-11-04_single_core\.csv$/u,
        );
      chartPoints(CHART).should('have.length', 21);
    });

    it('adds 1 chip to the graph, which leaves only MBU on the Y-axis, and returns to GB/s for one scope', () => {
      cy.visit(trainium3Path('hbm-bandwidth'), dismissStarModal);
      chartPoints(CHART).should('have.length', 21);

      toggleScope('full-chip');
      expectScopes(SCOPES);
      chartPoints(CHART).should('have.length', 42);
      // Bandwidth leaves the Y-axis choices, and the graph draws MBU.
      expectMetricOptions(MBU, [MBU]);
      cy.get('[data-testid="trainium3-hbm-scope-hint"]')
        .should('be.visible')
        .and('have.text', HINT);
      cy.contains(
        'h2',
        'Memory bandwidth utilization (MBU) by DMA descriptor mode: load (HBM → SBUF), 1 NeuronCore and 1 chip',
      )
        .should('be.visible')
        .and('contain', '1 NeuronCore 2026-11-04, 1 chip 2026-11-05');
      cy.contains(`#${CHART} text`, 'Memory bandwidth utilization (MBU, %)').should('exist');
      cy.get('[data-testid="chart-legend"] li label').should(($labels) => {
        expect([...$labels].map((label) => label.textContent?.trim())).to.deep.eq(legend(SCOPES));
      });
      // With both scopes drawn the scope is the line style: 1 NeuronCore dashed, 1 chip solid.
      cy.get('[data-testid="chart-legend"] [data-testid="legend-line-swatch"] line').should(
        ($swatches) => {
          expect(
            [...$swatches].map((swatch) => swatch.getAttribute('stroke-dasharray')),
          ).to.deep.eq(['6 4', null, '6 4', null, '6 4', null]);
        },
      );
      cy.get(`#${CHART} path[data-line-key="one-neuroncore/load_swdge"]`).should(
        'have.attr',
        'stroke-dasharray',
        '6 4',
      );
      cy.get(`#${CHART} path[data-line-key="full-chip/load_swdge"]`).should(
        'have.attr',
        'stroke-dasharray',
        'none',
      );
      expectApiParity('load', 'mbu_pct', SCOPES);
      references()
        .should('have.length', 1)
        .and('have.text', '100% MBU: 4.9 TB/s per chip, 612.5 GB/s per NeuronCore')
        .and(($line) => expect(datum<{ value: number }>($line[0]).value).to.eq(100));
      yTicks().should(($ticks) => expect(largestYTick($ticks)).to.be.within(100, 120));
      cy.get('[data-testid="trainium3-hbm-bandwidth-notes"]')
        .should('contain', 'Solid lines are 1 chip')
        .and('contain', 'Dashed lines are 1 NeuronCore running alone')
        .and('contain', 'With both scopes selected the y axis is MBU')
        .and('contain', 'MBU is each series’ bandwidth as a percentage of its own reference');

      // 1 chip alone, by the remove button of the NeuronCore chip: Bandwidth is offered again and,
      // as the reader's last choice, drawn again.
      cy.get(`[data-testid="${SCOPE_CONTROL}"] [aria-label="Remove NeuronCore"]`).click();
      expectScopes(['full-chip']);
      // The last chip has no remove button.
      cy.get(`[data-testid="${SCOPE_CONTROL}"] [aria-label="Remove Chip (8× NeuronCores)"]`).should(
        'not.be.visible',
      );
      chartPoints(CHART).should('have.length', 21);
      expectMetricOptions(BANDWIDTH, [BANDWIDTH, MBU]);
      cy.get('[data-testid="trainium3-hbm-scope-hint"]').should('not.exist');
      cy.contains('h2', 'HBM bandwidth by DMA descriptor mode: load (HBM → SBUF), 1 chip')
        .should('be.visible')
        .and('contain', '1 chip 2026-11-05')
        .and('not.contain', '1 NeuronCore');
      cy.get('[data-testid="chart-legend"] li label').should(($labels) => {
        expect([...$labels].map((label) => label.textContent?.trim())).to.deep.eq(
          legend(['full-chip']),
        );
      });
      expectApiParity('load', 'bandwidth_gbps', ['full-chip']);
      references().should('have.length', 1).and('have.text', 'Chip HBM (AWS): 4.9 TB/s');
      yTicks().should(($ticks) => expect(largestYTick($ticks)).to.be.within(4900, 6000));
      cy.get('[data-testid="trainium3-hbm-bandwidth-notes"]')
        .should('contain', 'The lines are 1 chip: all eight NeuronCores')
        .and('contain', 'AWS’s specification for 1 chip (4.9 TB/s), not a measured limit');

      // MBU stays a choice for one scope, with that scope's own reference in the label.
      chooseOption('trainium3-hbm-metric', MBU);
      expectApiParity('load', 'mbu_pct', ['full-chip']);
      references().should('have.length', 1).and('have.text', '100% MBU: 4.9 TB/s per chip');
      // A reader who chose MBU keeps it when the second scope comes and goes.
      toggleScope('one-neuroncore');
      chartPoints(CHART).should('have.length', 42);
      toggleScope('full-chip');
      expectScopes(['one-neuroncore']);
      cy.get('[data-testid="trainium3-hbm-metric"]').should('contain', MBU);
      expectApiParity('load', 'mbu_pct', ['one-neuroncore']);
      references().should('have.length', 1).and('have.text', '100% MBU: 612.5 GB/s per NeuronCore');
    });

    it('switches the memory access to store and rings the partial captures', () => {
      cy.visit(trainium3Path('hbm-bandwidth'), dismissStarModal);
      chartPoints(CHART).should('have.length', 21);

      chooseOption('trainium3-hbm-access', 'Store (SBUF → HBM)');
      cy.contains(
        'h2',
        'HBM bandwidth by DMA descriptor mode: store (SBUF → HBM), 1 NeuronCore',
      ).should('be.visible');
      chartPoints(CHART).should('have.length', 21);
      chartPoints(CHART, 'one-neuroncore/load_static').should('have.length', 0);
      expectApiParity('store', 'bandwidth_gbps', ['one-neuroncore']);
      // The half-captured static store of the drawn scope, and only it, carries a ring.
      expect(flaggedRows('store', ['one-neuroncore'])).to.eq(1);
      cy.get(`#${CHART} circle.trn3-flag`).should('have.length', 1);
      cy.get('[data-testid="trainium3-hbm-bandwidth-notes"]').should(
        'contain',
        'The ringed point (the static store at 128 KiB) is a partial capture',
      );
      chartPoint(CHART, 'one-neuroncore/store_static', 131072).trigger('mouseenter', {
        force: true,
      });
      cy.get(TOOLTIP)
        .should('contain', 'Store (SBUF → HBM) · Static descriptors · 1 NeuronCore')
        .and('contain', 'Partial capture: the trace holds 50% of the burst');

      toggleScope('full-chip');
      chartPoints(CHART).should('have.length', 42);
      expectApiParity('store', 'mbu_pct', SCOPES);
      expect(flaggedRows('store')).to.eq(2);
      cy.get(`#${CHART} circle.trn3-flag`).should('have.length', 2);
      cy.get('[data-testid="trainium3-hbm-bandwidth-notes"]').should(
        'contain',
        'The ringed points (static stores at 128 KiB, 1 chip and 1 NeuronCore) are partial captures',
      );

      chooseOption('trainium3-hbm-access', 'Load (HBM → SBUF)');
      expectScopes(SCOPES);
      expectApiParity('load', 'mbu_pct', SCOPES);
      cy.get(`#${CHART} circle.trn3-flag`).should('have.length', 0);
      cy.get('[data-testid="trainium3-hbm-bandwidth-notes"]').should('not.contain', 'ringed');
    });

    it('hides series from the legend without moving or recolouring the others', () => {
      cy.visit(trainium3Path('hbm-bandwidth'), dismissStarModal);
      chartPoints(CHART).should('have.length', 21);
      toggleScope('full-chip');
      chartPoints(CHART).should('have.length', 42);
      cy.get(`[data-testid="${CHART}-reset-filter"]`).should('be.disabled');
      const [staticChip, hwdgeChip, swdgeChip] = seriesKeys('full-chip', 'load');

      chartPoint(CHART, 'one-neuroncore/load_static', 65536).then(($point) => {
        const before = { cx: $point.attr('cx'), fill: $point.attr('fill') };

        cy.get(legendLabel(staticChip)).click();
        cy.get(`${legendLabel(hwdgeChip)} [role="button"]`).click({ force: true });
        chartPoints(CHART).should('have.length', 28);
        chartPoints(CHART, staticChip).should('have.length', 0);
        chartPoints(CHART, hwdgeChip).should('have.length', 0);
        cy.get(legendLabel(swdgeChip)).click();
        chartPoints(CHART).should('have.length', 21);
        for (const key of seriesKeys('one-neuroncore', 'load'))
          chartPoints(CHART, key).should('have.length', 7);
        // The 100% line belongs to every series, so it stays.
        references().should('have.length', 1);
        chartPoint(CHART, 'one-neuroncore/load_static', 65536).should(($after) => {
          expect($after.attr('cx')).to.eq(before.cx);
          expect($after.attr('fill')).to.eq(before.fill);
        });
      });

      // A hidden entry comes back with a click; "Reset filter" brings back the rest.
      cy.get(legendLabel(swdgeChip)).click();
      chartPoints(CHART).should('have.length', 28);
      cy.get(`[data-testid="${CHART}-reset-filter"]`).should('be.enabled').click();
      chartPoints(CHART).should('have.length', 42);
      cy.get(`[data-testid="${CHART}-reset-filter"]`).should('be.disabled');
    });

    it('pins exact values for a 1 chip and a 1 NeuronCore point, and draws the chart on /zh', () => {
      cy.visit(trainium3Path('hbm-bandwidth'), dismissStarModal);
      chartPoints(CHART).should('have.length', 21);
      toggleScope('full-chip');
      chartPoints(CHART).should('have.length', 42);

      chartPoint(CHART, 'full-chip/load_static', 2097152).click({ force: true });
      cy.get(TOOLTIP)
        .should('have.css', 'pointer-events', 'auto')
        .and('contain', '2 MiB per copy')
        .and('contain', 'Load (HBM → SBUF) · Static descriptors · 1 chip')
        .and('contain', '4,805.8 GB/s')
        .and('contain', 'Chip bandwidth')
        .and('contain', '98.1%')
        .and('contain', 'MBU (of 4.9 TB/s)')
        .and('contain', '600.7 GB/s')
        .and('contain', '590.3–608.3 GB/s')
        .and('contain', '608.2 GB/s')
        .and('contain', 'One NeuronCore alone')
        .and('contain', '-1.2%')
        .and('contain', '128 copies, 256 MiB')
        .and('not.contain', 'Partial capture');
      // Pinned: another point under the pointer does not replace it.
      chartPoint(CHART, 'one-neuroncore/load_swdge', 65536).trigger('mouseenter', { force: true });
      cy.get(TOOLTIP)
        .should('contain', '4,805.8 GB/s')
        .and('contain', '2 MiB per copy')
        .and('not.contain', '64 KiB per copy');
      cy.get('body').type('{esc}');
      cy.get(TOOLTIP).should('have.css', 'display', 'none');

      chartPoint(CHART, 'one-neuroncore/load_swdge', 65536).click({ force: true });
      cy.get(TOOLTIP)
        .should('have.css', 'pointer-events', 'auto')
        .and('contain', '64 KiB per copy')
        .and('contain', 'Load (HBM → SBUF) · Software DGE · 1 NeuronCore')
        .and('contain', '94.8 GB/s')
        .and('contain', '15.5%')
        .and('contain', 'MBU (of 612.5 GB/s)')
        .and('contain', '94.7–94.8 GB/s')
        .and('contain', '1,024 copies, 64 MiB')
        .and('contain', '708 µs')
        .and('contain', 'DMA engines')
        .and('contain', '78.7 GB/s');
      // The 1 chip point of this mode sits at the same MBU, under this one: the pointer cannot
      // reach it, so it follows as a short card with its heading and its first value.
      cy.get(`${TOOLTIP} [data-coincident]`).should('have.length', 1);
      cy.get(`${TOOLTIP} [data-coincident="full-chip/load_swdge"]`)
        .should('contain', 'Load (HBM → SBUF) · Software DGE · 1 chip')
        .and('contain', 'Chip bandwidth')
        .and('not.contain', 'DMA engines');

      // Chinese copy is pending the translation pass: check only that the page draws the chart.
      cy.visit(trainium3Path('hbm-bandwidth', 'zh'), dismissStarModal);
      cy.get('[data-testid="trainium3-hbm-access"]').should('be.visible');
      cy.get(`[data-testid="${SCOPE_CONTROL}"] [data-slot="select-chip"]`).should('have.length', 1);
      cy.get('[data-testid="trainium3-hbm-metric"]').should('be.visible');
      chartPoints(CHART).should('have.length', 21);
      cy.get('[data-testid="chart-legend"] li label').should('have.length', 3);
      references().should('have.length', 1);
    });
  });
}
