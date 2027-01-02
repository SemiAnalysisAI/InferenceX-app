import { PROMO_VIDEO_SRC } from '../../src/components/about/promo-assets';
import { RETIRED_THEME_COLORS } from '../../src/lib/themes/themes';
import { assertLightSite, changeSavedTheme } from '../support/theme';

const optionalThemes = Object.keys(RETIRED_THEME_COLORS);
const featureCode =
  /THREE\.WebGLRenderer|WebGLRenderer:|LOS SANTOS 3D|minecraft-click\.mp3|ender-dragon\.mp3|Loading Luigi Circuit|inferencex-minecraft-worlds|mc-panorama-cube|\.mc-hotbar-wrap|\.mc-boss|\.mc-endgame-guide|\.csgo-scene|\.gta-scene|\.mc-dragon-flyacross|\.kart-scene|\.excalidraw-(?:scene|relay|board-toggles|ip-workbench)|excalidraw-theme\.css|orange-chicken-theme\.css|lego-theme\.css|\.lego-scene|ghibli-theme\.css|\.ghibli-scene|simpsons-theme\.css|\.simpsons-scene|south-park-theme\.css|\.south-park-scene|\.orange-chicken-marker|\.orange-chicken-theme-banner|font-family:\s*["']?(?:Monocraft|Pricedown|ChaletComprime|Excalifont|Lego|Ghibli|Simpsons|Springfield|SouthPark|Virgil|Csgo|OrangeChicken)/i;
const featureAsset = new RegExp(
  `/decorative/(?:${optionalThemes.join('|')})/|minecraft-click\\.mp3|Monocraft-|Pricedown|ChaletComprime|Excalifont-|Lego-|Ghibli-|Simpsons-|springfield-|SouthPark-|Virgil-|Csgo-|OrangeChicken-|youtube(?:-nocookie)?\\.com|ytimg\\.com`,
  'i',
);
const featureElements =
  '[data-testid="minecraft-game"], [data-testid="minecraft-play-banner"], [data-testid="kart-game"], [data-testid$="-theme-banner"], .mc-dragon-flyacross, .orange-chicken-marker, .oc-marker, .orange-chicken-scene';
const isFeatureAsset = (url: string) => featureAsset.test(decodeURIComponent(url));

function saveMediaOptIns(win: Window, enabled: boolean) {
  for (const theme of optionalThemes) {
    win.localStorage.setItem(`${theme}-music`, String(enabled));
    win.localStorage.setItem(`${theme}-sound`, String(enabled));
  }
}

/** Script and style URLs whose bodies were already checked; build assets do not change per URL. */
const resourcesWithoutFeatureCode = new Set<string>();

function expectNoOptionalResources(requests: string[], page: 'about' | 'other' = 'other') {
  cy.window().then((win) => {
    expect(requests.filter(isFeatureAsset), 'optional requests started').to.deep.equal([]);
    const resources = win.performance.getEntriesByType('resource');
    expect(resources.filter((entry) => isFeatureAsset(entry.name))).to.have.length(0);
    expect(
      [...win.document.fonts].filter((font) =>
        /monocraft|pricedown|chalet|excalifont|lego|ghibli|simpsons|southpark|virgil|csgo|orangechicken|springfield/i.test(
          font.family,
        ),
      ),
    ).to.have.length(0);
    for (const resource of resources.filter((entry) => /\.(?:js|css)(?:\?|$)/.test(entry.name))) {
      if (resourcesWithoutFeatureCode.has(resource.name)) continue;
      cy.request(resource.name)
        .its('body')
        .should('not.match', featureCode)
        .then(() => {
          resourcesWithoutFeatureCode.add(resource.name);
        });
    }
  });
  cy.get(featureElements).should('not.exist');
  cy.get('audio, iframe[src*="youtube"]').should('not.exist');
  if (page === 'about') {
    // About has a single on-demand explainer. A theme change must never play or fetch it.
    cy.get('video').should('have.length', 1).and('have.attr', 'preload', 'none');
    cy.get('video').should('not.have.attr', 'autoplay');
    cy.get('video').should('have.prop', 'paused', true);
    cy.get('video source').should('have.length', 1).and('have.attr', 'src', PROMO_VIDEO_SRC);
    cy.then(() => expect(requests).not.to.include(PROMO_VIDEO_SRC));
  } else {
    cy.get('video').should('not.exist');
  }
}
const seo = (doc: Document) => [
  doc.title,
  doc.querySelector('meta[name="description"]')?.getAttribute('content'),
  doc.querySelector('link[rel="canonical"]')?.getAttribute('href'),
  ...[
    ...doc.querySelectorAll('meta[name="robots"], meta[property^="og:"], meta[name^="twitter:"]'),
  ].map((node) => node.outerHTML),
  ...[...doc.querySelectorAll('link[hreflang], script[type="application/ld+json"]')].map(
    (node) => node.outerHTML,
  ),
  ...[...doc.querySelectorAll('h1, h2')].map((node) => node.textContent),
];

describe('optional themes stay off the default page', () => {
  for (const retired of ['doom', 'halo', 'minecraft', 'orange-chicken']) {
    it(`ignores a retired ${retired} preference without rewriting it`, () => {
      cy.visit('/', {
        onBeforeLoad(win) {
          win.localStorage.setItem('theme', retired);
          saveMediaOptIns(win, false);
        },
      });
      assertLightSite(retired);
      cy.get('html').should('not.have.class', retired);
    });
  }

  for (const route of ['/', '/zh']) {
    it(`${route} ignores a retired kart preference on first load and reload`, () => {
      const requests: string[] = [];
      cy.intercept('GET', '**', (request) => {
        requests.push(request.url);
      });
      cy.visit(route, {
        onBeforeLoad(win) {
          win.localStorage.setItem('theme', 'kart');
          saveMediaOptIns(win, false);
        },
      });
      assertLightSite('kart');
      cy.get('html').should('not.have.class', 'kart');
      cy.get('[data-testid="theme-option-kart"]').should('not.exist');
      expectNoOptionalResources(requests);
      cy.reload();
      assertLightSite('kart');
      cy.get('html').should('not.have.class', 'kart');
      expectNoOptionalResources(requests);
      cy.then(() => {
        expect(requests.filter((url) => url.includes('/decorative/kart/'))).to.deep.equal([]);
      });
    });
  }

  for (const [theme, route, width] of [
    ['light', '/', 1440],
    ['dark', '/', 390],
    ['light', '/zh', 390],
    ['dark', '/zh', 1440],
    ['default', '/', 390],
    ['default', '/zh', 1440],
    ['system', '/zh', 1440],
  ] as const) {
    it(`${theme} ${route} at ${width}px does not load theme code, assets or fonts`, () => {
      const requests: string[] = [];
      cy.intercept('GET', '**', (request) => {
        requests.push(request.url);
      });
      cy.viewport(width, 900);
      cy.visit(route, {
        onBeforeLoad(win) {
          if (theme === 'default') win.localStorage.removeItem('theme');
          else win.localStorage.setItem('theme', theme);
          saveMediaOptIns(win, true);
        },
      });
      assertLightSite(theme === 'default' ? null : theme);
      cy.get('.splash-text, [data-theme-toggles]').should('not.exist');
      cy.scrollTo('bottom');
      expectNoOptionalResources(requests);
      cy.document().then((doc) => {
        if (theme !== 'light' && theme !== 'default') return;
        const baseline = seo(doc);
        changeSavedTheme('dark');
        assertLightSite('dark');
        cy.document().should((current) => expect(seo(current)).to.deep.equal(baseline));
        expectNoOptionalResources(requests);
        cy.reload();
        assertLightSite('dark');
      });
    });
  }

  for (const theme of optionalThemes) {
    for (const prefix of ['', '/zh']) {
      it(`${prefix || 'English'} embed ignores saved ${theme} before and after hydration`, () => {
        const requests: string[] = [];
        cy.intercept('GET', '**', (request) => {
          requests.push(request.url);
        });
        cy.visit(`${prefix}/embed/model/deepseek-v4?theme=light`, {
          onBeforeLoad(win) {
            win.localStorage.setItem('theme', theme);
            saveMediaOptIns(win, true);
          },
        });
        cy.get('html')
          .should('have.class', 'light')
          .and('not.have.class', theme)
          .and('have.attr', 'data-inferencex-embed');
        cy.get('[data-testid="embed-frame"]').should('be.visible');
        cy.window().should((win) => expect(win.localStorage.getItem('theme')).to.equal('light'));
        cy.get('[data-testid="theme-toggle"]').should('not.exist');
        expectNoOptionalResources(requests);
      });
    }
  }

  for (const prefix of ['', '/zh']) {
    it(`honors the host's dark skin on ${prefix}/embed without changing the site preference`, () => {
      cy.visit(`${prefix}/embed/model/deepseek-v4?theme=vllm-dark`, {
        onBeforeLoad(win) {
          win.localStorage.setItem('theme', 'light');
        },
      });
      cy.get('[data-testid="embed-frame"]').should('be.visible');
      cy.get('html').should('have.class', 'dark').and('not.have.class', 'light');
      cy.get('html').should('have.attr', 'data-inferencex-skin', 'vllm');
      cy.window().should((win) => expect(win.localStorage.getItem('theme')).to.equal('light'));
      cy.visit(`${prefix}/about`);
      assertLightSite('light');
    });
  }

  it('keeps crawler metadata and content independent of the optional themes', () => {
    for (const route of ['/', '/zh']) {
      cy.request({ url: route, headers: { 'User-Agent': 'Googlebot' } }).then(({ body }) => {
        const doc = new DOMParser().parseFromString(body, 'text/html');
        expect(doc.documentElement.classList.contains('light')).to.equal(true);
        expect(doc.documentElement.style.colorScheme).to.equal('light');
        expect(doc.title).not.to.equal('');
        expect(doc.querySelector('meta[name="description"]')?.getAttribute('content'))
          .to.be.a('string')
          .and.not.equal('');
        expect(doc.querySelector('link[rel="canonical"]')).not.to.equal(null);
        expect(doc.querySelector('link[hreflang="zh-CN"]')).not.to.equal(null);
        expect(doc.querySelector('script[type="application/ld+json"]')).not.to.equal(null);
        expect(doc.querySelector('h1, h2')).not.to.equal(null);
        expect(doc.querySelector('meta[name="robots"]')?.getAttribute('content')).not.to.contain(
          'noindex',
        );
        expect(
          [...doc.querySelectorAll('link[rel="preload"], link[rel="modulepreload"]')].filter(
            (link) => isFeatureAsset(link.getAttribute('href') ?? ''),
          ),
        ).to.have.length(0);
        expect(doc.querySelector(featureElements)).to.equal(null);
        cy.request(route).then((normal) => {
          const normalDoc = new DOMParser().parseFromString(normal.body, 'text/html');
          expect(normalDoc.documentElement.classList.contains('light')).to.equal(true);
          expect(normalDoc.documentElement.style.colorScheme).to.equal('light');
          expect(seo(normalDoc)).to.deep.equal(seo(doc));
          expect(isFeatureAsset(String(normal.headers.link ?? ''))).to.equal(false);
        });
      });
    }
  });

  for (const route of ['/about', '/zh/about']) {
    it(`${route} preserves the light palette and page metadata through storage events`, () => {
      const requests: string[] = [];
      cy.intercept('GET', '**', (request) => {
        requests.push(request.url);
      });
      cy.visit(route, {
        onBeforeLoad(win) {
          win.localStorage.setItem('theme', 'dark');
          saveMediaOptIns(win, true);
        },
      });
      assertLightSite('dark');
      cy.document().then((doc) => {
        const baseline = seo(doc);
        for (const mode of ['light', 'dark', 'system', 'minecraft']) {
          changeSavedTheme(mode);
          assertLightSite(mode);
          cy.get('html').should('not.have.class', 'minecraft');
          cy.document().should((current) => expect(seo(current)).to.deep.equal(baseline));
          expectNoOptionalResources(requests, 'about');
        }
      });
    });
  }
});
