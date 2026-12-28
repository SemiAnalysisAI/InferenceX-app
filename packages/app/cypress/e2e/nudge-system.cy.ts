function clearAllNudgeStorage(win: Cypress.AUTWindow) {
  const keys = [
    'inferencex-starred',
    'inferencex-star-modal-dismissed',
    'inferencex-trainium3-glm-5-2-banner-dismissed',
    'inferencex-reproducibility-nudge-dismissed',
    'inferencex-star-nudge-shown',
    'inferencex-export-nudge-shown',
    'inferencex-gradient-nudge-shown',
    'inferencex-eval-samples-nudge-dismissed',
    'inferencex-filter-hint-nudge-dismissed',
  ];
  for (const key of keys) {
    win.localStorage.removeItem(key);
    win.sessionStorage.removeItem(key);
  }
  win.localStorage.removeItem('inferencex-landing-banner-variant');
}

beforeEach(() => {
  cy.clearAllLocalStorage();
  cy.clearAllSessionStorage();
});

/**
 * Nudge triggers are `window.setTimeout` delays armed after hydration. Advance the faked clock in
 * small steps until `selector` renders, so the test never guesses when the engine armed them.
 */
function tickUntilVisible(clock: Cypress.Clock, selector: string) {
  cy.get('body').should(($body) => {
    clock.tick(100);
    expect($body.find(selector).filter(':visible'), selector).to.have.length(1);
  });
}

/** Toasts unmount after a `setTimeout` exit transition, so advance the faked clock until they do. */
function tickUntilGone(clock: Cypress.Clock, selector: string) {
  cy.get('body').should(($body) => {
    clock.tick(100);
    expect($body.find(selector), selector).to.have.length(0);
  });
}

/** React renders what a faked timer showed on real frames, so wait two before asserting absence. */
function waitForRender() {
  cy.window().then(
    (win) =>
      new Cypress.Promise<void>((resolve) => {
        win.requestAnimationFrame(() => win.requestAnimationFrame(() => resolve()));
      }),
  );
}

describe('Landing nudges — modals', { testIsolation: true }, () => {
  it('keeps the new hardware badges aligned without a launch banner', () => {
    cy.visit('/', {
      onBeforeLoad: clearAllNudgeStorage,
    });
    cy.get('[data-testid="launch-banner"]').should('not.exist');
    cy.get('[data-new-badge]:visible')
      .should('have.length', 5)
      .then(($badges) => {
        const sizes = [...$badges].map((badge) => {
          const rect = badge.getBoundingClientRect();
          return { width: rect.width, height: rect.height };
        });
        for (const size of sizes) {
          expect(size.width).to.eq(sizes[0].width);
          expect(size.height).to.eq(sizes[0].height);
        }

        for (const badge of $badges) {
          const label = badge.querySelector('[data-new-badge-label]');
          expect(label, 'badge label').not.to.eq(null);

          const badgeRect = badge.getBoundingClientRect();
          const labelRect = label!.getBoundingClientRect();
          const horizontalOffset =
            labelRect.left + labelRect.width / 2 - (badgeRect.left + badgeRect.width / 2);
          const verticalOffset =
            labelRect.top + labelRect.height / 2 - (badgeRect.top + badgeRect.height / 2);

          expect(horizontalOffset).to.be.closeTo(0, 0.1);
          expect(verticalOffset).to.eq(0);

          const range = badge.ownerDocument.createRange();
          range.selectNodeContents(label!);
          const inkRect = range.getBoundingClientRect();
          const inkOffset =
            inkRect.left + inkRect.width / 2 - (badgeRect.left + badgeRect.width / 2);

          expect(inkRect.left, 'label ink stays inside the pill').to.be.at.least(badgeRect.left);
          expect(inkRect.right, 'label ink stays inside the pill').to.be.at.most(badgeRect.right);
          expect(inkOffset, 'label ink is centred').to.be.closeTo(0, 0.5);
        }
      });

    cy.get('[data-testid="github-star-modal"]').should('not.exist');
    cy.get('[data-testid="footer-star-cta"]').should('exist');
  });
});

const M4_KEY = 'inferencex-m4-preview-dismissed';
const LAUNCH_MODAL_KEY = 'inferencex-landing-news-modal-dismissed';

