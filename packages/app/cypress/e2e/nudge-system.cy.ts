import { RECAP_MODAL_REPEAT_MS } from '@/lib/nudges/recap-modal';
import { setRecapWindow } from '../support/recap-clock';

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

const RECAP_KEY = 'inferencex-recap-2026-modal-dismissed';
const NEWS_KEY = 'inferencex-landing-news-modal-dismissed';

/** What Escape asks of a dialog; in the Cypress runner the key itself goes to the top window. */
const requestClose = () =>
  cy
    .get<HTMLDialogElement>('[data-testid="recap-modal"]')
    .then(($dialog) => $dialog[0].requestClose());
const showRecap = (win: Cypress.AUTWindow) => win.localStorage.removeItem(RECAP_KEY);

/** Reports playback from `from` to `to` seconds without downloading the video. */
const watch = (from: number, to: number) =>
  cy.get('[data-testid="recap-video"]').then(($video) => {
    for (const time of [from, to]) {
      Object.defineProperty($video[0], 'currentTime', { configurable: true, value: time });
      $video[0].dispatchEvent(new Event('timeupdate'));
    }
  });

describe('2026 recap dialog', { testIsolation: true }, () => {
  const dialog = '[data-testid="recap-modal"]';

  beforeEach(() => setRecapWindow('open'));

  for (const [path, title, play, close, width, height] of [
    ['/', 'InferenceX 2026 Recap', 'Play video', 'Close', 1440, 900],
    ['/infx/gpu-specs', 'InferenceX 2026 Recap', 'Play video', 'Close', 844, 390],
    ['/zh', 'InferenceX 2026 年度回顾', '播放视频', '关闭', 360, 568],
    ['/zh/infx/gpu-specs', 'InferenceX 2026 年度回顾', '播放视频', '关闭', 1440, 900],
  ] as const) {
    it(`replaces the news dialog on ${path}, plays on request and stays closed`, () => {
      cy.viewport(width, height);
      cy.visit(path, {
        onBeforeLoad(win) {
          showRecap(win);
          win.localStorage.removeItem(NEWS_KEY);
          cy.stub(win.HTMLMediaElement.prototype, 'play').as('play').resolves();
        },
      });
      cy.get(`${dialog} h2`).should('have.text', title);
      cy.get('[data-testid="launch-modal"]').should('not.exist');
      cy.get('[data-testid="recap-video"]').should('have.attr', 'preload', 'none');
      cy.get('@play').should('not.have.been.called');
      cy.get(dialog).should(($dialog) => {
        const rect = $dialog[0].getBoundingClientRect();
        expect(rect.top).to.be.at.least(0);
        expect(rect.left).to.be.at.least(0);
        expect(rect.bottom).to.be.at.most(height);
        expect(rect.right).to.be.at.most(width);
        const video = $dialog.find('video')[0].getBoundingClientRect();
        expect(video.width / video.height).to.be.closeTo(16 / 9, 0.02);
        expect(video.bottom).to.be.at.most(rect.bottom);
      });
      cy.get(`${dialog} button[aria-label="${play}"]`).click();
      cy.get('@play').should('have.been.calledOnce');
      cy.get('[data-testid="recap-video"]').should('have.attr', 'controls');
      cy.get('[data-testid="recap-video"]').should('be.focused');
      cy.get(`${dialog} button`).first().should('be.disabled').and('contain', '30');
      cy.get(dialog).should(($dialog) => {
        const heading = $dialog.find('h2')[0];
        const range = heading.ownerDocument.createRange();
        range.selectNodeContents(heading);
        const button = $dialog.find('button')[0].getBoundingClientRect();
        expect(range.getBoundingClientRect().right).to.be.at.most(button.left - 8);
      });
      watch(0, 30);
      cy.get(`${dialog} button[aria-label="${close}"]`).click();
      cy.get(dialog).should('not.exist');
      cy.window().then((win) => {
        expect(Number(win.localStorage.getItem(RECAP_KEY))).to.be.closeTo(win.Date.now(), 60_000);
        expect(win.localStorage.getItem(NEWS_KEY)).to.equal(null);
      });
    });
  }

  it('shows neither dialog after the recap is closed, even with news never dismissed', () => {
    cy.visit('/', { onBeforeLoad: (win) => win.localStorage.removeItem(NEWS_KEY) });
    waitForNewsIdle();
    cy.get(dialog).should('not.exist');
    cy.get('[data-testid="launch-modal"]').should('not.exist');
  });

  for (const [name, saved, shown] of [
    [
      'closed just under six hours ago',
      (now: number) => now - RECAP_MODAL_REPEAT_MS + 60_000,
      false,
    ],
    ['closed six hours ago', (now: number) => now - RECAP_MODAL_REPEAT_MS, true],
    ['closed when dismissal was permanent', () => 1, true],
  ] as const) {
    it(`${shown ? 'shows' : 'does not show'} the recap to a visitor who ${name}`, () => {
      cy.visit('/', {
        onBeforeLoad(win) {
          win.localStorage.setItem(RECAP_KEY, String(saved(win.Date.now())));
          win.localStorage.removeItem(NEWS_KEY);
        },
      });
      if (shown) cy.get(dialog).should('be.visible');
      else {
        waitForNewsIdle();
        cy.get(dialog).should('not.exist');
      }
      cy.get('[data-testid="launch-modal"]').should('not.exist');
    });
  }

  it('stays open through close requests and clicks outside until 30 seconds have played', () => {
    cy.visit('/', { onBeforeLoad: showRecap });
    cy.get(dialog).should('be.visible');
    const tryToClose = () => {
      requestClose();
      cy.get(dialog).click(-5, -5, { force: true });
    };
    tryToClose();
    watch(0, 29);
    tryToClose();
    cy.get(dialog).should('be.visible').and('have.attr', 'open');
    cy.get(`${dialog} button[aria-label="Watch 1s to close"]`).should('be.disabled');
    cy.window().then((win) => expect(win.localStorage.getItem(RECAP_KEY)).to.equal(null));
    watch(29, 30);
    cy.get(`${dialog} button[aria-label="Close"]`).should('be.enabled');
    requestClose();
    cy.get(dialog).should('not.exist');
  });

  it('does not reopen during a visit that outlasts the six hours', () => {
    cy.visit('/', { onBeforeLoad: showRecap });
    watch(0, 30);
    cy.get(`${dialog} button[aria-label="Close"]`).click();
    cy.get(dialog).should('not.exist');
    cy.window().then((win) => {
      const later = win.Date.now() + RECAP_MODAL_REPEAT_MS;
      win.Date.now = () => later;
    });
    waitForNewsIdle();
    cy.get(dialog).should('not.exist');
  });

  it('gives way to the news dialog once the window ends', () => {
    setRecapWindow('over');
    cy.visit('/', {
      onBeforeLoad(win) {
        showRecap(win);
        win.localStorage.removeItem(NEWS_KEY);
      },
    });
    cy.get('[data-testid="launch-modal"]').should('be.visible');
    cy.get(dialog).should('not.exist');
  });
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

const LAUNCH_MODAL_KEY = NEWS_KEY;

function showLaunchModal(win: Cypress.AUTWindow) {
  clearAllNudgeStorage(win);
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

describe('Shared news dialog', { testIsolation: true }, () => {
  beforeEach(() => setRecapWindow('over'));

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
            nextWin.localStorage.setItem(LAUNCH_MODAL_KEY, String(dismissedAt));
            cy.spy(nextWin.Storage.prototype, 'getItem').as('readStorage');
          },
        });
        cy.get('@readStorage').should('have.been.calledWith', LAUNCH_MODAL_KEY);
        waitForNewsIdle();
        cy.get(dialog).should('not.exist');
        cy.visit(next, {
          onBeforeLoad(nextWin) {
            nextWin.localStorage.setItem(LAUNCH_MODAL_KEY, String(dismissedAt - 86_400_000));
          },
        });
        cy.get(`${dialog} h2`).should('have.text', title);
      });
    });
  }
});

