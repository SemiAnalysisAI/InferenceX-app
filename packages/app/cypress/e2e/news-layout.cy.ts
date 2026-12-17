describe('News layout', () => {
  it('moves the five visible months across a year boundary when the reader scrolls', () => {
    cy.viewport(1440, 900);
    cy.visit('/news');
    const rail = '[data-testid="news-timeline"]';
    cy.get(rail).should('exist');
    cy.get('#news-list > li').then(($rows) => {
      const months = new Map<string, HTMLElement>();
      for (const row of $rows) {
        const month = row.querySelector('time')!.dateTime.slice(0, 7);
        if (!months.has(month)) months.set(month, row);
      }
      const keys = [...months.keys()];
      const index = keys.findIndex(
        (month, i) =>
          i >= 2 && i < keys.length - 2 && month.slice(0, 4) !== keys[i + 1].slice(0, 4),
      );
      expect(index).to.be.at.least(2);
      for (const at of [index, index - 1]) {
        cy.then(() => months.get(keys[at])!.scrollIntoView({ behavior: 'instant' }));
        cy.get(`${rail} a:not([inert])`).should(($links) => {
          expect([...$links].map((link) => link.dataset.month)).to.deep.equal(
            keys.slice(Math.max(0, at - 2), at + 3),
          );
        });
        cy.get(`${rail} [aria-current="date"]`).should('have.attr', 'data-month', keys[at]);
      }
    });
  });

  it('follows scrolling and links to the first visible entry in a filtered month', () => {
    cy.viewport(1440, 900);
    cy.visit('/news?engine=sglang&vendor=nvidia');
    const rail = '[data-testid="news-timeline"]';
    cy.get('[data-testid="news-filters"]').should('contain', 'NVIDIA');
    cy.get(`${rail} a`)
      .eq(1)
      .then(($link) => {
        const hash = $link.attr('href')!;
        const month = $link.attr('data-month')!;
        cy.get(`${rail} a[data-month="${month}"]`).click({ scrollBehavior: 'center' });
        cy.location('hash').should('eq', hash);
        cy.location('search').should('eq', '?engine=sglang&vendor=nvidia');
        cy.get(`${rail} [aria-current="date"]`).should('have.attr', 'data-month', month);
        cy.get(`#news-list>li[id="${hash.slice(1)}"]`).should(($row) => {
          expect($row[0].getBoundingClientRect().top).to.be.closeTo(80, 2);
          expect($row[0].dataset.engines).to.include('sglang');
          expect($row[0].dataset.vendors).to.include('nvidia');
        });
        cy.scrollTo('top');
        cy.get(`${rail} a`).first().should('have.attr', 'aria-current', 'date');
      });
  });

  it('keeps the Chinese month picker below the header on a phone', () => {
    cy.viewport(390, 844);
    cy.visit('/zh/news');
    const picker = '[data-testid="news-timeline"]';
    cy.get(`${picker} a:not([inert])`)
      .eq(1)
      .then(($option) => {
        const month = $option.attr('data-month')!;
        cy.get(`${picker} a[data-month="${month}"]`).click({ scrollBehavior: 'center' });
        cy.location('hash').should('not.eq', '');
        cy.get(picker).should(($picker) => {
          const item = $picker.find('[aria-current="date"]');
          expect(item.attr('data-month')).to.eq(month);
          expect($picker[0].getBoundingClientRect().top).to.be.closeTo(56, 2);
          expect(item.attr('aria-label')).to.include('年');
          expect($picker.find('a:not([inert])').length).to.be.at.most(5);
        });
        cy.get(`${picker} a`).first().click({ scrollBehavior: false });
        cy.get(`${picker} [aria-current="date"]`).should('not.have.attr', 'data-month', month);
      });
  });

  for (const [prefix, width] of [
    ['', 1440],
    ['/zh', 390],
  ] as const) {
    it(`puts one localized supporter strip above news and inference navigation at ${width}px`, () => {
      cy.viewport(width, 900);
      for (const [path, target] of [
        ['/news', '[data-testid="news-index-page"] h1'],
        ['/infx/inference', '[data-slot="dashboard-navigation"]'],
      ]) {
        cy.visit(prefix + path);
        cy.get('[data-testid="supporters-bar"]').should(($bar) => {
          expect($bar).to.have.length(1);
          const bar = $bar[0];
          const next = bar.ownerDocument.querySelector(target)!;
          const bounds = bar.getBoundingClientRect();
          expect(bounds.height).to.be.greaterThan(0);
          expect(bounds.bottom).to.be.at.most(next.getBoundingClientRect().top);
          expect(bar.querySelector('a')?.getAttribute('href')).to.equal(`${prefix}/quotes`);
          expect(
            bar.querySelectorAll('ul:first-child a[href*="#quote-"]').length,
          ).to.be.greaterThan(1);
          expect(bar.scrollWidth).to.be.at.most(bar.clientWidth);
        });
      }
    });
  }

  for (const [prefix, width, height] of [
    ['', 1440, 900],
    ['/zh', 390, 844],
  ] as const) {
    it(`shows the chart below the title and the dashboard beside the subtitle at ${width}px`, () => {
      cy.viewport(width, height);
      cy.visit(`${prefix}/news/2026-12-14-agentx-jalapeno-muse-spark`);
      cy.get('[data-testid="news-topic"] blockquote').should('not.exist');
      cy.request<string>(prefix || '/').then(({ body }) => {
        const landing = new DOMParser().parseFromString(body, 'text/html');
        const labels = Array.from(
          landing.querySelectorAll<HTMLImageElement>(
            '[data-testid="intro-section"] [data-testid="supporter-marquee"] > div > ul:first-child img',
          ),
          (image) => image.alt,
        );
        expect(labels.length).to.be.greaterThan(0);
        cy.get(
          '[data-testid="news-supporters"] [data-testid="supporter-marquee"] > div > ul',
        ).should(($rows) => {
          expect($rows).to.have.length(2);
          const [primary, copy] = [...$rows].map((row) => [...row.querySelectorAll('img')]);
          expect(primary.map((image) => image.alt)).to.deep.equal(labels);
          expect(copy.every((image) => image.getAttribute('alt') === '')).to.equal(true);
          expect($rows.find('a')).to.have.length(0);
          expect(copy.map((image) => image.src)).to.deep.equal(primary.map((image) => image.src));
          expect($rows[1].getAttribute('aria-hidden')).to.equal('true');
        });
      });
      cy.get('[data-testid="news-supporters"]').within(() => {
        cy.get('a').should('have.attr', 'href', `${prefix}/quotes`);
        cy.get('button, input[type="checkbox"]').should('not.exist');
      });
      cy.get('article :is(h1, h2, h3, h4, h5, h6)').first().should('match', 'h1');
      if (width < 640) {
        cy.get('[data-testid="news-dashboard-link"]').should('have.css', 'padding-left', '8px');
      }
      cy.get('[data-testid="news-chart"] [role="combobox"]').should('have.length', 2);
      cy.get('[data-testid="news-detail"]').should(($main) => {
        const bounds = (selector: string) => $main.find(selector)[0].getBoundingClientRect();
        const topic = bounds('[data-testid="news-topic"]');
        const supporters = bounds('[data-testid="news-supporters"]');
        const chart = bounds('[data-testid="news-chart"]');
        const controls = bounds('[data-testid="news-chart"] [role="combobox"]');
        const subtitle = bounds('[data-testid="news-subtitle"]');
        const dashboard = bounds('[data-testid="news-dashboard-link"]');
        expect(topic.bottom).to.be.at.most(supporters.top);
        expect(supporters.height).to.be.lessThan(60);
        expect(supporters.bottom).to.be.at.most(bounds('h1').top);
        expect(bounds('h1').bottom).to.be.at.most(chart.top);
        expect(chart.top).to.be.lessThan(height - 200);
        expect(bounds('[data-testid="inference-chart-display"]').bottom).to.be.at.most(
          controls.top,
        );
        expect(controls.bottom).to.be.at.most(subtitle.top);
        expect(dashboard.top).to.be.closeTo(subtitle.top, 1);
        expect(dashboard.left).to.be.greaterThan(subtitle.left);
        expect(chart.bottom).to.be.at.most(bounds('article > section h2').top);
        expect($main[0].scrollWidth).to.be.at.most($main[0].clientWidth);
      });
    });
  }

  it('keeps pinned dates, engine and focus when the reader changes axes', () => {
    const slug = '2026-12-14-kimi-k31-pro-mi355x-sglang';
    const path = `/news/${slug}`;
    cy.viewport(390, 844);
    cy.visit(path);
    cy.get('[data-testid="news-chart"] [role="combobox"]').should('have.length', 2);
    const link = '[data-testid="news-dashboard-link"]';
    cy.get(link).then(($link) => {
      const original = new URL(($link[0] as HTMLAnchorElement).href);
      expect(original.pathname).to.equal('/infx/inference');
      expect(Object.fromEntries(original.searchParams)).to.include({
        g_model: 'Kimi-K3.1-Pro',
        g_rundate: '2026-12-14',
        g_engine: 'sglang',
        i_seq: 'agentic-traces',
        i_prec: 'fp4',
        i_xmode: 'interactivity',
        i_metric: 'y_tpPerGpu',
        i_gpus: 'mi355x_sglang',
        i_dates: '2026-11-11~r42910486568,2026-12-14~r49077843847',
        i_focus: 'mi355x_sglang',
        i_focus_date: '2026-12-14~r49077843847',
      });
      // The server-rendered trigger has no data-value until the select mounts.
      cy.get('[data-testid="x-axis-mode-selector"][data-value="interactivity"]').click('right', {
        scrollBehavior: 'center',
      });
      cy.get('[data-testid="x-axis-mode-e2e"]').click();
      original.searchParams.set('i_xmode', 'e2e');
      cy.get(link).should('have.attr', 'href', original.pathname + original.search);
      cy.get('[data-testid="yaxis-metric-selector"][data-value="y_tpPerGpu"]').click('right', {
        scrollBehavior: 'center',
      });
      cy.get('[data-select-option]').should(($items) => {
        expect([...$items].map((item) => item.dataset.value)).to.deep.equal([
          'y_tokensPerDollarH',
          'y_tpPerGpu',
          'y_tpPerMw',
          'y_outputTokensPerDollarH',
          'y_outputTputPerGpu',
        ]);
      });
      cy.get('[data-select-option][data-value="y_outputTputPerGpu"]').click();
      original.searchParams.set('i_metric', 'y_outputTputPerGpu');
      cy.get(link).should('have.attr', 'href', original.pathname + original.search);
      cy.location('pathname').should('eq', path);
      cy.location('search').should('eq', '');
    });
  });

  for (const path of ['/news', '/zh/news']) {
    it(`retains archive anchors and opens the matching detail page from the action in ${path}`, () => {
      cy.viewport(1440, 900);
      cy.visit(path);
      cy.get('#news-list > li')
        .first()
        .then(($item) => {
          const id = $item[0].id;
          expect(id).not.to.equal('');
          cy.visit(`${path}#${id}`);
          const row = `#news-list > li[id="${id}"] article`;
          cy.get(row)
            .should('be.visible')
            .find('a')
            .should('have.length', 1)
            .and('have.attr', 'href', `${path}/${id}`);
          // The headline link stretches over the action. Click its visible position.
          cy.get(row).then(($row) => {
            const rect = $row[0].getBoundingClientRect();
            const action = $row[0].lastElementChild!.getBoundingClientRect();
            cy.wrap($row).click(
              action.left - rect.left + action.width / 2,
              action.top - rect.top + action.height / 2,
            );
          });
          cy.location('pathname').should('eq', `${path}/${id}`);
          cy.location('hash').should('eq', '');
          cy.get('main h1').should('be.visible');
        });
    });
  }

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
