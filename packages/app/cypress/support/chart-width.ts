// The initial bounding rectangle and the ResizeObserver content box can differ by
// a fraction of a pixel. Capture exact SVG paths only after D3 uses the latter.
export function expectObservedChartWidth(chartId: string) {
  const plot = `#${chartId} [data-testid="d3-chart-svg"]`;
  cy.get(plot)
    .should('have.length', 1)
    .then(
      ($svg) =>
        new Cypress.Promise<number>((resolve) => {
          const observer = new ResizeObserver(([entry]) => {
            observer.disconnect();
            resolve(entry.contentRect.width);
          });
          observer.observe($svg[0]!.parentElement!);
        }),
    )
    .then((width) => cy.get(plot).should('have.attr', 'width', String(width)));
}