function showLaunchModal(win: Cypress.AUTWindow) {
  clearAllNudgeStorage(win);
  win.localStorage.removeItem(M4_KEY);
  win.localStorage.removeItem(LAUNCH_MODAL_KEY);
}

// Queue behind any idle launch armed by the eligibility check, then let React paint it.
function waitForNewsIdle() {
  cy.window().then(
    (win) =>
      new Cypress.Promise<void>((resolve) => {
        if (typeof win.requestIdleCallback === 'function') {
          win.requestIdleCallback(() => resolve(), { timeout: 2000 });
        } else {
          win.setTimeout(() => resolve(), 0);
        }
      }),
  );
  waitForRender();
}

function changeRun(search: string) {
  cy.window().then((win) => {
    win.history.replaceState(win.history.state, '', win.location.pathname + search);
    win.dispatchEvent(new CustomEvent('inferencex:client-search-change', { detail: search }));
  });
}

describe('MiniMax M4 launch', { testIsolation: true }, () => {
  const rows = ['sglang', 'dynamo-vllm'].flatMap((framework, index) =>
    Array.from({ length: 6 - index }, (_, i) => ({
      model: 'minimaxm4',
      hardware: 'gb300',
      framework,
      precision: 'fp4',
      benchmark_type: 'agentic_traces',
      github_run_id: null,
      headline: { intvty: 10 * (i + 1) },
      metrics: { tput_per_gpu: 100 * (6 - i) },
    })),
  );
  const api = { pathname: '/api/v1/benchmarks', query: { model: 'MiniMax-M4' } };
  const dialog = '[data-testid="m4-preview"]';

  for (const [path, label, engine, prefix] of [
    ['/', 'SGLang', 'sglang', ''],
    ['/zh/infx/gpu-specs', 'vLLM', 'vllm', '/zh'],
  ]) {
    it(`opens the ${label} AgentX chart from ${path}`, () => {
      cy.intercept(api, { body: rows });
      cy.visit(path, { onBeforeLoad: showLaunchModal });
      cy.get(dialog).contains('button', label).click();
      cy.location('pathname').should('eq', `${prefix}/infx/inference/minimax-m4`);
      cy.location('search').should((search) => {
        const params = new URLSearchParams(search);
        expect(params.get('g_engine')).to.eq(engine);
        expect(params.get('i_seq')).to.eq('agentic-traces');
        expect(params.get('i_prec')).to.eq('fp4');
      });
    });
  }

  it('shows equal engine choices and shares the 72-hour dismissal with the dashboard', () => {
    cy.intercept(api, { body: rows });
    cy.visit('/', { onBeforeLoad: showLaunchModal });
    cy.get(dialog)
      .should('be.visible')
      .within(() => {
        cy.get('[data-new-badge="launch-modal"]').should('have.text', 'New');
        cy.get('h2').should('have.text', 'MiniMax M4 Official Preview');
        cy.get('[data-modal-primary]').should('be.focused');
        cy.get('button[data-testid]').should(($buttons) => {
          expect($buttons).to.have.length(2);
          const [first, second] = [...$buttons].map((button) => button.getBoundingClientRect());
          expect(first.top).to.equal(second.top);
          expect(first.width).to.be.closeTo(second.width, 1);
        });
        cy.get('button[aria-label="Close"]').click();
      });
    cy.window().then((win) => {
      const closed = Number(win.localStorage.getItem(M4_KEY));
      expect(closed).to.be.greaterThan(1);
      for (const hours of [71, 73]) {
        cy.visit('/zh/infx/gpu-specs', {
          onBeforeLoad(next) {
            showLaunchModal(next);
            next.localStorage.setItem(M4_KEY, String(closed - hours * 3_600_000));
          },
        });
        cy.get(hours === 71 ? '[data-testid="launch-modal"]' : dialog).should('be.visible');
        cy.get('dialog[open]').should('have.length', 1);
      }
      cy.get(`${dialog} h2`).should('have.text', 'MiniMax M4 官方预览');
    });
  });

  it('keeps News when a preview point is missing', () => {
    cy.intercept(api, { body: rows.slice(1) });
    cy.visit('/', { onBeforeLoad: showLaunchModal });
    cy.get('[data-testid="launch-modal"]').should('be.visible');
    cy.get(dialog).should('not.exist');
  });
});

