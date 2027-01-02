import { expectHwKeyPoints, type ScatterPoint } from '../support/scatter-points';
import { interceptPreviewSnapshots } from '../support/preview-snapshot-fixtures';

const tpuDatum = (points: ScatterPoint[]) =>
  points.find((point) => String(point.datum.hwKey).startsWith('tpuv7'))!.datum;

describe('Header links to a slow page', () => {
  for (const [link, path] of [
    ['nav-link-agentx', '/infx/agentx'],
    ['nav-link-dashboard', '/infx/inference/deepseek-v41-flash'],
  ]) {
    it(`shows that ${link} is loading until ${path} is on screen`, () => {
      cy.visit('/about');
      cy.intercept({ pathname: path, headers: { rsc: '1' } }, (request) => {
        request.continue((response) => {
          response.setDelay(1500);
        });
      });
      cy.get(`[data-testid="${link}"]`).click();
      cy.get(`[data-testid="${link}"]`).should('have.attr', 'data-pending', 'true');
      cy.location('pathname').should('eq', path);
      cy.get(`[data-testid="${link}"]`).should('not.have.attr', 'data-pending');
    });
  }
});

describe('Chart Section Tabs — E2E', () => {
  before(() => {
    cy.window().then((win) => {
      win.localStorage.setItem('inferencex-star-modal-dismissed', String(Date.now()));
    });
    cy.visit('/infx/inference');
  });

  it('updates the URL path when switching tabs', () => {
    cy.get('[data-testid="tab-trigger-profit-estimator-per-gigawatt"]').should('not.exist');
    cy.get('[data-testid="tab-trigger-profit-estimator"]').click();
    cy.location('pathname').should('match', /^\/infx\/profit-estimator(?:\/|$)/u);

    cy.get('[data-testid="profit-basis-gw-year"]').click();
    cy.location('pathname').should('match', /^\/infx\/profit-estimator-per-gigawatt(?:\/|$)/u);
    cy.get('[data-testid="tab-trigger-profit-estimator"]').should(
      'have.attr',
      'data-tab-active',
      'true',
    );

    cy.get('[data-testid="tab-trigger-operatorx"]').click();
    cy.url().should('include', '/opx');

    cy.get('[data-testid="tab-trigger-inference"]').click();
    cy.url().should('include', '/infx/inference');
  });

  it('opens Accuracy Evals and Submissions from the footer links', () => {
    for (const key of ['evaluation', 'submissions']) {
      cy.get(`[data-testid="tab-trigger-${key}"]`).should('not.exist');
      cy.get(`[data-testid="footer-link-${key}"]`).scrollIntoView().click();
      cy.location('pathname').should('eq', `/infx/${key}`);
      cy.get(`[data-testid="tab-trigger-${key}"]`).should('have.attr', 'data-tab-active', 'true');
      cy.get('[data-testid="tab-trigger-inference"]').click();
      cy.url().should('include', '/infx/inference');
    }
  });

  it('opens Historical Trends from the footer link', () => {
    cy.get('[data-testid="tab-trigger-historical"]').should('not.exist');

    cy.get('[data-testid="footer-link-historical"]').scrollIntoView().click();
    cy.url().should('include', '/infx/historical');
    cy.get('[data-testid="historical-trends-display"]').should('exist');
  });

  it('opens the TCO Calculator and Fleet Lifecycle from the footer links', () => {
    cy.get('[data-testid="tab-trigger-calculator"]').should('not.exist');
    cy.get('[data-testid="tab-trigger-fleet"]').should('not.exist');

    cy.get('[data-testid="footer-link-calculator"]').scrollIntoView().click();
    cy.url().should('include', '/infx/calculator');
    cy.get('[data-testid="calculator-controls"]').should('exist');

    cy.get('[data-testid="footer-link-fleet"]').scrollIntoView().click();
    cy.url().should('include', '/infx/fleet');
  });

  it('opens First-Token Limits from the footer link', () => {
    cy.get('[data-testid="tab-trigger-first-token"]').should('not.exist');

    cy.get('[data-testid="footer-link-first-token"]').scrollIntoView().click();
    cy.url().should('include', '/infx/first-token');
    cy.get('[data-testid="first-token-controls"]').should('exist');
  });

  it('opens Prefix Cache Reuse from the footer link', () => {
    cy.get('[data-testid="tab-trigger-cache-reuse"]').should('not.exist');

    cy.get('[data-testid="footer-link-cache-reuse"]').scrollIntoView().click();
    cy.url().should('include', '/infx/cache-reuse');
    cy.get('[data-testid="cache-reuse-controls"]').should('exist');
  });

  it('does not offer the retired Chip reliability page', () => {
    cy.get('[data-testid="tab-trigger-reliability"]').should('not.exist');
    cy.get('[data-testid="footer-link-reliability"]').should('not.exist');
  });

  it('opens Chip Specs from the footer link', () => {
    cy.get('[data-testid="tab-trigger-gpu-specs"]').should('not.exist');

    cy.get('[data-testid="footer-link-gpu-specs"]').scrollIntoView().click();
    cy.url().should('include', '/infx/gpu-specs');
    cy.get('[data-testid="gpu-specs-content"]').should('exist');
  });

  it('keeps the sliding indicator aligned after the Konami code unlock inserts the Hidden trigger', () => {
    cy.visit('/infx/inference', {
      onBeforeLoad(win) {
        win.localStorage.removeItem('inferencex-feature-gate-konami-v1');
        win.localStorage.setItem('inferencex-feature-gate', '1');
      },
    });
    cy.get('[data-testid="tab-trigger-hidden"]').should('not.exist');
    cy.get('[data-testid="chart-section-tabs"] .tab-indicator').should('exist');
    cy.get('body').type('{upArrow}{upArrow}{downArrow}{downArrow}');
    cy.get('[data-testid="tab-trigger-hidden"]').should('not.exist');
    cy.get('body').type('{leftArrow}{rightArrow}{leftArrow}{rightArrow}ba');
    cy.get('[data-testid="tab-trigger-hidden"]').should('not.exist');
    cy.get('body').type(
      '{upArrow}{upArrow}{downArrow}{downArrow}{leftArrow}{rightArrow}{leftArrow}{rightArrow}BA',
    );
    cy.get('[data-testid="tab-trigger-hidden"]').should('be.visible');
    cy.get('[data-testid="chart-section-tabs"] .tab-indicator').should(($indicator) => {
      const active = $indicator
        .closest('[data-testid="chart-section-tabs"]')
        .find('[data-tab-active="true"]')[0];
      expect(active, 'active tab link').to.not.equal(undefined);
      const indicator = $indicator[0];
      const match = /translateX\((?<left>-?[\d.]+)px\)/u.exec(indicator.style.transform);
      expect(match, 'indicator transform').to.not.equal(null);
      expect(Number(match!.groups!.left)).to.be.closeTo(active.offsetLeft, 1);
      expect(indicator.getBoundingClientRect().width).to.be.closeTo(active.offsetWidth, 1);
    });
    cy.reload();
    cy.get('[data-testid="tab-trigger-hidden"]').should('be.visible');
    cy.window().then((win) => win.localStorage.removeItem('inferencex-feature-gate-konami-v1'));
  });

  for (const [path, landing] of [
    ['/pwx', '/'],
    ['/zh/pwx', '/zh'],
    ['/pwx/tutorial', '/'],
    ['/zh/pwx/tutorial', '/zh'],
  ] as const) {
    it(`sends a locked visitor from ${path} to the landing page`, () => {
      cy.visit(path, {
        onBeforeLoad(win) {
          win.localStorage.setItem('inferencex-star-modal-dismissed', String(Date.now()));
          win.localStorage.removeItem('inferencex-feature-gate-konami-v1');
          win.localStorage.setItem('inferencex-feature-gate', '1');
        },
      });
      cy.location('pathname').should('eq', landing);
    });
  }

  it('keeps PowerX open once the feature gate is unlocked', () => {
    cy.visit('/pwx', {
      onBeforeLoad(win) {
        win.localStorage.setItem('inferencex-star-modal-dismissed', String(Date.now()));
        win.localStorage.setItem('inferencex-feature-gate-konami-v1', '1');
      },
    });
    cy.get('[data-testid="inference-chart-display"]').should('exist');
    cy.location('pathname').should('eq', '/pwx');
  });

  it('permanently redirects the retired PowerX page to the inference dashboard', () => {
    cy.request({ url: '/gpu-metrics?gm_runId=12345', followRedirect: false }).then((response) => {
      expect(response.status).to.eq(308);
      expect(response.headers.location).to.eq('/infx/inference?gm_runId=12345');
    });
    cy.request({ url: '/zh/gpu-metrics', followRedirect: false }).then((response) => {
      expect(response.status).to.eq(308);
      expect(response.headers.location).to.eq('/zh/infx/inference');
    });
  });
});

