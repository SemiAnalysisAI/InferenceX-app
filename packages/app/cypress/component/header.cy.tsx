import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';

import { Header } from '@/components/header/header';
import benchmarkStyles from '@/components/inference/benchmark/benchmark.module.css';
import { ThemeProvider } from '@/components/ui/theme-provider';
import { registerAnalyticsClient } from '@/lib/analytics/analytics';
import { createMockRouter } from '../support/mock-router';
import { assertLightSite, changeSavedTheme } from '../support/theme';

const cssAnchor = document.createElement('noscript');
cssAnchor.id = '__next_css__DO_NOT_USE__';
document.head.append(cssAnchor);
require('@/app/globals.css');

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: false } },
});

const MIN_TOUCH_PX = 44;
const EPSILON = 0.5;
const DASHBOARD_PATH = '/infx/inference/deepseek-v41-flash';
const HEADER_LABELS = {
  en: ['Home', 'Dashboard', 'UBenchX', 'AgentX', 'News', 'About', 'Supporters'],
  zh: ['首页', '仪表板', 'UBenchX', 'AgentX', '动态', '关于', '支持者'],
};

function checkOrder(selector: string, expected: string[]) {
  cy.get(selector).should(($links) => {
    expect([...$links].map((link) => link.textContent?.trim())).to.deep.equal(expected);
  });
}

function rectOf(selector: string) {
  return cy.get(selector).then(($el) => $el[0].getBoundingClientRect());
}

