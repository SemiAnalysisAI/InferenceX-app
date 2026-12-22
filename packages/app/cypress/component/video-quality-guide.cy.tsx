import { ReferencePsnrWidget } from '@/components/video-benchmark/quality-guide/reference-psnr-widget';
import { TradeoffWidget } from '@/components/video-benchmark/quality-guide/tradeoff-widget';
import type { Locale } from '@/lib/i18n/i18n';
import type { ReferencePsnrEvidence } from '@/lib/video/reference-psnr-evidence';
import { referencePsnrRange, referencePsnrRow } from '@/lib/video/reference-psnr-summary';

/** Test-only scores, not measurements; near-equal values force the strip into several lanes. */
const PROMPTS = ['ping-pong', 'kettle-pour', 'paper-fold', 'zipper-close', 'candle-light'];
const score = (caseId: string, psnrDb: number) => ({ caseId, prompt: `${caseId} prompt`, psnrDb });
const EVIDENCE: ReferencePsnrEvidence = {
  runId: '123',
  hardware: [
    {
      hardwareKey: 'b200',
      scores: [12.9, 19.5, 16.86, 16.95, 27.4].map((value, i) => score(PROMPTS[i], value)),
    },
    {
      hardwareKey: 'h100',
      scores: [12.88, 19.65, 16.8, 17.05, 27.9].map((value, i) => score(PROMPTS[i], value)),
    },
  ],
};

/** The guide's widgets in page order, each followed by a marker that must never move. */
function Widgets({ locale }: { locale: Locale }) {
  return (
    <div lang={locale} className="space-y-8 p-4">
      <ReferencePsnrWidget locale={locale} alt="reference psnr" evidence={EVIDENCE} />
      <hr data-marker />
      <ReferencePsnrWidget
        locale={locale}
        alt="reference psnr unavailable"
        evidence={{ runId: '123', hardware: null }}
      />
      <hr data-marker />
      <TradeoffWidget locale={locale} alt="tradeoff" />
      <hr data-marker />
    </div>
  );
}

const positions = (selector: string) =>
  cy.get(selector).then(($elements) =>
    [...$elements].map((element) => {
      const box = element.getBoundingClientRect();
      const view = element.ownerDocument.defaultView!;
      return [Math.round(box.left + view.scrollX), Math.round(box.top + view.scrollY)];
    }),
  );

interface LayoutShift {
  value: number;
  sources: { node: Node | null }[];
}

/**
 * Layout shifts the browser reports from now on, except the hover tooltip, which floats above
 * the page and follows the pointer; empty where the API is unsupported.
 */
const recordShifts = () =>
  cy.window().then((win) => {
    const shifts: number[] = [];
    const floating = (node: Node | null) =>
      node instanceof win.Element && node.closest('[data-testid$="-tooltip"]') !== null;
    if (win.PerformanceObserver.supportedEntryTypes.includes('layout-shift')) {
      new win.PerformanceObserver((list) => {
        for (const entry of list.getEntries() as unknown as LayoutShift[])
          if (!entry.sources.every((source) => floating(source.node))) shifts.push(entry.value);
      }).observe({ type: 'layout-shift' });
    }
    return shifts;
  });

