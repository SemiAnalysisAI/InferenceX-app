#!/usr/bin/env python3
"""
Iso-interactivity interpolation helper for InferenceX blog posts.

Mirrors EXACTLY the algorithm used by the live dashboard chart code at
packages/app/src/components/calculator/interpolation.ts and
packages/app/src/components/inference/hooks/useInterpolatedTrendData.ts.

Pipeline:
  1. Build the upper-left Pareto frontier on (interactivity, throughput). For a
     proportional metric, use the total/output/input throughput it scales.
  2. Sort the frontier by interactivity ascending.
  3. Build monotone cubic Hermite slopes (Steffen 1990 method, same as
     d3.curveMonotoneX) over the frontier knots for the metric of interest.
  4. Evaluate the Hermite spline at the target interactivity.
  5. Return None if target is below the slowest measured run or above the
     fastest — the chart code does not extrapolate. Blog tables should render
     this as `_unreachable_` for that interactivity row. Between the slowest
     run and the start of the frontier, return the value at that start.
  6. Clamp the interpolated metric value to [min(ys), max(ys)] of the
     frontier to prevent cubic-spline overshoots above/below the data.

Reciprocal metrics ($/M tok in blog tables, J/token) are a special case: they are
a per-chip constant divided by a throughput, so they are NOT splined independently.
Two independent splines need not preserve `metric * throughput = constant` between
measured knots. Pass `reciprocal_of='throughput'` (or the matching output/input
throughput key) to spline that throughput and re-derive the metric. The live
inference charts also expose infrastructure tokens/$ and token revenue as
separate metrics. Infrastructure-cost total/output/input tokens/$ remains
directly proportional to throughput. For cache-aware token revenue, pass
`revenue_pricing` with input/cached-input/output prices; the helper then splines
throughput, measured cache hit, and input share independently before pricing the
interpolated point, matching Fleet Lifecycle and Historical Trends.
See docs/tco-calculator.md for a reproducible measurement.

Usage as a module:
    from iso_interactivity import interpolate_metric, pareto_front_upper_left
    # points: list of dicts with at least 'interactivity' and 'throughput',
    # plus whatever metric you want to interpolate.
    # cost/energy are reciprocal in throughput — name the throughput they divide
    cost = interpolate_metric(points, target_iv=18.0, metric_key='cost_per_M',
                              reciprocal_of='throughput')

Usage as a script (JSON input on stdin, JSON output on stdout):
    echo '{"points":[...], "target_iv":18.0, "metric_key":"throughput"}' \\
      | python3 iso_interactivity.py

If extending: keep this file 1:1 with the TS reference. If the chart's
interpolation changes, update both at once.
"""

from __future__ import annotations
import json
import math
import sys
from typing import Callable, Iterable, Optional


def pareto_front_upper_left(
    points: list[dict],
    get_x: Callable[[dict], float],
    get_y: Callable[[dict], float],
) -> list[dict]:
    """Upper-left Pareto frontier. For (interactivity, throughput): for
    decreasing x, y must be strictly increasing.

    Mirrors paretoFrontUpperLeft() in
    packages/app/src/components/calculator/interpolation.ts.
    """
    if not points:
        return []

    # Sort by x ascending; ties broken by y descending so we keep the
    # higher-y point when xs collide.
    sorted_pts = sorted(points, key=lambda p: (get_x(p), -get_y(p)))

    front: list[dict] = []
    for p in sorted_pts:
        px, py = get_x(p), get_y(p)
        if front and get_x(front[-1]) == px:
            # Same x — keep whichever has higher y
            if py > get_y(front[-1]):
                front[-1] = p
            continue
        # Pop any tail point whose y is <= current y (current dominates)
        while front and py >= get_y(front[-1]):
            front.pop()
        front.append(p)
    return front


def lowest_measured(
    points: list[dict],
    get_x: Callable[[dict], float],
    get_y: Callable[[dict], float],
) -> float:
    """Lowest measured x. The frontier drops a slower run that also delivers
    less, yet that run shows that a target below the frontier was measured.
    Mirrors lowestMeasured() in interpolation.ts."""
    return min(
        (get_x(p) for p in points if get_x(p) > 0 and get_y(p) > 0), default=math.inf
    )


def _sign(x: float) -> int:
    return -1 if x < 0 else 1


