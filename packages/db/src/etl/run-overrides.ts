import { type ConfigParams, configCacheKey } from './config-cache';
import { QWEN35_P90_POWER_BACKFILLS } from './power-p90-backfills';
import { SPEC_METHOD_BACKFILLS } from './spec-method-backfills';
import { matchesExpectedBackfillMetrics } from '../lib/benchmark-point-backfill';
import {
  type RunFrameworkOverride,
  RUN_FRAMEWORK_OVERRIDES,
  validateRunFrameworkOverrides,
} from './run-framework-overrides';

/**
 * Run framework reassignments live in a dependency-free sibling module because
 * the benchmark and eval mappers (which the app's unofficial-run route bundles)
 * read them at mapping time. They are re-exported here so the ledger stays the
 * single entry point for audited corrections.
 */
export {
  type RunFrameworkOverride,
  RUN_FRAMEWORK_OVERRIDES,
  applyRunFrameworkOverridesToChangelogs,
  resolveRunFramework,
  rewriteConfigKeyFramework,
} from './run-framework-overrides';

export const CONCLUSION_OVERRIDES: ReadonlyMap<number, string> = new Map([
  [22806827144, 'success'], // 2026-03-07 | dsr1 fp8 h200 SGLang 0.5.7→0.5.9 bump | Reason: database upload step failed
  [22792161490, 'success'], // 2026-03-07 | GLM-5 fp8 mi355x SGLang benchmark add | Reason: database upload step failed
]);