describe('VideoGenX quality guide widgets', () => {
  it('exports only the measured chart and keeps every published clip score', () => {
    cy.mount(<Widgets locale="en" />);
    let csv: Blob | undefined;
    cy.window().then((win) => {
      cy.stub(win.URL, 'createObjectURL').callsFake((blob: Blob) => {
        csv = blob;
        return 'blob:psnr-test';
      });
      cy.stub(win.HTMLAnchorElement.prototype, 'click');
    });
    cy.get('[data-testid="export-button"]').should('have.length', 1).click();
    cy.get('[data-testid="export-png-button"]').should('be.visible');
    cy.get('[data-testid="export-csv-button"]').click();
    cy.then(() => csv!.text()).then((text) => {
      const rows = text.split('\n').filter((line) => !line.startsWith('#'));
      expect(rows).to.have.length(11);
      expect(rows[0]).to.equal('run_id,hardware,case_id,prompt,psnr_db');
      expect(rows).to.include('123,b200,paper-fold,paper-fold prompt,16.86');
      expect(rows).to.include('123,h100,paper-fold,paper-fold prompt,16.8');
    });
  });

  it('states the finding from the plotted scores in the title and the cut-off tiles', () => {
    cy.mount(
      <div>
        <Widgets locale="en" />
        <Widgets locale="zh" />
      </div>,
    );
    cy.get('[data-testid="video-widget-reference-psnr"]').then(($widgets) => {
      const titles = [...$widgets].map(
        (widget) => widget.querySelector('figure span')?.textContent,
      );
      expect(titles).to.deep.equal([
        'Lossless clips alone score 12 to 28 dB against the Diffusers reference',
        'PSNR against the official Diffusers reference, lossless clips only',
        '单是无损视频，与 Diffusers 参考视频比较的 PSNR 就横跨 12–28 dB',
        '与官方 Diffusers 参考视频比较的 PSNR，仅含无损视频',
      ]);
      // Each GPU's tile counts its own clips under 17 dB: B200 has three, H100 two.
      const tiles = [...$widgets].flatMap((widget) =>
        [...widget.querySelectorAll('[data-slot="stat"]')]
          .slice(0, 2)
          .map(
            (tile) =>
              `${tile.querySelector('dd')?.textContent} | ${tile.querySelector('dt')?.textContent}`,
          ),
      );
      expect(tiles).to.deep.equal([
        '3 of 5 | B200 lossless clips a 17 dB cut-off would fail',
        '2 of 5 | H100 lossless clips a 17 dB cut-off would fail',
        '3 条（共 5 条） | 若以 17 dB 为分档线，B200 上会被判不合格的无损视频',
        '2 条（共 5 条） | 若以 17 dB 为分档线，H100 上会被判不合格的无损视频',
      ]);
      // /api/v1/content serves /vgx/quality from these projections: it must state the same numbers.
      const hardware = EVIDENCE.hardware ?? [];
      expect(referencePsnrRange(hardware)).to.deep.equal({ from: 12, to: 28 });
      expect(
        hardware
          .map(referencePsnrRow)
          .map(({ belowExampleCutoff, clips }) => [belowExampleCutoff, clips]),
      ).to.deep.equal([
        [3, 5],
        [2, 5],
      ]);
    });
  });

  for (const width of [320, 640]) {
    it(`keeps the band label and the tile values inside their boxes at ${width}px`, () => {
      cy.viewport(width, 900);
      cy.mount(
        <div>
          <Widgets locale="en" />
          <Widgets locale="zh" />
        </div>,
      );
      cy.get('[data-testid="video-quality-guide-psnr-band-label"]').each(($label) => {
        const label = $label[0].getBoundingClientRect();
        const strip = $label[0].parentElement!.getBoundingClientRect();
        expect(label.right, 'label right edge').to.be.at.most(strip.right);
        expect($label[0].scrollWidth, 'label text width').to.be.at.most($label[0].clientWidth);
      });
      cy.get('[data-testid="video-widget-reference-psnr"] [data-slot="stat"] dd').each(($value) => {
        expect($value[0].scrollWidth, `"${$value.text()}" width`).to.be.at.most(
          $value[0].clientWidth,
        );
      });
    });
  }

  for (const width of [390, 1280]) {
    it(`never move the page while hovering clips or switching scores at ${width}px`, () => {
      cy.viewport(width, 900);
      cy.mount(
        <div>
          <Widgets locale="en" />
          <Widgets locale="zh" />
        </div>,
      );
      cy.get('[data-testid="video-quality-guide-psnr-unavailable"]').should('have.length', 2);
      recordShifts().then((shifts) =>
        positions('[data-marker]').then((before) => {
          cy.get('[data-testid="video-quality-guide-psnr-dot"]').each(($dot) => {
            // Cypress hit-tests the <g> against its own SVG; the event itself is what React sees.
            cy.wrap($dot).trigger('pointerover', { force: true, pointerType: 'mouse' });
          });
          // The last dot hovered is H100's candle-light in the zh copy; B200's twin is listed too.
          cy.get('[data-testid="video-quality-guide-psnr-tooltip"]')
            .last()
            .should('contain', 'candle-light')
            .and('contain', 'B200')
            .and('contain', '27.40 dB')
            .and('contain', 'H100')
            .and('contain', '27.90 dB');
          cy.get('[data-testid="video-widget-tradeoff"]').each(($widget) => {
            for (const metric of ['SSIM', 'LPIPS', 'PSNR']) {
              cy.wrap($widget).contains('[role="radio"]', metric).click();
              cy.wrap($widget)
                .find('[data-testid="video-quality-guide-tradeoff-x-title"] span:not(.invisible)')
                .should('contain', metric);
            }
            cy.wrap($widget)
              .find('[data-testid="video-quality-guide-tradeoff-mark"]')
              .each(($mark) => cy.wrap($mark).click({ force: true }));
          });
          positions('[data-marker]').should('deep.equal', before);
          cy.then(() => expect(shifts, 'layout shifts').to.deep.equal([]));
        }),
      );
    });
  }
});
