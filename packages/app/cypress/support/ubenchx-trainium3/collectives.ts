import { COLLECTIVES_RESULT } from '@/components/ubenchx/trainium3/collectives/result';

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

const SLUG = 'collectives';
const CHART = 'trainium3-collectives';
const ID = 'trainium3-collectives';
const API = '/api/v1/views/ubenchx?hardware=trainium3&test=collectives';
const TOOLTIP = `[data-chart-tooltip="${CHART}"]`;

const MIB = 1024 * 1024;
const GIB = 1024 * MIB;

type Collective = 'all-gather' | 'all-reduce' | 'reduce-scatter' | 'all-to-all';
type Metric = 'bus_bandwidth_gbps' | 'time_us';

interface ApiSeries {
  key: string;
  dimensions: Record<string, string>;
  rows: Record<string, number | string | boolean | null>[];
}
interface ApiChart {
  id: string;
  series: ApiSeries[];
}
interface ApiRun {
  collective: string;
  series: string;
  generation: string;
  configuration: string;
  buffer: string;
  replica_groups: string;
  sizes_passed: number;
  world_size_comparison: boolean;
  two_node_comparison: boolean;
}

const COMPARISON_COLUMN = {
  'World size': 'world_size_comparison',
  '2-node connection': 'two_node_comparison',
} as const;
type Comparison = keyof typeof COMPARISON_COLUMN;

const datum = (element: Element) =>
  (element as unknown as { __data__: { seriesKey: string; x: number; y: number } }).__data__;

/** The points of a series in the result module, which the page and the API both read. */
const pointsOf = (collective: Collective, key: string) =>
  COLLECTIVES_RESULT.charts
    .find((chart) => chart.id === collective)!
    .series.find((series) => series.key === key)!.rows.length;

const TRAY_CONTROL = `${ID}-tray`;
const TRAYS = {
  trainium3: 'Trainium3 (dual switch plane)',
  trainium3n: 'Trainium3n (single switch plane)',
} as const;
type Tray = keyof typeof TRAYS;
/** Adds or removes one switch tray in the Switch tray dropdown. */
const toggleTray = (tray: Tray) => toggleMultiSelectOption(TRAY_CONTROL, tray);
/** The Switch tray dropdown shows one chip per selected tray, Trainium3 first. */
const expectTrays = (trays: readonly Tray[]) =>
  expectSelected(
    TRAY_CONTROL,
    trays.map((tray) => TRAYS[tray]),
  );
/** The choices the Comparison type select offers, and the one it shows. */
function expectComparisonOptions(shown: Comparison, offered: readonly Comparison[]) {
  cy.get(`[data-testid="${ID}-comparison"]`).should('contain', shown).click();
  cy.get('[role="option"]').should(($options) => {
    expect([...$options].map((entry) => entry.textContent?.trim())).to.deep.eq(offered);
  });
  cy.get('body').type('{esc}');
  cy.get('[role="option"]').should('not.exist');
}
/** The legend lists exactly these entries, in this order, and none quotes a value. */
const expectLegend = (entries: readonly string[]) =>
  cy.get('[data-testid="chart-legend"] li label').should(($labels) => {
    const labels = [...$labels].map((label) => label.textContent?.trim() ?? '');
    expect(labels).to.deep.eq(entries);
    for (const label of labels) expect(label).not.to.match(/GB\/s|µs|@/u);
  });
/** The tooltip's text without the zero-width spaces that let a file name wrap. */
const tooltipText = ($tooltip: JQuery) => $tooltip.text().replaceAll('​', '');

/**
 * The graph draws exactly these series of one API chart, they are the sweeps the API's `runs`
 * table marks for the comparison and the selected switch trays, and every drawn point is a row of
 * the read-only API, value for value. With both switch trays selected a sweep is drawn only when
 * the same job (configuration, buffer and replica grouping) has a result on both.
 */