describe('Shared news dialog', { testIsolation: true }, () => {
  it('keeps the closed submission block in front of the dashboard', () => {
    cy.visit('/infx/inference?unofficialRun=46496439253', { onBeforeLoad: showLaunchModal });
    cy.get('[data-testid="closed-submission-modal"]').should('be.visible').and('be.focused');
    waitForNewsIdle();
    cy.get('[data-testid="launch-modal"]').should('not.exist');

    // Exercise the same mounted layout with the engine demonstrably loaded.
    changeRun('');
    cy.get('[data-testid="launch-modal"]').should('be.visible');
    changeRun('?unofficialRun=46496439253');
    cy.get('[data-testid="launch-modal"]').should('not.exist');
    cy.get('[data-testid="closed-submission-modal"]').should('be.visible');
  });

  for (const [first, next, title] of [
    ['/', '/infx/gpu-specs', 'Latest News'],
    ['/infx/gpu-specs', '/', 'Latest News'],
    ['/zh/infx/agentx/quickstart', '/zh/infx/gpu-specs', '最新动态'],
  ]) {
    it(`shares dismissal from ${first} to ${next} for 24 hours`, () => {
      const dialog = '[data-testid="launch-modal"]';
      cy.visit(first, { onBeforeLoad: showLaunchModal });
      cy.get(`${dialog} h2`).should('have.text', title);
      cy.get(`${dialog} li a`).should('have.length', 5);
      const close = first.startsWith('/zh/') ? '关闭' : 'Close';
      cy.get(`${dialog} button[aria-label="${close}"]`).click();
      cy.get(dialog).should('not.exist');
      cy.window().then((win) => {
        const dismissedAt = Number(win.localStorage.getItem(LAUNCH_MODAL_KEY));
        expect(dismissedAt).to.be.greaterThan(1);

        // Restore the real timestamp over the support file's automatic suppression.
        cy.visit(next, {
          onBeforeLoad(nextWin) {
            nextWin.localStorage.removeItem(M4_KEY);
            nextWin.localStorage.setItem(LAUNCH_MODAL_KEY, String(dismissedAt));
            cy.spy(nextWin.Storage.prototype, 'getItem').as('readStorage');
          },
        });
        cy.get('@readStorage').should('have.been.calledWith', LAUNCH_MODAL_KEY);
        waitForNewsIdle();
        cy.get(dialog).should('not.exist');
        cy.visit(next, {
          onBeforeLoad(nextWin) {
            nextWin.localStorage.removeItem(M4_KEY);
            nextWin.localStorage.setItem(LAUNCH_MODAL_KEY, String(dismissedAt - 86_400_000));
          },
        });
        cy.get(`${dialog} h2`).should('have.text', title);
      });
    });
  }
});

