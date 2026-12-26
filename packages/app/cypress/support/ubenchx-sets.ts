/** Dismisses the star modal before the page loads. */
export const dismiss = {
  onBeforeLoad(win: Cypress.AUTWindow) {
    win.localStorage.setItem('inferencex-star-modal-dismissed', String(Date.now()));
  },
};

/** The benchmark-set switcher at the top of the hub card, and which segment is selected. */
export const SET_TOGGLE = '[data-testid="ubenchx-set-toggle"]';
export type BenchmarkSet = 'all' | 'trainium3' | 'blackwell' | 'rubin' | 'huawei';
/** Every segment of the switcher, in the order it draws them. A spec counts them from here. */
export const SET_LABELS = [
  'Rubin SM107',
  'Trainium3',
  'Blackwell SM100',
  'Ascend 950PR',
  'Cross-hardware',
] as const;
export const setSegment = (set: BenchmarkSet) => cy.get(`[data-testid="ubenchx-set-${set}"]`);
export const topOf = (selector: string) => Cypress.$(selector)[0].getBoundingClientRect().top;
export const assertSelectedSet = (set: BenchmarkSet) =>
  cy.get(`${SET_TOGGLE} button`).should(($segments) => {
    expect([...$segments].map((segment) => segment.textContent?.trim())).to.deep.eq([
      ...SET_LABELS,
    ]);
    expect([...$segments].map((segment) => segment.getAttribute('aria-pressed'))).to.deep.eq([
      String(set === 'rubin'),
      String(set === 'trainium3'),
      String(set === 'blackwell'),
      String(set === 'huawei'),
      String(set === 'all'),
    ]);
  });

/** How bright a CSS color is once painted over an opaque backdrop (0 to 255), read from a canvas. */
export const brightnessOver = (doc: Document, backdrop: string, color: string) => {
  const canvas = doc.createElement('canvas');
  canvas.width = 1;
  canvas.height = 1;
  const context = canvas.getContext('2d')!;
  for (const fill of [backdrop, color]) {
    context.fillStyle = fill;
    context.fillRect(0, 0, 1, 1);
  }
  const [red, green, blue] = context.getImageData(0, 0, 1, 1).data;
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
};

/** The two forms of the Blackwell button's logo: the plain mark, and NVIDIA green while selected. */
export const PLAIN_NVIDIA_LOGO = /^\/logos\/nvidia(?:-dark)?\.svg$/u;
export const SELECTED_NVIDIA_LOGO = /^\/logos\/nvidia-color\.svg$/u;

/**
 * The button of an accelerator set shows one logo, of the given form (one file for a light surface
 * and one for a dark one), before its name. The logo is decoration, so the button is still named
 * by its label.
 */
export const assertSetLogo = (set: BenchmarkSet, label: string, file: RegExp) =>
  setSegment(set)
    .should('have.text', label)
    .find('img')
    .filter(':visible')
    .should('have.length', 1)
    .and('have.attr', 'aria-hidden', 'true')
    .should(($logo) => {
      const logo = $logo[0] as HTMLImageElement;
      expect(logo.getAttribute('src')).to.match(file);
      expect(logo.naturalWidth, 'the logo loaded').to.be.greaterThan(0);
      expect(logo.getBoundingClientRect().height, 'logo height').to.be.closeTo(16, 0.5);
      // It stands to the left of the name.
      const name = logo.ownerDocument.createRange();
      name.selectNode([...logo.closest('button')!.childNodes].find((node) => node.nodeType === 3)!);
      expect(logo.getBoundingClientRect().right).to.be.at.most(name.getBoundingClientRect().left);
    });
export const assertTrainium3Logo = (selected: boolean) => {
  assertSetLogo('trainium3', 'Trainium3', /^\/logos\/amazon-color\.svg$/u);
  setSegment('trainium3')
    .find('img')
    .should(($img) => {
      const img = $img[0];
      const box = img.getBoundingClientRect();
      const button = img.closest('button')!.getBoundingClientRect();
      expect(box.width).to.equal(16);
      expect(box.top + box.height / 2).to.be.closeTo(button.top + button.height / 2, 0.5);
      const filter = img.ownerDocument.defaultView!.getComputedStyle(img.parentElement!).filter;
      expect(filter === 'none', 'Amazon smile in color when selected').to.equal(selected);
    });
};

/** Where the text of a menu row starts: the left edge of its box plus its left padding. */
export const textLeft = (element: Element) =>
  element.getBoundingClientRect().left +
  Number.parseFloat(element.ownerDocument.defaultView!.getComputedStyle(element).paddingLeft);
