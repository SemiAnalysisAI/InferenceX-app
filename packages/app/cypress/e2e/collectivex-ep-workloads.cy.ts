import {
  buildDataset,
  makeMixedWithFailedEp,
  makeRawShard,
} from '@/components/collectivex/test-fixture';

import {
  checkCoverage,
  installRun,
  installRuns,
  openCollectiveX,
  showView,
} from '../support/collectivex';

describe('CollectiveX EP workload selection', () => {
  const selector = '[data-testid="collectivex-model-select"]';
  const description = '[data-testid="collectivex-workload-description"]';
  const chart = '[data-testid="collectivex-main-chart"]';
  const cell = '[data-mode="normal"][data-sku="b200"][data-library="deepep-v26"]';

  // Exercise the committed snapshots and fixture handlers without intercepting CollectiveX.
  it('defaults to Kimi, restores DeepSeek from the URL and scopes coverage, versions and series', () => {
    cy.visit('/colx');
    cy.get(selector).should('have.text', 'Kimi K3.1 Pro');
    cy.get(description).should(
      'contain.text',
      '896 experts · top-16 · Token width 3584 · SPEED-Bench coding routing',
    );
    cy.get('[data-testid="collectivex-routing-select"]').should('not.exist');
    checkCoverage('2/3', '2/3', 2);
    cy.get(cell).should('contain.text', '2.6');
    cy.get('[data-testid="collectivex-known-version"]')
      .should('contain.text', 'kimi-build')
      .and('not.contain.text', 'deepseek-build');
    showView('Series');
    cy.get(chart).should('contain.text', 'DeepEP V2.6').and('not.contain.text', 'DeepSeek V4 Pro');
    cy.get(chart).find('.line-path').should('have.length', 2);
    cy.get(selector).click();
    cy.contains('[role="option"]', 'DeepSeek V4 Pro').click();
    cy.location('search').should('include', 'cx_workload=deepseek-v4-pro');
    cy.get(description).should(
      'contain.text',
      '384 experts · top-6 · Token width 7168 · Uniform random routing',
    );
    checkCoverage('2/2', '2/2', 2);
    cy.get(cell).find('[data-testid="collectivex-known-na"]').should('exist');
    cy.get(chart).find('.line-path').should('have.length', 1);
    cy.reload();
    cy.get(selector).should('have.text', 'DeepSeek V4 Pro');
    cy.get(chart)
      .should('contain.text', 'DeepSeek V4 Pro')
      .and('not.contain.text', 'Kimi K3.1 Pro');
    cy.get(selector).click();
    cy.contains('[role="option"]', 'Kimi K3.1 Pro').click();
    cy.location('search').should('include', 'cx_workload=kimi-k3.1-pro');
    cy.reload();
    cy.get(selector).should('have.text', 'Kimi K3.1 Pro');
    cy.get(chart).find('.line-path').should('have.length', 2);
  });

  it('lets a reader remove an unavailable mode restored from a share', () => {
    cy.visit('/colx?cx_workload=kimi-k3.1-pro&cx_mode=normal,low-latency');
    cy.get('[data-testid="collectivex-mode-select"]').click();
    cy.contains('[role="option"]', 'Low-latency').should('have.attr', 'aria-selected', 'true');
    cy.contains('[role="option"]', 'Low-latency').should('be.enabled').click();
    cy.location('search').should('include', 'cx_mode=normal').and('not.include', 'low-latency');
    cy.get(chart).find('[data-testid="collectivex-range-band"]').should('have.length', 1);
  });

  it('counts the failed Kimi case only in the terminal total', () => {
    const failed = makeMixedWithFailedEp();
    installRuns([failed]);
    installRun(failed);
    openCollectiveX();
    cy.get(selector).should('have.text', 'Kimi K3.1 Pro');
    checkCoverage('1/2', '2/2', 1);
    cy.get(selector).click();
    cy.contains('[role="option"]', 'DeepSeek V4 Pro').click();
    checkCoverage('1/1', '1/1', 1);
  });

  it('migrates a shared backend to DeepSeek and warns about a missing model in both locales', () => {
    cy.visit('/colx?cx_backend=deepep-v2');
    cy.get(selector).should('have.text', 'DeepSeek V4 Pro');
    cy.location('search').should('include', 'cx_workload=deepseek-v4-pro');
    for (const [path, message] of [
      ['/colx', 'unavailable'],
      ['/zh/colx', '没有'],
    ]) {
      cy.viewport(360, 844);
      const missing = 'W'.repeat(100);
      cy.visit(`${path}?cx_workload=${missing}`);
      cy.get('[data-testid="collectivex-display"] [role="alert"]')
        .should('contain.text', message)
        .and('contain.text', missing);
      cy.get(chart).should('not.exist');
      cy.get(selector).then(($model) => {
        const before = $model.offset()!;
        cy.wrap($model).click();
        cy.contains('[role="option"]', 'Kimi K3.1 Pro').click();
        cy.get(chart).should('contain.text', 'Kimi K3.1 Pro');
        cy.get(selector).should(($current) => {
          const after = $current.offset()!;
          expect(after.left).to.be.closeTo(before.left, 1);
          expect(after.top).to.be.closeTo(before.top, 1);
        });
      });
    }
  });

  it('reopens migrated EP16 links and keeps explicit pending EP16 empty', () => {
    cy.visit('/colx?cx_ep=16&cx_sku=h200&cx_view=series');
    cy.location('search')
      .should('include', 'cx_workload=deepseek-v4-pro')
      .and('include', 'cx_ep=16')
      .and('not.include', 'cx_sku=');
    cy.reload();
    cy.get(selector).should('have.text', 'DeepSeek V4 Pro');
    cy.get(chart).should('contain.text', 'EP16').find('.line-path').should('have.length', 1);

    cy.visit('/colx?cx_workload=kimi-k3.1-pro&cx_ep=16');
    cy.get('[data-testid="collectivex-ep-select"]').should('have.text', 'EP16');
    cy.get('[data-testid="collectivex-empty-state"]').should('be.visible');
    cy.get(chart)
      .find('.line-path, .point, [data-testid="collectivex-range-band"]')
      .should('not.exist');
    cy.get('[data-testid="collectivex-ep-select"]').click();
    cy.contains('[role="option"]', 'EP8').click();
    cy.get('[data-testid="collectivex-empty-state"]').should('not.exist');
    cy.get(chart).find('[data-testid="collectivex-range-band"]').should('have.length', 1);
  });

  for (const locale of ['en', 'zh'] as const) {
    for (const width of [1440, 360, 375, 414]) {
      it(`fits full-width single-line legend rows and holds the plot in place at ${width}px (${locale})`, () => {
        const zh = locale === 'zh';
        const legendData = buildDataset({
          shards: [
            makeRawShard({ sku: 'b200-nscale', backend: 'flashinfer-ep', mode: 'low-latency' }),
            makeRawShard({ sku: 'b200-other', backend: 'flashinfer-ep', mode: 'low-latency' }),
            makeRawShard({ backend: 'nccl-ep' }),
            makeRawShard({ backend: 'deepep-v2' }),
          ],
        });
        installRuns([legendData]);
        installRun(legendData);
        cy.viewport(width, 900);
        cy.visit(zh ? '/zh/colx' : '/colx');
        cy.wait('@run');
        cy.document().then((doc) => doc.fonts.ready);
        const svg = `${chart} [data-testid="d3-chart-svg"]`;
        const rows = `${chart} [data-export-label]`;
        const check = () =>
          cy.get(rows).should(($rows) => {
            const shown = Array.from($rows, (el) =>
              el.textContent!.trim().replaceAll(/\s+/gu, ' '),
            );
            expect(new Set(shown).size).to.equal(shown.length);
            for (const el of $rows) {
              const style = el.ownerDocument.defaultView!.getComputedStyle(el);
              expect(style.whiteSpace).to.eq('nowrap');
              expect(style.textOverflow).not.to.eq('ellipsis');
              if (width === 1440) expect(el.textContent).not.to.include('#');
              expect(el.clientWidth).to.be.greaterThan(0);
              expect(el.scrollWidth).to.be.at.most(el.clientWidth);
              expect(el.closest('label')!.title).to.include(el.dataset.exportLabel!);
              expect(el.dataset.exportLabel).to.include('DeepSeek V4 Pro');
            }
          });
        check();
        cy.get(svg).then(($svg) => {
          const before = $svg[0].getBoundingClientRect();
          const doc = $svg[0].ownerDocument;
          const top = before.top + doc.defaultView!.scrollY;
          const support = '[data-testid="collectivex-support-matrices"]';
          const supportTop =
            doc.querySelector(support)!.getBoundingClientRect().top + doc.defaultView!.scrollY;
          const checkGeometry = () =>
            cy.get(svg).should(($current) => {
              const after = $current[0].getBoundingClientRect();
              expect(after.width).to.be.closeTo(before.width, 1);
              expect(after.left).to.be.closeTo(before.left, 1);
              expect(after.height).to.equal(before.height);
              expect(after.top + doc.defaultView!.scrollY).to.be.closeTo(top, 1);
              expect(
                doc.querySelector(support)!.getBoundingClientRect().top + doc.defaultView!.scrollY,
              ).to.be.closeTo(supportTop, 1);
              expect(doc.documentElement.scrollWidth).to.be.at.most(
                doc.documentElement.clientWidth,
              );
              for (const point of doc.querySelectorAll(`${svg} .point`)) {
                const circle = point.getBoundingClientRect();
                const plot = doc.querySelector(`${svg} .x-axis .domain`)!.getBoundingClientRect();
                expect(circle.left).to.be.greaterThan(plot.left);
                expect(circle.right).to.be.lessThan(plot.right);
              }
            });
          for (const view of zh
            ? ['序列', '按 SKU 显示最佳', '按 SKU 显示范围']
            : ['Series', 'Best by SKU', 'Range by SKU']) {
            showView(view);
            check();
            checkGeometry();
            cy.get(`${chart} [data-legend-remove]`).first().click({ force: true });
            check();
            checkGeometry();
            cy.get('[data-testid="collectivex-reset-filter"]').click();
            check();
            checkGeometry();
          }
        });
        if (zh) {
          cy.get('[data-testid="collectivex-y-axis-select"]').click();
          cy.contains('[role="option"]', '激活数据速率').click();
          cy.get(chart)
            .should('contain.text', '激活数据总速率按所选延迟分位点计算')
            .and('not.contain.text', '每芯片有效载荷带宽等于');
        }
      });
    }
  }

  it('shows the model and recorded routing on the Chinese page', () => {
    cy.visit('/zh/colx');
    cy.get('label[for="collectivex-model-select"]').should('have.text', '模型');
    cy.get(description)
      .should('contain.text', '专家数 896')
      .and('contain.text', 'SPEED-Bench 80 道编程题');
    cy.get(selector).click();
    cy.contains('[role="option"]', 'DeepSeek V4 Pro').click();
    cy.get(description).should('contain.text', '均匀随机路由');
  });
});
