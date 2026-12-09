import { describe, expect, test } from 'bun:test';

import { respawnGoesBack } from './minecraft-respawn';

const origin = 'https://inferencex.semianalysis.com';

describe('404 Respawn', () => {
  test('a visitor from a dead link on another site respawns at home', () => {
    expect(
      respawnGoesBack({
        canGoBack: undefined,
        historyLength: 4,
        referrer: 'https://news.ycombinator.com/item?id=1',
        origin,
      }),
    ).toBe(false);
  });

  test('a visitor who followed a link inside the site goes back to it', () => {
    expect(
      respawnGoesBack({
        canGoBack: undefined,
        historyLength: 3,
        referrer: `${origin}/inference`,
        origin,
      }),
    ).toBe(true);
  });

  test('a fresh tab or a typed URL respawns at home', () => {
    expect(respawnGoesBack({ canGoBack: undefined, historyLength: 1, referrer: '', origin })).toBe(
      false,
    );
    expect(respawnGoesBack({ canGoBack: undefined, historyLength: 5, referrer: '', origin })).toBe(
      false,
    );
  });

  test('the Navigation API answer wins, since it only counts this site’s entries', () => {
    expect(
      respawnGoesBack({ canGoBack: false, historyLength: 6, referrer: `${origin}/`, origin }),
    ).toBe(false);
    expect(respawnGoesBack({ canGoBack: true, historyLength: 2, referrer: '', origin })).toBe(true);
  });
});
