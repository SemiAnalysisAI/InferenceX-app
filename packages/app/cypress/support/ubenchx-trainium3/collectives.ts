import { COLLECTIVES_RESULT } from '@/components/ubenchx/trainium3/collectives/result';

import {
  chartPoint,
  chartPoints,
  chooseOption,
  dismissStarModal,
  legendLabel,
  trainium3Path,
} from './common';

const SLUG = 'collectives';
const CHART = 'trainium3-collectives';
const ID = 'trainium3-collectives';
const API = '/api/v1/views/ubenchx?hardware=trainium3&test=collectives';
const TOOLTIP = `[data-chart-tooltip="${CHART}"]`;

const MIB = 1024 * 1024;
const GIB = 1024 * MIB;

type Collective = 'all-reduce' | 'all-gather' | 'reduce-scatter' | 'all-to-all';
type Metric = 'bus_bandwidth_gbps' | 'algorithm_bandwidth_gbps' | 'time_us';

interface ApiSeries {
  key: string;
  dimensions: Record<string, string>;
  rows: Record<string, number | string | boolean | null>[];
}
interface ApiChart {
  id: string;
  series: ApiSeries[];
}

const datum = (element: Element) =>
  (element as unknown as { __data__: { seriesKey: string; x: number; y: number } }).__data__;

/** The points of a series in the result module, which the page and the API both read. */
const pointsOf = (collective: Collective, key: string) =>
  COLLECTIVES_RESULT.charts
    .find((chart) => chart.id === collective)!
    .series.find((series) => series.key === key)!.rows.length;

const option = (control: string, value: string) =>
  cy.get(`[data-testid="${ID}-${control}-${value}"]`);
const toggle = (control: string, value: string) => option(control, value).click();
const checked = (control: string, values: readonly string[], all: readonly string[]) => {
  for (const value of all)
    option(control, value).should(
      'have.attr',
      'data-state',
      values.includes(value) ? 'checked' : 'unchecked',
    );
};
/** The legend lists exactly these entries, in this order. */
const expectLegend = (entries: readonly string[]) =>
  cy.get('[data-testid="chart-legend"] li label').should(($labels) => {
    expect([...$labels].map((label) => label.textContent?.trim())).to.deep.eq(entries);
  });
/** The tooltip's text without the zero-width spaces that let a file name wrap. */
const tooltipText = ($tooltip: JQuery) => $tooltip.text().replaceAll('​', '');

/**
 * The graph draws exactly these series of one API chart, and every drawn point is a row of the
 * read-only API, value for value.
 */
function expectApiParity(collective: Collective, keys: readonly string[], metric: Metric) {
  cy.request(API).then(({ body }) => {
    expect(body.params).to.deep.eq({ hardware: 'trainium3', test: SLUG });
    const charts = body.charts as ApiChart[];
    expect(charts.map((chart) => chart.id)).to.deep.eq([
      'all-reduce',
      'all-gather',
      'reduce-scatter',
      'all-to-all',
    ]);
    const chart = charts.find((entry) => entry.id === collective)!;
    let total = 0;
    for (const key of keys) {
      const series = chart.series.find((entry) => entry.key === key);
      if (!series) throw new Error(`the API has no series ${collective}/${key}`);
      total += series.rows.length;
      chartPoints(CHART, key).should(($points) => {
        const drawn = [...$points]
          .map(datum)
          .toSorted((a, b) => a.x - b.x)
          .map(({ x, y }) => [x, y]);
        expect(drawn).to.deep.eq(series.rows.map((row) => [row.message_bytes, row[metric]]));
      });
    }
    chartPoints(CHART).should('have.length', total);
  });
}