export const PURGED_RUNS: ReadonlySet<number> = new Set([
  39112710364, // 2026-10-20 | DeepSeek-V4.1-Flash B300 Dynamo + vLLM AgentX | Reason: Accidentally merged despite containing an EFA patch
  38878624849, // 2026-10-19 | Muse Spark H100 | Reason: 256k corpus used for 1M context length model
  38925660934, // 2026-10-19 | Muse Spark H100 HiCache | Reason: 256k corpus used for 1M context length model
  38819015342, // 2026-10-19 | Muse Spark GB300 TP4 | Reason: 256k corpus used for 1M context length model
  38835086328, // 2026-10-19 | Muse Spark GB300 TP4 | Reason: 256k corpus used for 1M context length model
  38826180170, // 2026-10-19 | Muse Spark H200 TP8 | Reason: 256k corpus used for 1M context length model
  38825818513, // 2026-10-19 | Muse Spark B300 TP4 | Reason: 256k corpus used for 1M context length model
  38824954621, // 2026-10-19 | Muse Spark GB200 TP4 | Reason: 256k corpus used for 1M context length model
  38834513220, // 2026-10-19 | Muse Spark GB200 TP4 | Reason: 256k corpus used for 1M context length model
  38825822770, // 2026-10-19 | Muse Spark B200 TP4 | Reason: 256k corpus used for 1M context length model
  38851010434, // 2026-10-19 | Muse Spark B200 TP8 | Reason: 256k corpus used for 1M context length model
  32403083041, // 2026-09-30 | Reason: dsv4 trtllm gb300-fp4 AgentX: NVIDIA accidentally set publish_events_and_metrics to false
  33219708211, // 2026-09-30 | Reason: qwen3.5 trtllm gb300-fp4 AgentX: NVIDIA accidentally set publish_events_and_metrics to false
  31927376673, // 2026-09-30 | Reason: qwen3.5 trtllm gb300-fp4 AgentX: NVIDIA accidentally set publish_events_and_metrics to false
  34413290524, // 2026-09-30 | Reason: glm5.2 trtllm gb300-fp4 AgentX: NVIDIA accidentally set publish_events_and_metrics to false
  33716849615, // 2026-09-30 | Reason: glm5.2 trtllm gb300-fp4 AgentX: NVIDIA accidentally set publish_events_and_metrics to false
  33219706372, // 2026-09-30 | Reason: glm5.2 trtllm gb300-fp4 AgentX: NVIDIA accidentally set publish_events_and_metrics to false
  32346724519, // 2026-09-30 | Reason: glm5.2 trtllm gb300-fp4 AgentX: NVIDIA accidentally set publish_events_and_metrics to false
  35806602041, // 2026-09-30 | Reason: MiniMax M3 GB200 TensorRT-LLM accidentally set publish_events_and_metrics: false; missing server metrics make the published P&L estimates unreliable
  34511705667, // 2026-09-30 | Reason: MiniMax M3 GB200 TensorRT-LLM accidentally set publish_events_and_metrics: false; missing server metrics make the published P&L estimates unreliable
  36734492117, // 2026-10-08 | Reason: MI355X DSV4 ATOM disagg LMCache AgentX did not report CPU KV cache hit rates; missing cache-hit metrics make the published P&L estimates unreliable
  35855544139, // 2026-10-13 | Reason: user-reported missing CPU KV cache hit rate metric in MI355X DSV4 ATOM PD-disagg HiCache MTP AgentX run
  20286769842, // very long ago | Reason: broken run
  20789830797, // very long ago | Reason: broken run
  21427451958, // 2026-01-28 | Reason: for initial gsm8k evals baseline data collection, performance data ignored for this run
  22911224698, // 2026-03-10 | Reason: flaky run, re-ran in run //TODO: find run id and link it
  23445026367, // 2026-03-23 | Reason: change to MI355X cluster was unnecessary
  23444121669, // 2026-03-23 | Reason: change to MI355X cluster was unnecessary
  23551565730, // 2026-03-25 | Reason: accidental merge
  23551319227, // 2026-03-25 | Reason: accidental merge
  24152261349, // 2026-04-08 | Reason: accidental merge
  24440780992, // 2026-04-15 | Reason: runner name changed causing runner launcher to not be found
  24566910305, // 2026-04-17 | Reason: misconfigured diff on original pr causing sweep to fail
  24567247324, // 2026-04-17 | Reason: incorrect b300 recipes
  24567302524, // 2026-04-17 | Reason: incorrect b300 recipes
  24953342301, // 2026-04-25 | Reason: incorrect usage of run sweep and sweep failed, fixed in subsequent PR
  24954587925, // 2026-04-25 | Reason: incorrect usage of run sweep and sweep failed, fixed in subsequent PR
  24954912912, // 2026-04-25 | Reason: incorrect usage of run sweep and sweep failed, fixed in subsequent PR
  24959542295, // 2026-04-25 | Reason: MTP without chat template leads to supernatural AR
  24960716250, // 2026-04-25 | Reason: incorrect usage of run sweep and sweep failed, fixed in subsequent PR
  25603981395, // 2026-05-09 | Reason: not enough successful points on pareto
  28505258231, // 2026-07-01 | Reason: cross-layer indexer top-k sharing (--hf-overrides index_topk_freq=4); skips FLOPs
  28507173993, // 2026-07-01 | Reason: cross-layer indexer top-k sharing (--hf-overrides index_topk_freq=4); skips FLOPs
  29089300938, // 2026-07-10 | Reason: reverting due to rule to disallow any patching
  29425167775, // 2026-07-15 | Reason: reverting per rule that recipes PRs must merge before the InferenceX PR; also used the wrong draft model
  29427827757, // 2026-07-15 | Reason: sweep-reuse recovery of the run above (PR #2158) — reverted for the same reason
  29509107670, // 2026-07-16 | Reason: accidental ingest while testing (e2e Test dsv4 agentic, branch amd/agentx_dsv4_sgl_mtp_debug)
  29512851569, // 2026-07-16 | Reason: accidental ingest while testing (e2e Test dsv4 agentic, branch amd/agentx_dsv4_sgl_mtp_debug)
  29651589976, // 2026-07-18 | Reason: accidental ingest while testing (e2e Test dsv4 agentic, branch amd/agentx_dsv4_sgl_mtp_0717)
  29651793829, // 2026-07-18 | Reason: accidental ingest while testing (e2e Test dsv4 agentic, branch amd/agentx_dsv4_sgl_mtp_0717)
  29651909085, // 2026-07-18 | Reason: accidental ingest while testing (e2e Test dsv4 agentic, branch amd/agentx_dsv4_sgl_mtp_0717)
  29651998085, // 2026-07-18 | Reason: accidental ingest while testing (e2e Test dsv4-fp4-mi355x-sglang-agentic-mtp, branch amd/agentx_dsv4_sgl_mtp_0717)
  29654139122, // 2026-07-18 | Reason: accidental ingest while testing
  29660737166, // 2026-07-18 | Reason: accidental ingest while testing
  29702212452, // 2026-07-19 | Reason: accidental ingest while testing (e2e Test GLM-5.2 AgentX, branch feat/glm52-mi325x-agentx-full-context)
  29741710665, // 2026-07-20 | Reason: No non-MTP AgentX — glm5.2-fp4-b300-sglang-agentic runs without speculative decoding, and GLM-5.2 agentic coding is published MTP-only per MODELS.md; the replacement arm glm5.2-fp4-b300-sglang-agentic-mtp landed in #2447 (source run of the PR #2281 DEP/conc-64 sweep)
  29811350508, // 2026-07-21 | Reason: accidental ingest while testing (e2e Test GLM-5.2 AgentX, branch explore/glm52-h200-agentx-pp-pareto)
  29819261957, // 2026-07-21 | Reason: accidental ingest while testing (e2e Test dsv4-fp4-mi355x-sglang-disagg-agentic-hicache, branch amd/agentx-v1.0-th-hicon)
  29820102138, // 2026-07-21 | Reason: accidental ingest while testing (e2e Test GLM-5.2 AgentX, branch explore/glm52-h200-agentx-pp-pareto)
  29874235202, // 2026-07-21 | Reason: accidental ingest while testing (e2e Test GLM-5.2 AgentX, branch explore/glm52-h200-agentx-tuning-round2)
  29874236524, // 2026-07-21 | Reason: accidental ingest while testing (e2e Test GLM-5.2 AgentX, branch explore/glm52-h200-agentx-tuning-round2)
  29874237934, // 2026-07-21 | Reason: accidental ingest while testing (e2e Test GLM-5.2 AgentX, branch explore/glm52-h200-agentx-tuning-round2)
  29874239449, // 2026-07-21 | Reason: accidental ingest while testing (e2e Test GLM-5.2 AgentX, branch explore/glm52-h200-agentx-tuning-round2)
  29874240755, // 2026-07-21 | Reason: accidental ingest while testing (e2e Test GLM-5.2 AgentX, branch explore/glm52-h200-agentx-tuning-round2)
  29874242029, // 2026-07-21 | Reason: accidental ingest while testing (e2e Test GLM-5.2 AgentX, branch explore/glm52-h200-agentx-tuning-round2)
  29877960458, // 2026-07-21 | Reason: accidental ingest while testing (e2e Test GLM-5.2 AgentX, branch explore/glm52-h200-agentx-tuning-round2)
  29878256381, // 2026-07-21 | Reason: accidental ingest while testing (e2e Test GLM-5.2 AgentX, branch explore/glm52-h200-agentx-tuning-round2)
  29881040402, // 2026-07-22 | Reason: accidental ingest while testing (e2e Test GLM-5.2 AgentX, branch explore/glm52-h200-agentx-tuning-round2)
  29881640438, // 2026-07-22 | Reason: accidental ingest while testing (e2e Test GLM-5.2 AgentX, branch explore/glm52-h200-agentx-tuning-round2)
  29882624421, // 2026-07-22 | Reason: accidental ingest while testing (e2e Test GLM-5.2 AgentX, branch explore/glm52-h200-agentx-tuning-round2)
  29912027293, // 2026-07-22 | Reason: accidental ingest while testing
  30346826643, // 2026-07-28 | Initial AMD submission for MiniMax M3 used incorrect AgentX harness; MTP/spec decode is AgentX-only. Will update after harness updates.
  30405836523, // 2026-07-28 | Reason: No non-DSpark — kimik3-fp4-b300-vllm-agentic AgentX points run without speculative decoding, and Kimi-K3 agentic coding is published DSpark-only (source run of the PR #2397 sweep-reuse ingest)
  32695861783, // 2026-08-24 | Reason: dev image — the dsv4-fp4-b300-sglang-agentic-hicache-mtp AgentX sweep ran on lmsysorg/sglang-staging:dev-cu13-pr-35880, built from the unmerged SGLang draft PR sgl-project/sglang#35880 (source run of the PR #2701 sweep-reuse ingest)
  32863999669, // 2026-08-25 | Reason: incomplete failing run — Run Sweep on main for #2687 ([Power] Require GB multinode telemetry) failed 30 of 125 jobs (GB200/GB300 multi-node dyn-sgl arms), leaving partial data
  34512984806, // 2026-09-10 | Reason: wrong results — the dsv41flash-fp4-gb300-vllm-agentic-dspark AgentX sweep for PR #2961 launched the vLLM server via srun without --cpus-per-task, and the GB300 Slurm cluster default allocated only 1 CPU core to the entire vLLM server, crippling throughput; infra launch bug on our side, not a vLLM or NVIDIA recipe issue. Fixed by #3017 (--cpus-per-task=144); results to be re-run
  34504981128, // 2026-09-13 | Reason: wrong configs ran
  34504985992, // 2026-09-13 | Reason: wrong configs ran
  34488664680, // 2026-09-13 | Reason: wrong configs ran
  34729188311, // 2026-09-13 | Reason: partial GLM-5.2 GB200 aggregate power refresh replaced the complete curve; restore the prior aggregate + disaggregated snapshot until a full same-image power curve is published
  34926284365, // 2026-09-16 | Reason: wrong data as mtp weights were uninitalized
  35165441471, // 2026-09-19 | Reason: user-requested purge after reported Kimi K3 chart regression; suspected incomplete sweep remains unconfirmed
  34819578354, // 2026-09-19 | Reason: narrower than the curve it supersedes — this kimik3-fp4-h200-vllm-agentic-balanced sweep carries only the TP8/EP32/DPA offload=off arm (c1-c16), so ingesting it made 2026-09-19 the latest H200 date and hid the three-curve 2026-09-13 set (TP16/EP32 c1-c12, TP8/EP32 offload=off c1-c16, TP8/EP32 offload=on c8-c32). Its values match the superseded arm within +/-6%, so nothing is lost by dropping it; re-ingest once the full H200 curve set is collected (source run of the PR #3053 sweep-reuse ingest)
  34819564154, // 2026-09-19 | Reason: user-reported Kimi K3 GB300 chart regression and missing points compared with the pre-PowerX curve
  34819961093, // 2026-09-19 | Reason: sibling of 34819578354 — this kimik3-fp4-h200-vllm-agentic-simple sweep (PR #3054, feat/kimik3-h200-simple-power) carries only the TP8/EP32/DPA offload=on arm (c8-c32, 13 points). Once 34819578354 was purged it became the latest H200 Kimi-K3 curve and kept hiding the three-arm 2026-09-13 set (35 points: TP16/EP32 c1-c12, TP8/EP32 offload=off c1-c16, TP8/EP32 offload=on c8-c32). Same vllm/vllm-openai:kimi-k3 image and recipe as the arm it duplicates, so no coverage is lost; re-ingest once the full H200 curve set is collected with measured power
  40065869885, // 2026-10-25 | Reason: Uses skip indexer
  40316025285, // 2026-10-27 | DeepSeek-V4.1-Flash FP4 GB300 Dynamo-SGLang AgentX disagg | Reason: Klaud Cold image-update partial re-sweep (PR #4515) ingested without append-only, replacing the full curve with three disagg points
  40054839636, // 2026-10-27 | GLM-5.2 FP4 GB300 Dynamo-SGLang AgentX agg | Reason: Klaud Cold image-update partial re-sweep (PR #4449) ingested without append-only, replacing the full curve with two agg points
  40279236382, // 2026-10-27 | DeepSeek-V4-Pro FP4 GB200 Dynamo-SGLang AgentX agg | Reason: Klaud Cold image-update partial re-sweep (PR #4529) ingested without append-only, replacing the full curve
  40185235651, // 2026-10-27 | DeepSeek-V4.1-Flash FP4 GB300 Dynamo-SGLang AgentX agg | Reason: Klaud Cold image-update partial re-sweep (PR #4497) ingested without append-only, replacing the full curve
  38953283564, // 2026-10-27 | DeepSeek-V4-Pro FP4 GB200 Dynamo-SGLang AgentX agg | Reason: Klaud Cold image-update partial re-sweep (PR #4196) ingested without append-only. Once 40279236382 was purged it became the latest curve and kept hiding the 8-point agg+disagg 2026-10-12 set (PR #3701)
  38960572895, // 2026-10-27 | DeepSeek-V4-Pro FP4 B200 Dynamo-SGLang AgentX agg | Reason: Klaud Cold image-update partial re-sweep (PR #4203) ingested without append-only, hiding the 6-point agg+disagg 2026-09-22 set (PR #3257)
  38925477096, // 2026-10-27 | DeepSeek-V4-Pro FP4 B200 Dynamo-SGLang AgentX disagg | Reason: Klaud Cold image-update partial re-sweep (PR #4176) ingested without append-only; would become the latest curve once 38960572895 is purged and keep hiding the 2026-09-22 set (PR #3257)
  39339355047, // 2026-10-27 | DeepSeek-V4.1-Flash FP4 H100 SGLang AgentX | Reason: Klaud Cold image-update partial re-sweep (PR #4324) ingested without append-only, replacing the 10-point 2026-09-24 curve (PR #3345) with four points
  42394597374, // 2026-11-08 | Muse Spark FP4 MI355X SGLang AgentX (PR #4881) | Reason: TP8 conc 6 served with stream interval 128; every point is rerun at 50 in InferenceX PR #4983
  35403089860, // 2026-12-03 | GLM-5.2 FP4 + FP8 MI355X SGLang AgentX (InferenceX PR #3277) | Reason: the v0.5.19-rocm720-mi35x-20260917 image attaches the glm47 EBNF grammar to every chat request, which ends turns despite ignore_eos; 24-44% of FP8 turns stopped early and each FP8 point generated 43-54% of the trace's output tokens, and the FP4 points are short the same way; FP8 reruns on v0.5.22 in InferenceX PR #5374
  45218651930, // 2026-12-03 | Kimi-K3.1 FP4 MI355X vLLM AgentX (InferenceX PR #5196, sweep-reuse source run) | Reason: measured 2026-11-23 before the Kimi DSpark golden AL updates (#5250, #5335); #5196 is reverted and its duplicate reruns the full sweep on the new ALs
  39551262792, // 2026-12-03 | GLM-5.3 FP4 B300 SGLang AgentX (InferenceX PR #3930) | Reason: SGLang v0.5.20 attaches the glm47 EBNF grammar to every chat request, which ends turns despite ignore_eos; 24-41% of turns stopped early and each point generated 49-57% of the trace's output tokens; rerun on v0.5.22 in InferenceX PR #5375
  31235207041, // 2026-12-03 | GLM-5.2 FP8 H200 Dynamo-SGLang AgentX 2P2D (InferenceX PR #2529) | Reason: the decode workers' KV pool capped inputs at 218,554 tokens and SGLang rejected every longer turn with a 400 abort; Dynamo 1.3.0.dev1 predates ai-dynamo/dynamo#15065 and returned each rejection as a successful 1-token completion, so the harness counted it as completed and the 10% error gate never saw it; 372 of 2,998 profiling requests (12.4%; 10.9-14.4% per point) were rejected this way and no input above the limit was served; configs retired in InferenceX PR #5379
  34643185284, // 2026-12-03 | GLM-5.2 FP8 H200 Dynamo-SGLang AgentX 1P1D HiCache (InferenceX PR #3021) | Reason: the decode worker's KV pool capped inputs at 218,362 tokens and SGLang rejected every longer turn with a 400 abort; Dynamo 1.3.0.dev1 predates ai-dynamo/dynamo#15065 and returned each rejection as a successful 1-token completion, so the harness counted it as completed and the 10% error gate never saw it; 383 of 2,865 profiling requests (13.4%; 10.5-16.7% per point) were rejected this way and no input above the limit was served; configs retired in InferenceX PR #5379
  35177419428, // 2026-12-03 | GLM-5.2 FP8 H200 Dynamo-SGLang AgentX agg TP8 (InferenceX PR #3112) | Reason: at mem-fraction-static 0.75 the KV pool capped inputs at 219,514 tokens and SGLang rejected every longer turn with a 400 abort; Dynamo 1.5.0.dev20260913 predates ai-dynamo/dynamo#15065 and returned each rejection as HTTP 200 with a 1-token completion, so the harness counted it as completed and the 10% error gate never saw it; 566 of 3,738 profiling requests (15.1%; 9.2-29.7% per point) were rejected this way and no input above the limit was served. The recipe left 34.5 GB per GPU unused, but the AgentX trace set has turns up to 950,586 input tokens, which need about 60 GB of KV per GPU at TP8 against 49 GB free after the FP8 weights load, so a larger pool on one 8xH200 node still cannot serve the full trace set; configs retired in InferenceX PR #5379
  49345139786, // 2026-12-15 | Kimi-K3.1-Pro FP4 GB300 llm-d vLLM AgentX (InferenceX #5613) | Reason: both DEP24 points (c752, c1024) used MXFP8 shared experts and KDA projections instead of native BF16.
  50716537662, // 2026-12-21 | GLM-5.3 FP8 MI355X TileRT AgentX (InferenceX PR #5853) | Reason: the 2026-12-06 ionic driver update on the MI355X nodes left the TileRT decode image with 0 RDMA devices, so KV transfer fell back to TCP; decode wire_wait averaged 7.4 s, median TTFT was 8.9 s against 1.0 s published and output was 98 against 160 tok/s; #5853 is reverted in InferenceX PR #5877 and the 2026-10-07 result stays current
  51251591098, // 2026-12-23 | Kimi-K3.1-Pro FP4 MI355X SGLang AgentX parsers-off rerun (InferenceX PR #5943) | Reason: merged before its staged verification, which failed the Kimi K3.1 Pro precision policy: INT8 KDA state in the HiCache host tier at c48-c96 instead of FP32, MXFP8 per-expert outputs from the fused MoE stage-2 kernel before the route-reduce instead of a BF16 combine, and ROCM_QUICK_REDUCE_QUANTIZATION not set to NONE; a new InferenceX PR resweeps the line with these fixed
  52787871239, // 2026-12-30 | Qwen3.8-Flash-Next FP4 GB300 TokenSpeed AgentX MTP rerun (InferenceX PR #6096) | Reason: the PR was meant to land startup fixes only, not new sweep data; the rerun used a 108 GB host KV pool instead of 236 GB to fit the per-GPU memory limit, and c108 fell from 349,511 to 297,195 tok/s/GPU; the 2026-11-10 result (run 42593696369) stays current
]);