describe('First-load navigation', () => {
  beforeEach(() => {
    cy.visit('/', {
      onBeforeLoad(win) {
        win.localStorage.removeItem('inferencex-starred');
        win.localStorage.setItem('inferencex-star-modal-dismissed', String(Date.now()));
        win.localStorage.removeItem('inferencex-trainium3-glm-5-2-banner-dismissed');
        win.localStorage.setItem('inferencex-landing-banner-variant', 'ubenchx');
      },
    });

    cy.get('body').should('not.have.attr', 'data-scroll-locked');
  });

  it('navigates to articles from the footer', () => {
    cy.get('[data-testid="footer-link-articles"]').scrollIntoView().click();
    cy.location('pathname').should('eq', '/blog');
  });

  [
    { home: '/', path: '/overview', label: 'Overview', heading: 'Tools' },
    { home: '/zh', path: '/zh/overview', label: '总览', heading: '工具' },
  ].forEach(({ home, path, label, heading }) => {
    it(`opens ${path} from the footer tools with one click`, () => {
      if (home !== '/') cy.visit(home);
      cy.get(`[data-testid="header"] a[href="${path}"]`).should('not.exist');
      cy.get('[data-testid="footer-links-tools"]').within(() => {
        cy.get('h2').should('have.text', heading);
        cy.get('[data-testid="footer-link-overview"]')
          .should('have.text', label)
          .and('have.attr', 'href', path)
          .and('not.have.attr', 'aria-current');
      });
      cy.get('[data-testid="footer-link-overview"]').scrollIntoView().click();
      cy.location('pathname').should('eq', path);
      cy.get('[data-testid="footer-link-overview"]').should('have.attr', 'aria-current', 'page');
    });
  });

  it('navigates to dashboard from the header with one click', () => {
    cy.get('[data-testid="nav-link-dashboard"]').click();
    cy.location('pathname').should('eq', '/infx/inference/deepseek-v41-flash');
    cy.get('[data-testid="model-selector"]').should('contain.text', 'DeepSeek V4.1 Flash');
  });

  it('navigates to comparisons from the footer with one click', () => {
    cy.get('[data-testid="footer-link-compare"]').click();
    cy.location('pathname').should('eq', '/compare');
  });

  it('navigates to AgentX from the header with one click', () => {
    cy.get('[data-testid="nav-link-agentx"]').should('have.attr', 'href', '/infx/agentx');
    cy.get('[data-testid="nav-link-agentx"]').click();
    cy.location('pathname').should('eq', '/infx/agentx');
  });

  it('opens inference from the landing page without an intervening dialog', () => {
    cy.get('[data-testid="compare-agentx-dashboard-link"]').click();
    cy.location('pathname').should('eq', '/infx/inference/deepseek-v41-flash');
    cy.get('[data-testid="launch-modal"]').should('not.exist');
  });

  it('opens the token revenue calculator from the landing page', () => {
    cy.get('[data-testid="compare-agentx-revenue-calculator-link"]').click();
    cy.location('pathname').should('eq', '/infx/profit-estimator-per-gigawatt');
  });
});

