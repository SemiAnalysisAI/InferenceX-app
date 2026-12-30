import { chartDefinitions } from '@/components/inference/metric-registry';
import type { ChartDefinition } from '@/components/inference/types';
import InferenceTable from '@/components/inference/ui/InferenceTable';
import { DataTable } from '@/components/ui/data-table';
import { createMockInferenceData } from '../support/mock-data';

const rows = [
  { config: 'H100', metric: 'fast', detail: 'decode-heavy' },
  { config: 'B200', metric: 'steady', detail: 'prefill-heavy' },
];

const columns = [
  {
    header: 'Configuration',
    cell: (row: (typeof rows)[number]) => row.config,
    sortValue: (row: (typeof rows)[number]) => row.config,
    importance: 'key' as const,
    pinned: true,
  },
  {
    header: 'Metric',
    cell: (row: (typeof rows)[number]) => row.metric,
    sortValue: (row: (typeof rows)[number]) => row.metric,
    importance: 'key' as const,
  },
  {
    header: 'Detail',
    cell: (row: (typeof rows)[number]) => row.detail,
    sortValue: (row: (typeof rows)[number]) => row.detail,
    importance: 'secondary' as const,
  },
];

describe('DataTable presets', () => {
  it('keeps search readable and its clear action touchable on phones', () => {
    cy.viewport(390, 720);
    cy.mount(<DataTable data={rows} columns={columns} testId="search-table" />);

    cy.get('input[aria-label="Search table"]')
      .should('have.css', 'font-size', '16px')
      .and('have.css', 'height', '44px')
      .type('B200');
    cy.get('[data-testid="search-table"] tbody tr')
      .should('have.length', 1)
      .and('contain.text', 'B200');
    cy.get('button[aria-label="Clear search"]')
      .should('have.css', 'width', '44px')
      .and('have.css', 'height', '44px')
      .click();
    cy.get('input[aria-label="Search table"]').should('have.value', '').and('be.focused');
    cy.get('[data-testid="search-table"] tbody tr').should('have.length', 2);

    cy.viewport(1280, 900);
    cy.get('input[aria-label="Search table"]')
      .should('have.css', 'font-size', '14px')
      .and('have.css', 'height', '32px')
      .type('H100');
    cy.get('button[aria-label="Clear search"]')
      .should('have.css', 'width', '32px')
      .and('have.css', 'height', '32px');
  });

  it('switches to all data, searches hidden columns, clears search, and keeps sort state', () => {
    cy.mount(<DataTable data={rows} columns={columns} testId="preset-table" />);

    cy.get('[data-testid="preset-table"] th').should('have.length', 2);
    cy.get('[data-testid="preset-table"] input[aria-label="Search table"]').type('prefill-heavy');
    cy.get('[data-testid="preset-table"] tbody tr')
      .should('have.length', 1)
      .and('contain.text', 'B200');
    cy.get('[data-testid="preset-table"] button[aria-label="Clear search"]').click();
    cy.get('[data-testid="preset-table"] tbody tr').should('have.length', 2);

    cy.get('[data-testid="preset-table"] input[aria-label="Search table"]').type('no-match');
    cy.get('[data-testid="data-table-empty-clear-search"]').click();
    cy.get('[data-testid="preset-table"] tbody tr').should('have.length', 2);

    cy.get('[data-testid="data-table-preset-all"]').click();
    cy.get('[data-testid="preset-table"] th').should('have.length', 3);
    cy.contains('[data-testid="preset-table"] th', 'Detail').should('be.visible');

    cy.contains('[data-testid="preset-table"] th', 'Metric').click();
    cy.get('[data-testid="preset-table"] th')
      .contains('Metric')
      .should('have.attr', 'aria-sort', 'descending');
    cy.get('[data-testid="data-table-preset-key"]').click();
    cy.get('[data-testid="preset-table"] th')
      .contains('Metric')
      .should('have.attr', 'aria-sort', 'descending');
  });

  it('keeps a pinned name on one line on wide screens, however little room is left', () => {
    cy.viewport(1280, 900);
    cy.mount(
      <div style={{ width: 300 }}>
        <DataTable
          data={[{ ...rows[0], config: 'Vera Rubin NVL72 (Dynamo TileRT)' }]}
          columns={columns.map((column) => ({ ...column, className: 'whitespace-nowrap' }))}
          testId="names-table"
        />
      </div>,
    );

    cy.get('[data-testid="names-table"] td').first().invoke('height').should('be.lessThan', 30);
  });

  it('pins the explicit configuration identifier inside the horizontal scroller', () => {
    cy.viewport(390, 720);
    cy.mount(
      <div style={{ width: 220 }}>
        <DataTable
          data={[{ ...rows[0], config: 'MI355X (Mooncake ATOMesh) C768 P(8/1/F/1) D(8/1/F/1)' }]}
          columns={columns.map((column) => ({ ...column, className: 'min-w-40' }))}
          testId="pinned-table"
        />
      </div>,
    );

    cy.get('[data-testid="pinned-table"] th').first().should('have.class', 'sticky');
    cy.get('[data-testid="pinned-table"] td').first().should('have.class', 'sticky');
    cy.get('[data-testid="pinned-table"] td')
      .first()
      .should(($cell) => {
        expect(
          $cell[0].getBoundingClientRect().width,
          'identifier leaves space for metrics on phones',
        ).to.be.within(184, 185);
        expect($cell.text()).to.include('P(8/1/F/1) D(8/1/F/1)');
      });
    cy.get('[data-testid="pinned-table"] .overflow-x-auto').should('exist');
    cy.get('[data-testid="pinned-table"] th')
      .first()
      .then(($identifier) => {
        const initialLeft = $identifier[0].getBoundingClientRect().left;
        cy.get('[data-testid="pinned-table"] .overflow-x-auto')
          .scrollTo('right')
          .should(($scroller) => {
            expect($scroller[0].scrollLeft).to.be.greaterThan(0);
          });
        cy.get('[data-testid="pinned-table"] th')
          .first()
          .should(($afterScroll) => {
            expect($afterScroll[0].getBoundingClientRect().left).to.be.closeTo(initialLeft, 1);
          });
      });
  });
});

describe('Inference results', () => {
  it('shows all key metrics and whole chip names next to each other at 1280 px', () => {
    cy.viewport(1280, 720);
    cy.mount(
      <div style={{ width: 1166 }}>
        <InferenceTable
          data={[
            createMockInferenceData({
              hwKey: 'gb300_dynamo-sglang',
              x: 181.2,
              tput_per_gpu: 2_993_171.1,
              tokensPerDollarH: { y: 2_984_879_726.4, roof: false },
              disagg: true,
              num_prefill_gpu: 64,
              num_decode_gpu: 32,
            }),
          ]}
          chartDefinition={(chartDefinitions as ChartDefinition[]).find(
            ({ chartType }) => chartType === 'e2e',
          )!}
          selectedYAxisMetric="y_tokensPerDollarH"
        />
      </div>,
    );

    cy.contains('td', 'GB300 NVL72 (Dynamo SGLang)').invoke('height').should('be.lessThan', 40);
    cy.get('[data-testid="inference-results-table"] .overflow-x-auto').should(($scroller) => {
      expect($scroller[0].scrollWidth).to.equal($scroller[0].clientWidth);
    });
  });
});