export const PURGED_RUN_ATTEMPTS: ReadonlyMap<number, ReadonlySet<number>> = new Map([
  [25199291771, new Set([1, 2])], // 2026-05-01 | dsv4 GB200 dynamo-vllm MTP2 | Reason: only 2 of 6 conc points uploaded on both attempts. re-run pending
  [28911223583, new Set([3])], // 2026-07-09 | DeepSeek-V4 FP4 MI355X vLLM agentic | Reason: Non MTP which we aren't focusing on for AgentX as well as outdated AgentX harness
  [28955639528, new Set([3])], // 2026-07-09 | DeepSeek-V4 FP4 B200/B300 SGLang agentic | Reason: Non MTP which we aren't focusing on for AgentX as well as outdated AgentX harness
  [29376853679, new Set([1])], // 2026-07-20 | DeepSeek-V4 FP4 MI355X Mori-SGLang disaggregated agentic | Reason: Non MTP which we aren't focusing on for AgentX as well as outdated AgentX harness
  [29385297092, new Set([4])], // 2026-07-16 | DeepSeek-V4 FP4 GB300 Dynamo-SGLang MTP agentic | Reason: Outdated AgentX harness
  [29413860950, new Set([3])], // 2026-07-16 | DeepSeek-V4 FP4 MI355X SGLang HiCache agentic | Reason: Non MTP which we aren't focusing on for AgentX as well as outdated AgentX harness
  [29445892486, new Set([2])], // 2026-07-16 | DeepSeek-V4 FP4 B200 vLLM agentic | Reason: Non MTP which we aren't focusing on for AgentX as well as outdated AgentX harness
  [29486959583, new Set([2])], // 2026-07-16 | DeepSeek-V4 FP4 B300 vLLM agentic | Reason: Non MTP which we aren't focusing on for AgentX as well as outdated AgentX harness
  [29506569772, new Set([2])], // 2026-07-16 | Kimi K2.5 FP4 B300 vLLM MTP agentic | Reason: AgentX is no longer supported for this model
  [29651235293, new Set([1])], // 2026-08-07 | GLM-5.2 NVFP4 B300 SGLang single-node agentic | Reason: Non MTP which we aren't focusing on for AgentX as well as outdated AgentX harness
  [29657732517, new Set([1])], // 2026-07-18 | GLM-5.2 FP8 MI325X SGLang 1M agentic | Reason: Non MTP which we aren't focusing on for AgentX as well as outdated AgentX harness
  [29682242847, new Set([1])], // 2026-08-07 | GLM-5.2 NVFP4 B300 SGLang agentic HiCache | Reason: Non MTP which we aren't focusing on for AgentX as well as outdated AgentX harness
  [29706766201, new Set([5])], // 2026-07-21 | DeepSeek-V4 FP4 B300 vLLM LMCache agentic | Reason: Non MTP which we aren't focusing on for AgentX as well as outdated AgentX harness
  [29706772949, new Set([3])], // 2026-07-21 | DeepSeek-V4 FP4 B200 vLLM LMCache agentic | Reason: Non MTP which we aren't focusing on for AgentX as well as outdated AgentX harness
  [29765418393, new Set([5])], // 2026-07-20 | MiniMax M2.7 FP4 B200 SGLang MTP agentic | Reason: AgentX is no longer supported for this model
  [29778042138, new Set([1])], // 2026-07-21 | DeepSeek-V4 FP4 B300 vLLM MTP agentic | Reason: Outdated AgentX harness; corrected by v1+ runs 31192604550 and 31415828111
  [29778042858, new Set([2])], // 2026-07-22 | DeepSeek-V4 FP4 B200 vLLM MTP agentic | Reason: Outdated AgentX harness; corrected by v1+ run 31192602558
  [30133534310, new Set([1])], // 2026-07-24 | GLM-5.2 FP8 H200 Dynamo-SGLang 1P2D agentic | Reason: Non MTP which we aren't focusing on for AgentX as well as outdated AgentX harness
  [30133535261, new Set([1])], // 2026-07-24 | GLM-5.2 FP8 H200 Dynamo-SGLang 2P2D agentic | Reason: Non MTP which we aren't focusing on for AgentX as well as outdated AgentX harness
  [30133570824, new Set([1])], // 2026-07-24 | GLM-5.2 FP8 H200 Dynamo-SGLang 2P4D agentic | Reason: Non MTP which we aren't focusing on for AgentX as well as outdated AgentX harness
  [30231719317, new Set([1])], // 2026-07-27 | DeepSeek-V4 FP4 GB300 Dynamo-vLLM MTP agentic | Reason: Outdated AgentX harness
  [30391410523, new Set([1])], // 2026-07-30 | Qwen3.5 FP4 GB300 Dynamo-SGLang MTP agentic | Reason: Outdated AgentX harness; corrected by v1+ run 31042542308
  [30425131777, new Set([3])], // 2026-07-30 | Kimi K3 FP4 B300 vLLM MTP agentic | Reason: Outdated AgentX harness
  [41296675142, new Set([1])], // 2026-11-01 | PowerX NVL72 CPU and per-host GPU power (PR #3296) | Reason: 1 run overwriting curve
]);

export interface BenchmarkPointKey {
  configId: number;
  benchmarkType: string;
  isl: number | null;
  osl: number | null;
  conc: number;
  offloadMode: string;
  recipeFingerprint?: string | null;
}

export interface PurgedBenchmarkPoint extends BenchmarkPointKey {
  githubRunId: number;
  runAttempt: number;
}

export const PURGED_BENCHMARK_POINTS: readonly PurgedBenchmarkPoint[] = [
  // 2026-08-03 | Point 438205 | Qwen3.5 FP4 B300 SGLang MTP, TP2/EP2, conc 32.
  // Reason: the one-hour AgentX profile stopped after 3,102s, then emitted no requests for 538s.
  {
    githubRunId: 30730541420,
    runAttempt: 1,
    configId: 744,
    benchmarkType: 'agentic_traces',
    isl: null,
    osl: null,
    conc: 32,
    offloadMode: 'on',
    recipeFingerprint: null,
  },
  // 2026-08-03 | Point 438197 | Qwen3.5 FP4 B300 SGLang MTP, TP2/EP2, conc 34.
  // Reason: the one-hour AgentX profile stopped after 373s, then emitted no requests for 3,267s.
  {
    githubRunId: 30730541420,
    runAttempt: 1,
    configId: 744,
    benchmarkType: 'agentic_traces',
    isl: null,
    osl: null,
    conc: 34,
    offloadMode: 'on',
    recipeFingerprint: null,
  },
  // 2026-08-03 | Point 438193 | Qwen3.5 FP4 B300 SGLang MTP, TP2/EP2, conc 38.
  // Reason: the one-hour AgentX profile stopped after 2,994s, then emitted no requests for 646s.
  {
    githubRunId: 30730541420,
    runAttempt: 1,
    configId: 744,
    benchmarkType: 'agentic_traces',
    isl: null,
    osl: null,
    conc: 38,
    offloadMode: 'on',
    recipeFingerprint: null,
  },
  // 2026-08-03 | Point 438195 | Qwen3.5 FP4 B300 SGLang MTP, TP2/EP2, conc 40.
  // Reason: the one-hour AgentX profile stopped after 692s, then emitted no requests for 2,948s.
  {
    githubRunId: 30730541420,
    runAttempt: 1,
    configId: 744,
    benchmarkType: 'agentic_traces',
    isl: null,
    osl: null,
    conc: 40,
    offloadMode: 'on',
    recipeFingerprint: null,
  },
  // 2026-08-03 | Point 438207 | Qwen3.5 FP4 B300 SGLang MTP, TP2/EP2, conc 48.
  // Reason: the one-hour AgentX profile stopped after 1,033s, then emitted no requests for 2,607s.
  {
    githubRunId: 30730541420,
    runAttempt: 1,
    configId: 744,
    benchmarkType: 'agentic_traces',
    isl: null,
    osl: null,
    conc: 48,
    offloadMode: 'on',
    recipeFingerprint: null,
  },
  // 2026-08-03 | Point 438211 | Qwen3.5 FP4 B300 SGLang MTP, TP2/EP2, conc 56.
  // Reason: the one-hour AgentX profile stopped after 2,073s, then emitted no requests for 1,568s.
  {
    githubRunId: 30730541420,
    runAttempt: 1,
    configId: 744,
    benchmarkType: 'agentic_traces',
    isl: null,
    osl: null,
    conc: 56,
    offloadMode: 'on',
    recipeFingerprint: null,
  },
  // 2026-08-03 | Point 438242 | Qwen3.5 FP4 B200 SGLang MTP, TP4/EP1, conc 76.
  // Reason: the one-hour AgentX profile stopped after 20s, then emitted no requests for 3,620s.
  {
    githubRunId: 30758866378,
    runAttempt: 1,
    configId: 754,
    benchmarkType: 'agentic_traces',
    isl: null,
    osl: null,
    conc: 76,
    offloadMode: 'on',
    recipeFingerprint: null,
  },
  // 2026-11-24 | Point 448449 | MiniMax-M3.1-Flash FP4 GB200 Dynamo-SGLang disagg linker, 1P DEP8 x 1D DEP16, conc 288 (InferenceX PR #4695).
  // Reason: broke the MODELS.md DRAM rule. Four 150 GB Mooncake stores ran on the infra node, which hosts no inference worker and so has a DRAM allowance of zero.
  {
    githubRunId: 44263569706,
    runAttempt: 1,
    configId: 3374,
    benchmarkType: 'agentic_traces',
    isl: null,
    osl: null,
    conc: 288,
    offloadMode: 'on',
    recipeFingerprint: 'aa2c30fe5d04a68ec1bbf9a59080ccab24c22c1689c5531910452b3d16e436e4',
  },
  // 2026-11-24 | Point 448450 | MiniMax-M3.1-Flash FP4 GB200 Dynamo-SGLang disagg linker, 1P DEP8 x 1D DEP16, conc 320 (InferenceX PR #4695).
  // Reason: broke the MODELS.md DRAM rule. Four 150 GB Mooncake stores ran on the infra node, which hosts no inference worker and so has a DRAM allowance of zero.
  {
    githubRunId: 44263569706,
    runAttempt: 1,
    configId: 3374,
    benchmarkType: 'agentic_traces',
    isl: null,
    osl: null,
    conc: 320,
    offloadMode: 'on',
    recipeFingerprint: 'aa2c30fe5d04a68ec1bbf9a59080ccab24c22c1689c5531910452b3d16e436e4',
  },
  // 2026-11-24 | Point 448451 | MiniMax-M3.1-Flash FP4 GB200 Dynamo-SGLang disagg linker, 1P DEP8 x 1D DEP16, conc 352 (InferenceX PR #4695).
  // Reason: broke the MODELS.md DRAM rule. Four 150 GB Mooncake stores ran on the infra node, which hosts no inference worker and so has a DRAM allowance of zero.
  {
    githubRunId: 44263569706,
    runAttempt: 1,
    configId: 3374,
    benchmarkType: 'agentic_traces',
    isl: null,
    osl: null,
    conc: 352,
    offloadMode: 'on',
    recipeFingerprint: 'aa2c30fe5d04a68ec1bbf9a59080ccab24c22c1689c5531910452b3d16e436e4',
  },
  // 2026-11-24 | Point 448452 | MiniMax-M3.1-Flash FP4 GB200 Dynamo-SGLang disagg linker, 2P DEP8 x 1D DEP16, conc 448 (InferenceX PR #4695).
  // Reason: broke the MODELS.md DRAM rule. Four 150 GB Mooncake stores ran on the infra node, which hosts no inference worker and so has a DRAM allowance of zero.
  {
    githubRunId: 44263569706,
    runAttempt: 1,
    configId: 3375,
    benchmarkType: 'agentic_traces',
    isl: null,
    osl: null,
    conc: 448,
    offloadMode: 'on',
    recipeFingerprint: '3624d3b7ef2eb998905c0e13bf5851c564acf6655ee5b866db8c25a85901033b',
  },
  // 2026-11-24 | Point 448453 | MiniMax-M3.1-Flash FP4 GB200 Dynamo-SGLang disagg linker, 2P DEP8 x 1D DEP16, conc 480 (InferenceX PR #4695).
  // Reason: broke the MODELS.md DRAM rule. Four 150 GB Mooncake stores ran on the infra node, which hosts no inference worker and so has a DRAM allowance of zero.
  {
    githubRunId: 44263569706,
    runAttempt: 1,
    configId: 3375,
    benchmarkType: 'agentic_traces',
    isl: null,
    osl: null,
    conc: 480,
    offloadMode: 'on',
    recipeFingerprint: '3624d3b7ef2eb998905c0e13bf5851c564acf6655ee5b866db8c25a85901033b',
  },
  // 2026-12-03 | Point 440277 | GLM-5.2 FP8 H200 Dynamo-SGLang AgentX 2P2D, conc 8 (InferenceX PR #2684).
  // Reason: same failure as run 31235207041 in PURGED_RUNS. The decode workers' KV pool capped inputs at 218,554 tokens, SGLang rejected every longer turn with a 400 abort, and Dynamo 1.3.0.dev1 (before ai-dynamo/dynamo#15065) returned each rejection as a successful 1-token completion that the 10% error gate never saw; 132 of 967 profiling requests (13.7%). Purged by point because run 32793067438 also carries the DeepSeek-V4-Pro FP8 H200 AgentX curve, which has no rejected requests and stays. Configs retired in InferenceX PR #5379.
  {
    githubRunId: 32793067438,
    runAttempt: 1,
    configId: 2272,
    benchmarkType: 'agentic_traces',
    isl: null,
    osl: null,
    conc: 8,
    offloadMode: 'off',
    recipeFingerprint: '0136f76d0e39b3cc0b16fa68f478701bb79122eed26cb0a9047f989d87c1635d',
  },
  // 2026-12-03 | Point 440276 | GLM-5.2 FP8 H200 Dynamo-SGLang AgentX 2P2D, conc 12 (InferenceX PR #2684).
  // Reason: same failure as run 31235207041 in PURGED_RUNS. The decode workers' KV pool capped inputs at 218,554 tokens, SGLang rejected every longer turn with a 400 abort, and Dynamo 1.3.0.dev1 (before ai-dynamo/dynamo#15065) returned each rejection as a successful 1-token completion that the 10% error gate never saw; 155 of 1,096 profiling requests (14.1%). Purged by point because run 32793067438 also carries the DeepSeek-V4-Pro FP8 H200 AgentX curve, which has no rejected requests and stays. Configs retired in InferenceX PR #5379.
  {
    githubRunId: 32793067438,
    runAttempt: 1,
    configId: 2272,
    benchmarkType: 'agentic_traces',
    isl: null,
    osl: null,
    conc: 12,
    offloadMode: 'off',
    recipeFingerprint: '0136f76d0e39b3cc0b16fa68f478701bb79122eed26cb0a9047f989d87c1635d',
  },
  // 2026-12-03 | Point 440274 | GLM-5.2 FP8 H200 Dynamo-SGLang AgentX 2P2D, conc 16 (InferenceX PR #2684).
  // Reason: same failure as run 31235207041 in PURGED_RUNS. The decode workers' KV pool capped inputs at 218,554 tokens, SGLang rejected every longer turn with a 400 abort, and Dynamo 1.3.0.dev1 (before ai-dynamo/dynamo#15065) returned each rejection as a successful 1-token completion that the 10% error gate never saw; 85 of 783 profiling requests (10.9%). Purged by point because run 32793067438 also carries the DeepSeek-V4-Pro FP8 H200 AgentX curve, which has no rejected requests and stays. Configs retired in InferenceX PR #5379.
  {
    githubRunId: 32793067438,
    runAttempt: 1,
    configId: 2272,
    benchmarkType: 'agentic_traces',
    isl: null,
    osl: null,
    conc: 16,
    offloadMode: 'off',
    recipeFingerprint: '0136f76d0e39b3cc0b16fa68f478701bb79122eed26cb0a9047f989d87c1635d',
  },
  // 2026-12-15 | Points 449506 and 449507 | Kimi-K3.1-Pro FP4 GB300 llm-d vLLM AgentX (InferenceX #5559).
  // Only the hybrid points used MXFP8 shared experts and KDA projections instead of native BF16. Keep c1 and c46.
  {
    githubRunId: 49086659457,
    runAttempt: 2,
    configId: 3650,
    benchmarkType: 'agentic_traces',
    isl: null,
    osl: null,
    conc: 352,
    offloadMode: 'on',
    recipeFingerprint: 'dced663ddabfe976c2d7fa5dbcc885e3c21a2e3452bc73092e8c43f9b538facc',
  },
  {
    githubRunId: 49086659457,
    runAttempt: 2,
    configId: 3650,
    benchmarkType: 'agentic_traces',
    isl: null,
    osl: null,
    conc: 448,
    offloadMode: 'on',
    recipeFingerprint: '64b75d2fdb5b9f38fa6f78d9ef594e4c5f13afbff3a4dc42d2acf289528df07d',
  },
  // 2026-12-18 | Points 448831–448839 | Qwen3.8-Flash-Next FP4 VR200 Dynamo SGLang AgentX.
  // InferenceX #5732 (50182987012) replaces the Dec 3 preview. Keep earlier submissions.
  {
    githubRunId: 47006819175,
    runAttempt: 3,
    configId: 2780,
    benchmarkType: 'agentic_traces',
    isl: null,
    osl: null,
    conc: 128,
    offloadMode: 'on',
    recipeFingerprint: '0029132f7cc701c8406e695fd4934b52e846d4f7bc4542748f8723eeff17be4a',
  },
  {
    githubRunId: 47006819175,
    runAttempt: 3,
    configId: 2780,
    benchmarkType: 'agentic_traces',
    isl: null,
    osl: null,
    conc: 22,
    offloadMode: 'on',
    recipeFingerprint: 'eed36b8e8bf7ff6030b82dcb1946e61da37339f65cc78efea9398ff61989e828',
  },
  {
    githubRunId: 47006819175,
    runAttempt: 3,
    configId: 2780,
    benchmarkType: 'agentic_traces',
    isl: null,
    osl: null,
    conc: 256,
    offloadMode: 'on',
    recipeFingerprint: 'cc2802af16b58df6e94960e9d3a1e543bf39d91535146da6272107390e96134d',
  },
  {
    githubRunId: 47006819175,
    runAttempt: 3,
    configId: 2780,
    benchmarkType: 'agentic_traces',
    isl: null,
    osl: null,
    conc: 30,
    offloadMode: 'on',
    recipeFingerprint: '8e935ffa40128738007f2957ad23bed1ab63213c4996db26be766b2dbfbc4312',
  },
  {
    githubRunId: 47006819175,
    runAttempt: 3,
    configId: 3165,
    benchmarkType: 'agentic_traces',
    isl: null,
    osl: null,
    conc: 160,
    offloadMode: 'on',
    recipeFingerprint: 'fc925931e9745e61d6d0a3e35569bd9dfdf66a2c577c82a43377cbfc2c772f44',
  },
  {
    githubRunId: 47006819175,
    runAttempt: 3,
    configId: 3067,
    benchmarkType: 'agentic_traces',
    isl: null,
    osl: null,
    conc: 1,
    offloadMode: 'off',
    recipeFingerprint: '76ac19d9c46fe4c47a981db2e71058cbd586dfa46d70657a72900576e4c89d62',
  },
  {
    githubRunId: 47006819175,
    runAttempt: 3,
    configId: 3166,
    benchmarkType: 'agentic_traces',
    isl: null,
    osl: null,
    conc: 416,
    offloadMode: 'on',
    recipeFingerprint: '520fdd3f1d2a63c236f416ddf5f476879191bca58d3bb26fa54af1ecc472fca3',
  },
  {
    githubRunId: 47006819175,
    runAttempt: 3,
    configId: 2778,
    benchmarkType: 'agentic_traces',
    isl: null,
    osl: null,
    conc: 320,
    offloadMode: 'on',
    recipeFingerprint: 'e647aadb8aa9d3d94fdc431845446f3e722d90174983e35bdfc7eb8297df4655',
  },
  {
    githubRunId: 47006819175,
    runAttempt: 3,
    configId: 2778,
    benchmarkType: 'agentic_traces',
    isl: null,
    osl: null,
    conc: 416,
    offloadMode: 'on',
    recipeFingerprint: '8048c520d999594ca33e0d494979b016d21c21819ba09260fd38698ace3f3bb7',
  },
];

