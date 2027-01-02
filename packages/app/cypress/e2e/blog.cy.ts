import { checkA11y } from '../support/axe';
import { assertLightSite } from '../support/theme';

/** Original asset path of a figure, read through the next/image optimizer URL when present. */
function imageSourcePath(src: string | null): string {
  const url = new URL(src ?? '', 'http://localhost');
  return url.pathname === '/_next/image' ? (url.searchParams.get('url') ?? '') : url.pathname;
}

describe('Blog', () => {
  describe('Rubin agentic article port', () => {
    it('preserves the article, figures, and source boundary on /en', () => {
      const slug = 'vera-rubin-nvl72-agentic-inference';
      cy.visit(`/blog/${slug}`);
      cy.get('h1').should('have.length', 1).and('contain.text', 'Rubin NVL72');
      cy.get('article.prose').within(() => {
        cy.get('figure img')
          .filter((_, image) =>
            imageSourcePath(image.getAttribute('src')).startsWith(`/images/${slug}/`),
          )
          .should('have.length.greaterThan', 0)
          .each(($image) => {
            cy.wrap($image)
              .scrollIntoView()
              .should(($img) => {
                expect(($img[0] as HTMLImageElement).naturalWidth).to.be.greaterThan(0);
                expect($img.attr('alt')?.length ?? 0).to.be.greaterThan(0);
              });
          });
        cy.get(`a[href="https://newsletter.semianalysis.com/p/${slug}"]`).should('exist');
      });
      cy.get('link[rel="alternate"][hreflang="en"]')
        .should('have.attr', 'href')
        .and('include', `/blog/${slug}`);
      cy.get('link[rel="alternate"][hreflang="zh-CN"]')
        .should('have.attr', 'href')
        .and('include', `/zh/blog/${slug}`);
    });
  });

  describe('GLM-5 historical cost correction', () => {
    it('keeps the verified cost comparison and metadata aligned on /zh at 390px', () => {
      cy.viewport(390, 900);
      cy.visit('/zh/blog/mi355x-glm5-fp8-sglang-40-cheaper-than-b200');
      cy.get('h1').should('contain.text', '29.6%');
      cy.get('meta[name="description"]').should('have.attr', 'content').and('include', '29.6%');
      cy.contains('article.prose table', 'B200 / MI355X').within(() => {
        cy.contains('tbody tr', '24.3')
          .find('td')
          .then(($cells) => {
            expect([...$cells].map((cell) => cell.textContent?.trim())).to.deep.equal([
              '24.3',
              '$0.3388',
              '$0.2384',
              '1.421x',
              '29.6%',
            ]);
          });
        cy.contains('tbody tr', '90').should('contain.text', '-2.8%');
      });
      cy.get('script[type="application/ld+json"]').then(($scripts) => {
        const article = [...$scripts]
          .map((script) => JSON.parse(script.textContent ?? '{}'))
          .find((value) => value['@type'] === 'BlogPosting');
        expect(article.headline).to.include('29.6%');
        expect(article.description).to.include('29.6%');
        expect(article.dateModified).to.equal('2026-10-25T00:00:00Z');
      });
      cy.get('article.prose a[href*="g_rundate=2026-05-20"]').each(($link) => {
        expect($link.attr('href')).not.to.include('g_runid=');
      });
      cy.document().then((doc) => {
        expect(doc.documentElement.scrollWidth).to.be.at.most(doc.documentElement.clientWidth);
      });
    });
  });

  describe('Blog listing page', () => {
    beforeEach(() => {
      cy.intercept(
        { method: 'GET', pathname: '/_next/image' },
        { fixture: '1x1.png', headers: { 'content-type': 'image/png' } },
      );
      cy.visit('/blog');
    });

    it('serves local card thumbnails through the image optimizer', () => {
      cy.get('[data-testid="blog-post-grid"] img[src^="/_next/image?url=%2Fimages%2F"]')
        .first()
        .invoke('attr', 'src')
        .then((src) => {
          cy.request({ url: String(src), encoding: 'binary' }).then((response) => {
            expect(response.status).to.eq(200);
            expect(response.headers['content-type']).to.match(/^image\//u);
          });
        });
    });
  });

  describe('Blog post page', () => {
    before(() => {
      cy.intercept('GET', 'https://substack-post-media.s3.amazonaws.com/**', {
        fixture: '1x1.png',
        headers: { 'content-type': 'image/png' },
      });
      cy.visit('/blog/inferencemax-open-source-inference-benchmarking');
    });

    it('renders the post title as the one and only h1', () => {
      cy.get('h1').should('have.length', 1).and('contain.text', 'InferenceMAX');
    });
  });

  describe('Hardware results pages', () => {
    const slug = 'vera-rubin-nvl72-vs-gb300-nvl72-agentx-results';

    it('renders the results header and article on /zh', () => {
      cy.visit(`/zh/hardware/${slug}`);
      cy.get('h1').should('have.length', 1).and('contain.text', 'Vera Rubin NVL72');
      cy.get('[data-testid="hardware-hero"]').within(() => {
        cy.get('[data-testid="hardware-lede"]').should('be.visible');
        cy.get('[data-testid="hardware-hero-link"]').first().should('have.class', 'bg-brand-fill');
        cy.get('[data-testid="hardware-hero-link"]')
          .eq(1)
          .should('not.have.class', 'bg-brand-fill');
        cy.get('a[href="/zh/hardware"]').should('be.visible');
      });
      cy.get('[data-testid="hardware-article"] table').should('have.length.greaterThan', 0);
      cy.get('[data-testid="blog-related"]').should('not.exist');
      cy.get('link[rel="canonical"]').should(
        'have.attr',
        'href',
        `https://inferencex.semianalysis.com/zh/hardware/${slug}`,
      );
      cy.get('link[rel="alternate"][hreflang="zh-CN"]')
        .should('have.attr', 'href')
        .and('include', `/zh/hardware/${slug}`);
      cy.get('[data-testid="language-toggle"]').should('have.attr', 'href', `/hardware/${slug}`);
    });

    it('places the header links below the lede on phones without horizontal overflow', () => {
      cy.viewport(390, 844);
      cy.visit(`/hardware/${slug}`);
      cy.get('[data-testid="hardware-lede"]').then(($lede) => {
        const ledeBottom = $lede[0].getBoundingClientRect().bottom;
        cy.get('[data-testid="hardware-hero-links"]').should(($links) => {
          expect($links[0].getBoundingClientRect().top).to.be.greaterThan(ledeBottom);
        });
      });
      cy.document().then((doc) => {
        expect(doc.documentElement.scrollWidth).to.be.at.most(doc.documentElement.clientWidth);
      });
      cy.viewport(1280, 720);
    });

    it('lists the pages on /hardware and links each card to its page', () => {
      cy.visit('/hardware');
      cy.get('[data-testid="hardware-card"]').should('have.length.at.least', 2);
      cy.get(`[data-testid="hardware-card"] a[href="/hardware/${slug}"]`).click();
      cy.location('pathname').should('eq', `/hardware/${slug}`);
    });

    it('no longer serves the moved pages under /blog', () => {
      cy.request({ url: `/blog/${slug}`, failOnStatusCode: false })
        .its('status')
        .should('eq', 404);
    });
  });

  describe('Inline code styling', () => {
    before(() => {
      cy.visit('/blog/b200-glm5-nvfp4-vs-h200-fp8-3-6x-perf-per-dollar');
    });

    it('does not render generated backticks around inline code', () => {
      cy.contains('article.prose code', 'zai-org/GLM-5-FP8')
        .first()
        .should(($code) => {
          expect($code.text()).to.equal('zai-org/GLM-5-FP8');
          expect(getComputedStyle($code[0], '::before').content).to.equal('none');
          expect(getComputedStyle($code[0], '::after').content).to.equal('none');
        });
    });
  });

  describe('Math rendering', () => {
    before(() => {
      cy.visit('/blog/kimi-k3-the-manos-the-mythos-the');
    });

    it('renders $$ blocks through KaTeX', () => {
      cy.get('article.prose .katex').should('have.length.gte', 1);
      cy.get('article.prose .katex').first().should('be.visible');
    });

    it('leaves single-dollar prices as literal text, not math', () => {
      cy.get('article.prose').should('contain.text', '$3 per million tokens input');
      cy.get('article.prose').should('contain.text', '$15 per million tokens output');
    });

    it('renders every figure the post references', () => {
      cy.get('article.prose figure img').should('have.length.gte', 20);
      cy.get('article.prose figure img')
        .first()
        .should(($img) => {
          expect(($img[0] as HTMLImageElement).naturalWidth).to.be.greaterThan(0);
        });
      cy.get('article.prose figure img').each(($img) => {
        expect($img[0].getAttribute('alt') ?? '').to.have.length.greaterThan(0);
        expect(imageSourcePath($img[0].getAttribute('src'))).to.match(
          /^\/images\/kimi-k3-the-manos-the-mythos-the\//u,
        );
      });
    });
  });
});

describe('Article link contrast', () => {
  for (const locale of ['en', 'zh']) {
    for (const theme of ['light', 'dark']) {
      it(`meets WCAG AA for ${locale} article links with a saved ${theme} preference`, () => {
        const path = '/blog/tpu-strikes-the-king';
        cy.visit(locale === 'zh' ? `/zh${path}` : path, {
          onBeforeLoad(win) {
            win.localStorage.setItem('theme', theme);
          },
        });
        assertLightSite(theme);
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
