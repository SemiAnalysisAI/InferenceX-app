import { ChartButtons } from '@/components/ui/chart-buttons';
import { setChartZoomed } from '@/lib/d3-chart/zoom-state';
import { Card } from '@/components/ui/card';
import { SegmentedToggle } from '@/components/ui/segmented-toggle';
import { ShareButton } from '@/components/ui/share-button';
import { registerAnalyticsClient } from '@/lib/analytics/analytics';
import { addWatermark } from '@/lib/export/chart-image-export';
import { getExportFooterStyle } from '@/lib/export/export-footer';
import { GlobalFilterSelectionContext } from '@/providers/GlobalFilterContext';
import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import type { CSSProperties } from 'react';

/** Stands in for a mounted chart's zoom hook, which reports whether it left the default view. */
const ZOOMED_CHART = Symbol('zoomed chart');
const RESET_EVENTS = ['test_zoom_reset_test-chart', 'test_zoom_reset_responsive-chart'];

describe('ChartButtons', () => {
  afterEach(() => {
    for (const name of RESET_EVENTS) setChartZoomed(name, ZOOMED_CHART, false);
  });

  for (const theme of [
    { name: 'light', background: '#ffffff', foreground: '#1e1e1e', pixel: [255, 255, 255, 255] },
    { name: 'dark', background: '#131416', foreground: '#eaebec', pixel: [19, 20, 22, 255] },
  ]) {
    it(`exports the ${theme.name} footer with scoped colors and inherited typography`, () => {
      cy.mount(
        <div
          id="footer-theme"
          style={
            {
              '--background': theme.background,
              '--foreground': theme.foreground,
              fontFamily: 'serif',
            } as CSSProperties
          }
        />,
      );
      cy.get('#footer-theme').then(async ($root) => {
        const root = $root[0];
        const style = getExportFooterStyle(root);
        expect(style.fontFamily).to.eq('serif');
        expect(style.color).to.eq(
          theme.name === 'light' ? 'rgb(30, 30, 30)' : 'rgb(234, 235, 236)',
        );
        expect(root.childElementCount).to.eq(0);
        const source = root.ownerDocument.createElement('canvas');
        source.width = 1200;
        source.height = 400;
        const result = await addWatermark(source.toDataURL(), style.backgroundColor, style);
        const image = new Image();
        image.src = result;
        await image.decode();
        expect(image.width).to.eq(1200);
        expect(image.height).to.eq(520);
        const output = root.ownerDocument.createElement('canvas');
        output.width = image.width;
        output.height = image.height;
        const ctx = output.getContext('2d')!;
        ctx.drawImage(image, 0, 0);
        expect([...ctx.getImageData(5, 450, 1, 1).data]).to.deep.eq(theme.pixel);
        const textPixels = ctx.getImageData(100, 420, 1000, 60).data;
        const hasText = textPixels.some(
          (value, index) => index % 4 !== 3 && value !== theme.pixel[index % 4],
        );
        expect(hasText).to.eq(true);
      });
    });
  }

  it('offers PNG sizing only inside the download menu, including PNG-only charts', () => {
    cy.mount(
      <div>
        <div id="png-only-chart" style={{ width: 300, height: 200 }}>
          Chart content
        </div>
        <ChartButtons chartId="png-only-chart" analyticsPrefix="test" />
      </div>,
    );
    cy.get('[data-testid="png-aspect-ratio"]').should('not.exist');
    cy.get('[data-testid="export-button"]').click();
    cy.get('[data-testid="png-aspect-ratio"]').should('have.value', 'auto');
    for (const ratio of ['16:9', '1:1']) {
      cy.get('[data-testid="png-aspect-ratio"]').select(ratio).should('have.value', ratio);
      cy.get('#png-only-chart').should(($chart) => {
        const bounds = $chart[0].getBoundingClientRect();
        expect(bounds.width).to.eq(300);
        expect(bounds.height).to.eq(200);
      });
    }
    cy.get('[data-testid="export-button"]').click().click();
    cy.get('[data-testid="png-aspect-ratio"]').should('have.value', '1:1');
    cy.get('[data-testid="export-png-button"]').should('be.visible');
    cy.get('[data-testid="export-csv-button"]').should('not.exist');
  });

  it('does not offer PNG sizing when image export is unavailable', () => {
    cy.mount(
      <ChartButtons
        chartId="table-chart"
        analyticsPrefix="test"
        hideImageExport
        onExportCsv={cy.stub()}
      />,
    );
    cy.get('[data-testid="export-button"]').click();
    cy.get('[data-testid="png-aspect-ratio"]').should('not.exist');
    cy.get('[data-testid="export-png-button"]')
      .should('be.disabled')
      .and('have.attr', 'aria-disabled', 'true');
    cy.get('[data-testid="export-csv-button"]').should('be.visible').and('be.enabled');
  });

  it('offers the PNG of a figure that is not one chart at its own size only', () => {
    cy.mount(<ChartButtons chartId="diagram" analyticsPrefix="test" hidePngAspectRatio />);
    cy.get('[data-testid="export-button"]').click();
    cy.get('[data-testid="png-aspect-ratio"]').should('not.exist');
    cy.get('[data-testid="export-png-button"]')
      .should('be.visible')
      .and('not.have.attr', 'aria-disabled', 'true');
  });

  describe('without CSV export', () => {
    beforeEach(() => {
      cy.mount(
        <div style={{ position: 'relative', width: 400, height: 200 }}>
          <div id="test-chart">Chart content</div>
          <ChartButtons chartId="test-chart" analyticsPrefix="test" />
        </div>,
      );
    });

    it('keeps zoom reset disabled at the default view and dispatches the reset once zoomed', () => {
      cy.window().then((win) => {
        const handler = cy.stub().as('zoomReset');
        win.addEventListener('test_zoom_reset_test-chart', handler);
      });
      cy.get('[data-testid="zoom-reset-button"]').should('be.disabled');

      cy.then(() => setChartZoomed('test_zoom_reset_test-chart', ZOOMED_CHART, true));
      cy.get('[data-testid="zoom-reset-button"]').should('be.enabled').click();
      cy.get('@zoomReset').should('have.been.calledOnce');

      cy.then(() => setChartZoomed('test_zoom_reset_test-chart', ZOOMED_CHART, false));
      cy.get('[data-testid="zoom-reset-button"]').should('be.disabled');
    });
  });

  describe('with CSV export', () => {
    it('clicking CSV calls onExportCsv', () => {
      const onExportCsv = cy.stub().as('csvExport');
      cy.mount(
        <div style={{ position: 'relative', width: 400, height: 200 }}>
          <div id="test-chart">Chart content</div>
          <ChartButtons chartId="test-chart" analyticsPrefix="test" onExportCsv={onExportCsv} />
        </div>,
      );
      cy.get('[data-testid="export-button"]').click();
      cy.get('[data-testid="export-csv-button"]').click();
      cy.get('@csvExport').should('have.been.calledOnce');
    });
  });

  describe('with MP4 export', () => {
    it('shows MP4 option in the export popover and triggers the callback', () => {
      const onExportMp4 = cy.stub().as('mp4Export');
      const onExportCsv = cy.stub().as('csvExport');
      cy.mount(
        <div style={{ position: 'relative', width: 400, height: 200 }}>
          <div id="test-chart">Chart content</div>
          <ChartButtons
            chartId="test-chart"
            analyticsPrefix="test"
            onExportCsv={onExportCsv}
            onExportMp4={onExportMp4}
          />
        </div>,
      );
      cy.get('[data-testid="export-button"]').click();
      cy.get('[data-testid="export-png-button"]').should('be.visible');
      cy.get('[data-testid="export-csv-button"]').should('be.visible');
      cy.get('[data-testid="export-mp4-button"]').should('be.visible').click();
      cy.get('@mp4Export').should('have.been.calledOnce');
      cy.get('@csvExport').should('not.have.been.called');
    });

    it('shows the popover when only MP4 export is provided (no CSV)', () => {
      const onExportMp4 = cy.stub().as('mp4Export');
      cy.mount(
        <div style={{ position: 'relative', width: 400, height: 200 }}>
          <div id="test-chart">Chart content</div>
          <ChartButtons chartId="test-chart" analyticsPrefix="test" onExportMp4={onExportMp4} />
        </div>,
      );
      cy.get('[data-testid="export-button"]').click();
      cy.get('[data-testid="export-csv-button"]').should('not.exist');
      cy.get('[data-testid="export-mp4-button"]').click();
      cy.get('@mp4Export').should('have.been.calledOnce');
    });
  });

  describe('analytics', () => {
    it('sends the chart id and dashboard context with export and zoom-reset events', () => {
      registerAnalyticsClient({ capture: cy.stub().as('capture') });
      cy.mount(
        <div style={{ position: 'relative', width: 400, height: 200 }}>
          <div id="test-chart">Chart content</div>
          <ChartButtons
            chartId="test-chart"
            analyticsPrefix="test"
            analyticsContext={{
              model: 'DeepSeek-R1-0528',
              sequence: '8k/1k',
              precision: 'fp4,fp8',
              gpu_count: 3,
            }}
            onExportCsv={cy.stub()}
          />
        </div>,
      );
      const properties = {
        chart: 'test-chart',
        model: 'DeepSeek-R1-0528',
        sequence: '8k/1k',
        precision: 'fp4,fp8',
        gpu_count: 3,
      };
      cy.then(() => setChartZoomed('test_zoom_reset_test-chart', ZOOMED_CHART, true));
      cy.get('[data-testid="zoom-reset-button"]').click();
      cy.get('@capture').should('have.been.calledWith', 'test_zoom_reset_button', properties);
      cy.get('[data-testid="export-button"]').click();
      cy.get('@capture').should('have.been.calledWith', 'test_export_menu_opened', properties);
      cy.get('[data-testid="export-csv-button"]').click();
      cy.get('@capture').should('have.been.calledWith', 'test_csv_exported', properties);
    });

    it('sends the shared view, route and selected model with share events', () => {
      registerAnalyticsClient({ capture: cy.stub().as('capture') });
      cy.mount(
        <GlobalFilterSelectionContext.Provider
          value={
            { selectedModel: 'DeepSeek-R1-0528' } as React.ContextType<
              typeof GlobalFilterSelectionContext
            >
          }
        >
          <ShareButton />
        </GlobalFilterSelectionContext.Provider>,
      );
      const shareProperties = Cypress.sinon.match({
        model: 'DeepSeek-R1-0528',
        route_template: Cypress.sinon.match.string,
      });
      cy.get('[data-testid="share-button"]').click();
      cy.get('@capture').should('have.been.calledWith', 'share_popover_opened', shareProperties);
      cy.window().then((win) => cy.stub(win, 'open'));
      cy.get('[data-testid="share-twitter"]').click();
      cy.get('@capture').should(
        'have.been.calledWith',
        'social_share_twitter',
        Cypress.sinon.match({ model: 'DeepSeek-R1-0528', placement: 'share_popover' }),
      );
    });
  });

  describe('hideZoomReset', () => {
    it('hides zoom reset button when hideZoomReset is true', () => {
      cy.mount(
        <div style={{ position: 'relative', width: 400, height: 200 }}>
          <div id="test-chart">Chart content</div>
          <ChartButtons chartId="test-chart" analyticsPrefix="test" hideZoomReset />
        </div>,
      );
      cy.get('[data-testid="zoom-reset-button"]').should('not.exist');
      cy.get('[data-testid="export-button"]').should('be.visible');
    });
  });

  it('renders localized accessible actions on mobile by default', () => {
    cy.viewport(375, 700);
    cy.mount(
      <PathnameContext.Provider value="/zh/infx/inference">
        <div style={{ position: 'relative', width: 360, height: 200 }}>
          <div id="test-chart">Chart content</div>
          <ChartButtons chartId="test-chart" analyticsPrefix="test" onExportCsv={cy.stub()} />
        </div>
      </PathnameContext.Provider>,
    );
    cy.get('[data-testid="export-button"]')
      .should('be.visible')
      .and('have.attr', 'aria-label', '下载图表')
      .click();
    cy.get('[data-testid="export-png-button"]').should('contain.text', '下载 PNG');
    cy.get('[data-testid="png-aspect-ratio"]')
      .should('be.visible')
      .and('have.attr', 'aria-label', 'PNG 宽高比')
      .select('16:9');
    cy.get('[data-testid="export-csv-button"]').should('contain.text', '下载 CSV');
    cy.get('[data-testid="zoom-reset-button"]').should('have.attr', 'aria-label', '重置缩放');
  });

  for (const width of [320, 1280]) {
    it(`keeps wrapping actions clear of long captions at ${width}px without losing actions`, () => {
      cy.viewport(width, 800);
      const onModeChange = cy.stub().as('modeChange');
      const onExportCsv = cy.stub().as('responsiveCsv');
      cy.mount(
        <figure style={{ maxWidth: 700, padding: 16 }}>
          <ChartButtons
            chartId="responsive-chart"
            analyticsPrefix="test"
            onExportCsv={onExportCsv}
            leadingControls={
              <>
                <SegmentedToggle
                  value="weekly"
                  options={[
                    { value: 'weekly', label: 'Weekly' },
                    { value: 'cumulative', label: 'Cumulative' },
                  ]}
                  onValueChange={onModeChange}
                  ariaLabel="Submission Activity"
                />
                <ShareButton />
              </>
            }
          />
          <Card id="responsive-chart">
            <h2 data-testid="long-caption">
              Total Tokens per $1 TCO (Owning at large hyperscaler volume) over time at 100
              tok/s/user
            </h2>
            <p>Full benchmark configuration and source details remain below the actions.</p>
          </Card>
        </figure>,
      );

      cy.get('[data-slot="chart-actions"]').should(($toolbar) => {
        const toolbar = $toolbar[0].getBoundingClientRect();
        const caption = $toolbar[0].ownerDocument
          .querySelector('[data-testid="long-caption"]')!
          .getBoundingClientRect();
        if (width < 768) {
          expect(toolbar.top, 'phones show the title before the toolbar').to.be.at.least(
            caption.bottom,
          );
        } else {
          expect(toolbar.bottom, 'toolbar does not cover the title').to.be.at.most(caption.top);
        }
        for (const button of $toolbar[0].querySelectorAll('button')) {
          const bounds = button.getBoundingClientRect();
          expect(bounds.left, 'button remains inside the row').to.be.at.least(toolbar.left);
          expect(bounds.right, 'button remains inside the row').to.be.at.most(toolbar.right + 1);
        }
      });
      cy.get(
        '[data-testid="export-button"], [data-testid="zoom-reset-button"], [data-testid="share-button"]',
      )
        .should('have.length', 3)
        .each(($button) => {
          expect($button[0].getBoundingClientRect().height).to.equal(width < 768 ? 44 : 32);
        });
      cy.get('[role="tablist"]').should(($toggle) => {
        expect(
          $toggle[0].getBoundingClientRect().height,
          'segmented control retains 44px phone segments inside its restored border',
        ).to.equal(width < 768 ? 46 : 32);
      });
      cy.contains('[role="tab"]', 'Cumulative').click();
      cy.get('@modeChange').should('have.been.calledOnceWith', 'cumulative');
      cy.get('[data-testid="export-button"]').click();
      cy.get('[data-testid="export-csv-button"]').click();
      cy.get('@responsiveCsv').should('have.been.calledOnce');
      cy.window().then((win) => {
        win.addEventListener('test_zoom_reset_responsive-chart', cy.stub().as('responsiveReset'));
      });
      cy.then(() => setChartZoomed('test_zoom_reset_responsive-chart', ZOOMED_CHART, true));
      cy.get('[data-testid="zoom-reset-button"]').click();
      cy.get('@responsiveReset').should('have.been.calledOnce');
    });
  }
});