function expectApiParity(
  collective: Collective,
  comparison: Comparison,
  generations: readonly string[],
  keys: readonly string[],
  metric: Metric,
) {
  cy.request(API).then(({ body }) => {
    expect(body.params).to.deep.eq({ hardware: 'trainium3', test: SLUG });
    const charts = body.charts as ApiChart[];
    expect(charts.map((chart) => chart.id)).to.deep.eq([
      'all-gather',
      'all-reduce',
      'reduce-scatter',
      'all-to-all',
    ]);
    const runs = (body.tables as { id: string; rows: ApiRun[] }[]).find(
      (table) => table.id === 'runs',
    )!.rows;
    const measured = runs.filter(
      (run) =>
        run.collective === collective &&
        generations.includes(run.generation) &&
        run[COMPARISON_COLUMN[comparison]] &&
        run.sizes_passed > 0,
    );
    const job = (run: ApiRun) => `${run.configuration}/${run.buffer}/${run.replica_groups}`;
    expect(
      measured
        .filter((run) =>
          generations.every((generation) =>
            measured.some((other) => other.generation === generation && job(other) === job(run)),
          ),
        )
        .map((run) => run.series),
    ).to.deep.eq(keys);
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

const WORLD_SIZES = [
  'trainium3_lnc_sbuf',
  'trainium3_chip',
  'trainium3_1n',
  'trainium3_2n_rack',
  'trainium3_4n',
];
const FROM_CHIP = WORLD_SIZES.slice(1);
const CONNECTIONS = ['trainium3_2n_rack', 'trainium3_2n_cable', 'trainium3_2n_efa'];

export function collectivesTests() {
  describe('Trainium3 collectives', () => {
    it('draws all-gather by world size on Trainium3, as the read-only API serves it', () => {
      cy.visit(trainium3Path(SLUG), dismissStarModal);
      cy.get('meta[name="robots"]').should('have.attr', 'content').and('contain', 'noindex');
      cy.get('link[rel="alternate"][hreflang="zh-CN"]')
        .invoke('attr', 'href')
        .should('include', `/zh/ubx/trainium3/${SLUG}`);
      cy.get('[data-testid="ubenchx-test-select"]').should('contain', 'Collectives');

      // The four controls with their defaults, and no other control.
      cy.get(`[data-testid="${ID}-collective"]`).should('contain', 'All-gather');
      cy.get(`[data-testid="${ID}-comparison"]`).should('contain', 'World size');
      cy.get(`[data-testid="${ID}-metric"]`).should('contain', 'Bus bandwidth (GB/s)');
      // Switch tray is a multi-select dropdown: a chip per selected tray, both trays in its list.
      cy.get(`label[for="${TRAY_CONTROL}"]`).should('have.text', 'Switch tray');
      expectTrays(['trainium3']);
      openMultiSelect(TRAY_CONTROL);
      cy.get('[role="listbox"]').should('have.attr', 'aria-multiselectable', 'true');
      cy.get('[role="option"]').should(($options) => {
        expect([...$options].map((entry) => entry.textContent?.trim())).to.deep.eq(
          Object.values(TRAYS),
        );
        expect([...$options].map((entry) => entry.getAttribute('aria-selected'))).to.deep.eq([
          'true',
          'false',
        ]);
      });
      cy.get('body').type('{esc}');
      cy.get('[role="option"]').should('not.exist');
      cy.get(`[data-testid="${ID}-tray-hint"]`).should('not.exist');
      expectComparisonOptions('World size', ['World size', '2-node connection']);
      for (const absent of ['scale', 'generation', 'variant'])
        cy.get(`[data-testid="${ID}-${absent}"]`).should('not.exist');
      // The y axis offers bus bandwidth and latency only.
      cy.get(`[data-testid="${ID}-metric"]`).click();
      cy.get('[role="option"]').should(($options) => {
        expect([...$options].map((entry) => entry.textContent?.trim())).to.deep.eq([
          'Bus bandwidth (GB/s)',
          'Latency (µs)',
        ]);
      });
      cy.get('body').type('{esc}');

      cy.contains(
        'h2',
        'All-gather bus bandwidth by world size on Trainium3: pre-release build, Neuron runtime 2.35+',
      )
        .should('be.visible')
        .and(
          'contain',
          'trn3.48xlarge UltraServer (4 nodes), silicon revision v2 · driver 2.x.13366.0, runtime-lib 2.x.96811.0, collectives 2.x.95106.0, tools 2.0.32995.0 · nccom-test, bf16, LNC=2, HBM buffers · 2026-11-19 · Intra-LNC: nisa.sendrecv kernel, Neuron SDK 2.33 container, NKI 0.7, 2026-11-11',
        )
        .invoke('text')
        .should('not.match', /after|before/iu);

      expect(WORLD_SIZES.map((key) => pointsOf('all-gather', key))).to.deep.eq([
        11, 32, 26, 25, 24,
      ]);
      expectApiParity('all-gather', 'World size', ['trainium3'], WORLD_SIZES, 'bus_bandwidth_gbps');
      expectLegend([
        'Intra-LNC (2 ranks)',
        'Chip (4 ranks)',
        'Node (64 ranks)',
        'Rack (128 ranks)',
        'Server (256 ranks)',
      ]);
      // Nothing here is a specification line, a caveated point or an open marker.
      cy.get(`#${CHART} g.trn3-reference`).should('not.exist');
      cy.get(`#${CHART} circle.trn3-flag`).should('not.exist');
      cy.get(`#${CHART} circle.trn3-open-marker`).should('not.exist');
      cy.contains(`#${CHART} text`, 'Message size (output bytes)').should('exist');
      cy.contains(`#${CHART} text`, 'Bus bandwidth (GB/s)').should('exist');

      // The intra-LNC exchange: twice the bytes one NeuronCore sends, and its own kind of run.
      chartPoint(CHART, 'trainium3_lnc_sbuf', 28 * MIB).click({ force: true });
      cy.get(TOOLTIP)
        .should('have.css', 'pointer-events', 'auto')
        .and('contain', 'All-gather at 28 MiB')
        .and('contain', 'Trainium3 · 2 NeuronCores of 1 logical NeuronCore')
        .and('contain', '572.4 GB/s')
        .and('contain', 'Median time per operation')
        .and('contain', '25.65 µs')
        .and('contain', 'Sent by each NeuronCore')
        .and('contain', '14 MiB')
        .and('contain', 'Ranks (physical NeuronCores)')
        .and('contain', 'SBUF tiles')
        .and('contain', 'nisa.sendrecv, standard DMA')
        .and('contain', 'Observations, each 64 operations with the first 8 discarded')
        .and(
          'contain',
          'Not an nccom-test run: an NKI kernel timed by the device profiler, on the Neuron SDK 2.33 container, NKI 0.7.',
        )
        .and('not.contain', 'Algorithm picked by the library')
        .and('not.contain', 'Timed iterations')
        .and(($tooltip) => {
          expect(tooltipText($tooltip)).to.contain(
            'Run 2026-11-11, source trn3_48xlarge_rev2_2026-11-11_lnc2_comm_8_14MiB.csv',
          );
        });
      cy.get('body').type('{esc}');
      chartPoint(CHART, 'trainium3_chip', 512 * MIB).click({ force: true });
      cy.get(TOOLTIP)
        .should('contain', 'All-gather at 512 MiB')
        .and('contain', 'Trainium3 · 1 chip')
        .and('contain', '422.9 GB/s')
        .and('contain', '563.9 GB/s')
        .and('contain', '952.14 µs')
        .and('contain', 'RDH')
        .and('contain', 'Ranks, one replica group')
        .and('contain', 'HBM')
        .and('contain', 'Timed iterations, after 10 warm-up')
        .and('contain', 'Link between nodes: none (inside one chip).')
        .and('not.contain', 'Trainium3n ÷ Trainium3')
        .and(($tooltip) => {
          expect(tooltipText($tooltip)).to.contain(
            'Run 2026-11-19, source trn3_48xlarge_rev2_2026-11-19_prerelease_intrachip_cc_ext.csv',
          );
        });
      cy.get('body').type('{esc}');
      chartPoint(CHART, 'trainium3_4n', 4 * GIB).click({ force: true });
      cy.get(TOOLTIP)
        .should('contain', 'All-gather at 4 GiB')
        .and('contain', 'Trainium3 · 1 server (UltraServer), 4 nodes')
        .and('contain', '433.3 GB/s')
        .and('contain', '9,873.24 µs')
        .and('contain', 'Hier')
        .and('contain', '256')
        .and('contain', 'Link between nodes: NeuronLink, two racks.')
        .and('contain', 'EFA transmit over the whole sweep');
      cy.get('body').type('{esc}');

      cy.get(`[data-testid="trainium3-${SLUG}-notes"]`)
        .should('contain', 'Bus bandwidth is the nccl-tests figure that nccom-test reports')
        .and('contain', '4 ranks on one chip, 64 on one node, 128 on the two nodes of one rack')
        .and('contain', 'Here it moves to RDH at 1 MiB and to Ring at 4 GiB')
        .and('not.contain', 'A legend entry gives')
        .and('not.contain', 'No line here')
        .and('not.contain', 'Not run on');
      cy.get(`[data-testid="${ID}-intra-lnc-note"]`)
        .should('contain', 'The Intra-LNC line is not an nccom-test run')
        .and('contain', 'which is the bus bandwidth formula with n = 2')
        .and('contain', 'It ends at 14 MiB per NeuronCore')
        .find('a')
        .should('have.text', 'Intra-LNC Communication')
        .and('have.attr', 'href', '/ubx/trainium3/intra-lnc-communication');
      cy.get(`[data-testid="${ID}-missing"]`).should('not.exist');
      cy.get(`[data-testid="${ID}-left-out"]`).should('not.exist');
      cy.get(`[data-testid="trainium3-${SLUG}-sources"] a`)
        .should('have.length', 8)
        .each(($link, index) => {
          expect($link.attr('href')).to.equal(COLLECTIVES_RESULT.metadata.sources[index].url);
        });
    });

    it('switches the collective and the y axis, and says which runs have no line', () => {
      cy.visit(trainium3Path(SLUG), dismissStarModal);
      chartPoints(CHART).should('have.length', 118);

      // The intra-LNC exchange is an all-gather; the other collectives start at one chip.
      chooseOption(`${ID}-collective`, 'All-reduce');
      cy.contains('h2', 'All-reduce bus bandwidth by world size on Trainium3')
        .should('be.visible')
        .invoke('text')
        .should('not.contain', 'Intra-LNC');
      cy.contains(`#${CHART} text`, 'Message size (buffer bytes per rank)').should('exist');
      expectApiParity('all-reduce', 'World size', ['trainium3'], FROM_CHIP, 'bus_bandwidth_gbps');
      expectLegend(['Chip (4 ranks)', 'Node (64 ranks)', 'Rack (128 ranks)', 'Server (256 ranks)']);
      cy.get(`[data-testid="${ID}-intra-lnc-note"]`).should('not.exist');
      cy.get(`[data-testid="trainium3-${SLUG}-notes"]`).should(
        'contain',
        'Here the library switches to RDH at 128 MiB and to Ring at 384 MiB',
      );

      chooseOption(`${ID}-collective`, 'Reduce-scatter');
      cy.contains(`#${CHART} text`, 'Message size (input bytes)').should('exist');
      expectApiParity(
        'reduce-scatter',
        'World size',
        ['trainium3'],
        FROM_CHIP,
        'bus_bandwidth_gbps',
      );

      // All-to-all failed at every size on four nodes: no line, no legend entry, one sentence.
      chooseOption(`${ID}-collective`, 'All-to-all');
      cy.contains(
        'h2',
        'All-to-all bus bandwidth by world size on Trainium3: pre-release build, Neuron runtime 2.35+',
      ).should('be.visible');
      expectApiParity(
        'all-to-all',
        'World size',
        ['trainium3'],
        ['trainium3_chip', 'trainium3_1n', 'trainium3_2n_rack'],
        'bus_bandwidth_gbps',
      );
      expectLegend(['Chip (4 ranks)', 'Node (64 ranks)', 'Rack (128 ranks)']);
      cy.get(`[data-testid="${ID}-missing"]`).should(
        'have.text',
        'No line here, because every requested size failed: Server (256 ranks).',
      );

      // Between two nodes, all-to-all ran across racks only with one rank per node, over EFA.
      chooseOption(`${ID}-comparison`, '2-node connection');
      cy.contains(
        'h2',
        'All-to-all bus bandwidth by 2-node connection on Trainium3: pre-release build, Neuron runtime 2.35+',
      ).should('be.visible');
      expectApiParity(
        'all-to-all',
        '2-node connection',
        ['trainium3'],
        ['trainium3_2n_rack', 'trainium3_2n_rack_g2', 'trainium3_2n_efa_g2'],
        'bus_bandwidth_gbps',
      );
      expectLegend([
        'Same-rack NeuronLink',
        'Same-rack NeuronLink, 2-rank groups',
        'Cross-rack EFA, 2-rank groups',
      ]);
      cy.get(`#${CHART} circle.trn3-open-marker`).should('have.length', 30 + 29);
      cy.get(`[data-testid="${ID}-missing"]`).should(
        'have.text',
        'No line here, because every requested size failed: Cross-rack NeuronLink; Cross-rack NeuronLink, 2-rank groups; Cross-rack EFA.',
      );
      cy.get(`[data-testid="${ID}-state-note"]`)
        .should('contain', 'compare a grouped line only with another grouped line')
        .and('contain', 'Over EFA the grouped run went up to 2 GiB and peaks at 7.23 GB/s');
      chartPoint(CHART, 'trainium3_2n_efa_g2', 2 * GIB).click({ force: true });
      cy.get(TOOLTIP)
        .should('contain', 'All-to-all at 2 GiB')
        .and('contain', 'Trainium3 · 2 nodes in different racks (not peers)')
        .and('contain', 'Ranks, 64 groups of 2')
        .and('contain', 'Link between nodes: EFA, cross-rack between non-peers.')
        .and('contain', 'Largest size with a result: 4 GiB was requested as well and left none.');
      cy.get('body').type('{esc}');

      // Latency: a logarithmic axis, the same rows, and the intra-LNC time from the profiler.
      chooseOption(`${ID}-collective`, 'All-gather');
      chooseOption(`${ID}-comparison`, 'World size');
      chooseOption(`${ID}-metric`, 'Latency (µs)');
      cy.contains('h2', 'All-gather latency by world size on Trainium3').should('be.visible');
      cy.contains(`#${CHART} text`, 'Average time per collective (µs, log scale)').should('exist');
      expectApiParity('all-gather', 'World size', ['trainium3'], WORLD_SIZES, 'time_us');
      expectLegend([
        'Intra-LNC (2 ranks)',
        'Chip (4 ranks)',
        'Node (64 ranks)',
        'Rack (128 ranks)',
        'Server (256 ranks)',
      ]);
      cy.get(`[data-testid="trainium3-${SLUG}-notes"]`)
        .should('contain', 'Latency is the average time of one collective over 50 timed iterations')
        .and('not.contain', 'Bus bandwidth is the nccl-tests figure');
      chartPoint(CHART, 'trainium3_lnc_sbuf', 1024).click({ force: true });
      cy.get(TOOLTIP)
        .should('contain', 'All-gather at 1 KiB')
        .and('contain', '1.84 µs')
        .and('contain', '512 B');
      cy.get('body').type('{esc}');
    });

    it('compares the connections between two nodes, and the two switch trays on the jobs both ran', () => {
      cy.visit(trainium3Path(SLUG), dismissStarModal);
      chartPoints(CHART).should('have.length', 118);

      // The same 128-rank job on two nodes, by what joins them.
      chooseOption(`${ID}-comparison`, '2-node connection');
      cy.contains(
        'h2',
        'All-gather bus bandwidth by 2-node connection on Trainium3: pre-release build, Neuron runtime 2.35+',
      )
        .should('be.visible')
        .invoke('text')
        .should('not.contain', 'Intra-LNC');
      expectApiParity(
        'all-gather',
        '2-node connection',
        ['trainium3'],
        CONNECTIONS,
        'bus_bandwidth_gbps',
      );
      expectLegend(['Same-rack NeuronLink', 'Cross-rack NeuronLink', 'Cross-rack EFA']);
      cy.get(`[data-testid="${ID}-intra-lnc-note"]`).should('not.exist');
      cy.get(`[data-testid="trainium3-${SLUG}-notes"]`)
        .should('contain', 'Every line is the same 128-rank job on two nodes')
        .and('not.contain', 'Each world size from chip to server');
      chartPoint(CHART, 'trainium3_2n_efa', 4 * GIB).click({ force: true });
      cy.get(TOOLTIP)
        .should('contain', 'All-gather at 4 GiB')
        .and('contain', 'Trainium3 · 2 nodes in different racks (not peers)')
        .and('contain', '271.8 GB/s')
        .and('contain', 'Link between nodes: EFA, cross-rack between non-peers.')
        .and('contain', 'EFA transmit over the whole sweep');
      cy.get('body').type('{esc}');

      // Both switch trays: Trainium3n ran a subset of the Trainium3 jobs, so the graph keeps to
      // what both ran. Between two nodes that is the same-rack job alone, which is no comparison:
      // the control offers World size only and the graph draws it.
      toggleTray('trainium3n');
      expectTrays(['trainium3', 'trainium3n']);
      expectComparisonOptions('World size', ['World size']);
      cy.get(`[data-testid="${ID}-tray-hint"]`).should(
        'have.text',
        'Both selected: World size only, with the jobs both ran: node, rack and server.',
      );
      cy.contains(
        'h2',
        'All-gather bus bandwidth by world size on Trainium3 and Trainium3n: pre-release builds',
      )
        .should('be.visible')
        .and('contain', 'Trainium3n (trn3n.48xlarge): driver 2.x.13454.0')
        .and('contain', '2026-11-24')
        .invoke('text')
        .should('not.contain', 'Intra-LNC');
      expectApiParity(
        'all-gather',
        'World size',
        ['trainium3', 'trainium3n'],
        [
          'trainium3_1n',
          'trainium3n_1n',
          'trainium3_2n_rack',
          'trainium3n_2n_rack',
          'trainium3_4n',
          'trainium3n_4n',
        ],
        'bus_bandwidth_gbps',
      );
      chartPoints(CHART).should('have.length', 150);
      expectLegend([
        'Trainium3 node (64 ranks)',
        'Trainium3n node (64 ranks)',
        'Trainium3 rack (128 ranks)',
        'Trainium3n rack (128 ranks)',
        'Trainium3 server (256 ranks)',
        'Trainium3n server (256 ranks)',
      ]);
      // Trainium3 is solid and Trainium3n dashed, in the colour of the same job.
      cy.get('[data-testid="chart-legend"] [data-testid="legend-line-swatch"] line').should(
        ($swatches) => {
          expect(
            [...$swatches].map((swatch) => swatch.getAttribute('stroke-dasharray')),
          ).to.deep.eq([null, '7 4', null, '7 4', null, '7 4']);
          const strokes = [...$swatches].map((swatch) => swatch.getAttribute('stroke'));
          for (const index of [0, 2, 4]) expect(strokes[index]).to.eq(strokes[index + 1]);
          expect(new Set(strokes).size).to.eq(3);
        },
      );
      // The lines only Trainium3 has are named once, and nothing is reported as merely missing.
      cy.get(`[data-testid="${ID}-left-out"]`).should(
        'have.text',
        'Both switch trays are selected, so the graph draws only the jobs with a result on both. Left out: Trainium3 intra-LNC (2 ranks); Trainium3 chip (4 ranks).',
      );
      cy.get(`[data-testid="${ID}-missing"]`).should('not.exist');
      cy.get(`[data-testid="${ID}-intra-lnc-note"]`).should('not.exist');
      cy.get(`[data-testid="trainium3-${SLUG}-notes"]`).should(
        'not.contain',
        'appears to describe a newer chip-scale run',
      );
      cy.get(`[data-testid="${ID}-state-note"]`).should(
        'contain',
        'ran different pre-release Neuron builds on different UltraServers',
      );
      chartPoint(CHART, 'trainium3n_2n_rack', GIB).click({ force: true });
      cy.get(TOOLTIP)
        .should('contain', 'All-gather at 1 GiB')
        .and('contain', 'Trainium3n · 1 rack, 2 nodes')
        .and('contain', '631.1 GB/s')
        .and('contain', '1,688.00 µs')
        .and('contain', 'Kangaring')
        .and('contain', 'Trainium3n ÷ Trainium3 bus bandwidth')
        .and('contain', '1.43×')
        .and(($tooltip) => {
          expect(tooltipText($tooltip)).to.contain(
            'Run 2026-11-24, source trn3n_48xlarge_rev2_2026-11-24_internode_cc.csv',
          );
        });
      cy.get('body').type('{esc}');

      // A legend entry hides its series, and the reset brings it back.
      cy.get(legendLabel('trainium3_1n')).click();
      chartPoints(CHART, 'trainium3_1n').should('have.length', 0);
      chartPoints(CHART).should('have.length', 150 - 26);
      cy.get(`[data-testid="${CHART}-reset-filter"]`).click();
      chartPoints(CHART).should('have.length', 150);

      // All-to-all on four nodes failed on Trainium3 and was not run on Trainium3n: both trays
      // share the node and the rack, and the sentences say what happened to the rest.
      chooseOption(`${ID}-collective`, 'All-to-all');
      expectComparisonOptions('World size', ['World size']);
      cy.get(`[data-testid="${ID}-tray-hint"]`).should(
        'have.text',
        'Both selected: World size only, with the jobs both ran: node and rack.',
      );
      expectApiParity(
        'all-to-all',
        'World size',
        ['trainium3', 'trainium3n'],
        ['trainium3_1n', 'trainium3n_1n', 'trainium3_2n_rack', 'trainium3n_2n_rack'],
        'bus_bandwidth_gbps',
      );
      cy.get(`[data-testid="${ID}-missing"]`).should(
        'have.text',
        'No line here, because every requested size failed: Trainium3 server (256 ranks). Not run on Trainium3n: server (256 ranks).',
      );
      cy.get(`[data-testid="${ID}-left-out"]`).should(
        'have.text',
        'Both switch trays are selected, so the graph draws only the jobs with a result on both. Left out: Trainium3 chip (4 ranks).',
      );
      chooseOption(`${ID}-collective`, 'All-gather');

      // Trainium3n alone, by the remove button of the Trainium3 chip: the comparison the reader
      // chose before comes back, with the one connection Trainium3n ran.
      cy.get(
        `[data-testid="${TRAY_CONTROL}"] [aria-label="Remove Trainium3 (dual switch plane)"]`,
      ).click();
      expectTrays(['trainium3n']);
      expectComparisonOptions('2-node connection', ['World size', '2-node connection']);
      cy.get(`[data-testid="${ID}-tray-hint"]`).should(
        'have.text',
        'Trainium3n has no cross-rack run.',
      );
      cy.contains(
        'h2',
        'All-gather bus bandwidth by 2-node connection on Trainium3n: pre-release build',
      ).should('be.visible');
      expectApiParity(
        'all-gather',
        '2-node connection',
        ['trainium3n'],
        ['trainium3n_2n_rack'],
        'bus_bandwidth_gbps',
      );
      expectLegend(['Same-rack NeuronLink']);
      cy.get(`[data-testid="${ID}-missing"]`).should(
        'have.text',
        'Not run on Trainium3n: cross-rack NeuronLink; cross-rack EFA.',
      );
      cy.get(`[data-testid="${ID}-left-out"]`).should('not.exist');

      // Trainium3n by world size: three world sizes, its own build, and no intra-LNC line.
      chooseOption(`${ID}-comparison`, 'World size');
      cy.get(`[data-testid="${ID}-tray-hint"]`).should(
        'have.text',
        'Trainium3n has no run below one node.',
      );
      cy.contains('h2', 'All-gather bus bandwidth by world size on Trainium3n: pre-release build')
        .should('be.visible')
        .invoke('text')
        .should('not.match', /Neuron runtime 2\.35\+|Intra-LNC/u);
      expectApiParity(
        'all-gather',
        'World size',
        ['trainium3n'],
        ['trainium3n_1n', 'trainium3n_2n_rack', 'trainium3n_4n'],
        'bus_bandwidth_gbps',
      );
      expectLegend(['Node (64 ranks)', 'Rack (128 ranks)', 'Server (256 ranks)']);
      cy.get(`[data-testid="${ID}-intra-lnc-note"]`).should('not.exist');
      cy.get(`[data-testid="${ID}-missing"]`).should(
        'have.text',
        'Not run on Trainium3n: intra-LNC (2 ranks); chip (4 ranks).',
      );
      // The last selected switch tray stays: its chip has no remove button, and its entry in the
      // list cannot be picked.
      cy.get(
        `[data-testid="${TRAY_CONTROL}"] [aria-label="Remove Trainium3n (single switch plane)"]`,
      ).should('not.be.visible');
      openMultiSelect(TRAY_CONTROL);
      cy.get(`[data-testid="${TRAY_CONTROL}-trainium3n"]`).should('be.disabled');
      cy.get('[data-slot="select-summary"]').should('contain', 'Minimum: 1');
      cy.get('body').type('{esc}');
      expectTrays(['trainium3n']);
    });

    it('draws the chart on /zh and on a phone-width screen', () => {
      // Chinese copy is pending the translation pass: check only that the page draws the chart.
      cy.visit(trainium3Path(SLUG, 'zh'), dismissStarModal);
      for (const control of ['collective', 'comparison', 'tray', 'metric'])
        cy.get(`[data-testid="${ID}-${control}"]`).should('be.visible');
      chartPoints(CHART).should('have.length', 118);
      cy.get('[data-testid="chart-legend"] li label').should('have.length', 5);
      toggleTray('trainium3n');
      chartPoints(CHART).should('have.length', 150);

      cy.viewport(390, 760);
      cy.visit(trainium3Path(SLUG), dismissStarModal);
      chartPoints(CHART).should('have.length', 118);
      cy.get(`[data-testid="${ID}-tray"]`).scrollIntoView().should('be.visible');
      toggleTray('trainium3n');
      chartPoints(CHART).should('have.length', 150);
      cy.document().then((document) => {
        // Nothing makes the page scroll sideways.
        expect(document.documentElement.scrollWidth).to.be.at.most(
          document.documentElement.clientWidth,
        );
      });
    });
  });
}