interface AuditedBackfill {
  id: string;
  reason: string;
}

export interface ChangelogBackfill extends AuditedBackfill {
  githubRunId: number;
  runAttempt: number;
  baseRef: string;
  headRef: string;
  set: {
    configKeys?: readonly string[];
    description?: string;
    prLink?: string | null;
    appendOnly?: boolean;
  };
}

export const CHANGELOG_BACKFILLS: readonly ChangelogBackfill[] = [
  {
    id: 'run-34744300699-restore-append-only',
    reason:
      'Audited exception: PR #3044 refreshed the ten Kimi-K3 H200 TP16 latency points with measured power. Preserve those replacements while carrying forward the 25 same-image TP8 balanced and simple points from run 30781313910.',
    githubRunId: 34744300699,
    runAttempt: 1,
    baseRef: '64c5b00a476f3d19921ecb680a2eaac7bed58c8d',
    headRef: '91ac9c0bc26e062c6305c97241ed84688531eaa9',
    set: {
      appendOnly: true,
    },
  },
  {
    id: 'run-34744429340-restore-append-only',
    reason:
      'Audited exception: PR #3046 replaced four existing Kimi-K3 GB300 aggregate points with measured-power results, so it was not an immutable-point append-only change; preserve those replacements while restoring nine compatible same-image disaggregated points from run 33701025625.',
    githubRunId: 34744429340,
    runAttempt: 1,
    baseRef: '8ca602ebb5e2fa99f90583881bfa8783f9f67d8c',
    headRef: '9242d18a33f73b9c673bb1134addb989a3cc44da',
    set: {
      appendOnly: true,
    },
  },
  {
    id: 'run-32242794988-restore-append-only',
    reason:
      'PR #2676 produced an append-only delta sweep, but conflict resolution removed the marker before its artifacts were reused for merge ingestion.',
    githubRunId: 32242794988,
    runAttempt: 3,
    baseRef: '43996b8dc1b3fa53989abb0c86491a7d3e3b4472',
    headRef: 'de871da96f061b097fef318489462a958240917a',
    set: {
      appendOnly: true,
    },
  },
  {
    id: 'run-40211526054-pr-link',
    reason: 'PR #4511 merged its changelog entry with the pull/XXX placeholder link.',
    githubRunId: 40211526054,
    runAttempt: 1,
    baseRef: '88588aaf353a025a86190d41a5af737e1685d4a6',
    headRef: '1c3e892a8493ae4bc6b25bc688ccd6d6916742c3',
    set: {
      prLink: 'https://github.com/SemiAnalysisAI/InferenceX/pull/4511',
    },
  },
  {
    id: 'run-41085412898-restore-append-only',
    reason:
      'PR #4675 produced an append-only delta sweep, but conflict resolution with #4676 removed the marker before its artifacts were reused for merge ingestion.',
    githubRunId: 41085412898,
    runAttempt: 3,
    baseRef: 'fcb4a75b563c5c14e4922f47c3d53ed14500acf2',
    headRef: 'bd626adbc0fc2a61f0165a455a1242e87008c74b',
    set: {
      appendOnly: true,
    },
  },
  {
    id: 'run-45490780339-restore-append-only',
    reason:
      'Audited exception: PR #5226 reran the five MiniMax-M3.1-Flash GB200 Dynamo-SGLang disaggregated linker points purged for pooling DRAM on the infra node. It was ingested as a full replacement, which hid the nine aggregated points from run 44263569706 (PR #4695) on the same curve; those points were not affected and carry forward.',
    githubRunId: 45490780339,
    runAttempt: 1,
    baseRef: '7ee3766a19cb4a1048888c6eb1034b56038c0680',
    headRef: 'ad39ddd246b7feb092e05a0236545609cff37915',
    set: {
      appendOnly: true,
    },
  },
  {
    id: 'run-47059382670-restore-append-only',
    reason:
      'Audited exception: PR #5313 added five Kimi-K3.1-Pro MI355X vLLM MoRI disaggregated points under a new config key, which the sweep planner does not accept as append-only. It was ingested as a full replacement, which hid the six single-node points from run 47089346632 (PR #5360) on the same curve; those points run a separate line and image, were not affected, and carry forward.',
    githubRunId: 47059382670,
    runAttempt: 2,
    baseRef: '470a9f1e5785a65409faa8a7adcbfd7ec3cf1c52',
    headRef: '95e548ee401f8c982e62831c3b185b3cc8863e6d',
    set: {
      appendOnly: true,
    },
  },
  {
    id: 'run-49383464951-restore-append-only',
    reason:
      "Audited exception: PR #5468 added five Kimi-K3.1-Pro MI355X TokenSpeed disaggregated DSpark points under a new config key, which the sweep planner does not accept as append-only. Ingested as a full replacement, it would hide the 14 single-node points (7 DSpark, 7 DFlash) on the same curve. Those points share the image digest but use earlier TokenSpeed nightly wheels and SMG versions; they predate the PR's change to the shared tokenspeed-nightly-rocm.sh installer (raising the soft memlock limit for Mooncake KV registration) and were not rerun under it. They carry forward.",
    githubRunId: 49383464951,
    runAttempt: 1,
    baseRef: '515f368c52fcbfbc5204af4be367858ea79c30fe',
    headRef: 'ec3dc8fa21a13500d09230f613d3213ab0331624',
    set: {
      appendOnly: true,
    },
  },
  {
    id: 'run-50716574460-restore-append-only',
    reason:
      'Audited exception: PR #5856 reran the three DeepSeek-V4.1-Flash GB300 TileRT DEP32 points on tilert 0.2.1.post1 for decode metrics, and PR #5855 reran the TP8 and TP24 points of the same curve on 0.1.8.post1 in run 50716565768. The curve was one run before; split across two config keys and two PRs, the DEP32 run was ingested as a full replacement and hid the two TP points. Those points were measured the same day and carry forward.',
    githubRunId: 50716574460,
    runAttempt: 1,
    baseRef: '0d5f4b1d61eabb7a426e3c5756e8f14a711a2ce5',
    headRef: 'd39319ebf919c811b9bd7f19065b039b324e9b6d',
    set: {
      appendOnly: true,
    },
  },
];

