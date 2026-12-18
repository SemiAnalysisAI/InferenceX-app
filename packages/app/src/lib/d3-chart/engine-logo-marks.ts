// Taken from each project's published SVG logo.
// A path without a fill takes the surrounding text color.

import type { EngineLogo } from './engine-logos';

export const ENGINE_LOGO_LIST: readonly EngineLogo[] = [
  {
    // github.com/vllm-project/media-kit, vLLM-Full-Logo.svg
    id: 'vllm',
    token: 'vLLM',
    // Cropped to the ink, so the LLM letters stand at the text's cap height on its baseline.
    viewBox: '30.8 43.4 308.4 93.75',
    heightEm: 0.7,
    belowEm: 0,
    marginStartEm: 0.05,
    marginEndEm: 0.03,
    paths: [
      { fill: '#fdb515', d: 'm58.465023 81.84252l0 55.30709l-27.653543 -55.30709z' },
      {
        fill: '#30a2ff',
        d: 'm58.46389 137.14961l21.72966 0l18.653542 -70.38583l-25.574806 13.461945z',
      },
      {
        d: 'm172.66676 136.49417l-58.875 0l0 -93.0625l12.375 0l0 82.0625l46.5 0l0 11.0zm71.25 0l-58.875 0l0 -93.0625l12.375 0l0 82.0625l46.5 0l0 11.0zm95.249985 0l-12.375 0l0 -80.1875l-25.875 54.5625l-7.375 0l-25.6875 -54.5625l0 80.1875l-11.5625 0l0 -93.0625l16.875 0l24.8125 51.8125l24.0 -51.8125l17.1875 0l0 93.0625z',
      },
    ],
  },
  {
    // github.com/sgl-project/sglang, assets/logo_square.svg: the icon, drawn before the name. The
    // circles, links and box are the SVG's own shapes, outlined at 1.6x its stroke so the lines stay
    // visible at text size. The SVG embeds the box's </> as a PNG; it is redrawn as round strokes.
    // The outline is the SVG's #A5300F lifted to #CC461B: the original falls to 2.4:1 on the dark
    // themes, this keeps 3.5:1 on every theme background and against the light fill.
    id: 'sglang',
    token: 'SGLang',
    // Cropped to the ink and centered on the cap height, a little taller than the capitals.
    viewBox: '0 0 568 651',
    heightEm: 0.85,
    belowEm: 0.075,
    // The space after is a little wider: the round top circle sits next to the name's capital.
    marginStartEm: 0.12,
    marginEndEm: 0.2,
    // On a colored pill the outline takes the text color and the light fill becomes a faint tint of
    // it, so the shapes stay solid at 1x without turning into one white blob.
    monoOnColor: true,
    leadingIcon: true,
    paths: [
      {
        fill: '#FADDCD',
        monoOpacity: 0.35,
        d: 'M33 302A66 66 0 1 1 165 302A66 66 0 1 1 33 302ZM403 99A66 66 0 1 1 535 99A66 66 0 1 1 403 99ZM245.3 520L386.7 520A5.3 5.3 0 0 1 392 525.3L392 612.7A5.3 5.3 0 0 1 386.7 618L245.3 618A5.3 5.3 0 0 1 240 612.7L240 525.3A5.3 5.3 0 0 1 245.3 520Z',
      },
      {
        fill: '#CC461B',
        d: 'M0 302A99 99 0 1 1 198 302A99 99 0 1 1 0 302ZM33 302A66 66 0 1 0 165 302A66 66 0 1 0 33 302ZM370 99A99 99 0 1 1 568 99A99 99 0 1 1 370 99ZM403 99A66 66 0 1 0 535 99A66 66 0 1 0 403 99ZM245.3 487L386.7 487A38.3 38.3 0 0 1 425 525.3L425 612.7A38.3 38.3 0 0 1 386.7 651L245.3 651A38.3 38.3 0 0 1 207 612.7L207 525.3A38.3 38.3 0 0 1 245.3 487ZM245.3 520L386.7 520A5.3 5.3 0 0 1 392 525.3L392 612.7A5.3 5.3 0 0 1 386.7 618L245.3 618A5.3 5.3 0 0 1 240 612.7L240 525.3A5.3 5.3 0 0 1 245.3 520Z',
      },
      {
        fill: '#CC461B',
        d: 'M452.7 181.5L452 192.7L450.1 204L446.9 215.4L442.5 226.6L437 237.8L430.3 248.8L422.6 259.5L413.9 269.9L404.3 279.9L393.9 289.3L382.8 298.1L371 306.3L358.5 313.8L345.6 320.4L332.3 326.2L318.7 331.1L304.8 334.9L290.8 337.8L276.6 339.5L262.5 340.1L262.5 373.1L279.4 372.4L296 370.3L312.5 367L328.7 362.5L344.5 356.9L359.8 350.2L374.6 342.6L388.8 334L402.4 324.6L415.3 314.5L427.3 303.6L438.5 292L448.7 279.8L457.8 267L465.9 253.8L472.7 240L478.2 225.8L482.3 211.3L484.8 196.5L485.7 181.5Z',
      },
      {
        fill: '#CC461B',
        d: 'M181.5 319L189.2 319.6L197.1 321.3L205.1 324.1L213.3 328.2L221.5 333.3L229.7 339.6L237.7 346.9L245.6 355.2L253.2 364.5L260.4 374.5L267.1 385.4L273.4 396.9L279.2 409L284.3 421.6L288.8 434.7L292.6 448.1L295.6 461.8L297.8 475.6L299.2 489.6L299.7 503.6L332.7 503.6L332.1 487.5L330.6 471.4L328 455.6L324.6 440.1L320.3 424.8L315.2 410L309.4 395.7L302.8 381.9L295.6 368.7L287.8 356.2L279.4 344.4L270.4 333.4L260.9 323.4L250.9 314.3L240.4 306.2L229.4 299.4L218 293.8L206.2 289.6L194 286.9L181.5 286Z',
      },
      {
        fill: '#CC461B',
        d: 'M276.9 538.6L249.8 565.5A6.2 6.2 0 0 0 258.6 574.3L285.7 547.4A6.2 6.2 0 0 0 276.9 538.6ZM321.6 537.2L296.6 597.8A6.2 6.2 0 0 0 308.1 602.5L333.1 541.9A6.2 6.2 0 0 0 321.6 537.2ZM344.1 547.4L371.2 574.3A6.2 6.2 0 0 0 379.9 565.5L352.8 538.6A6.2 6.2 0 0 0 344.1 547.4Z',
      },
      {
        fill: '#CC461B',
        d: 'M249.8 574.3L276.9 601.2A6.2 6.2 0 0 0 285.7 592.4L258.6 565.5A6.2 6.2 0 0 0 249.8 574.3ZM371.2 565.5L344.1 592.4A6.2 6.2 0 0 0 352.8 601.2L379.9 574.3A6.2 6.2 0 0 0 371.2 565.5Z',
      },
    ],
  },
  {
    // lightseek.org/assets/brand/TS-logo.svg: the icon, drawn before the name. The navy T takes the
    // text color, since #021039 vanishes on the dark themes. The blue S is the SVG's #0357F5 lifted
    // to #1F6BFF: the original falls to 2.9:1 on one dark theme, this keeps 3.4:1 on every theme.
    id: 'tokenspeed',
    token: 'TokenSpeed',
    // Cropped to the ink and centered on the cap height, a little taller than the capitals.
    viewBox: '2.29 0 205.91 171.65',
    heightEm: 0.8,
    belowEm: 0.05,
    marginStartEm: 0.12,
    marginEndEm: 0.2,
    // On a colored pill the S takes the text color too; the T and S do not overlap.
    monoOnColor: true,
    leadingIcon: true,
    paths: [
      {
        d: 'M13.2 144.626C18.6 129.826 53.2 30.626 53.2 29.726C53.2 29.226 41.2 28.726 26.6 28.626L5.2611 28.3853C2.93745 28.3591 1.52457 25.815 2.73057 23.8286L8.5 14.326L15.8372 2.24118C16.5596 1.05137 17.8486 0.322646 19.2405 0.317122L92.6 0.026013C134.2 -0.073987 168.2 0.126013 168.2 0.426013C168.2 0.726013 164.7 7.22601 160.4 14.826L153.823 26.614C153.128 27.8594 151.822 28.6406 150.396 28.6644L128.7 29.026C104.7 29.326 104.7 29.326 99 32.126C92.3 35.426 88.1 40.026 85.3 47.226C82.9 53.326 50.9 142.026 49.5 146.326L49.3963 146.637C48.8593 148.248 47.3638 149.344 45.6661 149.372L29.9 149.626L16.771 149.766C14.0993 149.795 12.2409 147.12 13.2 144.626Z',
      },
      {
        fill: '#1F6BFF',
        d: 'M65.2 170.771C65.2 170.071 68.5 163.371 72.4 155.671L78.5841 143.98C79.2715 142.681 80.6163 141.863 82.0863 141.851L115.4 141.571L151.2 141.271L153.6 138.771C157.3 135.171 158 129.071 155.2 125.471L153.1 122.771H138.4C120.6 122.771 107.4 121.471 103.4 119.371C99.2 117.171 94.2 111.871 92.5 107.871C90.4 102.871 89.7 90.8709 91.1 83.8709C93.9 69.8709 100.9 58.7709 110.4 53.6709L116.7 50.2709L162.4 49.9709C197.1 49.7709 208.2 49.9709 208.2 50.8709C208.2 51.5709 205.2 57.3709 201.4 63.8709L195.846 73.6531C195.137 74.9009 193.815 75.6736 192.38 75.6781L162.4 75.7709C126 75.7709 124.2 76.0709 121.7 82.1709C119.7 86.8709 119.8 89.0709 122.1 91.8709C124 94.2709 124.3 94.2709 147.9 94.7709C169.7 95.2709 172 95.4709 175.7 97.4709C187.2 103.571 191.1 114.571 187.8 131.671C186 141.271 180.2 154.171 174.7 160.471C172.6 162.971 168.4 165.971 164.4 167.971L157.7 171.271L111.5 171.571C76.8 171.771 65.2 171.571 65.2 170.771Z',
      },
    ],
  },
];
