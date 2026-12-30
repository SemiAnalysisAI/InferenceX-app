import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { RunDetailContent, type RunStrings } from '@/components/live-seo/run-page-sections';
import { getRunPageEntry } from '@/lib/live-seo/run-pages';
import type { RunPageData } from '@/lib/live-seo/run-rankings-data.server';

const data: RunPageData = {
  hasData: true,
  scenario: 'agentx',
  configCount: 1,
  frameworks: ['Dynamo SGLang'],
  hwKeys: ['gb300_dynamo-sglang'],
  precisions: ['fp4'],
  hasDisagg: false,
  hasMultinode: false,
  measuredByFleet: true,
  bestThroughputPerGpu: 2555,
  bestMedianTtft: null,
  bestMedianTpot: null,
  oldest: '2026-10-01',
  newest: '2026-10-01',
  primaryTier: 50,
  tierLadder: [
    {
      tier: 50,
      throughputPerGpu: 2555,
      costPerMtok: 0.13,
      framework: 'Dynamo SGLang',
      precision: 'fp4',
      disagg: false,
    },
    {
      tier: 100,
      throughputPerGpu: null,
      costPerMtok: null,
      framework: null,
      precision: null,
      disagg: null,
    },
  ],
  costTiers: [{ tierLabel: 'hyperscaler', costPerGpuHour: 1.17, costPerMtok: 0.13 }],
};

const strings: RunStrings = {
  backHref: '/run',
  backLabel: 'Runs',
  heading: 'Running Amazon Ergo on H100',
  quickAnswerLabel: 'Summary',
  quickAnswer: '',
  statConfigs: 'Configs',
  statEngines: 'Engines',
  statPrecisions: 'Precisions',
  statFreshness: 'Dates',
  ladderHeading: 'Throughput at Every Interactivity Target',
  ladderIntro: '',
  colTier: 'Per-user target',
  colThroughput: 'Tokens/s per GPU',
  colCost: '$ / 1M tokens',
  colEngine: 'Engine',
  colPrecision: 'Precision',
  costHeading: 'What Serving Actually Costs',
  costIntro: '',
  colPriceTier: 'Pricing tier',
  colGpuHour: '$ / GPU / hr',
  colCostPerMtok: '$ / 1M tokens',
  priceTierLabels: { hyperscaler: 'Owning at Large Hyperscaler Volume', retail: 'Retail' },
  emptyState: '',
  faqHeading: 'FAQ',
  faq: [],
  exploreHeading: 'Explore',
  exploreLinks: [],
};

describe('Run detail tables', () => {
  it('keeps targets beside the engine and precision and fits both prices on a phone', () => {
    cy.viewport(375, 568);
    const entry = getRunPageEntry('amazon-ergo-on-h100');
    if (!entry) throw new Error('Run entry missing');
    cy.mount(
      <QueryClientProvider client={new QueryClient()}>
        <RunDetailContent entry={entry} data={data} t={strings} locale="en" />
      </QueryClientProvider>,
    );
    const ladder = '[role="region"][aria-labelledby="run-ladder"]';
    cy.get(ladder)
      .focus()
      .should('be.focused')
      .should(($el) => {
        const viewport = $el[0].getBoundingClientRect();
        for (const cell of $el.find('tr > :nth-child(3)')) {
          expect(cell.getBoundingClientRect().right).to.be.at.most(viewport.right);
        }
      });
    cy.get(ladder)
      .scrollTo('right')
      .should(($el) => {
        const viewport = $el[0].getBoundingClientRect();
        expect($el[0].scrollLeft).to.be.greaterThan(0);
        for (const row of $el.find('tr')) {
          const target = row.children[0].getBoundingClientRect();
          const engine = row.children[3].getBoundingClientRect();
          const precision = row.children[4].getBoundingClientRect();
          expect(target.left).to.be.closeTo(viewport.left, 1);
          expect(engine.left).to.be.at.least(target.right);
          expect(precision.right).to.be.at.most(viewport.right);
        }
      });
    cy.get(`${ladder} tbody tr:last-child td[role="rowheader"]`).should('have.text', '100 tok/s');
    cy.get(`${ladder} tbody tr:last-child td:not([role="rowheader"])`).should('have.text', '----');
    cy.get('section[aria-labelledby="run-cost"] table').should(($table) => {
      const container = $table.parent()[0];
      expect(container.scrollWidth).to.equal(container.clientWidth);
      expect($table.find('td:last-child').text()).to.equal('$0.13');
    });
  });
});