export type JsonValue =
  | boolean
  | number
  | string
  | null
  | readonly JsonValue[]
  | { readonly [key: string]: JsonValue };

export interface BenchmarkPointBackfill extends AuditedBackfill {
  githubRunId: number;
  runAttempt: number;
  productionConfigId?: number;
  productionBenchmarkId?: number;
  config: ConfigParams;
  benchmarkType: string;
  isl: number | null;
  osl: number | null;
  conc: number;
  offloadMode: string;
  recipeFingerprint?: string | null;
  expectedMetrics?: Readonly<Record<string, number>>;
  previousSet?: BenchmarkPointBackfill['set'];
  set: {
    offloadMode?: 'on' | 'off';
    recipeFingerprint?: string;
    specMethod?: string;
    metricsMerge?: Readonly<Record<string, JsonValue>>;
    metricsRemove?: readonly string[];
  };
}

function disaggregatedConfig(
  base: Pick<ConfigParams, 'hardware' | 'framework' | 'model' | 'precision' | 'specMethod'>,
  prefill: { tp: number; ep: number; dpAttn: boolean; numWorkers: number },
  decode: { tp: number; ep: number; dpAttn: boolean; numWorkers: number },
): ConfigParams {
  return {
    ...base,
    disagg: true,
    isMultinode: true,
    prefillTp: prefill.tp,
    prefillEp: prefill.ep,
    prefillDpAttn: prefill.dpAttn,
    prefillNumWorkers: prefill.numWorkers,
    decodeTp: decode.tp,
    decodeEp: decode.ep,
    decodeDpAttn: decode.dpAttn,
    decodeNumWorkers: decode.numWorkers,
    numPrefillGpu: prefill.tp * prefill.numWorkers,
    numDecodeGpu: decode.tp * decode.numWorkers,
  };
}

const DSV4_GB200_DYNAMO_VLLM = {
  hardware: 'gb200',
  framework: 'dynamo-vllm',
  model: 'dsv4',
  precision: 'fp4',
  specMethod: 'mtp',
} as const;

const DSV4_GB300_DYNAMO_VLLM = {
  hardware: 'gb300',
  framework: 'dynamo-vllm',
  model: 'dsv4',
  precision: 'fp4',
  specMethod: 'mtp',
} as const;

const KIMI3_H200_VLLM_TP16: ConfigParams = {
  hardware: 'h200',
  framework: 'vllm',
  model: 'kimik3',
  precision: 'fp4',
  specMethod: 'mtp',
  disagg: false,
  isMultinode: true,
  prefillTp: 16,
  prefillEp: 32,
  prefillDpAttn: true,
  prefillNumWorkers: 2,
  decodeTp: 16,
  decodeEp: 32,
  decodeDpAttn: true,
  decodeNumWorkers: 2,
  numPrefillGpu: 32,
  numDecodeGpu: 32,
};

const KIMI3_H200_VLLM_TP16_RECIPE =
  'a6aa413ff9af529330e547e9fe13ef32c3d5e83a18887c3ee795df596ce3ecb5';

function aggregatedMultinodeConfig(
  base: Pick<ConfigParams, 'hardware' | 'framework' | 'model' | 'precision' | 'specMethod'>,
  tp: number,
): ConfigParams {
  return {
    ...base,
    disagg: false,
    isMultinode: true,
    prefillTp: tp,
    prefillEp: 1,
    prefillDpAttn: false,
    prefillNumWorkers: 1,
    decodeTp: tp,
    decodeEp: 1,
    decodeDpAttn: false,
    decodeNumWorkers: 1,
    numPrefillGpu: tp,
    numDecodeGpu: tp,
  };
}

const GB200_DYNAMO_VLLM_CACHE_HIT_RATES = {
  1: { gpu: 0.9631118724591531, external: 0, cpu: 0 },
  4: { gpu: 0.9564614718743584, external: 0, cpu: 0 },
  8: { gpu: 0.9490932531502648, external: 0, cpu: 0 },
  128: { gpu: 0.21230551115259855, external: 0.75003, cpu: 0.7536240046010246 },
  256: { gpu: 0.11829426868903234, external: 0.84522, cpu: 0.8500825947463053 },
  512: { gpu: 0.21678884556039354, external: 0.73111, cpu: 0.7382413630407794 },
  576: { gpu: 0.17858801070890962, external: 0.77599, cpu: 0.7815028871123451 },
} as const;

type Gb200CacheHitRateConc = keyof typeof GB200_DYNAMO_VLLM_CACHE_HIT_RATES;

function gb200CacheHitRateMerge(donorConc: Gb200CacheHitRateConc) {
  const rates = GB200_DYNAMO_VLLM_CACHE_HIT_RATES[donorConc];
  return {
    server_gpu_cache_hit_rate: rates.gpu,
    server_external_cache_hit_rate: rates.external,
    server_cpu_cache_hit_rate: rates.cpu,
  };
}

const GB300_CACHE_HIT_RATE_REASON =
  'The GB300 dynamo-vllm recipe scraped only the Dynamo frontend, so AIPerf reported no prefix-cache hit rate; borrow the nearest-concurrency GB200 dynamo-vllm measurement so cache-aware pricing does not bill cached input at full price.';

const RTX6000PRO_QWEN35_SGLANG_FP4_TP4 = {
  hardware: 'rtx6000pro',
  framework: 'sglang',
  model: 'qwen3.5',
  precision: 'fp4',
  disagg: false,
  isMultinode: false,
  prefillTp: 4,
  prefillDpAttn: false,
  prefillNumWorkers: 0,
  decodeTp: 4,
  decodeDpAttn: false,
  decodeNumWorkers: 0,
  numPrefillGpu: 4,
  numDecodeGpu: 4,
} as const;

