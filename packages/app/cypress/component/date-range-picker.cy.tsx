import { DateRangePicker } from '@/components/ui/date-range-picker';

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