describe('Landing nudges — news feed', { testIsolation: true }, () => {
  beforeEach(() => setRecapWindow('over'));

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
  beforeEach(() => setRecapWindow('over'));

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
      // The inline filter hint proves that the reloaded engine armed its timers, so 2.5s more
      // covers the reproducibility timer (1.5s).
      tickUntilVisible(clock, '[data-testid="filter-hint-nudge"]');
      cy.tick(2500);
      waitForRender();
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
      cy.visit('/infx/evaluation', { onBeforeLoad: clearAllNudgeStorage });
      // The reproducibility toast (1.5s) proves that the dashboard engine armed its triggers.
      tickUntilVisible(clock, '[data-testid="reproducibility-nudge"]');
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

      // Let the reproducibility toast (1.5s) prove that the reloaded engine armed its triggers.
      // The filter hint would then appear together with its legend slot.
      cy.window().then((win) => {
        win.localStorage.removeItem('inferencex-reproducibility-nudge-dismissed');
      });
      cy.reload();
      tickUntilVisible(clock, '[data-testid="reproducibility-nudge"]');
      cy.get('body').should(($body) => {
        clock.tick(100);
        expect($body.find('[data-slot="chart-legend-wrapper"]')).to.have.length.at.least(1);
      });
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
    setRecapWindow('over');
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
