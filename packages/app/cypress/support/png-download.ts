/** What a PNG export handed to its download, with the export clone it was drawn from. */
export interface PngExport {
  /** The export container, `#<chartId>-export`. */
  root: HTMLElement;
  /** The clone of `#<chartId>` inside it, as the image was drawn. */
  clone: HTMLElement;
  fileName: string;
  /** Calls of `window.alert` so far, which is how a failed export reports itself. */
  alerts: number;
}

type PngCaptureWindow = Cypress.AUTWindow & {
  __pngCapture?: {
    downloads: number;
    alerts: string[];
    chartId?: string;
    inspect?: (exported: PngExport) => void;
    failure?: unknown;
  };
};

/**
 * Keeps PNG downloads in the page: call it from `onBeforeLoad`. A PNG anchor click no longer
 * downloads, and `window.alert` is recorded instead of shown. Other anchor clicks, such as a CSV
 * capture's, go through.
 */
export function capturePngDownloads(win: Cypress.AUTWindow): void {
  const captureWindow = win as PngCaptureWindow;
  const capture: NonNullable<PngCaptureWindow['__pngCapture']> = {
    downloads: 0,
    alerts: [],
  };
  captureWindow.__pngCapture = capture;
  const click = win.HTMLAnchorElement.prototype.click;
  win.alert = (message?: unknown) => {
    capture.alerts.push(String(message));
  };
  win.HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
    if (!this.download.endsWith('.png')) {
      click.call(this);
      return;
    }
    try {
      expect(this.href, 'PNG data URL').to.match(/^data:image\/png;base64,/u);
      const root = win.document.querySelector<HTMLElement>(`#${capture.chartId}-export`)!;
      expect(root.childElementCount, 'clone in the export container').to.eq(1);
      capture.inspect?.({
        root,
        clone: root.firstElementChild as HTMLElement,
        fileName: this.download,
        alerts: capture.alerts.length,
      });
      capture.downloads++;
    } catch (error) {
      capture.failure = error;
    }
  };
}

/**
 * Whether the export shows an element: the export hides the `.no-export` parts of its clone with
 * an inline `display: none`, so an element is shown when no ancestor up to `root` has one.
 */
export function inExport(element: Element | null, root: Element): boolean {
  expect(element, 'element of the export clone').not.to.eq(null);
  for (let node: Element | null = element; node && node !== root; node = node.parentElement)
    if ((node as HTMLElement | SVGElement).style?.display === 'none') return false;
  return true;
}

/** The download button of the card that holds `#<chartId>` sits at its top right, as on every chart card. */
export function expectDownloadTopRight(chartId: string): void {
  cy.get(`#${chartId}`)
    .closest('[data-slot="card"]')
    .find('[data-testid="export-button"]')
    .should(($button) => {
      const card = $button[0].closest('[data-slot="card"]')!.getBoundingClientRect();
      const button = $button[0].getBoundingClientRect();
      expect(card.right - button.right, 'gap to the right edge of the card').to.be.within(0, 40);
      expect(button.top - card.top, 'gap to the top edge of the card').to.be.within(0, 40);
    });
}

/**
 * Downloads the figure card that holds `#<chartId>` as a PNG through the download button of that
 * card, whose menu offers no aspect ratio (the figure is not one D3 chart). `inspect` runs when
 * the image is handed to the download, while the clone is still in `#<chartId>-export`. Fails
 * when the export alerts instead. Needs `capturePngDownloads` in the visit.
 */
export function downloadPng(chartId: string, inspect: (exported: PngExport) => void): void {
  let before = 0;
  cy.window().then((win) => {
    const capture = (win as PngCaptureWindow).__pngCapture;
    expect(capture, 'capturePngDownloads in the visit').not.to.eq(undefined);
    capture!.chartId = chartId;
    capture!.inspect = inspect;
    before = capture!.downloads;
  });
  cy.get(`#${chartId}`).closest('[data-slot="card"]').find('[data-testid="export-button"]').click();
  // React writes `aria-disabled="false"` for an enabled item.
  cy.get('[data-testid="export-png-button"]')
    .should('contain.text', 'Download PNG')
    .and('not.have.attr', 'aria-disabled', 'true');
  cy.get('[data-testid="png-aspect-ratio"]').should('not.exist');
  cy.get('[data-testid="export-png-button"]').click();
  cy.window().should((win) => {
    const capture = (win as PngCaptureWindow).__pngCapture!;
    expect(capture.alerts, 'export alerts').to.deep.eq([]);
    if (capture.failure) throw capture.failure;
    expect(capture.downloads, 'PNG downloads').to.eq(before + 1);
  });
}