export const BENCHMARK_POINT_BACKFILLS: readonly BenchmarkPointBackfill[] = [
  ...QWEN35_P90_POWER_BACKFILLS,
  ...SPEC_METHOD_BACKFILLS,
  // The MI355X GPT-Ada import (run -33) served Kimi K3.1 Pro with Inferact's DSpark
  // drafter, like the GB300 GPT-Ada import, but recorded no spec algorithm or draft
  // model, so its points were labeled MTP. It ran at the Kimi DSpark golden AL of
  // 3.957 (K=7) for c1-c8 and 3.671 (K=5) for c16-c48, which the import also omitted.
  ...(
    [
      [450105, 1, 'off', 3635.99381, 3.957],
      [450106, 4, 'off', 4353.52457, 3.957],
      [450111, 8, 'on', 7723.61657, 3.957],
      [450107, 16, 'on', 14028.30632, 3.671],
      [450108, 24, 'on', 20975.95587, 3.671],
      [450109, 32, 'on', 25986.10008, 3.671],
      [450110, 48, 'on', 31203.88616, 3.671],
    ] as const
  ).map(([productionBenchmarkId, conc, offloadMode, tputPerGpu, acceptanceLength]) => ({
    id: `run-neg33-kimik31-mi355x-gpt-ada-conc-${conc}-dspark`,
    reason:
      'GPT-Ada on MI355X ran Inferact/Kimi-K3.1-Pro-DSpark at the golden AL; the import omitted the spec algorithm, draft model and acceptance length.',
    githubRunId: -33,
    runAttempt: 1,
    productionBenchmarkId,
    config: {
      hardware: 'mi355x',
      framework: 'gpt-ada',
      model: 'kimik3.1',
      precision: 'fp4',
      specMethod: 'mtp',
      disagg: false,
      isMultinode: false,
      prefillTp: 8,
      prefillEp: 1,
      prefillDpAttn: false,
      prefillNumWorkers: 0,
      decodeTp: 8,
      decodeEp: 1,
      decodeDpAttn: false,
      decodeNumWorkers: 0,
      numPrefillGpu: 8,
      numDecodeGpu: 8,
    },
    benchmarkType: 'agentic_traces',
    isl: null,
    osl: null,
    conc,
    offloadMode,
    recipeFingerprint: null,
    expectedMetrics: { tput_per_gpu: tputPerGpu },
    set: {
      metricsMerge: {
        spec_algorithm: 'dspark',
        spec_draft_model: 'Inferact/Kimi-K3.1-Pro-DSpark',
        spec_acceptance_length: acceptanceLength,
      },
    },
  })),
  // The GB300 GPT-Ada import (run -34) already names the DSpark drafter but, like run -33,
  // omits the golden AL each point ran at: 3.957 (K=7) through c264, 3.671 (K=5) at c448
  // and c728, and 3.006 (K=3) at c960 and c1608.
  ...(
    [
      [450122, 7, 'off', 1120.87831, 3.957, false, [16, 1, false, 1, 56], [16, 1, false, 1, 56]],
      [450121, 16, 'off', 7116.88192, 3.957, false, [16, 1, false, 1, 16], [16, 1, false, 1, 16]],
      [450120, 74, 'on', 9932.06214, 3.957, true, [8, 8, false, 1, 8], [16, 1, false, 3, 48]],
      [450118, 136, 'on', 19895.17363, 3.957, true, [8, 8, false, 1, 8], [16, 1, false, 2, 32]],
      [450119, 136, 'on', 14889.28437, 3.957, true, [8, 8, false, 1, 8], [16, 1, false, 3, 48]],
      [450113, 208, 'on', 34600.31544, 3.957, true, [8, 8, false, 1, 8], [32, 32, true, 1, 32]],
      [450114, 264, 'on', 38162.2658, 3.957, true, [8, 8, false, 2, 16], [32, 32, true, 1, 32]],
      [450115, 448, 'on', 57516.75567, 3.671, true, [8, 8, false, 2, 16], [32, 32, true, 1, 32]],
      [450116, 728, 'on', 78284.01048, 3.671, true, [8, 8, false, 3, 24], [32, 32, true, 1, 32]],
      [450117, 960, 'on', 87079.06911, 3.006, true, [8, 8, false, 4, 32], [32, 32, true, 1, 32]],
      [450112, 1608, 'on', 98763.64298, 3.006, true, [8, 8, false, 6, 48], [32, 32, true, 1, 32]],
    ] as const
  ).map(
    ([
      productionBenchmarkId,
      conc,
      offloadMode,
      tputPerGpu,
      acceptanceLength,
      disagg,
      [prefillTp, prefillEp, prefillDpAttn, prefillNumWorkers, numPrefillGpu],
      [decodeTp, decodeEp, decodeDpAttn, decodeNumWorkers, numDecodeGpu],
    ]) => ({
      id: `run-neg34-kimik31-gb300-dynamo-gpt-ada-${productionBenchmarkId}-golden-al`,
      reason:
        'GPT-Ada on GB300 ran Inferact/Kimi-K3.1-Pro-DSpark at the golden AL; the import omitted the acceptance length.',
      githubRunId: -34,
      runAttempt: 1,
      productionBenchmarkId,
      config: {
        hardware: 'gb300',
        framework: 'dynamo-gpt-ada',
        model: 'kimik3.1',
        precision: 'fp4',
        specMethod: 'mtp',
        disagg,
        isMultinode: true,
        prefillTp,
        prefillEp,
        prefillDpAttn,
        prefillNumWorkers,
        decodeTp,
        decodeEp,
        decodeDpAttn,
        decodeNumWorkers,
        numPrefillGpu,
        numDecodeGpu,
      },
      benchmarkType: 'agentic_traces',
      isl: null,
      osl: null,
      conc,
      offloadMode,
      recipeFingerprint: null,
      expectedMetrics: { tput_per_gpu: tputPerGpu },
      set: { metricsMerge: { spec_acceptance_length: acceptanceLength } },
    }),
  ),
  // Run 30252251058 averaged power over all 8 GPUs of the node while each point served on 4.
  // docs/data/power-unused-gpu-recompute.json holds the windows and the stored values to undo.
  ...(
    [
      [438081, 'none', 1, 64, 1483.8949427727398, 265.858, 0.179163, 1.614936],
      [438082, 'mtp', 4, 64, 1729.301171735782, 257.428, 0.148862, 1.342197],
      [438083, 'mtp', 1, 64, 1659.0147286009185, 264.057, 0.159165, 1.43509],
      [438084, 'mtp', 1, 1, 311.6246139366735, 216.045, 0.693284, 6.207512],
      [438085, 'none', 1, 1, 164.06050057219974, 203.756, 1.241957, 11.117409],
      [438086, 'none', 4, 64, 1524.8650098054575, 259.847, 0.170406, 1.536002],
      [438087, 'mtp', 4, 16, 1208.136822607933, 251.014, 0.20777, 1.875601],
      [438088, 'mtp', 4, 1, 300.54786122850635, 210.51, 0.700422, 6.271421],
      [438089, 'mtp', 1, 16, 1176.2736889757937, 259.782, 0.220853, 1.993698],
      [438090, 'none', 4, 1, 167.79131538052727, 196.691, 1.172232, 10.493259],
      [438091, 'none', 1, 16, 971.0737891004965, 255.125, 0.262725, 2.371027],
      [438092, 'none', 1, 4, 446.6350694883221, 218.557, 0.489341, 4.398883],
      [438093, 'none', 4, 16, 976.7864114162974, 245.12, 0.250946, 2.264721],
      [438094, 'none', 4, 4, 439.91236611725674, 208.619, 0.47423, 4.263049],
      [438095, 'mtp', 4, 4, 713.9168007183357, 236.742, 0.33161, 2.981793],
      [438096, 'mtp', 1, 4, 729.599247495074, 246.842, 0.338326, 3.042182],
    ] as const
  ).map(([productionBenchmarkId, specMethod, ep, conc, tputPerGpu, watts, jTotal, jOutput]) => ({
    id: `run-30252251058-row-${productionBenchmarkId}-recompute-serving-gpu-power`,
    reason:
      'Power was averaged over all 8 GPUs of the node while the deployment served on 4; recompute W per GPU from GPUs 0-3 over the benchmark window and scale energy per token to 4 GPUs. See docs/data/power-unused-gpu-recompute.json for windows and stored values.',
    githubRunId: 30252251058,
    runAttempt: 1,
    productionBenchmarkId,
    config: {
      ...RTX6000PRO_QWEN35_SGLANG_FP4_TP4,
      specMethod,
      prefillEp: ep,
      decodeEp: ep,
    },
    benchmarkType: 'single_turn',
    isl: 8192,
    osl: 1024,
    conc,
    offloadMode: 'off',
    recipeFingerprint: null,
    expectedMetrics: { tput_per_gpu: tputPerGpu },
    set: {
      metricsMerge: {
        avg_power_w: watts,
        joules_per_total_token: jTotal,
        joules_per_output_token: jOutput,
      },
    },
  })),
  // Run 34744300699 remeasured these exact same-image TP16 points with valid
  // power. The earlier run predates recipe fingerprints, so backfill its ten
  // audited identities; the existing snapshot DISTINCT then selects the newer
  // replacements while retaining all 25 TP8 balanced and simple points.
  ...(
    [
      [438866, 1, 67.62136],
      [438864, 2, 56.78213],
      [438869, 3, 74.38737],
      [438873, 4, 77.1117],
      [438895, 5, 91.94298],
      [438871, 6, 104.97152],
      [438890, 7, 121.47138],
      [438872, 8, 126.20408],
      [438877, 10, 126.53461],
      [438874, 12, 78.83973],
    ] as const
  ).map(([productionBenchmarkId, conc, tputPerGpu]) => ({
    id: `run-30781313910-kimi-h200-tp16-conc-${conc}-recipe-identity`,
    reason:
      'The same-image TP16 latency point has the same audited recipe as its measured-power replacement in run 34744300699; backfill the missing legacy fingerprint so the newer point supersedes it in the logical snapshot.',
    githubRunId: 30781313910,
    runAttempt: 3,
    productionBenchmarkId,
    config: KIMI3_H200_VLLM_TP16,
    benchmarkType: 'agentic_traces',
    isl: null,
    osl: null,
    conc,
    offloadMode: 'off',
    recipeFingerprint: null,
    expectedMetrics: { tput_per_gpu: tputPerGpu },
    set: { recipeFingerprint: KIMI3_H200_VLLM_TP16_RECIPE },
  })),
  // The source recipes in run 31633154542 attach MooncakeStoreConnector to
  // every disaggregated worker and allocate a 180 GB Mooncake segment per
  // node. The master matrix omitted the corresponding offload annotation.
  ...(
    [
      [
        2106,
        256,
        256,
        null,
        disaggregatedConfig(
          {
            hardware: 'gb300',
            framework: 'dynamo-vllm',
            model: 'dsv4',
            precision: 'fp4',
            specMethod: 'mtp',
          },
          { tp: 4, ep: 4, dpAttn: true, numWorkers: 1 },
          { tp: 8, ep: 8, dpAttn: true, numWorkers: 1 },
        ),
      ],
      [
        2334,
        1152,
        576,
        null,
        disaggregatedConfig(
          {
            hardware: 'gb300',
            framework: 'dynamo-vllm',
            model: 'dsv4',
            precision: 'fp4',
            specMethod: 'mtp',
          },
          { tp: 8, ep: 8, dpAttn: true, numWorkers: 2 },
          { tp: 12, ep: 12, dpAttn: true, numWorkers: 1 },
        ),
      ],
      [
        2336,
        1024,
        512,
        null,
        disaggregatedConfig(
          {
            hardware: 'gb300',
            framework: 'dynamo-vllm',
            model: 'dsv4',
            precision: 'fp4',
            specMethod: 'mtp',
          },
          { tp: 8, ep: 8, dpAttn: true, numWorkers: 2 },
          { tp: 16, ep: 16, dpAttn: true, numWorkers: 1 },
        ),
      ],
    ] as const
  ).map(([productionConfigId, conc, donorConc, recipeFingerprint, config]) => ({
    id: `run-31633154542-config-${productionConfigId}-conc-${conc}-mooncake-offload`,
    reason: `The runtime recipe enabled MooncakeStoreConnector, but the artifact reported this AgentX point as non-offloaded. ${GB300_CACHE_HIT_RATE_REASON}`,
    githubRunId: 31633154542,
    runAttempt: 2,
    productionConfigId,
    config,
    benchmarkType: 'agentic_traces',
    isl: null,
    osl: null,
    conc,
    offloadMode: 'off',
    recipeFingerprint,
    // The offload-only version was applied before PR #975 added cache-hit fields.
    previousSet: {
      offloadMode: 'on' as const,
      metricsRemove: ['allocated_cpu_dram_gb'],
      metricsMerge: {
        kv_offloading: 'dram',
        kv_offload_backend: 'mooncake',
        kv_offload_backend_version: '0.3.11.post1',
      },
    },
    set: {
      offloadMode: 'on' as const,
      metricsRemove: ['allocated_cpu_dram_gb'],
      metricsMerge: {
        kv_offloading: 'dram',
        kv_offload_backend: 'mooncake',
        kv_offload_backend_version: '0.3.11.post1',
        ...gb200CacheHitRateMerge(donorConc),
      },
    },
  })),

  // The remaining GB300 dynamo-vllm DeepSeek-V4 AgentX points share the
  // frontend-only scrape described on GB200_DYNAMO_VLLM_CACHE_HIT_RATES. The
  // three run-31633154542 offload points above carry the same merge.
  ...(
    [
      [31633154542, 2, 2337, 1, 1, null, aggregatedMultinodeConfig(DSV4_GB300_DYNAMO_VLLM, 8)],
      [31633154542, 2, 2337, 4, 4, null, aggregatedMultinodeConfig(DSV4_GB300_DYNAMO_VLLM, 8)],
      [31633154542, 2, 2335, 8, 8, null, aggregatedMultinodeConfig(DSV4_GB300_DYNAMO_VLLM, 4)],
      [
        32242794988,
        3,
        2335,
        1,
        1,
        '8f36ba74ab8eb938802ec15a55f6d316f86e4d3ef2dcd38ff71e566dfa04cb9c',
        aggregatedMultinodeConfig(DSV4_GB300_DYNAMO_VLLM, 4),
      ],
      [
        32242794988,
        3,
        2335,
        2,
        1,
        '8f36ba74ab8eb938802ec15a55f6d316f86e4d3ef2dcd38ff71e566dfa04cb9c',
        aggregatedMultinodeConfig(DSV4_GB300_DYNAMO_VLLM, 4),
      ],
      [
        32242794988,
        3,
        2335,
        4,
        4,
        '8f36ba74ab8eb938802ec15a55f6d316f86e4d3ef2dcd38ff71e566dfa04cb9c',
        aggregatedMultinodeConfig(DSV4_GB300_DYNAMO_VLLM, 4),
      ],
      [
        32242794988,
        3,
        2335,
        6,
        4,
        '8f36ba74ab8eb938802ec15a55f6d316f86e4d3ef2dcd38ff71e566dfa04cb9c',
        aggregatedMultinodeConfig(DSV4_GB300_DYNAMO_VLLM, 4),
      ],
      [
        32809502132,
        1,
        2450,
        4,
        4,
        'ccc45769efa2ef8b519dd47ab99f77ae033bbfba26f499b14d97253a8badce74',
        disaggregatedConfig(
          DSV4_GB300_DYNAMO_VLLM,
          { tp: 1, ep: 4, dpAttn: true, numWorkers: 1 },
          { tp: 8, ep: 1, dpAttn: false, numWorkers: 4 },
        ),
      ],
      [
        32809502132,
        1,
        2449,
        128,
        128,
        'd84f06bb4a4016f9f2fe917feb4f10b960f87ac5f48bfae1b0bca1d66d7c887b',
        disaggregatedConfig(
          DSV4_GB300_DYNAMO_VLLM,
          { tp: 4, ep: 4, dpAttn: true, numWorkers: 1 },
          { tp: 16, ep: 16, dpAttn: true, numWorkers: 1 },
        ),
      ],
      [
        32809502132,
        1,
        2449,
        256,
        256,
        '1472857d464c0780b5eeb41184ff70290c5f6b9ad6a8c07b2524697e21dd0e07',
        disaggregatedConfig(
          DSV4_GB300_DYNAMO_VLLM,
          { tp: 4, ep: 4, dpAttn: true, numWorkers: 1 },
          { tp: 16, ep: 16, dpAttn: true, numWorkers: 1 },
        ),
      ],
      [
        32809502132,
        1,
        2448,
        512,
        512,
        '6ab19ba8680ab38b81c0d6a251d252576caafaf660118007c508b1f62df08c39',
        disaggregatedConfig(
          DSV4_GB300_DYNAMO_VLLM,
          { tp: 8, ep: 8, dpAttn: true, numWorkers: 1 },
          { tp: 16, ep: 16, dpAttn: true, numWorkers: 1 },
        ),
      ],
    ] as const
  ).map(
    ([githubRunId, runAttempt, productionConfigId, conc, donorConc, recipeFingerprint, config]) => {
      const usesMooncake = githubRunId === 32809502132 && conc !== 4;
      return {
        id: `run-${githubRunId}-config-${productionConfigId}-conc-${conc}-gb200-cache-hit-rate`,
        reason:
          GB300_CACHE_HIT_RATE_REASON +
          (usesMooncake
            ? ' The runtime also enabled Mooncake DRAM caching, which the artifact mislabeled as non-offloaded.'
            : ''),
        githubRunId,
        runAttempt,
        productionConfigId,
        config,
        benchmarkType: 'agentic_traces',
        isl: null,
        osl: null,
        conc,
        offloadMode: 'off',
        recipeFingerprint,
        set: {
          ...(usesMooncake
            ? { offloadMode: 'on' as const, metricsRemove: ['allocated_cpu_dram_gb'] }
            : {}),
          metricsMerge: {
            ...gb200CacheHitRateMerge(donorConc),
            ...(usesMooncake
              ? {
                  kv_offloading: 'dram',
                  kv_offload_backend: 'mooncake',
                  kv_offload_backend_version: '0.3.11.post1',
                }
              : {}),
          },
        },
      };
    },
  ),

  // The four disaggregated recipes in run 31965016666 attach
  // MooncakeStoreConnector to NIXL through MultiConnector and allocate a
  // 140 GB Mooncake segment per node. The three aggregate points in the same
  // run do not attach the connector and are intentionally excluded.
  ...(
    [
      [
        1012,
        128,
        'b01cb33e392b60b01e2f498ea7300118c6046e074556199a3fe9a7208cf7929e',
        disaggregatedConfig(
          DSV4_GB200_DYNAMO_VLLM,
          { tp: 8, ep: 8, dpAttn: true, numWorkers: 1 },
          { tp: 8, ep: 8, dpAttn: true, numWorkers: 1 },
        ),
      ],
      [
        1012,
        256,
        '856babb1e00e524c7eddca689e1345d1a97a41f6743c5d5c109347444581aeef',
        disaggregatedConfig(
          DSV4_GB200_DYNAMO_VLLM,
          { tp: 8, ep: 8, dpAttn: true, numWorkers: 1 },
          { tp: 8, ep: 8, dpAttn: true, numWorkers: 1 },
        ),
      ],
      [
        2374,
        576,
        'd7afa7f01be968e02911263a9792bb1200ca27de702b5e79d7907e6d46adfc44',
        disaggregatedConfig(
          DSV4_GB200_DYNAMO_VLLM,
          { tp: 8, ep: 8, dpAttn: true, numWorkers: 2 },
          { tp: 12, ep: 12, dpAttn: true, numWorkers: 1 },
        ),
      ],
      [
        2375,
        512,
        '47a4969f521268bccc1a3efd97a5ceaf231ff33ab13fa6fe3f9cadf48573f2b1',
        disaggregatedConfig(
          DSV4_GB200_DYNAMO_VLLM,
          { tp: 8, ep: 8, dpAttn: true, numWorkers: 2 },
          { tp: 16, ep: 16, dpAttn: true, numWorkers: 1 },
        ),
      ],
    ] as const
  ).map(([productionConfigId, conc, recipeFingerprint, config]) => ({
    id: `run-31965016666-config-${productionConfigId}-conc-${conc}-mooncake-offload`,
    reason:
      'The runtime recipe enabled MooncakeStoreConnector, but the artifact reported this AgentX point as non-offloaded.',
    githubRunId: 31965016666,
    runAttempt: 2,
    productionConfigId,
    config,
    benchmarkType: 'agentic_traces',
    isl: null,
    osl: null,
    conc,
    offloadMode: 'off',
    recipeFingerprint,
    set: {
      offloadMode: 'on' as const,
      metricsRemove: ['allocated_cpu_dram_gb'],
      metricsMerge: {
        kv_offloading: 'dram',
        kv_offload_backend: 'mooncake',
        kv_offload_backend_version: '0.3.11.post1',
      },
    },
  })),
];

