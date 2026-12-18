import * as d3 from 'd3';

import type { ContinuousScale } from '../types';
import type { ScaleConfig } from './types';

export type BuiltScale =
  | d3.ScaleBand<string>
  | d3.ScaleLinear<number, number>
  | d3.ScaleLogarithmic<number, number>
  | d3.ScaleTime<number, number>;

export function buildScale(config: ScaleConfig, range: [number, number]): BuiltScale {
  switch (config.type) {
    case 'band': {
      const scale = d3
        .scaleBand<string>()
        .domain(config.domain)
        .range(range)
        .padding(config.padding ?? 0.1);
      // Optional outer padding and alignment, for bands with labels on one side only.
      if (config.paddingOuter !== undefined) scale.paddingOuter(config.paddingOuter);
      if (config.align !== undefined) scale.align(config.align);
      return scale;
    }

    case 'linear': {
      const s = d3.scaleLinear().domain(config.domain).range(range);
      return config.nice === false ? s : s.nice();
    }

    case 'log': {
      const l = d3.scaleLog().domain(config.domain).range(range);
      if (config.paddingPx && config.paddingPx > 0) {
        // Extend the domain in log space without changing the axis or clip rectangle.
        const span = Math.abs(range[1] - range[0]);
        const pad = Math.min(span / 4, config.paddingPx);
        if (pad > 0) {
          const [a, b] = config.domain;
          const factor = (b / a) ** (pad / (span - 2 * pad));
          l.domain([a / factor, b * factor]);
        }
      }
      return config.nice === false ? l : l.nice();
    }

    case 'sqrt': {
      // ScalePower has ScaleLinear's interface, so continuous-scale callers take it as one.
      const q: d3.ScaleLinear<number, number> = d3.scaleSqrt().domain(config.domain).range(range);
      return config.nice === false ? q : q.nice();
    }

    case 'time': {
      const t = d3.scaleTime().domain(config.domain).range(range);
      return config.nice === false ? t : t.nice();
    }
  }
}

export function isContinuousScale(scale: BuiltScale): scale is ContinuousScale {
  return 'invert' in scale && !('bandwidth' in scale);
}

export function isBandScale(scale: BuiltScale): scale is d3.ScaleBand<string> {
  return 'bandwidth' in scale;
}
