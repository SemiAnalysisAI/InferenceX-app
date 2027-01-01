import { landingBenchmarkFixture } from '../support/landing-benchmark-fixture';

type LayoutShiftEntry = PerformanceEntry & {
  hadRecentInput: boolean;
  value: number;
};

type LayoutShiftWindow = Cypress.AUTWindow & {
  __landingCls?: {
    disconnect: () => void;
    score: () => number;
  };
};

function observeLayoutShifts(win: Cypress.AUTWindow) {
  let clsScore = 0;
  function record(entries: PerformanceEntry[]) {
    for (const entry of entries as LayoutShiftEntry[]) {
      if (!entry.hadRecentInput) clsScore += entry.value;
    }
  }
  const observer = new win.PerformanceObserver((list) => record(list.getEntries()));
  observer.observe({ type: 'layout-shift', buffered: true });

  (win as LayoutShiftWindow).__landingCls = {
    disconnect: () => {
      record(observer.takeRecords());
      observer.disconnect();
    },
    score: () => clsScore,
  };
}

function interceptLandingBenchmark() {
  cy.intercept('GET', '/api/v1/views/inference*', {
    body: landingBenchmarkFixture().view,
  }).as('acceleratorView');
}

function expectLowCls() {
  // Include the swap from the prerendered placeholder to the measured comparison.
  cy.wait('@acceleratorView');
  cy.get('[data-testid="open-accelerator-comparison"]').should('be.visible');
  cy.get('[data-testid="landing-accelerators"] dl').should('contain.text', '18M');
  cy.document().then((doc) => doc.fonts.ready);
  cy.window()
    .then(
      (win) =>
        new Cypress.Promise<number>((resolve) => {
          win.requestAnimationFrame(() => {
            win.requestAnimationFrame(() => {
              const measurement = (win as LayoutShiftWindow).__landingCls;
              measurement?.disconnect();
              resolve(measurement?.score() ?? Number.POSITIVE_INFINITY);
            });
          });
        }),
    )
    .should('be.lessThan', 0.01);
}

const marquee = '[data-testid="intro-section"] [data-testid="supporter-marquee"]';
const supportersLink = '[data-testid="supporters-more-row"] > a';
const primaryLinks = `${marquee} > div > ul:first-child > li > a[href*="#quote-"]`;

