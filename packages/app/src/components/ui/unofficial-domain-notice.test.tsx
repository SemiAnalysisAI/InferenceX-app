import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'bun:test';

import { UnofficialDomainNotice } from './unofficial-domain-notice';

it('does not tell readers of the HTML text that the official site is a copy', () => {
  const text = renderToStaticMarkup(<UnofficialDomainNotice />).replaceAll(/<[^>]*>/gu, ' ');

  expect(text).toContain('Official results');
  expect(text).not.toMatch(/unofficial|not affiliated|out of date/iu);
});
