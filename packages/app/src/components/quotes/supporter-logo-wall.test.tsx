import { expect, it } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';

import { CURATED_SUPPORTER_GROUPS } from './supporter-groups';
import { SupporterLogoWall } from './supporter-logo-wall';

it('uses high-contrast text for every supporter group heading', () => {
  const html = renderToStaticMarkup(<SupporterLogoWall groups={CURATED_SUPPORTER_GROUPS} />);
  expect(html.match(/<h3 [^>]*text-brand-fill[^>]*>/gu)).toHaveLength(
    CURATED_SUPPORTER_GROUPS.length,
  );
});
