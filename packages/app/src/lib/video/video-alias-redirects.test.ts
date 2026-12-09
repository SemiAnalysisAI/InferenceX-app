import { describe, expect, it } from 'bun:test';

import { VIDEO_ALIAS_REDIRECTS, VIDEO_ROUTE_ALIASES } from './video-alias-redirects';

describe('VIDEO_ALIAS_REDIRECTS', () => {
  it('redirects every alias to /vgx in both locale trees', () => {
    expect(VIDEO_ALIAS_REDIRECTS).toHaveLength(VIDEO_ROUTE_ALIASES.length * 2);

    for (const alias of VIDEO_ROUTE_ALIASES) {
      for (const prefix of ['', '/zh']) {
        expect(VIDEO_ALIAS_REDIRECTS).toContainEqual({
          source: `${prefix}/${alias}/:path*`,
          destination: `${prefix}/vgx/:path*`,
          permanent: true,
        });
      }
    }
  });
});
