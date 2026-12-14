describe('News layout', () => {
  it('keeps the feed near the top on laptop screens in both languages', () => {
    for (const path of ['/news', '/zh/news']) {
      cy.visit(path);
      for (const [width, height] of [
        [1440, 900],
        [1512, 982],
      ]) {
        cy.viewport(width, height);
        cy.get('[data-testid^="news-calendar-month-"]:visible').should('have.length', 3);
        // Measure from the page, not the optional deployment notice above it.
        cy.get('[data-testid="news-index-page"]').should(($page) => {
          const top = $page[0].getBoundingClientRect().top;
          const title = $page[0].querySelector('h1')!.getBoundingClientRect();
          const intro = $page[0].querySelector('header p')!.getBoundingClientRect();
          expect(intro.top).to.be.greaterThan(title.bottom);
          expect(intro.left).to.be.closeTo(title.left, 1);
          const feed = $page[0].querySelector('#news-list')!;
          expect(feed.getBoundingClientRect().top - top).to.be.lessThan(420);
        });
      }
    }
  });

  it('keeps one calendar and touch-sized date links on phones', () => {
    cy.viewport(390, 844);
    cy.visit('/news');
    cy.get('[data-testid^="news-calendar-month-"]:visible').should('have.length', 1);
    cy.get('[data-testid^="news-calendar-day-"]:visible')
      .first()
      .should(($day) => {
        expect($day[0].getBoundingClientRect().height).to.be.at.least(44);
      });
    cy.document().should((doc) => {
      expect(doc.documentElement.scrollWidth).to.equal(doc.documentElement.clientWidth);
    });
  });
});
