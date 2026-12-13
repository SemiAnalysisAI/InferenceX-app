import { checkA11y } from '../support/axe';

describe('Article link contrast', () => {
  for (const locale of ['en', 'zh']) {
    for (const theme of ['light', 'dark']) {
      it(`meets WCAG AA for ${locale} article links in ${theme} mode`, () => {
        const path = '/blog/tpu-strikes-the-king';
        cy.visit(locale === 'zh' ? `/zh${path}` : path, {
          onBeforeLoad(win) {
            win.localStorage.setItem('theme', theme);
          },
        });
        cy.get('html').should('have.class', theme);
        const prose = '[data-blog-article] a';
        const original = '[data-testid="blog-post-hero"] a[hreflang="en"]';
        cy.get(prose).first().should('be.visible');
        if (locale === 'zh') cy.get(original).should('have.attr', 'href', path);
        checkA11y(locale === 'zh' ? `${prose}, ${original}` : prose, {
          runOnly: { type: 'rule', values: ['color-contrast'] },
        });
      });
    }
  }
});
