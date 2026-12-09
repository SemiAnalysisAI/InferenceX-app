import { expect, test } from 'bun:test';

import { Game } from './mc-game';
import { restore, serialize, type WorldMeta } from './mc-save';

const meta: WorldMeta = {
  id: 'w1',
  name: 'Test',
  seed: '42',
  mode: 'survival',
  difficulty: 'normal',
  created: 0,
  lastPlayed: 0,
};

test('a restored world counts hostile mobs around the saved player, not the spawn', () => {
  const game = new Game({
    seed: meta.seed,
    name: meta.name,
    mode: 'survival',
    difficulty: 'normal',
  });
  const data = serialize(game, meta);
  // The player saved 400 blocks from spawn, with a zombie beside them and none at spawn.
  const x = Number(data.player.x) + 400;
  const z = Number(data.player.z) + 400;
  data.player = { ...data.player, x, z };
  data.mobs = [{ kind: 'zombie', x: x + 3, y: Number(data.player.y), z, yaw: 0, health: 20 }];
  expect(restore(data).nearBatch).toBe(1);
});
