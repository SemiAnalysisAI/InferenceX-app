import { describe, expect, it } from 'bun:test';

import { CoolingProfile, create_power_model, ValidationError } from './power_model';
import { format_power_breakdown_per_chassis } from './power_model/reporting';
import { estimateChassisPower, estimateRackPower } from './system-power-model';

const INVALID_PUE: unknown[] = [Number.NaN, Infinity, -Infinity, 0, 0.99, -1.5, '1.5', null];
const STATE = { workload: 'agentic', scaleOut: true } as const;

const estimate = (system: string, pue?: number | null) =>
  create_power_model({
    system,
    workload_state: 'agentic',
    using_scale_out: true,
    ...(pue === undefined ? {} : { pue }),
  }).estimate_breakdown(700);

describe('facility PUE override', () => {
  it('rejects a PUE that is not a finite number of at least 1', () => {
    for (const pue of INVALID_PUE.filter((value) => value !== null)) {
      expect(
        () => new CoolingProfile({ mode: 'air', pue_override: pue as number }),
        String(pue),
      ).toThrow(ValidationError);
      expect(() => estimate('hopper', pue as number), String(pue)).toThrow(ValidationError);
    }
    expect(new CoolingProfile({ mode: 'air', pue_override: 1 }).pue).toBe(1);
  });

  it('keeps the cooling mode and replaces only its PUE', () => {
    const air = new CoolingProfile({ mode: 'air' });
    expect(air.pue).toBe(1.3);
    expect(new CoolingProfile({ mode: 'liquid' }).pue).toBe(1.1);
    const override = air.with_pue(1.5);
    expect(override.mode).toBe('air');
    expect(override.pue).toBe(1.5);
    expect(override.pue_override).toBe(1.5);
    expect(air.with_pue(null)).toBe(air);
    expect(air.with_pue(undefined)).toBe(air);
    expect(air.model_dump()).toEqual({ mode: 'air' });
    expect(override.model_dump()).toEqual({ mode: 'air', pue_override: 1.5 });
  });

  it('leaves the default estimate, its dump and its report unchanged', () => {
    for (const system of ['hopper', 'gb300-nvl72']) {
      const plain = estimate(system);
      const nulled = estimate(system, null);
      expect(JSON.stringify(nulled.model_dump())).toBe(JSON.stringify(plain.model_dump()));
      expect(plain.model_dump()).not.toHaveProperty('pue_override');
      expect(plain.pue_override).toBeNull();
      expect(format_power_breakdown_per_chassis(nulled)).toBe(
        format_power_breakdown_per_chassis(plain),
      );
      expect(format_power_breakdown_per_chassis(plain)).not.toContain('(override)');
    }
    expect(format_power_breakdown_per_chassis(estimate('hopper'))).toContain('PUE: 1.3\n');
  });

  it('scales facility power linearly with the override and leaves IT power alone', () => {
    for (const [system, defaultPue] of [
      ['hopper', 1.3],
      ['gb300-nvl72', 1.1],
    ] as const) {
      const plain = estimate(system);
      const override = estimate(system, 1.5);
      expect(plain.pue).toBe(defaultPue);
      expect(override.pue).toBe(1.5);
      expect(override.pue_override).toBe(1.5);
      expect(override.model_dump()).toMatchObject({ pue: 1.5, pue_override: 1.5 });
      expect(override.it_power_w).toBe(plain.it_power_w);
      expect(override.facility_power_w).toBeCloseTo(plain.it_power_w * 1.5, 6);
      expect(override.facility_power_w / plain.facility_power_w).toBeCloseTo(1.5 / defaultPue, 12);
      expect(format_power_breakdown_per_chassis(override)).toContain('PUE: 1.5 (override)');
    }
  });

  it('threads the override through the app chassis and rack estimates', () => {
    const chassis = estimateChassisPower('h100', 5600, null, STATE)!;
    const chassisOverride = estimateChassisPower('h100', 5600, null, STATE, 1.5)!;
    expect(chassis.pue).toBe(1.3);
    expect(chassisOverride.pue).toBe(1.5);
    expect(chassisOverride.itWatts).toBe(chassis.itWatts);
    expect(chassisOverride.facilityWatts).toBeCloseTo(chassis.itWatts * 1.5, 6);
    expect(chassisOverride.breakdown.facility).toBeCloseTo(chassis.itWatts * 0.5, 6);
    // A cached default model is not reused for an override, nor the reverse.
    expect(estimateChassisPower('h100', 5600, null, STATE)).toEqual(chassis);

    const rack = estimateRackPower('gb300', 1100, 250, STATE)!;
    const rackOverride = estimateRackPower('gb300', 1100, 250, STATE, 2)!;
    expect(rack.pue).toBe(1.1);
    expect(rackOverride.itWatts).toBe(rack.itWatts);
    expect(rackOverride.facilityWatts).toBeCloseTo(rack.itWatts * 2, 6);

    for (const pue of [Number.NaN, Infinity, 0.5]) {
      expect(() => estimateChassisPower('h100', 5600, null, STATE, pue)).toThrow(ValidationError);
      expect(() => estimateRackPower('gb300', 1100, 250, STATE, pue)).toThrow(ValidationError);
    }
  });
});