describe('Landing nudges — news feed', { testIsolation: true }, () => {
  for (const [path, label, copied, prompt, close] of [
    ['/', 'Copy AI agent prompt', 'Prompt copied', 'Subscribe me to InferenceX news.', 'Close'],
    ['/zh', '复制 AI Agent 提示词', '提示词已复制', '帮我订阅 InferenceX 动态。', '关闭'],
  ]) {
    it(`copies the same localized RSS prompt from both news surfaces on ${path}`, () => {
      cy.viewport(360, 568);
      const writes: string[] = [];
      cy.visit(path, {
        onBeforeLoad(win) {
          showLaunchModal(win);
          cy.stub(win.navigator.clipboard, 'writeText').callsFake((value: string) => {
            writes.push(value);
            return Promise.resolve();
          });
        },
      });
      const dialog = '[data-testid="launch-modal"]';
      const button = '[data-testid="news-feed-prompt"]';
      cy.get(`${dialog} ${button}`)
        .should('contain', label)
        .and('have.attr', 'aria-label')
        .and('include', 'RSS');
      cy.get(`${dialog} ${button}`).click();
      cy.get(`${dialog} ${button}`)
        .should('be.focused')
        .and('contain', copied)
        .and('not.have.attr', 'aria-label');
      cy.press(Cypress.Keyboard.Keys.TAB);
      cy.get('[data-testid="launch-modal-action"]').should('be.focused');
      cy.window().then((win) => {
        expect(win.localStorage.getItem(LAUNCH_MODAL_KEY)).to.equal(null);
      });
      cy.get(`${dialog} button[aria-label="${close}"]`).click();
      cy.get(dialog).should('not.exist');
      cy.get(`[data-testid="landing-latest-news"] ${button}`)
        .should('contain', label)
        .click()
        .should('contain', copied);
      cy.then(() => {
        expect(writes).to.have.length(2);
        expect(writes[0])
          .to.include(prompt)
          .and.include('https://inferencex.semianalysis.com/news/feed.xml')
          .and.include('media:thumbnail')
          .and.include(path === '/' ? 'in the same post' : '随正文一起发送')
          .and.include(path === '/' ? 'send the text alone' : '只发送文字');
        expect(writes[1]).to.equal(writes[0]);
      });
    });
  }

  it('shows the feed despite dismissal of the old Trainium3 announcement', () => {
    cy.visit('/', {
      onBeforeLoad(win) {
        showLaunchModal(win);
        win.localStorage.setItem(
          'inferencex-trainium3-agentx-modal-dismissed',
          String(win.Date.now()),
        );
      },
    });
    cy.get('[data-testid="launch-modal"]').should('be.visible');
    cy.get('[data-testid="launch-modal"] button[aria-label="Close"]').click();
    cy.window().then((win) => {
      expect(Number(win.localStorage.getItem(LAUNCH_MODAL_KEY))).to.be.greaterThan(1);
    });
  });

  it('keeps headlines inside a phone viewport and links to the selected entry', () => {
    cy.viewport(360, 568);
    cy.visit('/', { onBeforeLoad: showLaunchModal });
    cy.get('[data-testid="launch-modal"]')
      .should('be.visible')
      .and('have.attr', 'aria-modal', 'true');
    cy.get('[data-testid="launch-modal"] ol').should(($list) => {
      expect($list[0].scrollWidth).to.be.at.most($list[0].clientWidth);
    });
    cy.get('[data-testid="launch-modal-action"]').should('be.visible');
    cy.get('[data-testid="launch-modal"] li a')
      .last()
      .then(($link) => {
        const path = $link.attr('href')!;
        expect(path).to.match(/^\/news\/[\w-]+$/u);
        cy.wrap($link).click();
        cy.location('pathname').should('eq', path);
        cy.get('main h1').should('be.visible');
      });
  });

  it('rejects background focus and wraps Tab both ways inside the news dialog', () => {
    cy.visit('/', { onBeforeLoad: showLaunchModal });
    cy.get('[data-testid="launch-modal"]')
      .should('be.visible')
      .should(($dialog) => {
        expect($dialog[0].matches(':modal')).to.equal(true);
      });
    cy.get('button[aria-label="Close"]').should('have.length', 1);
    cy.focused().should('have.attr', 'aria-label', 'Close');
    cy.get('[data-testid="header-brand"]').then(($brand) => {
      $brand[0].focus();
      expect($brand[0].ownerDocument.activeElement).not.to.equal($brand[0]);
    });
    cy.get('[data-testid="launch-modal"] button[aria-label="Close"]').focus();
    cy.focused().trigger('keydown', { key: 'Tab', shiftKey: true });
    cy.get('[data-testid="launch-modal-action"]').should('be.focused');
    cy.press(Cypress.Keyboard.Keys.TAB);
    cy.focused().should('have.attr', 'aria-label', 'Close');
  });

  it('restores idle focus on a native close request', () => {
    cy.visit('/', { onBeforeLoad: showLaunchModal });
    cy.get('[data-testid="launch-modal"] button[aria-label="Close"]').should('be.focused');
    // Escape in the Cypress runner targets the top-level window. Request the same
    // native cancel event directly from the dialog inside the application iframe.
    cy.get<HTMLDialogElement>('[data-testid="launch-modal"]').then(($dialog) => {
      const onCancel = cy.spy();
      $dialog[0].addEventListener('cancel', onCancel, { once: true });
      $dialog[0].requestClose();
      expect(onCancel.callCount).to.equal(1);
    });
    cy.get('[data-testid="launch-modal"]').should('not.exist');
    cy.document().should((doc) => {
      expect(doc.activeElement).to.equal(doc.querySelector('[data-testid="header-brand"]'));
    });
    cy.window().then((win) => {
      expect(win.localStorage.getItem(LAUNCH_MODAL_KEY)).to.not.eq(null);
    });
  });

  it('blocks search shortcuts only while news is modal and dismisses on the backdrop', () => {
    cy.visit('/', { onBeforeLoad: showLaunchModal });
    cy.get('[data-testid="launch-modal"]').should('be.visible');
    const shortcuts = [{ key: 'k', ctrlKey: true }, { key: 'k', metaKey: true }, { key: '/' }];
    for (const shortcut of shortcuts) {
      cy.focused().trigger('keydown', { eventConstructor: 'KeyboardEvent', ...shortcut });
    }
    cy.get('[data-testid="site-search-dialog"]').should('not.exist');
    cy.focused().then(($close) => {
      const win = $close[0].ownerDocument.defaultView!;
      const event = new win.KeyboardEvent('keydown', { key: 'a', bubbles: true, cancelable: true });
      expect($close[0].dispatchEvent(event)).to.equal(true);
    });
    // A drag from a headline can dispatch its click on the dialog at backdrop coordinates.
    cy.get('[data-testid="launch-modal"]').then(($dialog) => {
      const dialog = $dialog[0];
      const win = dialog.ownerDocument.defaultView!;
      const title = dialog.querySelector('h2')!;
      const rect = title.getBoundingClientRect();
      title.dispatchEvent(
        new win.PointerEvent('pointerdown', {
          bubbles: true,
          clientX: rect.left + 20,
          clientY: rect.top + 20,
        }),
      );
      const outside = { bubbles: true, clientX: 1, clientY: 1 };
      dialog.dispatchEvent(new win.PointerEvent('pointerup', outside));
      dialog.dispatchEvent(new win.MouseEvent('click', outside));
    });
    cy.get('[data-testid="launch-modal"]').should('be.visible');
    cy.window().then((win) => {
      expect(win.localStorage.getItem(LAUNCH_MODAL_KEY)).to.equal(null);
    });
    cy.get('[data-testid="launch-modal"]').click(-5, -5, { force: true });
    cy.get('[data-testid="launch-modal"]').should('not.exist');
    for (const shortcut of shortcuts) {
      cy.get('[data-testid="header-brand"]')
        .should('be.focused')
        .trigger('keydown', { eventConstructor: 'KeyboardEvent', ...shortcut });
      cy.get('[data-testid="site-search-input"]').should('be.focused');
      cy.press(Cypress.Keyboard.Keys.ESC);
      cy.get('[data-testid="site-search-dialog"]').should('not.exist');
    }
  });

  it('persists close-button dismissal', () => {
    cy.visit('/', { onBeforeLoad: showLaunchModal });
    cy.get('[data-testid="launch-modal"] button[aria-label="Close"]').click();
    cy.get('[data-testid="launch-modal"]').should('not.exist');
    cy.window().then((win) => {
      expect(win.localStorage.getItem(LAUNCH_MODAL_KEY)).to.not.eq(null);
    });
    cy.reload();
    cy.get('[data-testid="launch-modal"]').should('not.exist');
  });

  for (const prefix of ['', '/zh']) {
    it(`shows the latest headlines and opens all news from ${prefix || '/'}`, () => {
      cy.visit(prefix || '/', { onBeforeLoad: showLaunchModal });
      cy.get('[data-testid="launch-modal"] h2').should(
        'have.text',
        prefix ? '最新动态' : 'Latest News',
      );
      cy.focused().should('have.attr', 'aria-label', prefix ? '关闭' : 'Close');
      cy.request(`/api/v1/news?locale=${prefix ? 'zh' : 'en'}`).then(({ body }) => {
        cy.get('[data-testid="launch-modal"] li a')
          .should('have.length', 5)
          .each(($link, index) => {
            const entry = body.entries[index];
            expect($link.text()).to.include(entry.title);
            expect($link.attr('href')).to.eq(`${prefix}/news/${entry.id}`);
          });
        cy.get('[data-testid="landing-latest-news"] li h3 a')
          .should('have.length', 5)
          .each(($link, index) => {
            const entry = body.entries[index];
            expect($link.text()).to.eq(entry.title);
            expect($link.attr('href')).to.eq(`${prefix}/news/${entry.id}`);
          });
      });
      cy.get('[data-testid="launch-modal-action"]').click();
      cy.location('pathname').should('eq', `${prefix}/news`);
      cy.location('search').should('eq', '');
      cy.window().then((win) => {
        expect(Number(win.localStorage.getItem(LAUNCH_MODAL_KEY))).to.be.greaterThan(1);
      });
    });
  }
});