describe('Paused Trainium3 launch banner', { testIsolation: true }, () => {
  for (const locale of ['', '/zh']) {
    for (const variant of ['ubenchx', 'operatorx']) {
      it(`leaves the banner off ${locale || '/'} for the saved ${variant} arm`, () => {
        cy.visit(locale || '/', {
          onBeforeLoad(win) {
            win.localStorage.setItem('inferencex-landing-banner-variant', variant);
            win.localStorage.removeItem('inferencex-landing-news-modal-dismissed');
          },
        });
        cy.get(`main a[href^="${locale}/infx/inference"]:visible`).should('exist');
        cy.get('[data-testid="launch-modal"]').should('not.exist');
        cy.get('[data-testid="launch-banner"]').should('not.exist');
        cy.get('html').should('not.have.attr', 'data-landing-banner-variant');
        cy.window()
          .its('localStorage')
          .invoke('getItem', 'inferencex-landing-banner-variant')
          .should('eq', variant);
      });
    }
  }
});

describe('TPUv7 results', { testIsolation: true }, () => {
  beforeEach(() => {
    interceptPreviewSnapshots({ overFixtures: true });
  });

  for (const locale of ['', '/zh']) {
    it(`preserves TPUv7 FP8 cost basis in ${locale || '/'} share URLs`, () => {
      cy.visit(`${locale}/infx/inference?g_model=Qwen-3.5-397B-A17B&i_seq=8k/1k&i_prec=fp8`);
      cy.location('pathname').should('eq', `${locale}/infx/inference`);
      cy.get('[data-testid="inference-chart-display"]').should('be.visible');
      expectHwKeyPoints('tpuv7', true);
      cy.location('href').then((href) => {
        const url = new URL(href);
        url.searchParams.set('g_model', 'Qwen-3.5-397B-A17B');
        url.searchParams.set('i_seq', '8k/1k');
        url.searchParams.set('i_prec', 'fp8');
        url.searchParams.set('i_metric', 'y_costh');
        cy.visit(url.toString());
      });
      cy.get('[data-testid="tco-basis-external"]').should('have.attr', 'aria-pressed', 'true');
      expectHwKeyPoints('tpuv7', true);
      cy.scatterPoints().then((initial) => {
        const external = { ...tpuDatum(initial) };
        const internalCost = (external.y * 1.03) / 1.21;
        cy.get('[data-testid="tco-basis-internal"]').click();
        cy.scatterPoints().should((points) => {
          expect(tpuDatum(points).y).to.be.closeTo(internalCost, 1e-8);
          expect(tpuDatum(points).x).to.equal(external.x);
        });
        cy.get('[data-testid="share-button"]').first().click();
        cy.get('[data-testid="share-url-input"]')
          .invoke('val')
          .should('include', 'g_tco=internal')
          .then((url) => cy.visit(String(url)));
        cy.get('[data-testid="tco-basis-internal"]').should('have.attr', 'aria-pressed', 'true');
        cy.scatterPoints().should((points) => {
          expect(tpuDatum(points).y).to.be.closeTo(internalCost, 1e-8);
        });
        cy.viewport(390, 844);
        cy.get('[data-testid="inference-secondary-controls"] > button').click();
        cy.get('[data-testid="tco-basis-toggle"]').scrollIntoView().should('be.visible');
        cy.get('[data-testid="tco-basis-external"]').click();
        cy.scatterPoints().should((points) => {
          expect(tpuDatum(points).y).to.be.closeTo(external.y, 1e-8);
        });
      });
    });
  }
  it('hides the TCO basis selector outside Qwen3.5 8K/1K', () => {
    cy.visit('/infx/inference?g_model=DeepSeek-V4-Pro&i_seq=8k/1k&i_metric=y_costh', {
      onBeforeLoad(win) {
        win.localStorage.setItem('inferencex-star-modal-dismissed', String(Date.now()));
      },
    });
    cy.get('[data-testid="inference-chart-display"]').should('be.visible');
    cy.get('[data-testid="yaxis-metric-selector"]').should('exist');
    cy.get('[data-testid="tco-basis-toggle"]').should('not.exist');
  });
});

