import { describe, expect, it } from 'bun:test';

import { DEFAULT_TCO_BASIS, defaultTcoBasisForModel } from '@/lib/catalog/constants';
import { Model, Precision, Scenario, getModelDefaultPrecisions } from '@/lib/catalog/data-mappings';
import type { UrlStateKey } from '@/lib/routing/url-state';
import { resolveFilterNavigationOverrides } from '@/providers/GlobalFilterContext';

function overrides(pathname: string, params: Partial<Record<UrlStateKey, string>> = {}) {
  return resolveFilterNavigationOverrides({
    pathname,
    getUrlParam: (key) => params[key],
    hasExplicitUrlParam: (key) => params[key] !== undefined,
    initialPrecisions: [],
    initialChipBasis: undefined,
  });
}

describe('Qwen3.8-Flash-Next page defaults', () => {
  it('opens on external TCO; other models keep the app-wide default', () => {
    expect(defaultTcoBasisForModel(Model.Qwen3_8_Flash_Next)).toBe('external');
    expect(defaultTcoBasisForModel(Model.Qwen3_5)).toBe(DEFAULT_TCO_BASIS);
    expect(defaultTcoBasisForModel(undefined)).toBe(DEFAULT_TCO_BASIS);
    expect(overrides('/infx/inference/qwen-3-8-flash-next').tcoBasis).toBe('external');
    expect(overrides('/zh/infx/inference/qwen-3-8-flash-next').tcoBasis).toBe('external');
    expect(overrides('/infx/inference/qwen-3-5').tcoBasis).toBe(DEFAULT_TCO_BASIS);
  });

  it('honors an explicit g_tco in either direction', () => {
    expect(overrides('/infx/inference/qwen-3-8-flash-next', { g_tco: 'internal' }).tcoBasis).toBe(
      'internal',
    );
    expect(overrides('/infx/inference/qwen-3-5', { g_tco: 'external' }).tcoBasis).toBe('external');
  });

  it('shows FP4 and FP8 by default so the TPU7x FP8 curve is visible', () => {
    expect(getModelDefaultPrecisions(Model.Qwen3_8_Flash_Next, Scenario.AgenticTraces)).toEqual([
      Precision.FP4,
      Precision.FP8,
    ]);
  });
});