def monotone_slopes(xs: list[float], ys: list[float]) -> list[float]:
    """Steffen 1990 monotone cubic Hermite slopes. Matches d3.curveMonotoneX
    via monotoneSlopes() in interpolation.ts."""
    n = len(xs)
    if n < 2:
        return [0.0] * n

    h: list[float] = []
    s: list[float] = []
    for i in range(n - 1):
        hi = xs[i + 1] - xs[i]
        h.append(hi)
        s.append(0.0 if hi == 0 else (ys[i + 1] - ys[i]) / hi)

    m = [0.0] * n
    for i in range(1, n - 1):
        s0, s1 = s[i - 1], s[i]
        h0, h1 = h[i - 1], h[i]
        denom = h0 + h1
        p = (s0 * h1 + s1 * h0) / denom if denom else 0.0
        slope = (_sign(s0) + _sign(s1)) * min(abs(s0), abs(s1), 0.5 * abs(p))
        m[i] = slope if slope else 0.0

    m[0] = (3 * s[0] - m[1]) / 2 if h[0] else m[1]
    m[n - 1] = (3 * s[n - 2] - m[n - 2]) / 2 if h[n - 2] else m[n - 2]
    return m


def hermite_interpolate(
    xs: list[float],
    ys: list[float],
    m: list[float],
    target_x: float,
) -> float:
    """Evaluate the monotone cubic Hermite spline at target_x. xs must be
    sorted ascending with no duplicates. Mirrors hermiteInterpolate() in
    interpolation.ts."""
    n = len(xs)
    if n == 0:
        return 0.0
    if n == 1:
        return ys[0]
    if target_x <= xs[0]:
        return ys[0]
    if target_x >= xs[-1]:
        return ys[-1]

    lo, hi = 0, n - 1
    while lo < hi - 1:
        mid = (lo + hi) >> 1
        if xs[mid] <= target_x:
            lo = mid
        else:
            hi = mid

    hh = xs[hi] - xs[lo]
    if hh == 0:
        return ys[lo]
    t = (target_x - xs[lo]) / hh
    t2 = t * t
    t3 = t2 * t
    h00 = 2 * t3 - 3 * t2 + 1
    h10 = t3 - 2 * t2 + t
    h01 = -2 * t3 + 3 * t2
    h11 = t3 - t2
    return h00 * ys[lo] + h10 * hh * m[lo] + h01 * ys[hi] + h11 * hh * m[hi]


def recover_reciprocal_numerator(
    values: list[Optional[float]], throughputs: list[Optional[float]]
) -> Optional[float]:
    """Recover the constant `c` of a metric defined as `c / throughput`.

    1:1 with `recoverReciprocalNumerator` in
    packages/app/src/components/calculator/interpolation.ts. Returns None unless
    EVERY usable point agrees on the constant: the identity is what licenses
    re-deriving the metric, so data whose numerator actually varies per point
    must fall back to being splined directly.
    """
    # 0.1%, matching the TS side. Deliberately loose: blog tables are assembled
    # from costs written to a few decimals, and a tight gate would silently
    # reject them and fall back to splining. Still rejects a numerator that
    # genuinely varies per point (measured power moves by whole percent).
    relative_tolerance = 1e-3
    numerator: Optional[float] = None
    for value, throughput in zip(values, throughputs):
        if value is None or throughput is None:
            continue
        if not value > 0 or not throughput > 0:
            continue
        candidate = value * throughput
        if numerator is None:
            numerator = candidate
        elif abs(candidate - numerator) > abs(numerator) * relative_tolerance:
            return None
    return numerator


def recover_proportional_multiplier(
    values: list[Optional[float]], throughputs: list[Optional[float]]
) -> Optional[float]:
    """Recover the constant `k` of a metric defined as `throughput * k`."""
    relative_tolerance = 1e-3
    multiplier: Optional[float] = None
    for value, throughput in zip(values, throughputs):
        if value is None or throughput is None:
            continue
        if not value > 0 or not throughput > 0:
            continue
        candidate = value / throughput
        if multiplier is None:
            multiplier = candidate
        elif abs(candidate - multiplier) > abs(multiplier) * relative_tolerance:
            return None
    return multiplier


def measured_cache_hit_rate(point: dict) -> Optional[float]:
    """GPU plus external when external exists, otherwise GPU plus CPU."""
    gpu = point.get('server_gpu_cache_hit_rate')
    external = point.get('server_external_cache_hit_rate')
    cpu = point.get('server_cpu_cache_hit_rate')
    secondary = external if isinstance(external, (int, float)) else cpu
    if not isinstance(gpu, (int, float)) and not isinstance(secondary, (int, float)):
        return None
    total = (float(gpu) if isinstance(gpu, (int, float)) else 0.0) + (
        float(secondary) if isinstance(secondary, (int, float)) else 0.0
    )
    return max(0.0, min(1.0, total))