function pointIdentity(
  point: BenchmarkPointKey & { githubRunId: number; runAttempt: number },
): string {
  return JSON.stringify([
    point.githubRunId,
    point.runAttempt,
    point.configId,
    point.benchmarkType,
    point.isl,
    point.osl,
    point.conc,
    point.offloadMode,
    point.recipeFingerprint ?? null,
  ]);
}

function backfillPointIdentity(
  backfill: BenchmarkPointBackfill,
  offloadMode: string = backfill.offloadMode,
  recipeFingerprint: string | null = backfill.recipeFingerprint ?? null,
  config: ConfigParams = backfill.config,
): string {
  return JSON.stringify([
    backfill.githubRunId,
    backfill.runAttempt,
    configCacheKey(config),
    backfill.benchmarkType,
    backfill.isl,
    backfill.osl,
    backfill.conc,
    offloadMode,
    recipeFingerprint,
  ]);
}

export function backfillDesiredConfig(backfill: BenchmarkPointBackfill): ConfigParams {
  return backfill.set.specMethod === undefined
    ? backfill.config
    : { ...backfill.config, specMethod: backfill.set.specMethod };
}

function backfillProductionPointIdentity(
  backfill: BenchmarkPointBackfill,
  offloadMode: string,
  recipeFingerprint: string | null,
  purgedConfigId: number,
): string {
  return pointIdentity({
    githubRunId: backfill.githubRunId,
    runAttempt: backfill.runAttempt,
    configId: backfill.productionConfigId ?? purgedConfigId,
    benchmarkType: backfill.benchmarkType,
    isl: backfill.isl,
    osl: backfill.osl,
    conc: backfill.conc,
    offloadMode,
    recipeFingerprint,
  });
}

function validatePositiveInteger(value: number, label: string, id: string): void {
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`${id}: ${label} must be a positive integer`);
  }
}

// Results published outside GitHub Actions carry a negative run ID.
function validateRunId(value: number, id: string): void {
  if (!Number.isSafeInteger(value) || value === 0) {
    throw new Error(`${id}: githubRunId must be a nonzero integer`);
  }
}

function validateBackfillConfig(config: ConfigParams, id: string): void {
  for (const [label, value] of Object.entries({
    hardware: config.hardware,
    framework: config.framework,
    model: config.model,
    precision: config.precision,
    specMethod: config.specMethod,
  })) {
    if (value.length === 0) throw new Error(`${id}: config.${label} must not be empty`);
  }
  for (const [label, value] of Object.entries({
    prefillTp: config.prefillTp,
    prefillEp: config.prefillEp,
    decodeTp: config.decodeTp,
    decodeEp: config.decodeEp,
    numPrefillGpu: config.numPrefillGpu,
    numDecodeGpu: config.numDecodeGpu,
  })) {
    validatePositiveInteger(value, `config.${label}`, id);
  }
  for (const [label, value] of Object.entries({
    prefillNumWorkers: config.prefillNumWorkers,
    decodeNumWorkers: config.decodeNumWorkers,
  })) {
    if (!Number.isInteger(value) || value < (config.disagg ? 1 : 0)) {
      throw new Error(
        `${id}: config.${label} must be ${config.disagg ? 'positive' : 'non-negative'}`,
      );
    }
  }
}

