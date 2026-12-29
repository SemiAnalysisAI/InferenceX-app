import { expect, it } from 'bun:test';

import { architecture, modelLayers } from './layers';
import { foldKeys } from './resolve';

it('lists every fold, nested ones included, with keys a comma list can carry', () => {
  let folds = 0;
  for (const model of [
    'DeepSeek-R1-0528',
    'DeepSeek-V3.2',
    'DeepSeek-V4-Pro',
    'Kimi-K3',
    'Qwen3.5-397B-A17B',
    'MiniMax-M2.5',
    'GLM-5',
    'gpt-oss-120b',
    'Unlisted',
  ]) {
    const layersAt = (open: ReadonlySet<string>) =>
      modelLayers(architecture(model), new Map(), undefined, model, true, open);
    const keys = foldKeys(layersAt);
    folds += keys.length;
    expect(keys.filter((key) => key.includes(',') || key !== key.trim())).toEqual([]);
    // With everything open, nothing drawn is still folded.
    const drawn = layersAt(new Set(keys)).flatMap((b) => b.nodes.flatMap((n) => n.fold ?? []));
    expect(drawn.filter((f) => !f.open)).toEqual([]);
  }
  expect(folds).toBeGreaterThan(0);
});