def cache_hit_rate_for_revenue(point: dict) -> Optional[float]:
    """Port of pricingCacheHitRate in cache-pricing.ts, as token-revenue.ts uses it.
    Fixed-length prompts share no prefix, so only AgentX has a rate to miss."""
    rate = measured_cache_hit_rate(point)
    if rate is not None:
        return rate
    theoretical = point.get('theoretical_cache_hit_rate')
    if point.get('hardware') == 'gb300' and isinstance(theoretical, (int, float)):
        return max(0.0, min(1.0, float(theoretical)))
    fixed_length = all(isinstance(point.get(key), (int, float)) for key in ('isl', 'osl'))
    return 0.0 if fixed_length else None


def input_token_share_for_revenue(point: dict, tput_key: str) -> Optional[float]:
    """Port of inputTokenShareForRevenue in token-revenue.ts."""
    total = point.get('tput_per_gpu', point.get(tput_key, 0))
    input_tput = point.get('input_tput_per_gpu', 0)
    output_tput = point.get('output_tput_per_gpu', 0)
    if all(isinstance(value, (int, float)) for value in (total, input_tput, output_tput)):
        stream_sum = float(input_tput) + float(output_tput)
        if float(total) > 0 and stream_sum > 0 and abs(stream_sum / float(total) - 1) <= 0.01:
            return float(input_tput) / stream_sum

    isl = point.get('isl')
    osl = point.get('osl')
    if isinstance(isl, (int, float)) and isinstance(osl, (int, float)) and isl + osl > 0:
        return float(isl) / float(isl + osl)

    prompt = point.get('total_prompt_tokens')
    generation = point.get('total_generation_tokens')
    if (
        isinstance(prompt, (int, float))
        and isinstance(generation, (int, float))
        and prompt + generation > 0
    ):
        return float(prompt) / float(prompt + generation)
    return None


def token_revenue_from_rates_per_gpu_hour(
    total_tput: float,
    input_share: Optional[float],
    cache_hit_rate: Optional[float],
    pricing: dict,
) -> Optional[float]:
    """Port of tokenRevenueFromRatesPerGpuHour in token-revenue.ts. A cache hit
    rate of None is unknown, not zero, so cached input cannot be priced."""
    if not total_tput > 0:
        return 0.0
    input_price = float(pricing['input_per_million'])
    output_price = float(pricing['output_per_million'])
    cached_price = float(pricing.get('cached_input_per_million', input_price * 0.1))
    if cache_hit_rate is None and input_share != 0 and cached_price != input_price:
        return None
    hit = max(0.0, min(1.0, cache_hit_rate)) if cache_hit_rate is not None else 0.0
    if input_price == output_price and not (hit > 0 and cached_price != input_price):
        return total_tput * 3600 * input_price / 1_000_000
    if input_share is None:
        return None
    share = max(0.0, min(1.0, input_share))
    input_price_at_point = (1 - hit) * input_price + hit * cached_price
    blended_price = share * input_price_at_point + (1 - share) * output_price
    return total_tput * 3600 * blended_price / 1_000_000


