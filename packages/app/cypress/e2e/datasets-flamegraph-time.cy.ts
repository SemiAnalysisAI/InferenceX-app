import { expectNoPageOverflow, unlockAgenticGate } from '../support/e2e';

describe('Dataset conversation flamegraph timing', () => {
  beforeEach(() => {
    cy.intercept('GET', '/api/v1/datasets/test-dataset/conversations/conversation-1', {
      body: {
        conv_id: 'conversation-1',
        models: ['model-a'],
        num_turns: 2,
        num_subagent_groups: 1,
        total_in: 1000,
        total_out: 100,
        total_cached: 500,
        structure: {
          blockSize: 64,
          totals: {
            in: 1000,
            out: 100,
            cached: 500,
            uncached: 500,
            numTurns: 2,
            numSubagentGroups: 1,
          },
          nodes: [
            {
              kind: 'turn',
              turnIndex: 0,
              startS: 0,
              endS: 1.2,
              model: 'model-a',
              in: 100,
              out: 10,
              cached: 0,
              uncached: 100,
            },
            {
              kind: 'subagent',
              label: 'Explore',
              agentId: 'agent-1',
              startS: 3661.2,
              endS: 3782.6,
              durationMs: 121_400,
              in: 800,
              out: 80,
              cached: 500,
              uncached: 300,
              children: [
                {
                  kind: 'turn',
                  turnIndex: 1,
                  startS: 3661.2,
                  endS: 3668.2,
                  model: 'model-a',
                  in: 300,
                  out: 30,
                  cached: 150,
                  uncached: 150,
                },
                {
                  kind: 'turn',
                  turnIndex: 2,
                  startS: 3665.2,
                  endS: 3671.2,
                  model: 'model-a',
                  in: 300,
                  out: 30,
                  cached: 200,
                  uncached: 100,
                },
                {
                  kind: 'turn',
                  turnIndex: 3,
                  startS: 3670.2,
                  endS: 3675.2,
                  model: 'model-a',
                  in: 200,
                  out: 20,
                  cached: 150,
                  uncached: 50,
                },
              ],
            },
            {
              kind: 'turn',
              turnIndex: 2,
              startS: 65.4,
              endS: 67.4,
              model: 'model-a',
              in: 100,
              out: 10,
              cached: 0,
              uncached: 100,
            },
          ],
        },
      },
    });
    cy.visit('/infx/agentx/test-dataset/conversations/conversation-1', {
      onBeforeLoad: unlockAgenticGate,
    });
  });

  it('shows turn offsets and a collapsed subagent time range', () => {
    cy.get('[data-testid="flamegraph-time-t-0"]').should('have.text', '+00:00–00:01');
    cy.get('[data-testid="flamegraph-time-t-2"]').should('have.text', '+01:05–01:07');
    cy.get('[data-testid="flamegraph-time-g-1"]').should('have.text', '+1:01:01–1:03:03');
    cy.get('[data-testid="flamegraph-time-g-1-c-0"]').should('not.exist');
  });

  it('shows subturn offsets when the subagent group is expanded', () => {
    cy.contains('button', 'Explore').click();
    cy.get('[data-testid="flamegraph-time-g-1-c-0"]').should('have.text', '+1:01:01–1:01:08');
    cy.get('[data-testid="flamegraph-overlap-g-1-c-0"]')
      .should('have.length', 1)
      .and('have.attr', 'data-overlap-group', 'subagent-1-1');
    cy.get('[data-testid="flamegraph-overlap-g-1-c-1"]')
      .should('have.length', 2)
      .then(($segs) => {
        expect([...$segs].map((seg) => seg.dataset.overlapGroup).toSorted()).to.deep.equal([
          'subagent-1-1',
          'subagent-1-2',
        ]);
      });
    cy.get('[data-testid="flamegraph-overlap-g-1-c-2"]')
      .should('have.length', 1)
      .and('have.attr', 'data-overlap-group', 'subagent-1-2');
  });

  for (const prefix of ['', '/zh']) {
    it(`fits token meters below their timing labels at 375px on ${prefix || '/'}`, () => {
      cy.viewport(375, 812);
      if (prefix) {
        cy.visit(`${prefix}/infx/agentx/test-dataset/conversations/conversation-1`, {
          onBeforeLoad: unlockAgenticGate,
        });
      }
      cy.contains('button', 'Explore').click();
      cy.get('[data-testid="flamegraph-scroll"]').should(([$pane]) => {
        expect($pane.scrollWidth).to.be.at.most($pane.clientWidth);
        const meters = [...$pane.querySelectorAll('[role="meter"]')];
        expect(meters).to.have.length(6);
        const first = meters[0].getBoundingClientRect();
        const pane = $pane.getBoundingClientRect();
        for (const meter of meters) {
          const rect = meter.getBoundingClientRect();
          const time = meter
            .closest('[data-rowkey]')!
            .querySelector('[data-testid^="flamegraph-time-"]')!;
          expect(rect.top).to.be.at.least(time.getBoundingClientRect().bottom);
          expect(rect.left).to.be.closeTo(first.left, 1);
          expect(rect.right).to.be.at.most(pane.right);
          expect(rect.right).to.be.closeTo(first.right, 1);
          expect(rect.width).to.be.greaterThan($pane.clientWidth / 2);
        }
      });
      cy.get('[data-testid="flamegraph-bar-g-1-c-0"]').focus();
      cy.get('[data-testid="flamegraph-tooltip"]').should('be.visible');
      expectNoPageOverflow();
    });
  }
});