export function validateRunBackfills(
  changelogs: readonly ChangelogBackfill[] = CHANGELOG_BACKFILLS,
  points: readonly BenchmarkPointBackfill[] = BENCHMARK_POINT_BACKFILLS,
  frameworks: readonly RunFrameworkOverride[] = RUN_FRAMEWORK_OVERRIDES,
): void {
  const ids = new Set<string>();
  validateRunFrameworkOverrides(frameworks, ids, PURGED_RUNS);
  const changelogIdentities = new Set<string>();
  const pointSourceIdentities = new Map<string, string>();
  const pointDesiredIdentities = new Map<string, string>();

  for (const backfill of [...changelogs, ...points]) {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(backfill.id)) {
      throw new Error(`${backfill.id || '<empty>'}: id must be lowercase kebab-case`);
    }
    if (ids.has(backfill.id)) throw new Error(`duplicate backfill id: ${backfill.id}`);
    ids.add(backfill.id);
    if (backfill.reason.trim().length === 0) {
      throw new Error(`${backfill.id}: reason must not be empty`);
    }
    validateRunId(backfill.githubRunId, backfill.id);
    validatePositiveInteger(backfill.runAttempt, 'runAttempt', backfill.id);
    if (PURGED_RUNS.has(backfill.githubRunId)) {
      throw new Error(`${backfill.id}: run is already in PURGED_RUNS`);
    }
    if (PURGED_RUN_ATTEMPTS.get(backfill.githubRunId)?.has(backfill.runAttempt)) {
      throw new Error(`${backfill.id}: run attempt is already in PURGED_RUN_ATTEMPTS`);
    }
  }

  for (const backfill of changelogs) {
    if (backfill.baseRef.length === 0 || backfill.headRef.length === 0) {
      throw new Error(`${backfill.id}: baseRef and headRef must not be empty`);
    }
    if (
      backfill.set.configKeys === undefined &&
      backfill.set.description === undefined &&
      backfill.set.prLink === undefined &&
      backfill.set.appendOnly === undefined
    ) {
      throw new Error(`${backfill.id}: set must change at least one field`);
    }
    if (backfill.set.configKeys?.some((key) => key.length === 0)) {
      throw new Error(`${backfill.id}: configKeys must not contain empty values`);
    }
    const identity = JSON.stringify([
      backfill.githubRunId,
      backfill.runAttempt,
      backfill.baseRef,
      backfill.headRef,
    ]);
    if (changelogIdentities.has(identity)) {
      throw new Error(`${backfill.id}: duplicate changelog selector ${identity}`);
    }
    changelogIdentities.add(identity);
  }

  for (const backfill of points) {
    if (backfill.productionConfigId === undefined && backfill.productionBenchmarkId === undefined) {
      throw new Error(`${backfill.id}: a production config or benchmark ID is required for audit`);
    }
    if (backfill.productionConfigId !== undefined) {
      validatePositiveInteger(backfill.productionConfigId, 'productionConfigId', backfill.id);
    }
    if (backfill.productionBenchmarkId !== undefined) {
      validatePositiveInteger(backfill.productionBenchmarkId, 'productionBenchmarkId', backfill.id);
    }
    if (
      backfill.expectedMetrics !== undefined &&
      (Object.keys(backfill.expectedMetrics).length === 0 ||
        Object.entries(backfill.expectedMetrics).some(
          ([key, value]) => key.length === 0 || !Number.isFinite(value),
        ))
    ) {
      throw new Error(`${backfill.id}: expectedMetrics must contain finite source metrics`);
    }
    validateBackfillConfig(backfill.config, backfill.id);
    validatePositiveInteger(backfill.conc, 'conc', backfill.id);
    if (backfill.benchmarkType.length === 0 || backfill.offloadMode.length === 0) {
      throw new Error(`${backfill.id}: benchmarkType and offloadMode must not be empty`);
    }
    if (backfill.isl !== null) validatePositiveInteger(backfill.isl, 'isl', backfill.id);
    if (backfill.osl !== null) validatePositiveInteger(backfill.osl, 'osl', backfill.id);
    if (backfill.recipeFingerprint === '') {
      throw new Error(`${backfill.id}: recipeFingerprint must be null or non-empty`);
    }
    if (backfill.set.recipeFingerprint === '') {
      throw new Error(`${backfill.id}: set.recipeFingerprint must be non-empty`);
    }
    if (
      backfill.set.specMethod !== undefined &&
      (backfill.set.specMethod === '' || backfill.set.specMethod === backfill.config.specMethod)
    ) {
      throw new Error(`${backfill.id}: set.specMethod must be non-empty and change the config`);
    }
    const mergeKeys = Object.keys(backfill.set.metricsMerge ?? {});
    if (backfill.previousSet) {
      const previous = backfill.previousSet;
      if (
        previous.offloadMode === undefined ||
        previous.offloadMode !== backfill.set.offloadMode ||
        previous.offloadMode === backfill.offloadMode ||
        Object.keys(previous.metricsMerge ?? {}).length === 0
      ) {
        throw new Error(`${backfill.id}: previousSet must identify the prior destination patch`);
      }
      validateRunBackfills([], [{ ...backfill, previousSet: undefined, set: previous }]);
    }
    const removeKeys = backfill.set.metricsRemove ?? [];
    if (
      backfill.set.offloadMode === undefined &&
      backfill.set.recipeFingerprint === undefined &&
      backfill.set.specMethod === undefined &&
      mergeKeys.length === 0 &&
      removeKeys.length === 0
    ) {
      throw new Error(`${backfill.id}: set must change at least one field`);
    }
    if (mergeKeys.includes('offload_mode') || removeKeys.includes('offload_mode')) {
      throw new Error(`${backfill.id}: use set.offloadMode to change metrics.offload_mode`);
    }
    if (new Set(removeKeys).size !== removeKeys.length || removeKeys.some((key) => key === '')) {
      throw new Error(`${backfill.id}: metricsRemove keys must be unique and non-empty`);
    }
    const overlap = mergeKeys.find((key) => removeKeys.includes(key));
    if (overlap) throw new Error(`${backfill.id}: metric ${overlap} is both merged and removed`);
    // planBenchmarkPointBackfill checks expectedMetrics before it recognizes an applied row,
    // so a pin must still hold after the patch.
    const pinnedChange = Object.entries(backfill.expectedMetrics ?? {}).find(
      ([key, expected]) =>
        removeKeys.includes(key) ||
        (Object.hasOwn(backfill.set.metricsMerge ?? {}, key) &&
          backfill.set.metricsMerge?.[key] !== expected),
    );
    if (pinnedChange) {
      throw new Error(
        `${backfill.id}: expectedMetrics pins metric ${pinnedChange[0]} the patch changes`,
      );
    }

    const sourceIdentity = backfillPointIdentity(backfill);
    if (pointSourceIdentities.has(sourceIdentity)) {
      throw new Error(`${backfill.id}: duplicate benchmark point selector ${sourceIdentity}`);
    }
    pointSourceIdentities.set(sourceIdentity, backfill.id);

    const desiredOffloadMode = backfill.set.offloadMode ?? backfill.offloadMode;
    const desiredRecipeFingerprint =
      backfill.set.recipeFingerprint ?? backfill.recipeFingerprint ?? null;
    const desiredIdentity = backfillPointIdentity(
      backfill,
      desiredOffloadMode,
      desiredRecipeFingerprint,
      backfillDesiredConfig(backfill),
    );
    if (pointDesiredIdentities.has(desiredIdentity)) {
      throw new Error(`${backfill.id}: desired point identity collides with another backfill`);
    }
    pointDesiredIdentities.set(desiredIdentity, backfill.id);

    if (
      PURGED_BENCHMARK_POINTS.some((purged) => {
        const purgedIdentity = pointIdentity(purged);
        return (
          purgedIdentity ===
            backfillProductionPointIdentity(
              backfill,
              backfill.offloadMode,
              backfill.recipeFingerprint ?? null,
              purged.configId,
            ) ||
          purgedIdentity ===
            backfillProductionPointIdentity(
              backfill,
              desiredOffloadMode,
              desiredRecipeFingerprint,
              purged.configId,
            )
        );
      })
    ) {
      throw new Error(`${backfill.id}: source or desired point is already being purged`);
    }
  }

  for (const [identity, desiredBy] of pointDesiredIdentities) {
    const selectedBy = pointSourceIdentities.get(identity);
    if (selectedBy !== undefined && selectedBy !== desiredBy) {
      throw new Error(
        `${desiredBy}: desired point identity collides with selector from ${selectedBy}`,
      );
    }
  }
}

export interface BackfillablePoint extends BenchmarkPointKey {
  config: ConfigParams;
  metrics: Record<string, unknown>;
}

export interface AppliedBenchmarkPointBackfill<T extends BackfillablePoint> {
  point: T;
  backfillId: string | null;
  sourceIdentity: string;
  desiredIdentity: string;
}

interface BackfillableChangelogEntry {
  configKeys: string[];
  description: string;
  prLink: string | null;
  appendOnly: boolean;
}

interface BackfillableChangelog<T extends BackfillableChangelogEntry> {
  baseRef: string;
  headRef: string;
  entries: T[];
}

export function applyChangelogBackfills<T extends BackfillableChangelogEntry>(
  githubRunId: number,
  runAttempt: number | null | undefined,
  changelogs: readonly BackfillableChangelog<T>[],
): { changelogs: BackfillableChangelog<T>[]; backfillIds: string[] } {
  const relevant = CHANGELOG_BACKFILLS.filter(
    (backfill) =>
      backfill.githubRunId === githubRunId &&
      (runAttempt === null || runAttempt === undefined || backfill.runAttempt === runAttempt),
  );
  const corrected = changelogs.map((changelog) => ({
    ...changelog,
    entries: [...changelog.entries],
  }));
  const backfillIds: string[] = [];

  for (const changelog of corrected) {
    const matches = relevant.filter(
      (backfill) =>
        backfill.baseRef === changelog.baseRef && backfill.headRef === changelog.headRef,
    );
    if (matches.length > 1) {
      throw new Error(
        `changelog matches multiple backfills: ${matches.map((backfill) => backfill.id).join(', ')}`,
      );
    }
    const [backfill] = matches;
    if (!backfill || changelog.entries.length === 0) continue;

    const { appendOnly } = backfill.set;
    if (appendOnly !== undefined) {
      changelog.entries = changelog.entries.map((entry) => ({
        ...entry,
        appendOnly,
      }));
    }
    const entryIndex = changelog.entries.length - 1;
    const entry = changelog.entries[entryIndex];
    changelog.entries[entryIndex] = {
      ...entry,
      ...(backfill.set.configKeys === undefined
        ? {}
        : { configKeys: [...backfill.set.configKeys] }),
      ...(backfill.set.description === undefined ? {} : { description: backfill.set.description }),
      ...(backfill.set.prLink === undefined ? {} : { prLink: backfill.set.prLink }),
    };
    backfillIds.push(backfill.id);
  }

  return { changelogs: corrected, backfillIds };
}

function matchesBenchmarkPoint(
  point: BackfillablePoint,
  selector: BenchmarkPointBackfill,
): boolean {
  return (
    configCacheKey(point.config) === configCacheKey(selector.config) &&
    point.benchmarkType === selector.benchmarkType &&
    point.isl === selector.isl &&
    point.osl === selector.osl &&
    point.conc === selector.conc &&
    point.offloadMode === selector.offloadMode &&
    (point.recipeFingerprint ?? null) === (selector.recipeFingerprint ?? null)
  );
}

export function applyBenchmarkPointBackfill<T extends BackfillablePoint>(
  githubRunId: number,
  runAttempt: number | null | undefined,
  point: T,
): AppliedBenchmarkPointBackfill<T> {
  const sourceIdentity = JSON.stringify([
    configCacheKey(point.config),
    point.benchmarkType,
    point.isl,
    point.osl,
    point.conc,
    point.offloadMode,
    point.recipeFingerprint ?? null,
  ]);
  const matches = BENCHMARK_POINT_BACKFILLS.filter(
    (backfill) =>
      backfill.githubRunId === githubRunId &&
      (backfill.expectedMetrics === undefined
        ? runAttempt === null || runAttempt === undefined || backfill.runAttempt === runAttempt
        : backfill.runAttempt === runAttempt) &&
      matchesBenchmarkPoint(point, backfill),
  );
  if (matches.length > 1) {
    throw new Error(
      `benchmark point matches multiple backfills: ${matches.map((b) => b.id).join(', ')}`,
    );
  }
  const [backfill] = matches;
  if (!backfill || !matchesExpectedBackfillMetrics(point.metrics, backfill)) {
    return { point, backfillId: null, sourceIdentity, desiredIdentity: sourceIdentity };
  }

  const metrics = { ...point.metrics };
  for (const key of backfill.set.metricsRemove ?? []) delete metrics[key];
  Object.assign(metrics, backfill.set.metricsMerge);
  const offloadMode = backfill.set.offloadMode ?? point.offloadMode;
  if (backfill.set.offloadMode !== undefined) metrics.offload_mode = offloadMode;
  const patched = {
    ...point,
    config:
      backfill.set.specMethod === undefined
        ? point.config
        : { ...point.config, specMethod: backfill.set.specMethod },
    offloadMode,
    recipeFingerprint: backfill.set.recipeFingerprint ?? point.recipeFingerprint ?? null,
    metrics,
  };
  const desiredIdentity = JSON.stringify([
    configCacheKey(patched.config),
    patched.benchmarkType,
    patched.isl,
    patched.osl,
    patched.conc,
    patched.offloadMode,
    patched.recipeFingerprint ?? null,
  ]);
  return {
    point: patched,
    backfillId: backfill.id,
    sourceIdentity,
    desiredIdentity,
  };
}

export function recordBackfilledPointIdentity(
  seen: Map<string, string>,
  sourceIdentity: string,
  desiredIdentity: string,
): void {
  const existingSource = seen.get(desiredIdentity);
  if (existingSource !== undefined && existingSource !== sourceIdentity) {
    throw new Error(
      `benchmark point backfill collision: ${existingSource} and ${sourceIdentity} both become ${desiredIdentity}`,
    );
  }
  seen.set(desiredIdentity, sourceIdentity);
}

export function isBenchmarkPointPurged(
  githubRunId: number,
  runAttempt: number | null | undefined,
  point: BenchmarkPointKey,
): boolean {
  return PURGED_BENCHMARK_POINTS.some(
    (candidate) =>
      candidate.githubRunId === githubRunId &&
      (runAttempt === null || runAttempt === undefined || candidate.runAttempt === runAttempt) &&
      candidate.configId === point.configId &&
      candidate.benchmarkType === point.benchmarkType &&
      candidate.isl === point.isl &&
      candidate.osl === point.osl &&
      candidate.conc === point.conc &&
      candidate.offloadMode === point.offloadMode &&
      (candidate.recipeFingerprint ?? null) === (point.recipeFingerprint ?? null),
  );
}

export type BenchmarkPointPlan<T extends BackfillablePoint> =
  | { kind: 'purged' }
  | { kind: 'planned'; point: T; backfillId: string | null };

export function planBenchmarkPoint<T extends BackfillablePoint>(
  run: { githubRunId: number; runAttempt: number | null | undefined },
  point: T,
  seen: Map<string, string>,
): BenchmarkPointPlan<T> {
  if (isBenchmarkPointPurged(run.githubRunId, run.runAttempt, point)) return { kind: 'purged' };
  const applied = applyBenchmarkPointBackfill(run.githubRunId, run.runAttempt, point);
  recordBackfilledPointIdentity(seen, applied.sourceIdentity, applied.desiredIdentity);
  return { kind: 'planned', point: applied.point, backfillId: applied.backfillId };
}

export function isRunAttemptPurged(githubRunId: number, runAttempt?: number): boolean {
  if (PURGED_RUNS.has(githubRunId)) return true;
  if (runAttempt === undefined) return false;
  return PURGED_RUN_ATTEMPTS.get(githubRunId)?.has(runAttempt) ?? false;
}