describe('H3 video performance history', () => {
  beforeEach(() => {
    cy.intercept('GET', '/api/video-runs?format=history&page=*', {
      schemaVersion: 1,
      entries: [],
      nextPage: null,
    }).as('historyList');
  });
  it('keeps the hidden VideoGenX tab behind the shared unlock and noindex', () => {
    cy.viewport(1440, 1000);
    cy.visit('/vgx', {
      onBeforeLoad(win) {
        win.localStorage.removeItem('inferencex-feature-gate-konami-v1');
      },
    });
    // The dashboard loads published history in the same hydration pass that attaches the unlock
    // key listener, so wait for that request before typing.
    cy.wait('@historyList');
    cy.get('[data-testid="video-results-stage"] video').should('not.exist');
    cy.get('[data-testid="tab-trigger-hidden"]').should('not.exist');
    cy.viewport(390, 844);
    cy.get('[data-testid="mobile-tab-video"]').should(($tab) => {
      const { left, right } = $tab[0].getBoundingClientRect();
      expect(left).to.be.at.least(0);
      expect(right).to.be.at.most(390);
    });
    cy.viewport(1440, 1000);
    cy.get('body').type(
      '{upArrow}{upArrow}{downArrow}{downArrow}{leftArrow}{rightArrow}{leftArrow}{rightArrow}BA',
    );
    cy.get('[data-testid="tab-trigger-hidden"]').click();
    cy.get('[data-testid="tab-trigger-video"][href="/vgx"]').should('have.text', 'VideoGenX');
    cy.get('head meta[name="robots"]').should('have.attr', 'content', 'noindex, nofollow');
  });
});

describe('pre-split dashboard URLs', () => {
  for (const [from, to] of [
    ['/inference/deepseek-r1?i_seq=8k%2F1k', '/infx/inference/deepseek-r1?i_seq=8k%2F1k'],
    ['/agentx/methodology', '/infx/agentx/methodology'],
    ['/agentic-workload-explorer/methodology', '/infx/agentic-workload-explorer/methodology'],
  ]) {
    it(`sends ${from} to ${to} in one 308`, () => {
      cy.request({ url: from, followRedirect: false }).then((response) => {
        expect(response.status).to.eq(308);
        const location = new URL(response.headers.location as string, 'http://x');
        expect(`${location.pathname}${location.search}`).to.eq(to);
      });
    });
  }
});