describe('Paused landing banner', { testIsolation: true }, () => {
  it('stays absent after closing the news feed and reloading on mobile', () => {
    cy.viewport(375, 812);
    cy.visit('/', { onBeforeLoad: showLaunchModal });
    cy.get('[data-testid="launch-modal"] button[aria-label="Close"]').click();
    cy.get('[data-testid="launch-modal"]').should('not.exist');
    cy.get('[data-testid="launch-banner"]').should('not.exist');
    cy.window().then((win) => {
      expect(win.localStorage.getItem('inferencex-trainium3-glm-5-2-banner-dismissed')).to.eq(null);
      expect(win.localStorage.getItem('inferencex-landing-banner-variant')).to.eq(null);
    });
    cy.reload();
    cy.get('[data-testid="intro-section"]').should('be.visible');
    cy.get('[data-testid="launch-banner"]').should('not.exist');
  });
});

describe('Dashboard nudges — reproducibility toast', () => {
  it('reproducibility nudge stays dismissed across reloads', () => {
    cy.clock(Date.now(), ['setTimeout', 'clearTimeout']).then((clock) => {
      cy.visit('/infx/inference?g_model=DeepSeek-V4-Pro', {
        onBeforeLoad(win) {
          clearAllNudgeStorage(win);
        },
      });
      cy.get('[data-testid="reproducibility-nudge"]').should('not.exist');
      tickUntilVisible(clock, '[data-testid="reproducibility-nudge"]');
      cy.get('[data-testid="reproducibility-nudge"] button[aria-label="Dismiss"]').click();
      tickUntilGone(clock, '[data-testid="reproducibility-nudge"]');

      cy.window().then((win) => {
        expect(win.localStorage.getItem('inferencex-reproducibility-nudge-dismissed')).to.eq('1');
      });
      cy.reload();
      // The filter hint timer (2.5s) fires after the reproducibility timer (1.5s), so the inline
      // filter hint appearing proves the reproducibility nudge stayed hidden.
      tickUntilVisible(clock, '[data-testid="filter-hint-nudge"]');
      cy.get('[data-testid="reproducibility-nudge"]').should('not.exist');
    });
  });
});

