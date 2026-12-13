import { useState } from 'react';
import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';

import ComparisonChangelog from '@/components/inference/ui/ComparisonChangelog';
import { DatePicker } from '@/components/ui/date-picker';
import { DateRangePicker } from '@/components/ui/date-range-picker';
import { Scenario } from '@/lib/catalog/data-mappings';

const AVAILABLE_DATES = [
  '2025-11-01',
  '2025-11-05',
  '2025-11-10',
  '2025-11-15',
  '2025-11-20',
  '2025-12-01',
  '2025-12-05',
  '2025-12-10',
];

function DatePickerWrapper({
  initialDate,
  availableDates = AVAILABLE_DATES,
  useDefaults = false,
}: {
  initialDate?: string;
  availableDates?: string[];
  useDefaults?: boolean;
}) {
  const [date, setDate] = useState<string | undefined>(initialDate);
  return (
    <DatePicker
      date={date}
      onChange={setDate}
      availableDates={availableDates}
      minDate={availableDates[0]}
      maxDate={availableDates.at(-1)}
      placeholder={useDefaults ? undefined : 'Select date'}
    />
  );
}

describe('DatePicker', () => {
  it('unavailable dates have visual indicator', () => {
    cy.mount(<DatePickerWrapper initialDate="2025-11-15" />);
    cy.contains('Nov 15, 2025').click();
    cy.get('.grid-cols-7 button').contains(/^2$/u).should('be.disabled');
  });

  it('"Go to Latest" button navigates to latest available date', () => {
    cy.mount(<DatePickerWrapper initialDate="2025-11-15" />);
    cy.contains('Nov 15, 2025').click();
    cy.contains('Go to Latest').click();
    cy.contains('Apply').click();
    cy.contains('Dec 10, 2025').should('be.visible');
  });

  it('Previous/Next date arrows work', () => {
    cy.mount(<DatePickerWrapper initialDate="2025-11-15" />);
    cy.get('button').filter(':has(svg)').last().click();
    cy.contains('Nov 20, 2025').should('be.visible');
    cy.get('button').filter(':has(svg)').first().click();
    cy.contains('Nov 15, 2025').should('be.visible');
  });

  it('Apply button submits selected date', () => {
    cy.mount(<DatePickerWrapper initialDate="2025-11-15" />);
    cy.contains('Nov 15, 2025').click();
    cy.get('.grid-cols-7 button').contains('10').click();
    cy.contains('Apply').click();
    cy.contains('Select a Run Date').should('not.exist');
    cy.contains('Nov 10, 2025').should('be.visible');
  });

  it('Cancel reverts selection', () => {
    cy.mount(<DatePickerWrapper initialDate="2025-11-15" />);
    cy.contains('Nov 15, 2025').click();
    cy.get('.grid-cols-7 button').contains('10').click();
    cy.contains('Cancel').click();
    cy.contains('Nov 15, 2025').should('be.visible');
  });

  for (const locale of ['en', 'zh']) {
    it(`keeps run date actions on screen while the calendar scrolls in ${locale}`, () => {
      const zh = locale === 'zh';
      const height = zh ? 568 : 480;
      cy.viewport(375, height);
      cy.mount(
        <PathnameContext.Provider value={zh ? '/zh/infx/inference' : '/infx/inference'}>
          <DatePickerWrapper initialDate="2025-11-15" />
        </PathnameContext.Provider>,
      );
      cy.get('button span.tabular-nums').click();
      const dialog = '[role="dialog"]';
      const checkBounds = () =>
        cy.get(dialog).should(($dialog) => {
          const el = $dialog[0];
          expect(el.getBoundingClientRect().top).to.be.at.least(0);
          expect(el.getBoundingClientRect().bottom).to.be.at.most(height);
          expect(el.scrollHeight).to.be.at.most(el.clientHeight + 1);
          expect(el.scrollWidth).to.be.at.most(el.clientWidth);
        });
      checkBounds();
      cy.get(`${dialog} > .overflow-y-auto`).scrollTo('bottom');
      cy.contains('.grid-cols-7 button', /^20$/u).click({ scrollBehavior: false });
      checkBounds();
      cy.contains('button', zh ? '前往最新日期' : 'Go to Latest').click({ scrollBehavior: false });
      cy.contains('button', zh ? '应用' : 'Apply').click({ scrollBehavior: false });
      cy.get(dialog).should('not.exist');
      cy.get('button span.tabular-nums').should('contain.text', '10');
    });

    it(`keeps the full date readable and adjacent actions touch-sized in a narrow ${locale} panel`, () => {
      cy.viewport(375, 812);
      cy.mount(
        <PathnameContext.Provider
          value={locale === 'zh' ? '/zh/infx/evaluation' : '/infx/evaluation'}
        >
          <div style={{ width: 285 }}>
            <DatePickerWrapper initialDate="2025-11-15" useDefaults />
          </div>
        </PathnameContext.Provider>,
      );
      cy.get('button').each(($button) => {
        expect($button[0].getBoundingClientRect().height).to.be.at.least(44);
      });
      cy.get('button span.tabular-nums').should(($date) => {
        expect($date[0].scrollWidth).to.be.at.most($date[0].clientWidth);
      });
      cy.get(
        `button[aria-label="${locale === 'zh' ? '上一个可用日期' : 'Previous available date'}"]`,
      ).click();
      cy.get('button span.tabular-nums').should('contain.text', '10');
    });
  }
});

function openPicker() {
  cy.mount(
    <DateRangePicker
      dateRange={{ startDate: '', endDate: '' }}
      availableDates={['2025-11-25', '2025-12-03']}
      onChange={cy.stub().as('selected')}
    />,
  );
  cy.contains('button', 'Select date range').click();
}

describe('Date comparison on phones', () => {
  it('selects a range across the last two months using one calendar', () => {
    cy.viewport(375, 812);
    openPicker();
    cy.get('[role="dialog"] h3').should('have.length', 1).and('contain.text', 'December');
    cy.get('[aria-label="Previous month"]').click().should('be.disabled');
    cy.contains('button', /^25$/)
      .should(($day) => {
        const box = $day[0].getBoundingClientRect();
        expect(box.width).to.be.at.least(44);
        expect(box.height).to.be.at.least(44);
      })
      .click();
    cy.get('[aria-label="Next month"]').click().should('be.disabled');
    cy.contains('button', /^3$/).click();
    cy.get('[role="dialog"] h3').should('have.length', 1).and('contain.text', 'December');
    cy.contains('button', 'Apply').click();
    cy.get('@selected').should('have.been.calledOnceWith', {
      startDate: '2025-11-25',
      endDate: '2025-12-03',
    });
  });

  it('keeps Close and Apply in view on short landscape screens', () => {
    cy.viewport(812, 375);
    openPicker();
    cy.get('[role="dialog"] h3').should('have.length', 2);
    cy.get('[role="dialog"]').should(($dialog) => {
      const box = $dialog[0].getBoundingClientRect();
      expect(box.top).to.be.at.least(0);
      expect(box.bottom).to.be.at.most(375);
    });
    cy.contains('button', 'Max Range').click();
    cy.contains('button', 'Apply').click({ scrollBehavior: false });
    cy.get('@selected').should('have.been.calledOnce');
  });
});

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