describe('Landing page performance', () => {
  it('keeps supporter logos on one line without overflowing the page', () => {
    for (const path of ['/', '/zh']) {
      cy.visit(path);
      cy.document().then((doc) => doc.fonts.ready);
      for (const width of [1440, 1024, 768, 430, 390, 375]) {
        cy.viewport(width, 844);
        cy.get('[data-testid="intro-section"]').should(($card) => {
          const card = $card[0];
          expect(card.querySelector('[data-testid="supporters-more-row"]')).to.equal(
            card.firstElementChild,
          );
          const root = card.ownerDocument.documentElement;
          expect(root.scrollWidth).to.be.at.most(root.clientWidth);
          const rows = card.querySelectorAll('[data-testid="supporter-marquee"] > div > ul');
          expect(rows).to.have.length(2);
          expect(rows[0].getAttribute('aria-hidden')).not.to.equal('true');
          expect(rows[1].getAttribute('aria-hidden')).to.equal('true');
          const links = rows[0].querySelectorAll<HTMLAnchorElement>('a[href*="#quote-"]');
          const copies = rows[1].querySelectorAll<HTMLAnchorElement>('a[href*="#quote-"]');
          expect(links.length).to.be.greaterThan(1);
          expect(copies).to.have.length(links.length);
          const first = links[0].getBoundingClientRect();
          for (const [index, link] of links.entries()) {
            const rect = link.getBoundingClientRect();
            expect(rect.width).to.be.greaterThan(0);
            expect(rect.top + rect.height / 2).to.be.closeTo(first.top + first.height / 2, 1);
            expect(link.tabIndex).to.equal(0);
            expect(link.querySelector('img')!.alt).not.to.equal('');
            expect(copies[index].href).to.equal(link.href);
            expect(copies[index].tabIndex).to.equal(-1);
            expect(copies[index].querySelector('img')!.getAttribute('alt')).to.equal('');
          }
          const hero = root.querySelector('[data-testid="compare-agentx-primary"]')!;
          const news = root.querySelector('[data-testid="landing-latest-news"]')!;
          expect(hero.getBoundingClientRect().bottom, 'benchmarks above supporters').to.be.at.most(
            card.getBoundingClientRect().top,
          );
          expect(card.getBoundingClientRect().bottom, 'supporters above news').to.be.at.most(
            news.getBoundingClientRect().top,
          );
          const more = card.querySelector<HTMLAnchorElement>(supportersLink)!;
          expect(more.pathname).to.equal(path === '/' ? '/quotes' : '/zh/quotes');
          const link = more.getBoundingClientRect();
          const logos = card
            .querySelector('[data-testid="supporter-marquee"]')!
            .getBoundingClientRect();
          expect(link.right).to.be.lessThan(logos.left);
          expect(link.top + link.height / 2).to.be.closeTo(first.top + first.height / 2, 1);
          expect(logos.width).to.be.greaterThan(0);
        });
      }
    }
  });

  it('reveals the last logo when tabbing and skips the duplicate links', () => {
    cy.viewport(375, 844);
    cy.visit('/');
    cy.get(supportersLink).focus();
    cy.press(Cypress.Keyboard.Keys.TAB);
    cy.get(primaryLinks).first().should('have.focus');
    cy.get(primaryLinks).eq(-2).focus();
    cy.press(Cypress.Keyboard.Keys.TAB);
    cy.get(primaryLinks).last().should('have.focus').and('be.visible');
    cy.get(marquee).should(($viewport) => {
      const viewport = $viewport[0].getBoundingClientRect();
      const last = $viewport[0]
        .querySelector('ul:first-child li:last-child img')!
        .getBoundingClientRect();
      expect(last.left).to.be.at.least(viewport.left - 1);
      expect(last.right).to.be.at.most(viewport.right + 1);
    });
    cy.press(Cypress.Keyboard.Keys.TAB);
    cy.get('[data-testid="landing-latest-news"] [data-testid="news-feed-prompt"]').should(
      'have.focus',
    );
  });

  it('opens the localized Google quote from the focused logo', () => {
    for (const prefix of ['', '/zh']) {
      cy.visit(prefix || '/');
      cy.get(`${primaryLinks} img[alt="Anyscale"]`).should('not.exist');
      // Enter keyboard modality so :focus-visible stops the moving track.
      cy.press(Cypress.Keyboard.Keys.TAB);
      cy.get(`${primaryLinks} img[alt="Google"]`).closest('a').focus();
      cy.focused().should('have.attr', 'href', `${prefix}/quotes#quote-google`);
      cy.press(Cypress.Keyboard.Keys.ENTER);
      cy.location('pathname').should('eq', `${prefix}/quotes`);
      cy.location('hash').should('eq', '#quote-google');
      cy.get('#quote-google').should('be.visible');
    }
  });

  it('does not shift when client JavaScript hydrates after first paint', () => {
    cy.viewport(412, 823);
    interceptLandingBenchmark();
    cy.request('/')
      .its('body')
      .should('contain', 'InferenceX supporters')
      .and('contain', 'Accelerator benchmarks')
      .and('contain', 'data-testid="landing-accelerators"')
      .and('contain', 'href="/quotes#quote-minimax"')
      .and('not.contain', 'data-testid="launch-banner"')
      .and('not.contain', 'data-banner-variant=')
      .and('not.contain', 'id="landing-banner-prepaint"');

    // The previous page can still be loading a chunk when this intercept starts, and the visit
    // below aborts it. Cypress fails the test when a response callback loses its browser
    // connection, so delay only the scripts requested by the document this test opens.
    const pageUnderTest = `/?hydration-check=${Date.now()}`;
    cy.intercept('GET', '**/_next/static/**/*.js', (request) => {
      if (!String(request.headers.referer ?? '').endsWith(pageUnderTest)) return;
      request.continue((response) => {
        response.setDelay(1500);
      });
    });

    cy.visit(pageUnderTest, {
      onBeforeLoad(win) {
        win.localStorage.removeItem('inferencex-trainium3-glm-5-2-banner-dismissed');
        win.localStorage.setItem('inferencex-landing-banner-variant', 'operatorx');
        observeLayoutShifts(win);
      },
    });

    cy.get('[data-testid="launch-banner"]').should('not.exist');
    cy.get(supportersLink).should('contain.text', 'InferenceX supporters');
    cy.get('[data-testid="compare-agentx-primary"]').should('be.visible');
    cy.get(supportersLink).find('span:visible').should('have.text', 'Supporters');
    expectLowCls();
  });

  it('ignores an old banner dismissal without shifting content', () => {
    cy.viewport(412, 823);
    interceptLandingBenchmark();
    cy.visit('/', {
      onBeforeLoad(win) {
        win.localStorage.setItem('inferencex-trainium3-glm-5-2-banner-dismissed', '1');
        observeLayoutShifts(win);
      },
    });

    cy.get('html').should('not.have.attr', 'data-landing-banner-dismissed');
    cy.get('[data-testid="launch-banner"]').should('not.exist');
    cy.get(supportersLink).find('span:visible').should('have.text', 'Supporters');
    expectLowCls();
  });

  it('reserves the desktop comparison and its localized notes while data loads', () => {
    const hero = '[data-testid="landing-accelerators"]';
    const response = Promise.withResolvers<void>();
    cy.viewport(1440, 1080);
    cy.intercept('GET', '/api/v1/views/inference*', async (request) => {
      await response.promise;
      request.reply({ body: landingBenchmarkFixture().view });
    }).as('acceleratorView');
    cy.visit('/zh', { onBeforeLoad: observeLayoutShifts });
    cy.get(`${hero} [role="status"]`).should('be.visible').and('contain.text', '正在加载基准测试');
    cy.get(hero)
      .should('contain.text', '主机内存按配置计费')
      .then(($hero) => {
        const pendingHeight = $hero[0].getBoundingClientRect().height;
        response.resolve();
        expectLowCls();
        cy.get(hero).should(($loaded) => {
          expect($loaded[0].getBoundingClientRect().height).to.be.closeTo(pendingHeight, 3);
        });
      });
  });

  it('loads the supporter images without extra logo variants on mobile', () => {
    cy.viewport(412, 823);
    cy.visit('/');

    cy.get<HTMLImageElement>(`${primaryLinks} img`).should(($images) => {
      for (const image of $images) expect(image.naturalWidth, image.alt).to.be.greaterThan(0);
    });
    cy.window().then((win) => {
      const resourceNames = win.performance.getEntriesByType('resource').map((entry) => entry.name);
      const displayedLogos = new Set(
        Array.from(
          win.document.querySelectorAll<HTMLImageElement>(
            `[data-testid="landing-latest-news"] img, ${primaryLinks} img`,
          ),
          (img) => img.currentSrc || img.src,
        ),
      );
      const landingLogos = new Set(
        resourceNames.filter((name) => name.includes('/logos/') && !displayedLogos.has(name)),
      );
      expect(landingLogos.size).to.be.lessThan(6);
      expect(
        [...landingLogos].filter((name) => {
          const pathname = new URL(name).pathname;
          return !pathname.endsWith('-color.svg');
        }),
      ).to.deep.eq([]);
      expect(
        resourceNames.some(
          (name) => name.includes('/brand/logo-color.webp') && name.includes('w=128'),
        ),
      ).to.eq(false);
    });
  });

  it('uses system fonts and preloads neither fonts nor supporter logos', () => {
    cy.request('/').then((response) => {
      const linkHeader = String(response.headers.link ?? '');
      const body = String(response.body ?? '');

      const fonts = new Set<string>();
      const logos = new Set<string>();
      const add = (as: string | undefined, url: string | undefined) => {
        if (!url) return;
        if (as === 'font') fonts.add(url);
        else if (as === 'image' && url.startsWith('/logos/')) logos.add(url);
      };

      for (const entry of linkHeader.split(',')) {
        if (!/\brel="?preload\b/u.test(entry)) continue;
        add(
          entry.match(/\bas="?(?<as>[^";\s]+)/u)?.groups?.as,
          entry.match(/<(?<url>[^>]+)>/u)?.groups?.url,
        );
      }

      for (const tag of body.match(/<link\b[^>]*\brel="preload"[^>]*>/gu) ?? []) {
        add(
          tag.match(/\bas="(?<as>[^"]+)"/u)?.groups?.as,
          tag.match(/\bhref="(?<href>[^"]+)"/u)?.groups?.href,
        );
      }

      expect([...fonts]).to.have.length(0);
      expect([...logos]).to.have.length(0);
    });
  });
});