function suppressCompetingDashboardToasts(win: Cypress.AUTWindow) {
  clearAllNudgeStorage(win);
  win.localStorage.setItem('inferencex-reproducibility-nudge-dismissed', '1');
  win.sessionStorage.setItem('inferencex-star-nudge-shown', '1');
}

describe('Dashboard nudges — inline filter hint', () => {
  it('does not show the filter-hint nudge outside the inference tab', () => {
    cy.clock(Date.now(), ['setTimeout', 'clearTimeout']).then((clock) => {
      cy.visit('/infx/evaluation', { onBeforeLoad: suppressCompetingDashboardToasts });
      // The evaluation toast (1.5s) proves the hydrated engines have armed their timers.
      tickUntilVisible(clock, '[data-testid="eval-samples-nudge"]');
      cy.tick(2500);
      cy.get('[data-testid="filter-hint-nudge"]').should('not.exist');
    });
  });

  it('arms the filter hint before a client transition into inference', () => {
    cy.clock(Date.now(), ['setTimeout', 'clearTimeout']).then((clock) => {
      cy.visit('/infx/evaluation', { onBeforeLoad: suppressCompetingDashboardToasts });
      cy.get('[data-testid="filter-hint-nudge"]').should('not.exist');

      cy.get('[data-testid="tab-trigger-inference"]').click();
      cy.location('pathname').should('eq', '/infx/inference');
      tickUntilVisible(clock, '[data-testid="filter-hint-nudge"]');
    });
  });

  it('re-evaluates the localized filter hint after a Chinese tab transition', () => {
    cy.clock(Date.now(), ['setTimeout', 'clearTimeout']).then((clock) => {
      cy.visit('/zh/infx/evaluation', { onBeforeLoad: suppressCompetingDashboardToasts });
      cy.get('[data-testid="tab-trigger-inference"]').click();
      cy.location('pathname').should('eq', '/zh/infx/inference');
      tickUntilVisible(clock, '[data-testid="filter-hint-nudge"]');
      cy.get('[data-testid="filter-hint-nudge"]')
        .should('be.visible')
        .and('contain.text', '图表太拥挤？');
    });
  });

  it('dismissal persists to localStorage and the nudge stays gone after reload', () => {
    cy.clock(Date.now(), ['setTimeout', 'clearTimeout']).then((clock) => {
      cy.visit('/infx/inference?g_model=DeepSeek-V4-Pro', {
        onBeforeLoad: suppressCompetingDashboardToasts,
      });
      cy.get('[data-testid="filter-hint-nudge"]').should('not.exist');
      tickUntilVisible(clock, '[data-testid="filter-hint-nudge"]');
      cy.get('[data-testid="filter-hint-nudge"]')
        .should('be.visible')
        .and('have.css', 'position', 'static')
        .closest('[data-slot="chart-legend-wrapper"]')
        .should('exist');

      cy.get('[data-testid="filter-hint-nudge"] button[aria-label]').first().click();
      cy.window()
        .its('localStorage')
        .invoke('getItem', 'inferencex-filter-hint-nudge-dismissed')
        .should('eq', '1');

      // Let the reproducibility toast (1.5s) prove that the reloaded engine armed its timers.
      // Showing it re-arms every pending trigger, so 2.5s more covers the filter-hint timer once
      // its legend slot has mounted.
      cy.window().then((win) => {
        win.localStorage.removeItem('inferencex-reproducibility-nudge-dismissed');
      });
      cy.reload();
      tickUntilVisible(clock, '[data-testid="reproducibility-nudge"]');
      cy.get('body').should(($body) => {
        clock.tick(100);
        expect($body.find('[data-slot="chart-legend-wrapper"]')).to.have.length.at.least(1);
      });
      cy.tick(2500);
      waitForRender();
      cy.get('[data-testid="filter-hint-nudge"]').should('not.exist');
    });
  });
});

