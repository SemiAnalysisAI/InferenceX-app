# TCO Calculator

## Interpolation, overlays and reciprocal metrics

- Calculator values are estimates: a Pareto frontier plus a Steffen monotone spline (matches `d3.curveMonotoneX`, never overshoots), clamped to the measured range. A clamped bar shows an edge value, so the tooltip flags it.
- Overlay runs get their own frontiers. Folding them into the official frontier moves the official numbers and erases the delta. The table, CSV and cost-target panel stay official-only: an export that blends unmerged-branch numbers is worse than one that omits them.
- The calculator legend's `visibleHwKeys` governs official and overlay bars together. Do not switch overlays to the shared `activeOverlayHwTypes`: two backing sets drift and the legend contradicts the bars. The scope key uses official hardware only, so a late overlay cannot wipe the user's filters.
- Reciprocal metrics are derived, not splined: $/M tok and J/token are a per-chip constant over throughput. Spline the throughput and re-derive. Cost is convex in throughput, so splining it directly is biased high between knots: on the captured fixture the splined/derived ratio midway between knots had median 1.057 and p95 3.97, and leave-one-out mean error was 163% splined versus 42% derived.
- The rewrite is valid only when every point agrees on the constant within 1e-3, recovered across all three token types at once. Measured-energy keys have per-point numerators and stay splined.
- Leave-one-out figures describe one snapshot of a changing dataset; never present them as permanent impact.

## Host memory basis on AgentX (`i_mem`)

- Owning TCO prices a whole server, all its host DRAM included. `i_mem=by-use` reprices only the owning-tier metrics for the DRAM and NVMe a point used; rental and custom tiers are market prices and stay unchanged.
- Pool sizes (`kv_offload_dram_gb`, `kv_offload_nvme_gb`) are decimal GB, which InferenceX converts from recipe sizes that carry their own unit (GB or GiB). Every point is also charged 16 GB per GPU for server processes, so a point without offload is not priced as using no host memory.
- By-use rates are the AI Cloud TCO model's capital cost only, with power left out. Provisioned DRAM per GPU comes from that model's server BoMs, so hardware without a figure, such as the Grace-based racks, has no by-use owning cost.

## Fleet Lifecycle and revenue

- Fleet Lifecycle reads the full run history, because about 37% of configs have their best read on an earlier date. `view=calculator` stays opt-in: the default history response is the published contract.
- Cost is flat from energisation, including during rollout. Each ramp starts from the level actually reached. Markers sit at the release instant. Interruptions are an availability haircut; a blank MTBI means none modelled.
- Disaggregated rows report input per prefill chip and output per decode chip (summing to up to 16x the total). Use a share of `tput_per_gpu` (measured split if within 1% of it, else ISL:OSL, else the run's prompt:generation tokens, else no input), and rank with `getComparableTpPerMwForType`.
- The bar chart and table still flatter disaggregated configs on Input and Output (median 2x, up to 18x). This is deliberate: cost is re-derived from throughput, so the fix is all or nothing, and the notes state the bias.
- Agentic revenue bills `input x (1 - hit x (1 - cacheReadRatio))`. The cached fraction is GPU plus external when external is reported (it already includes offload), else GPU plus CPU, clamped to [0,1]. External 0 suppresses CPU by choice, an unobserved shape. A frontier with partial cache telemetry opts out; never substitute 0. GB300 falls back to `theoretical_cache_hit_rate`.

## Profit Estimator and First-Token Limits

- Utilization scales revenue only; chips are paid for busy or not. The license fee is a share of revenue (code name `labCut`). Out-of-range targets are excluded, not clamped.
- DeepSeek V4 Pro's default target of 170 is fragile: neighbouring targets return one row fewer. Kimi K3 whitepaper links keep 45 tok/s/user.
- First-token limits read measured rows, not the frontier, because TTFT is a constraint the spline does not carry. `ttft` is absent when unmeasured, never 0, which would clear every cap.

## Not yet enforced

- Per-token-type cost, throughput and power must be read through `getCostForType`, `getThroughputForType` and `getTpPerMwForType`; `InterpolatedResult` still exposes the raw fields.
