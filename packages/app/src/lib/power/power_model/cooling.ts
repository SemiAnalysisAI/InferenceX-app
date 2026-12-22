// SPDX-License-Identifier: GPL-3.0-only

import { FrozenModel, ValidationError } from './base';

export type CoolingMode = 'air' | 'liquid';

/** Model assumptions per cooling mode, not measurements of any site. */
const PUE: Record<CoolingMode, number> = { air: 1.3, liquid: 1.1 };

/** A facility PUE override: finite and at least 1. */
export function validate_pue(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new ValidationError('Input should be a finite number');
  }
  if (!(value >= 1)) throw new ValidationError('Input should be greater than or equal to 1');
  return value;
}

export class CoolingProfile extends FrozenModel {
  static override readonly typeName: string = 'CoolingProfile';
  readonly mode: CoolingMode;
  /** The site PUE in place of the cooling mode's default; null keeps the default. */
  readonly pue_override: number | null;

  constructor({ mode, pue_override = null }: { mode: CoolingMode; pue_override?: number | null }) {
    super();
    if (!Object.hasOwn(PUE, mode)) throw new ValidationError("Input should be 'air' or 'liquid'");
    this.mode = mode;
    this.pue_override = pue_override === null ? null : validate_pue(pue_override);
  }

  get pue(): number {
    return this.pue_override ?? PUE[this.mode];
  }

  /** This profile with `pue` overriding the mode's default; unchanged when `pue` is null. */
  with_pue(pue: number | null | undefined): CoolingProfile {
    if (pue === null || pue === undefined) return this;
    return new CoolingProfile({ mode: this.mode, pue_override: pue });
  }

  protected fields() {
    return this.pue_override === null
      ? { mode: this.mode }
      : { mode: this.mode, pue_override: this.pue_override };
  }
}
