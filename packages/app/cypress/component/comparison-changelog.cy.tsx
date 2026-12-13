import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';

import ComparisonChangelog from '@/components/inference/ui/ComparisonChangelog';
import { Scenario } from '@/lib/catalog/data-mappings';

describe('Comparison changelog actions', () => {
  for (const path of ['/infx/inference', '/zh/infx/inference']) {
    it(`keeps the full date count and add-all action on screen at 375px on ${path}`, () => {
      cy.viewport(375, 812);
      const dates = ['2026-12-08', '2026-12-01', '2026-11-20'];
      const addAll = cy.stub().as('addAll');
      cy.mount(
        <PathnameContext.Provider value={path}>
          <div className="px-8">
            <ComparisonChangelog
              changelogs={dates.map((date) => ({
                date,
                entries: [
                  {
                    config_keys: ['dsr1-fp8-h200-sglang'],
                    description: 'a'.repeat(60),
                    pr_link: null,
                  },
                ],
                runs: [],
                runConfigs: [],
              }))}
              selectedGPUs={['h200_sglang']}
              selectedPrecisions={['fp8']}
              modelDbKeys={['dsr1']}
              selectedScenario={Scenario.EightK_OneK}
              totalDatesQueried={dates.length}
              selectedDates={[dates[0], dates[2]]}
              selectedDateRange={{ startDate: '', endDate: '' }}
              onAddDate={() => {}}
              onRemoveDate={() => {}}
              onAddAllDates={addAll}
            />
          </div>
        </PathnameContext.Provider>,
      );
      cy.get('button[aria-expanded]').should(($toggle) => {
        const label = $toggle.find('span')[0];
        const header = $toggle[0].parentElement!;
        expect(header.scrollWidth).to.be.at.most(header.clientWidth);
        expect(label.scrollWidth).to.be.at.most(label.clientWidth);
        expect($toggle[0].getBoundingClientRect().height).to.be.at.least(44);
      });
      cy.get('[data-testid="comparison-changelog-list"]').should(($list) => {
        expect($list[0].scrollWidth).to.be.at.most($list[0].clientWidth);
      });
      cy.contains('button', path.startsWith('/zh') ? '全部添加到图表' : 'Add all to chart')
        .should(($button) => {
          const box = $button[0].getBoundingClientRect();
          expect(box.right).to.be.at.most(375);
          expect(box.height).to.be.at.least(44);
        })
        .click();
      cy.get('@addAll').should('have.been.calledOnceWith', [dates[1]]);
    });
  }
});