describe('Evaluation nudges — inline eval-samples hint', () => {
  it('eval-samples open event refreshes the cooldown timestamp', () => {
    cy.clock(Date.now(), ['setTimeout', 'clearTimeout']).then((clock) => {
      cy.visit('/infx/evaluation', {
        onBeforeLoad(win) {
          clearAllNudgeStorage(win);
        },
      });
      tickUntilVisible(clock, '[data-testid="eval-samples-nudge"]');
    });

    cy.window().then((win) => {
      const value = win.localStorage.getItem('inferencex-eval-samples-nudge-dismissed');
      expect(value).to.not.equal(null);
      expect(Number(value)).to.be.greaterThan(0);
    });

    cy.window().then((win) => {
      win.localStorage.setItem('inferencex-eval-samples-nudge-dismissed', '1');
      win.dispatchEvent(new CustomEvent('inferencex:eval-samples-opened'));
      expect(
        Number(win.localStorage.getItem('inferencex-eval-samples-nudge-dismissed')),
      ).to.be.greaterThan(1);
    });
  });
});

describe('Nudge scope isolation', () => {
  it('landing promotions do not appear on the dashboard', () => {
    cy.visit('/infx/inference', {
      onBeforeLoad: clearAllNudgeStorage,
    });
    cy.get('[data-testid="github-star-modal"]').should('not.exist');
    cy.get('[data-testid="launch-banner"]').should('not.exist');
  });

  it('dashboard nudges do not appear on landing page', () => {
    cy.clock(Date.now(), ['setTimeout', 'clearTimeout']);
    cy.visit('/', {
      onBeforeLoad(win) {
        showLaunchModal(win);
        win.localStorage.setItem('inferencex-trainium3-glm-5-2-banner-dismissed', '1');
        win.localStorage.setItem('inferencex-starred', '1');
      },
    });
    // The launch modal opens from an idle callback queued after the hydrated engines armed their
    // timers, so the faked 2.5s that follows covers every dashboard nudge timer.
    cy.get('[data-testid="launch-modal"]').should('be.visible');
    cy.tick(2500);
    waitForRender();
    cy.get('[data-testid="reproducibility-nudge"]').should('not.exist');
    cy.get('[data-testid="star-nudge"]').should('not.exist');
    cy.get('[data-testid="export-nudge"]').should('not.exist');
  });
});