describe('Header', () => {
  let mockRouter: ReturnType<typeof createMockRouter>;

  function mountHeader(pathname: string) {
    cy.mount(
      <AppRouterContext.Provider value={mockRouter}>
        <PathnameContext.Provider value={pathname}>
          <QueryClientProvider client={queryClient}>
            <ThemeProvider>
              <Header />
            </ThemeProvider>
          </QueryClientProvider>
        </PathnameContext.Provider>
      </AppRouterContext.Provider>,
    );
  }

  beforeEach(() => {
    cy.window().then((win) => win.localStorage.setItem('theme', 'light'));
    mockRouter = createMockRouter();
    mountHeader('/');
  });

  it('keeps the sticky header opaque enough that content cannot show through', () => {
    cy.get('[data-testid="header"]').should(($el) => {
      const style = getComputedStyle($el[0]);
      expect(style.backgroundColor, 'opaque white canvas').to.equal('rgb(255, 255, 255)');
      expect(style.opacity, 'fully opaque').to.equal('1');
      expect(style.position, 'stays in view').to.equal('sticky');
    });
  });

  it('pushes the desktop Dashboard link exactly once without a timer-based re-push', () => {
    cy.clock();
    cy.get('[data-testid="nav-link-dashboard"]').click();
    cy.wrap(mockRouter.push).should('have.been.calledOnceWith', DASHBOARD_PATH);
    cy.tick(5000);
    cy.wrap(mockRouter.push).should('have.been.calledOnce');
  });

  it('pushes locale navigation exactly once outside Overview', () => {
    cy.clock();
    mountHeader('/infx/inference');
    cy.get('[data-testid="language-toggle"]')
      .invoke('attr', 'href')
      .then((href) => {
        expect(href).to.include('/zh/infx/inference');
        cy.get('[data-testid="language-toggle"]').click();
        cy.wrap(mockRouter.push).should('have.been.calledOnceWith', href);
        cy.tick(5000);
        cy.wrap(mockRouter.push).should('have.been.calledOnce');
      });
  });

  it('reports whether a nav link was clicked in the desktop nav or the mobile menu', () => {
    registerAnalyticsClient({ capture: cy.stub().as('capture') });
    cy.viewport(1440, 900);
    cy.get('[data-testid="nav-link-dashboard"]').click();
    cy.get('@capture').should('have.been.calledWith', 'header_dashboard_clicked', {
      placement: 'header_desktop',
    });
    cy.viewport(375, 812);
    cy.get('[data-testid="mobile-menu-toggle"]').click();
    cy.get('@capture').should('have.been.calledWith', 'header_mobile_menu_toggled', {
      placement: 'header',
    });
    cy.get('[data-testid="mobile-menu"]').contains('a', 'Dashboard').click();
    cy.get('@capture').should('have.been.calledWith', 'header_dashboard_clicked', {
      placement: 'header_mobile',
    });
  });

  it('makes a click on the tab already showing a no-op', () => {
    mountHeader(DASHBOARD_PATH);
    cy.get('[data-testid="nav-link-dashboard"]').should('have.attr', 'aria-current', 'page');
    cy.get('[data-testid="nav-link-dashboard"]').click();
    cy.wrap(mockRouter.push).should('not.have.been.called');
  });

  it('navigates Dashboard straight to the default model, skipping the bare-path redirect', () => {
    mountHeader('/infx/evaluation');
    cy.get('[data-testid="nav-link-dashboard"]')
      .should('have.attr', 'href', DASHBOARD_PATH)
      .click();
    cy.wrap(mockRouter.push).should('have.been.calledWith', DASHBOARD_PATH);
    cy.wrap(mockRouter.push).should('not.have.been.calledWith', '/infx/inference');
  });

  it('shows AgentX as a top-level nav link and highlights AgentX child pages', () => {
    cy.get('[data-testid="nav-link-agentx"]')
      .should('be.visible')
      .and('have.attr', 'href', '/infx/agentx');

    mountHeader('/infx/agentx/claude-code-traces');
    cy.get('[data-testid="nav-link-agentx"]').should('have.attr', 'aria-current', 'page');
  });

  it('keeps AgentX in the Chinese navigation tree', () => {
    mountHeader('/zh/infx/agentx');
    cy.get('[data-testid="nav-link-agentx"]')
      .should('be.visible')
      .and('contain.text', 'AgentX')
      .and('have.attr', 'href', '/zh/infx/agentx')
      .and('have.attr', 'aria-current', 'page');
  });

  it('localizes the mobile navigation accessible name without changing English', () => {
    cy.viewport(390, 844);
    cy.get('[data-testid="mobile-menu-toggle"]').should(
      'have.attr',
      'aria-label',
      'Navigation menu',
    );

    mountHeader('/zh/infx/inference');
    cy.get('[data-testid="mobile-menu-toggle"]').should('have.attr', 'aria-label', '导航菜单');
  });

  Object.entries(HEADER_LABELS).forEach(([locale, expected]) => {
    it(`keeps desktop and mobile primary links in the same order in ${locale}`, () => {
      cy.viewport(1280, 900);
      mountHeader(locale === 'zh' ? '/zh' : '/');
      checkOrder('[data-testid^="nav-link-"]:visible', expected);
      cy.viewport(390, 844);
      cy.get('[data-testid="mobile-menu-toggle"]').click();
      checkOrder('[data-testid="mobile-menu"] a:visible', expected);
    });
  });

  it('shows the GitHub stars button linking to the correct repo', () => {
    cy.get('[data-testid="header-star-button"]').should('be.visible');
    cy.get('[data-testid="header-star-button"]')
      .should('have.attr', 'href')
      .and('include', 'github.com/SemiAnalysisAI/InferenceX');
  });

  it('shows mobile hamburger menu on small viewports', () => {
    cy.viewport(375, 812);
    cy.get('[data-testid="nav-link-dashboard"]').should('not.be.visible');
    cy.get('[data-testid="mobile-menu-toggle"]')
      .should('be.visible')
      .and('have.attr', 'aria-expanded', 'false')
      .click()
      .should('have.attr', 'aria-expanded', 'true');
    cy.get('[data-testid="mobile-menu"]').within(() => {
      cy.contains('a', 'Overview').should('not.exist');
      cy.contains('a', 'Dashboard').should('be.visible').and('have.attr', 'href', DASHBOARD_PATH);
      cy.contains('a', 'UBenchX')
        .should('be.visible')
        .and('have.attr', 'href', '/ubx/rubin/mma-best-k');
      cy.contains('a', 'AgentX').should('be.visible').and('have.attr', 'href', '/infx/agentx');
      cy.contains('a', 'Comparisons').should('not.exist');
      cy.contains('a', 'Articles').should('not.exist');
      cy.contains('a', 'News').should('be.visible').and('have.attr', 'href', '/news');
      cy.contains('a', 'Supporters').should('be.visible').and('have.attr', 'href', '/quotes');
      cy.contains('a', 'Telemetry').should('not.exist');
    });
  });

  ['/about', '/zh/about'].forEach((pathname) => {
    it(`dismisses the mobile menu without navigating when reselecting ${pathname}`, () => {
      cy.viewport(390, 844);
      mountHeader(pathname);
      cy.get('[data-testid="mobile-menu-toggle"]').click();
      cy.get('nav[data-testid="mobile-menu"]').then(($menu) => {
        cy.get('[data-testid="mobile-menu-toggle"]')
          .should('have.attr', 'aria-controls', $menu.attr('id'))
          .and('have.attr', 'aria-label', $menu.attr('aria-label'));
      });
      cy.get(`[data-testid="mobile-menu"] a[href="${pathname}"]`).click();
      cy.get('[data-testid="mobile-menu"]').should('not.exist');
      cy.get('[data-testid="mobile-menu-toggle"]')
        .should('be.focused')
        .and('have.attr', 'aria-expanded', 'false');
      cy.wrap(mockRouter.push).should('not.have.been.called');
    });
  });

  it('leaves focus outside the menu when Escape comes from another control', () => {
    cy.viewport(390, 844);
    cy.get('[data-testid="mobile-menu-toggle"]').click();
    cy.get('[data-testid="language-toggle"]').focus().type('{esc}');
    cy.get('[data-testid="mobile-menu"]').should('not.exist');
    cy.get('[data-testid="language-toggle"]').should('be.focused');
  });

  it('returns focus to the toggle on Escape from a mobile navigation link', () => {
    cy.viewport(375, 812);
    cy.get('[data-testid="mobile-menu-toggle"]').click();
    cy.get('[data-testid="mobile-menu"] a').first().focus().type('{esc}');
    cy.get('[data-testid="mobile-menu"]').should('not.exist');
    cy.get('[data-testid="mobile-menu-toggle"]')
      .should('be.focused')
      .and('have.attr', 'aria-expanded', 'false');
  });

  function mountCompactHeader() {
    cy.viewport(390, 844);
    mountHeader(DASHBOARD_PATH);
    cy.get('#mobile-benchmark-actions').then(($slot) => {
      const bar = $slot[0].ownerDocument.createElement('div');
      bar.className = benchmarkStyles.bar;
      $slot[0].append(bar);
    });
  }

  it('restores visible focus after interacting with search from the compact menu', () => {
    mountCompactHeader();
    const toggle = '[data-testid="mobile-menu-toggle"]';
    cy.get(toggle).click();
    cy.get('[data-testid="site-search-toggle"]').click();
    cy.get('[data-testid="site-search-dialog"] input').click().type('{esc}');
    cy.get('[data-testid="site-search-dialog"]').should('not.exist');
    cy.get(toggle)
      .should('be.visible')
      .and('be.focused')
      .and('have.attr', 'aria-expanded', 'false');
  });

  it('keeps one set of tools ahead of the links inside the compact benchmark menu', () => {
    mountCompactHeader();
    const toggle = '[data-testid="mobile-menu-toggle"]';
    cy.get('[data-testid="site-search-toggle"]').should('not.be.visible');
    cy.get('[data-testid="language-toggle"]').should('not.be.visible');
    cy.get(toggle).click().should('be.focused');
    cy.get('[data-testid="theme-toggle"]').should('not.exist');
    for (const control of ['site-search-toggle', 'language-toggle']) {
      cy.press(Cypress.Keyboard.Keys.TAB);
      cy.get(`[data-testid="${control}"]`).should('have.length', 1).and('be.focused');
    }
    cy.press(Cypress.Keyboard.Keys.TAB);
    cy.get('[data-testid="mobile-menu"] a').first().should('be.focused');
    cy.get('[data-testid="language-toggle"]').focus().type('{esc}');
    cy.get(toggle).should('be.focused').and('have.attr', 'aria-expanded', 'false');
    cy.get('[data-testid="site-search-toggle"]').should('not.be.visible');
    cy.get('[data-testid="language-toggle"]').should('not.be.visible');
  });

  for (const width of [390, 1440]) {
    it(`shows a focus outline as Tab moves across the header actions at ${width}px`, () => {
      cy.viewport(width, 844);
      const actions = ['site-search-toggle', 'language-toggle'];
      if (width === 390) actions.push('mobile-menu-toggle');

      const precedingLink = width === 390 ? 'header-brand' : 'header-star-button';
      cy.get(`[data-testid="${precedingLink}"]`).focus();
      for (const action of actions) {
        cy.press(Cypress.Keyboard.Keys.TAB);
        cy.get(`[data-testid="${action}"]`)
          .should('be.focused')
          .should(($control) => {
            const style = getComputedStyle($control[0]);
            expect(style.outlineStyle, action).to.equal('solid');
            expect(style.outlineWidth, action).to.equal('2px');
            expect(style.outlineOffset, action).to.equal('2px');
          });
      }
    });
  }

  it('keeps header utilities consistent when another tab changes the saved theme', () => {
    cy.viewport(390, 844);
    for (const theme of ['light', 'dark']) {
      changeSavedTheme(theme);
      assertLightSite(theme);
      cy.get('[data-testid="language-toggle"]').then(($language) => {
        const language = getComputedStyle($language[0]);
        for (const selector of ['site-search-toggle', 'mobile-menu-toggle']) {
          cy.get(`[data-testid="${selector}"]`).should(($control) => {
            const style = getComputedStyle($control[0]);
            expect(style.color, `${theme}: ${selector} color`).to.equal(language.color);
            expect(style.borderRadius, `${theme}: ${selector} shape`).to.equal(
              language.borderRadius,
            );
          });
        }
      });
    }
  });

  it('fits a 320px phone that shows a classic 15px scrollbar (305px content width)', () => {
    cy.viewport(305, 700);
    cy.get('[data-testid="header"]').then(($header) => {
      const header = $header[0];
      expect(header.scrollWidth, 'header scrollWidth').to.be.at.most(header.clientWidth);
    });
    cy.document().then((doc) => {
      expect(doc.documentElement.scrollWidth, 'document scrollWidth').to.be.at.most(
        doc.documentElement.clientWidth,
      );
    });
  });

  it('pushes the mobile Dashboard link exactly once without a timer-based re-push', () => {
    cy.clock();
    cy.viewport(375, 812);
    cy.get('[data-testid="mobile-menu-toggle"]').click();
    cy.get('[data-testid="mobile-menu"]').contains('a', 'Dashboard').click();
    cy.wrap(mockRouter.push).should('have.been.calledOnceWith', DASHBOARD_PATH);
    cy.tick(5000);
    cy.wrap(mockRouter.push).should('have.been.calledOnce');
  });

  it('uses the hamburger without horizontal overflow from 1009 through 1024 CSS pixels', () => {
    [1009, 1012, 1020, 1024].forEach((width) => {
      cy.viewport(width, 720);
      cy.get('[data-testid="nav-link-dashboard"]').should('not.be.visible');
      cy.get('[data-testid="mobile-menu-toggle"]').should('be.visible');
      cy.document().then((doc) => {
        expect(doc.documentElement.scrollWidth, `${width}px document scrollWidth`).to.be.at.most(
          doc.documentElement.clientWidth,
        );
      });
      cy.get('[data-testid="header"]').then(($header) => {
        const header = $header[0];
        expect(header.scrollWidth, `${width}px header scrollWidth`).to.be.at.most(
          header.clientWidth,
        );
      });
    });
  });

  it('keeps every primary link inside the header at the desktop nav breakpoint', () => {
    cy.viewport(1120, 720);
    cy.get('[data-testid="nav-link-about"]')
      .closest('nav')
      .should(($nav) => {
        expect($nav[0].scrollWidth, 'uncropped links').to.be.at.most($nav[0].clientWidth);
      });
    cy.get('[data-testid="header"]').then(($header) => {
      const header = $header[0];
      const bounds = header.getBoundingClientRect();
      expect(header.scrollWidth, 'header scrollWidth').to.be.at.most(header.clientWidth);

      cy.get('[data-testid^="nav-link-"]:visible').each(($link) => {
        const rect = $link[0].getBoundingClientRect();
        expect(rect.left, `${$link.text()} left edge`).to.be.at.least(bounds.left - EPSILON);
        expect(rect.right, `${$link.text()} right edge`).to.be.at.most(bounds.right + EPSILON);
      });
    });
  });

  describe('at 320x700', () => {
    beforeEach(() => {
      cy.viewport(320, 700);
    });

    it('hides the GitHub star control', () => {
      cy.get('[data-testid="header-star-button"]').should('not.be.visible');
    });

    it('keeps the remaining controls inside the header bounds', () => {
      cy.get('[data-testid="header"]').then(($header) => {
        const bounds = $header[0].getBoundingClientRect();
        const selectors = [
          '[data-testid="header-brand"]',
          '[data-testid="site-search-toggle"]',
          '[data-testid="language-toggle"]',
          '[data-testid="mobile-menu-toggle"]',
        ];
        selectors.forEach((selector) => {
          rectOf(selector).then((rect) => {
            expect(rect.left, `${selector} left edge`).to.be.at.least(bounds.left - EPSILON);
            expect(rect.right, `${selector} right edge`).to.be.at.most(bounds.right + EPSILON);
          });
        });
      });
    });

    it('gives the brand and language controls a 44px touch height', () => {
      ['[data-testid="header-brand"]', '[data-testid="language-toggle"]'].forEach((selector) => {
        rectOf(selector).then((rect) => {
          expect(rect.height, `${selector} height`).to.be.at.least(MIN_TOUCH_PX - EPSILON);
        });
      });
    });

    it('gives the icon controls a 44px touch target in both dimensions', () => {
      for (const selector of ['site-search-toggle', 'mobile-menu-toggle']) {
        rectOf(`[data-testid="${selector}"]`).then((rect) => {
          expect(rect.width, `${selector} width`).to.be.at.least(MIN_TOUCH_PX - EPSILON);
          expect(rect.height, `${selector} height`).to.be.at.least(MIN_TOUCH_PX - EPSILON);
        });
      }
    });

    it('still opens the menu and exposes its links', () => {
      cy.get('[data-testid="mobile-menu-toggle"]').click();
      cy.get('[data-testid="mobile-menu"]').should('be.visible');
      cy.get('[data-testid="mobile-menu"]').within(() => {
        HEADER_LABELS.en.forEach((label) => {
          cy.contains('a', label).should('be.visible');
        });
        ['Comparisons', 'Articles', 'Telemetry'].forEach((label) => {
          cy.contains('a', label).should('not.exist');
        });
      });
      cy.get('[data-testid="mobile-menu"] a').each(($link) => {
        const rect = $link[0].getBoundingClientRect();
        expect(rect.height, `${$link.text()} link height`).to.be.at.least(MIN_TOUCH_PX - EPSILON);
      });
    });
  });
});