def interpolate_metric(
    points: list[dict],
    target_iv: float,
    metric_key: str = 'throughput',
    iv_key: str = 'interactivity',
    tput_key: str = 'throughput',
    reciprocal_of: Optional[str] = None,
    proportional_to: Optional[str] = None,
    revenue_pricing: Optional[dict] = None,
) -> Optional[float]:
    """Interpolate `metric_key` at `target_iv` using the chart's algorithm.

    Returns None if target_iv is below the slowest measured run or above the
    fastest — the chart code does not extrapolate. Blog tables should render
    this as `_unreachable_` in that row.

    The Pareto frontier is built on (interactivity, throughput). For
    infrastructure-cost total/input/output tokens/$ or normalized token revenue
    (and revenue with a constant token mix),
    `proportional_to` names the total/output/input
    throughput it scales; that throughput also supplies the frontier knots so
    both curves stay aligned.

    `reciprocal_of` names the throughput key a metric divides, for metrics of the
    form `constant / throughput` ($/M tok, J/token). Set it for those metrics:
    that throughput is splined and the metric re-derived, matching the dashboard.
    Leave it None for metrics splined directly (throughput itself, tok/s/MW,
    latency, and measured energy — whose numerator varies per point).

    `proportional_to` names the throughput key for metrics of the form
    `throughput * constant` (infrastructure-cost total/input/output tokens/$,
    normalized token revenue, and revenue with a constant input/output mix). That
    throughput is splined and the recovered multiplier applied, matching the
    dashboard.

    `revenue_pricing` switches token revenue to the Fleet-compatible path:
    interpolate throughput, input share, and cache hit independently, then price
    that operating point. Returns None if an AgentX run on the frontier has no
    measured cache hit rate.
    """
    if not points:
        return None

    frontier = pareto_front_upper_left(
        points,
        get_x=lambda p: p[iv_key],
        get_y=lambda p: p[proportional_to or tput_key],
    )
    if not frontier:
        return None

    sorted_front = sorted(frontier, key=lambda p: p[iv_key])
    xs = [p[iv_key] for p in sorted_front]

    # No extrapolation — must be within the measured range.
    slowest = lowest_measured(
        points, get_x=lambda p: p[iv_key], get_y=lambda p: p[proportional_to or tput_key]
    )
    if target_iv < slowest or target_iv > xs[-1]:
        return None
    target_iv = max(xs[0], target_iv)

    if len(sorted_front) == 1:
        return sorted_front[0].get(metric_key)

    # The TS helper returns null if any frontier point lacks the requested
    # metric. Do the same here: coercing a missing value to zero would create a
    # synthetic knot and make blog output diverge from the dashboard.
    ys: list[float] = []
    for point in sorted_front:
        value = point.get(metric_key)
        if value is None:
            return None
        ys.append(value)

    if revenue_pricing is not None:
        def interpolate_bounded(values: list[float]) -> float:
            slopes = monotone_slopes(xs, values)
            raw = hermite_interpolate(xs, values, slopes, target_iv)
            return max(min(values), min(max(values), raw))

        revenue_tput_key = proportional_to or tput_key
        tputs = [point.get(revenue_tput_key) for point in sorted_front]
        if any(value is None for value in tputs):
            return None
        input_shares = [
            input_token_share_for_revenue(point, revenue_tput_key) for point in sorted_front
        ]
        cache_hit_rates = [cache_hit_rate_for_revenue(point) for point in sorted_front]
        input_share = (
            interpolate_bounded(input_shares) if all(v is not None for v in input_shares) else None
        )
        cache_hit_rate = (
            interpolate_bounded(cache_hit_rates)
            if all(v is not None for v in cache_hit_rates)
            else None
        )
        throughput = interpolate_bounded(tputs)
        return token_revenue_from_rates_per_gpu_hour(
            throughput, input_share, cache_hit_rate, revenue_pricing
        )

    if proportional_to is not None:
        tputs: list[float] = []
        for point in sorted_front:
            throughput = point.get(proportional_to)
            if throughput is None:
                return None
            tputs.append(throughput)
        multiplier = recover_proportional_multiplier(ys, tputs)
        if multiplier is not None:
            tput_slopes = monotone_slopes(xs, tputs)
            tput = hermite_interpolate(xs, tputs, tput_slopes, target_iv)
            return max(0.0, tput) * multiplier

    if reciprocal_of is not None:
        tputs: list[float] = []
        for point in sorted_front:
            throughput = point.get(reciprocal_of)
            if throughput is None:
                return None
            tputs.append(throughput)
        numerator = recover_reciprocal_numerator(ys, tputs)
        # None means these points do not obey the identity — fall through and
        # spline the metric directly, matching the TS fallback.
        if numerator is not None:
            tput_slopes = monotone_slopes(xs, tputs)
            tput = hermite_interpolate(xs, tputs, tput_slopes, target_iv)
            # Clamp the throughput, as the TS side does, then derive; cost then
            # cannot overshoot the frontier's own cost range either.
            tput = max(min(tputs), min(max(tputs), tput))
            if tput <= 0:
                return 0.0
            return numerator / tput

    slopes = monotone_slopes(xs, ys)
    raw = hermite_interpolate(xs, ys, slopes, target_iv)

    # Clamp to data range to prevent cubic-spline overshoot beyond the min/max
    # observed metric values on the frontier. This matches `interpolateForGPU`
    # in the calculator (which is the closest analog to blog iso-interactivity
    # tables) rather than `interpolateMetricAtInteractivity` in the trend chart
    # hook (which only does max(0, raw) and lets the spline overshoot upward).
    # The tighter clamp is more honest — readers should not see a published
    # value above the highest measured throughput on that date's frontier.
    return max(min(ys), min(max(ys), raw))


def _cli() -> None:
    """Stdin: {"points": [...], "target_iv": N, "metric_key": "...",
               "reciprocal_of": "throughput" for $/M tok and J/token,
               "proportional_to": "throughput" for infrastructure tokens/$,
               "revenue_pricing": {...} for cache-aware revenue}
    Stdout: {"value": N or null}"""
    req = json.loads(sys.stdin.read())
    value = interpolate_metric(
        req['points'],
        target_iv=float(req['target_iv']),
        metric_key=req.get('metric_key', 'throughput'),
        iv_key=req.get('iv_key', 'interactivity'),
        tput_key=req.get('tput_key', 'throughput'),
        reciprocal_of=req.get('reciprocal_of'),
        proportional_to=req.get('proportional_to'),
        revenue_pricing=req.get('revenue_pricing'),
    )
    json.dump({'value': value}, sys.stdout)
    sys.stdout.write('\n')


if __name__ == '__main__':
    _cli()