export function collectivesTests() {
  describe('Trainium3 collectives', () => {
    it('draws all-reduce at the four scales of Trainium3, as the read-only API serves it', () => {
      cy.visit(trainium3Path(SLUG), dismissStarModal);
      cy.get('meta[name="robots"]').should('have.attr', 'content').and('contain', 'noindex');
      cy.get('link[rel="alternate"][hreflang="zh-CN"]')
        .invoke('attr', 'href')
        .should('include', `/zh/ubx/trainium3/${SLUG}`);
      cy.get('[data-testid="ubenchx-test-select"]').should('contain', 'Collectives');

      // The controls, in order, with their defaults.
      cy.get(`[data-testid="${ID}-collective"]`).should('contain', 'All-reduce');
      cy.get(`[data-testid="${ID}-metric"]`).should('contain', 'Bus bandwidth (GB/s)');
      checked('scale', ['chip', 'node', 'rack', 'server'], ['chip', 'node', 'rack', 'server']);
      option('scale', 'chip').should('have.text', 'Chip (4 ranks)');
      option('scale', 'node').should('have.text', 'Node (64 ranks)');
      option('scale', 'rack').should('have.text', 'Rack (128 ranks)');
      option('scale', 'server').should('have.text', 'Server (256 ranks)');
      checked('generation', ['trainium3'], ['trainium3', 'trainium3n']);
      checked('variant', [], ['sbuf', 'paths']);
      option('variant', 'groups').should('not.exist');
      cy.get(`[data-testid="${ID}-generation-hint"]`).should('not.exist');

      cy.contains(
        'h2',
        'All-reduce bus bandwidth on Trainium3 at chip, node, rack and server scale: pre-release build, Neuron runtime 2.35+',
      )
        .should('be.visible')
        .and(
          'contain',
          'trn3.48xlarge UltraServer (4 nodes), silicon revision v2 · driver 2.x.13366.0, runtime-lib 2.x.96811.0, collectives 2.x.95106.0, tools 2.0.32995.0 · nccom-test, bf16, LNC=2, HBM buffers · 2026-11-19',
        )
        .invoke('text')
        .should('not.match', /after|before/iu);

      const keys = ['trainium3_chip', 'trainium3_1n', 'trainium3_2n_rack', 'trainium3_4n'];
      expect(keys.map((key) => pointsOf('all-reduce', key))).to.deep.eq([32, 30, 30, 30]);
      expectApiParity('all-reduce', keys, 'bus_bandwidth_gbps');
      expectLegend([
        'Chip: 505 GB/s @ 64 MiB',
        'Node: 446 GB/s @ 4 GiB',
        'Rack: 445 GB/s @ 1 GiB',
        'Server: 424 GB/s @ 1 GiB',
      ]);
      // Nothing here is a specification line, a caveated point or an open marker.
      cy.get(`#${CHART} g.trn3-reference`).should('not.exist');
      cy.get(`#${CHART} circle.trn3-flag`).should('not.exist');
      cy.get(`#${CHART} circle.trn3-open-marker`).should('not.exist');
      cy.contains(`#${CHART} text`, 'Message size (buffer bytes per rank)').should('exist');
      cy.contains(`#${CHART} text`, 'Bus bandwidth (GB/s)').should('exist');

      chartPoint(CHART, 'trainium3_chip', 64 * MIB).click({ force: true });
      cy.get(TOOLTIP)
        .should('have.css', 'pointer-events', 'auto')
        .and('contain', 'All-reduce at 64 MiB')
        .and('contain', 'Trainium3 · 1 chip')
        .and('contain', '505.2 GB/s')
        .and('contain', '336.8 GB/s')
        .and('contain', '199.26 µs')
        .and('contain', 'Mesh')
        .and('contain', 'Ranks, one replica group')
        .and('contain', 'HBM')
        .and('contain', 'Timed iterations, after 10 warm-up')
        .and('contain', 'Link between nodes: none (inside one chip).')
        .and('not.contain', 'Trainium3n ÷ Trainium3')
        .and(($tooltip) => {
          expect(tooltipText($tooltip)).to.contain(
            'Run 2026-11-19, source trn3_48xlarge_rev2_2026-11-19_prerelease_intrachip_cc.csv',
          );
        });
      cy.get('body').type('{esc}');
      chartPoint(CHART, 'trainium3_4n', GIB).click({ force: true });
      cy.get(TOOLTIP)
        .should('contain', 'All-reduce at 1 GiB')
        .and('contain', 'Trainium3 · 1 server (UltraServer), 4 nodes')
        .and('contain', '424.0 GB/s')
        .and('contain', '5,045.39 µs')
        .and('contain', 'Hier')
        .and('contain', '256')
        .and('contain', 'Link between nodes: NeuronLink, two racks.')
        .and('contain', 'EFA transmit over the whole sweep');
      cy.get('body').type('{esc}');

      cy.get(`[data-testid="trainium3-${SLUG}-notes"]`)
        .should('contain', 'Bus bandwidth is the nccl-tests figure that nccom-test reports')
        .and('contain', '4 ranks on one chip, 64 on one node, 128 on the two nodes of one rack')
        .and('contain', 'Here the library switches to RDH at 128 MiB and to Ring at 384 MiB')
        .and('not.contain', 'Not drawn here');
      cy.get(`[data-testid="${ID}-missing"]`).should('not.exist');
      cy.get(`[data-testid="trainium3-${SLUG}-sources"] a`)
        .should('have.length', 6)
        .each(($link, index) => {
          expect($link.attr('href')).to.equal(COLLECTIVES_RESULT.metadata.sources[index].url);
        });
    });

    it('switches the collective and the y axis, and says which runs have no line', () => {
      cy.visit(trainium3Path(SLUG), dismissStarModal);
      chartPoints(CHART).should('have.length', 122);

      chooseOption(`${ID}-collective`, 'All-gather');
      cy.contains(
        'h2',
        'All-gather bus bandwidth on Trainium3 at chip, node, rack and server',
      ).should('be.visible');
      cy.contains(`#${CHART} text`, 'Message size (output bytes)').should('exist');
      expectApiParity(
        'all-gather',
        ['trainium3_chip', 'trainium3_1n', 'trainium3_2n_rack', 'trainium3_4n'],
        'bus_bandwidth_gbps',
      );
      cy.get(legendLabel('trainium3_chip')).should('have.text', 'Chip: 423 GB/s @ 512 MiB');

      chooseOption(`${ID}-collective`, 'Reduce-scatter');
      cy.contains(`#${CHART} text`, 'Message size (input bytes)').should('exist');
      expectApiParity(
        'reduce-scatter',
        ['trainium3_chip', 'trainium3_1n', 'trainium3_2n_rack', 'trainium3_4n'],
        'bus_bandwidth_gbps',
      );
      cy.get(legendLabel('trainium3_chip')).should('have.text', 'Chip: 530 GB/s @ 256 MiB');

      // All-to-all failed at every size on four nodes: no line, no legend entry, one sentence.
      chooseOption(`${ID}-collective`, 'All-to-all');
      cy.contains(
        'h2',
        'All-to-all bus bandwidth on Trainium3 at chip, node and rack scale: pre-release build, Neuron runtime 2.35+',
      ).should('be.visible');
      expectApiParity(
        'all-to-all',
        ['trainium3_chip', 'trainium3_1n', 'trainium3_2n_rack'],
        'bus_bandwidth_gbps',
      );
      expectLegend([
        'Chip: 294 GB/s @ 2 GiB',
        'Node: 32.6 GB/s @ 2 GiB',
        'Rack: 30.8 GB/s @ 64 MiB',
      ]);
      cy.get(`[data-testid="${ID}-missing"]`).should(
        'have.text',
        'Not drawn here: Server (failed at all 24 sizes).',
      );
      // One rank per node is offered for all-to-all only, and reaches the EFA run with the paths.
      checked('variant', [], ['sbuf', 'paths', 'groups']);
      toggle('variant', 'paths');
      cy.get(`[data-testid="${ID}-variant-hint"]`).should(
        'have.text',
        'Across racks, all-to-all ran only with one rank per node.',
      );
      toggle('variant', 'groups');
      cy.get(`[data-testid="${ID}-variant-hint"]`).should('not.exist');
      expectApiParity(
        'all-to-all',
        [
          'trainium3_chip',
          'trainium3_1n',
          'trainium3_2n_rack',
          'trainium3_2n_rack_g2',
          'trainium3_2n_efa_g2',
        ],
        'bus_bandwidth_gbps',
      );
      cy.get(legendLabel('trainium3_2n_rack_g2')).should(
        'have.text',
        'Rack, 2-rank groups: 78.7 GB/s @ 4 MiB',
      );
      cy.get(legendLabel('trainium3_2n_efa_g2')).should(
        'have.text',
        'Cross-rack EFA, 2-rank groups: 7.23 GB/s @ 4 MiB',
      );
      cy.get(`#${CHART} circle.trn3-open-marker`).should('have.length', 30 + 29);
      cy.get(`[data-testid="${ID}-missing"]`).should(
        'have.text',
        'Not drawn here: Cross-rack NeuronLink (failed at all 25 sizes); Cross-rack NeuronLink, 2-rank groups (failed at all 30 sizes); Cross-rack EFA (failed at all 25 sizes); Server (failed at all 24 sizes); Server, 4-rank groups (failed at all 30 sizes).',
      );
      cy.get(`[data-testid="${ID}-state-note"]`)
        .should('contain', 'compare a grouped line only with another grouped line')
        .and('contain', 'Over EFA the grouped run went up to 2 GiB and peaks at 7.23 GB/s')
        .and('contain', 'over the NeuronLink cable between peer nodes');
      chartPoint(CHART, 'trainium3_2n_efa_g2', 2 * GIB).click({ force: true });
      cy.get(TOOLTIP)
        .should('contain', 'All-to-all at 2 GiB')
        .and('contain', 'Trainium3 · 2 nodes in different racks (not peers)')
        .and('contain', 'Ranks, 64 groups of 2')
        .and('contain', 'Link between nodes: EFA, cross-rack between non-peers.')
        .and('contain', 'Largest size with a result: 4 GiB was requested as well and left none.');
      cy.get('body').type('{esc}');
      // The grouping caveat stays when only the rack-scale grouped line is drawn.
      toggle('variant', 'paths');
      cy.get(legendLabel('trainium3_2n_rack_g2')).should('exist');
      cy.get(legendLabel('trainium3_2n_efa_g2')).should('not.exist');
      cy.get(`[data-testid="${ID}-state-note"]`)
        .should('contain', 'compare a grouped line only with another grouped line')
        .and('not.contain', 'Over EFA the grouped run');
      toggle('variant', 'paths');
      toggle('variant', 'groups');
      toggle('variant', 'paths');

      // Latency: the lowest time in the legend, a logarithmic axis, the same rows.
      chooseOption(`${ID}-collective`, 'All-reduce');
      chooseOption(`${ID}-metric`, 'Latency (µs)');
      cy.contains(
        'h2',
        'All-reduce latency on Trainium3 at chip, node, rack and server scale',
      ).should('be.visible');
      cy.contains(`#${CHART} text`, 'Average time per collective (µs, log scale)').should('exist');
      expectApiParity(
        'all-reduce',
        ['trainium3_chip', 'trainium3_1n', 'trainium3_2n_rack', 'trainium3_4n'],
        'time_us',
      );
      expectLegend([
        'Chip: 3.96 µs @ 16 B',
        'Node: 7.14 µs @ 32 B',
        'Rack: 13.83 µs @ 32 B',
        'Server: 22.81 µs @ 8 B',
      ]);
      cy.get(`[data-testid="trainium3-${SLUG}-notes"]`)
        .should('contain', 'Latency is the average time of one collective over 50 timed iterations')
        .and('not.contain', 'Bus bandwidth is the nccl-tests figure');
      chooseOption(`${ID}-metric`, 'Algorithm bandwidth (GB/s)');
      cy.contains('h2', 'All-reduce algorithm bandwidth on Trainium3').should('be.visible');
      expectApiParity(
        'all-reduce',
        ['trainium3_chip', 'trainium3_1n', 'trainium3_2n_rack', 'trainium3_4n'],
        'algorithm_bandwidth_gbps',
      );
      cy.get(legendLabel('trainium3_chip')).should('have.text', 'Chip: 337 GB/s @ 64 MiB');
    });

    it('narrows the scales, adds SBUF and the cross-rack paths, and compares the generations', () => {
      cy.visit(trainium3Path(SLUG), dismissStarModal);
      chartPoints(CHART).should('have.length', 122);

      // One chip with its SBUF run: the earlier intra-chip comparison.
      toggle('scale', 'node');
      toggle('scale', 'rack');
      toggle('scale', 'server');
      checked('scale', ['chip'], ['chip', 'node', 'rack', 'server']);
      // The last checked scale stays checked.
      option('scale', 'chip')
        .should('have.attr', 'title', 'One scale always stays checked')
        .click();
      checked('scale', ['chip'], ['chip', 'node', 'rack', 'server']);
      toggle('variant', 'sbuf');
      cy.contains(
        'h2',
        'All-reduce bus bandwidth on Trainium3 at chip scale: pre-release build, Neuron runtime 2.35+',
      )
        .should('be.visible')
        .and('contain', 'HBM and SBUF buffers');
      expectApiParity(
        'all-reduce',
        ['trainium3_chip', 'trainium3_chip_sbuf'],
        'bus_bandwidth_gbps',
      );
      expectLegend(['Chip: 505 GB/s @ 64 MiB', 'Chip, SBUF: 222 GB/s @ 6 MiB']);
      cy.get(`#${CHART} circle.trn3-open-marker`).should('have.length', 18);
      cy.get('[data-testid="chart-legend"] [data-testid="legend-line-swatch"]').should(
        'have.length',
        2,
      );
      cy.get(`[data-testid="${ID}-state-note"]`).should(
        'contain',
        'On one chip the run script also requests 24 MiB',
      );
      chartPoint(CHART, 'trainium3_chip_sbuf', 16 * MIB).click({ force: true });
      cy.get(TOOLTIP)
        .should('contain', 'All-reduce at 16 MiB')
        .and('contain', 'SBUF (--sb2sb)')
        .and('contain', '194.2 GB/s')
        .and('contain', 'Largest size with a result: 24 MiB was requested as well and left none.');
      cy.get('body').type('{esc}');
      // SBUF on one node as well, on both generations.
      toggle('scale', 'node');
      cy.get(legendLabel('trainium3_1n_sbuf')).should('have.text', 'Node, SBUF: 85.6 GB/s @ 4 MiB');
      toggle('variant', 'sbuf');

      // The two nodes of a rack against two nodes in different racks: the earlier link comparison.
      toggle('scale', 'rack');
      toggle('scale', 'chip');
      toggle('scale', 'node');
      toggle('variant', 'paths');
      expectApiParity(
        'all-reduce',
        ['trainium3_2n_rack', 'trainium3_2n_cable', 'trainium3_2n_efa'],
        'bus_bandwidth_gbps',
      );
      expectLegend([
        'Rack: 445 GB/s @ 1 GiB',
        'Cross-rack NeuronLink: 402 GB/s @ 512 MiB',
        'Cross-rack EFA: 267 GB/s @ 2 GiB',
      ]);
      cy.contains('h2', 'All-reduce bus bandwidth on Trainium3 at rack scale').should('be.visible');
      toggle('variant', 'paths');

      // Trainium3 against Trainium3n at every scale: Trainium3n is dashed and has no chip run.
      toggle('scale', 'chip');
      toggle('scale', 'node');
      toggle('scale', 'server');
      toggle('generation', 'trainium3n');
      cy.contains(
        'h2',
        'All-reduce bus bandwidth on Trainium3 and Trainium3n at chip, node, rack and server scale: pre-release builds',
      )
        .should('be.visible')
        .and('contain', 'Trainium3n (trn3n.48xlarge): driver 2.x.13454.0')
        .and('contain', '2026-11-24');
      cy.get(`[data-testid="${ID}-generation-hint"]`).should(
        'have.text',
        'Trainium3n has no chip-scale run.',
      );
      expectApiParity(
        'all-reduce',
        [
          'trainium3_chip',
          'trainium3_1n',
          'trainium3n_1n',
          'trainium3_2n_rack',
          'trainium3n_2n_rack',
          'trainium3_4n',
          'trainium3n_4n',
        ],
        'bus_bandwidth_gbps',
      );
      expectLegend([
        'Trainium3 chip: 505 GB/s @ 64 MiB',
        'Trainium3 node: 446 GB/s @ 4 GiB',
        'Trainium3n node: 556 GB/s @ 512 MiB',
        'Trainium3 rack: 445 GB/s @ 1 GiB',
        'Trainium3n rack: 561 GB/s @ 512 MiB',
        'Trainium3 server: 424 GB/s @ 1 GiB',
        'Trainium3n server: 525 GB/s @ 1 GiB',
      ]);
      cy.get('[data-testid="chart-legend"] [data-testid="legend-line-swatch"]').should(
        'have.length',
        7,
      );
      cy.get(`[data-testid="${ID}-missing"]`).should(
        'have.text',
        'Not drawn here: Trainium3n chip (not run).',
      );
      cy.get(`[data-testid="${ID}-state-note"]`).should(
        'contain',
        'ran different pre-release Neuron builds on different UltraServers',
      );
      chartPoint(CHART, 'trainium3n_1n', 512 * MIB).click({ force: true });
      cy.get(TOOLTIP)
        .should('contain', 'All-reduce at 512 MiB')
        .and('contain', 'Trainium3n · 1 node')
        .and('contain', '556.4 GB/s')
        .and('contain', '1,899.48 µs')
        .and('contain', 'Kangaring')
        .and('contain', 'Trainium3n ÷ Trainium3 bus bandwidth')
        .and('contain', '1.26×')
        .and(($tooltip) => {
          expect(tooltipText($tooltip)).to.contain(
            'Run 2026-11-24, source trn3n_48xlarge_rev2_2026-11-24_internode_cc.csv',
          );
        });
      cy.get('body').type('{esc}');

      // A legend entry hides its series, and the reset brings it back.
      cy.get(legendLabel('trainium3_chip')).click();
      chartPoints(CHART, 'trainium3_chip').should('have.length', 0);
      chartPoints(CHART).should('have.length', 212 - 32);
      cy.get(`[data-testid="${CHART}-reset-filter"]`).click();
      chartPoints(CHART).should('have.length', 212);

      // Trainium3n alone, then with only the chip scale: nothing was measured.
      toggle('generation', 'trainium3');
      cy.contains(
        'h2',
        'All-reduce bus bandwidth on Trainium3n at node, rack and server scale: pre-release build',
      )
        .should('be.visible')
        .invoke('text')
        .should('not.contain', 'Neuron runtime 2.35+');
      expectApiParity(
        'all-reduce',
        ['trainium3n_1n', 'trainium3n_2n_rack', 'trainium3n_4n'],
        'bus_bandwidth_gbps',
      );
      toggle('scale', 'node');
      toggle('scale', 'rack');
      toggle('scale', 'server');
      cy.get(`#${CHART}`).should('not.exist');
      cy.get(`[data-testid="${ID}-empty"]`)
        .should('be.visible')
        .and('contain', 'All-reduce bus bandwidth on Trainium3n')
        .and('contain', 'Nothing was measured for this selection')
        .and('contain', 'Not drawn here: Chip (not run).');
      toggle('scale', 'node');
      expectApiParity('all-reduce', ['trainium3n_1n'], 'bus_bandwidth_gbps');
    });

    it('draws the chart on /zh and on a phone-width screen', () => {
      // Chinese copy is pending the translation pass: check only that the page draws the chart.
      cy.visit(trainium3Path(SLUG, 'zh'), dismissStarModal);
      cy.get(`[data-testid="${ID}-collective"]`).should('be.visible');
      cy.get(`[data-testid="${ID}-scale"]`).should('be.visible');
      cy.get(`[data-testid="${ID}-metric"]`).should('be.visible');
      cy.get(`[data-testid="${ID}-generation"]`).should('be.visible');
      chartPoints(CHART).should('have.length', 122);
      cy.get('[data-testid="chart-legend"] li label').should('have.length', 4);
      toggle('generation', 'trainium3n');
      chartPoints(CHART).should('have.length', 212);

      cy.viewport(390, 760);
      cy.visit(trainium3Path(SLUG), dismissStarModal);
      chartPoints(CHART).should('have.length', 122);
      cy.get(`[data-testid="${ID}-scale"]`).scrollIntoView().should('be.visible');
      toggle('scale', 'chip');
      chartPoints(CHART).should('have.length', 90);
      cy.document().then((document) => {
        // Nothing makes the page scroll sideways.
        expect(document.documentElement.scrollWidth).to.be.at.most(
          document.documentElement.clientWidth,
        );
      });
    });
  });
}
