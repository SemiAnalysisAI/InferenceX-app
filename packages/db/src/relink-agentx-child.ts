// Pinned public pairs. Source attempts are distinct from the stored ingest attempts.
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { serialize, deserialize } from 'node:v8';
import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import AdmZip from 'adm-zip';
import { createAdminSql } from './etl/db-utils';
import { publicServerEvidence } from './agentx-evidence';
import {
  checkReviewUrl,
  checkSession,
  prepareReviewTrace,
  insertReviewTrace,
} from './restore-minimax-child';
import { readTraceProfileChunks } from './lib/trace-profile-storage';
import { applyAgentxScrape, processAgentxProfile, clientCoverage } from './etl/agentx-ingest';
import { completedUsageAccumulator } from './etl/agentx-completed-usage';
import { mapBenchmarkRow } from './etl/benchmark-mapper';
import { createSkipTracker } from './etl/skip-tracker';

const points = [
  {
    id: 438947,
    run: 31152055079,
    attempt: 2,
    sourceAttempt: 2,
    old: 684,
    config: 2253,
    conc: 1,
    bmk: 8997581106,
    trace: 8997582436,
    bmkHash: 'b3bbb03493164441aeafb6af6a1abd10fe1d1aaa67a41e269e895ab2e9214c6d',
    traceHash: 'be0c04348e04b14617a15cb610a76579e32d918268cf97ee06363466d0ddfd1b',
    csvHash: '36855da1300cd2639e08936d149235b42e9169d487ead450ac3f3e13deefcd79',
    dir: '2026-08-07/Run_Sweep_-_Add_Qwen3_5_FP8_B300_AgentX_MTP_31152055079',
    key: 'qwen3.5_tp2_conc1_kvnone_spec-mtp_fp8_sglang_tp2-pp1-dcp1-pcp1-ep2-dpafalse_disagg-false_spec-mtp_conc1_b300-nv_01',
    backend: null,
    n: 522,
    input: 46527423,
    output: 483221,
    rawInput: 47550388,
    rawOutput: 483232,
    total: 533,
    framework: 'sglang',
    offload: 'off',
    pin: '35f5a83927c349036bd63b406abb9807b9c4a13c7f14f1187f56cfed822e5a09',
    before: {
      total_prompt_tokens: 47248701,
      gpu_kv_cache_usage_pct: 0.17,
      total_generation_tokens: 467666,
      server_gpu_cache_hit_rate: 0.9128289897324373,
      server_cache_hit_rate_source: 'trace_counters',
      server_metrics_ingest_version: 1,
    },
  },
  {
    id: 439242,
    run: 31141585420,
    attempt: 3,
    sourceAttempt: 1,
    old: 796,
    config: 2268,
    conc: 16,
    bmk: 8983562945,
    trace: 8983565236,
    bmkHash: '30e1ebc0e0988966ecc2855f69293ebd0d1f59569e3de111a1340a8b3e01ee7b',
    traceHash: 'b00263c93a1a04e72bdba75ee37e6505f0ef2ccf52d205f20338935252a2cc28',
    csvHash: '19e5f9a7d846c04bd5219b61a9cc2819a96ce021d2fead8b91d8b7e271e34e11',
    dir: '2026-08-07/Run_Sweep_-__Klaud_Cold__glm5_2-fp4-b200-sglang-agentic-mtp__GLM-5_2_NVFP4_B200_AgentX_with_EAGLE_MT_31141585420',
    key: 'glm5.2_tp8_conc16_kvdram-hicache_spec-mtp_fp4_sglang_tp8-pp1-dcp1-pcp1-ep1-dpafalse_disagg-false_spec-mtp_conc16_b200-dgxc_04',
    backend: 'hicache',
    n: 456,
    input: 55129621,
    output: 426715,
    rawInput: 94107489,
    rawOutput: 426892,
    total: 633,
    framework: 'sglang',
    offload: 'on',
    pin: 'b227678e3c815c2e2cf98bf7463f43373db857413523af75514bcba192128e44',
    before: {
      total_prompt_tokens: 94107489,
      gpu_kv_cache_usage_pct: 1,
      server_cache_incomplete: 1,
      total_generation_tokens: 426892,
      server_metrics_ingest_version: 1,
      server_token_coverage_mismatch: 1,
    },
  },
  {
    id: 439262,
    run: 31192602558,
    attempt: 3,
    sourceAttempt: 1,
    old: 814,
    config: 944,
    conc: 8,
    bmk: 9008402139,
    trace: 9008404486,
    bmkHash: '70a1280935f151e9ba2866f2897d7e8356da87a343e775b1e1c31143367bbc8a',
    traceHash: '0da11e9b2873010217813cc44e530df2291562d21436f0ab0145504653475db7',
    csvHash: '69110805027700040cbb2224d86a1d1196d0459a30ad807e87b9e32acb036b43',
    dir: '2026-08-07/Run_Sweep_-_perf_agentx___refresh_dsv4-fp4-b200-vllm-agentic-mtp_harness_31192602558',
    key: 'dsv4_tp8_conc8_kvdram-vllm-simple_spec-mtp_fp4_vllm_tp8-pp1-dcp1-pcp1-ep1-dpafalse_disagg-false_spec-mtp_conc8_b200-dgxc_07',
    backend: 'vllm-simple',
    n: 1093,
    input: 152906049,
    output: 1200287,
    rawInput: 153697168,
    rawOutput: 1200374,
    total: 1180,
    framework: 'vllm',
    offload: 'on',
    pin: '7c38d0c670aaf07e613a4074fd2b2ea7fb300cbf457778ffaea3c5ea2736c4a7',
    before: {
      total_prompt_tokens: 153553334,
      gpu_kv_cache_usage_pct: 0.6796,
      server_cache_incomplete: 1,
      total_generation_tokens: 1204774,
      server_metrics_ingest_version: 1,
    },
  },
  {
    id: 439273,
    run: 31192602558,
    attempt: 3,
    sourceAttempt: 1,
    old: 826,
    config: 946,
    conc: 68,
    bmk: 9007809680,
    trace: 9007816169,
    bmkHash: 'db79749a7a51c276c549608c85556c5104eb9df2596f5007606ea9c993e8b5c2',
    traceHash: '82adef957dafe993697285d8f33825f70aa3ecfad8a1f7de209a3d9e93d5093a',
    csvHash: 'cacf30185629b4dd6684fd6fdba649b1a296d1d13fbe37b9c189d4acce48a7fd',
    dir: '2026-08-07/Run_Sweep_-_perf_agentx___refresh_dsv4-fp4-b200-vllm-agentic-mtp_harness_31192602558',
    key: 'dsv4_tp8_conc68_kvdram-vllm-simple_spec-mtp_fp4_vllm_tp8-pp1-dcp1-pcp1-ep8-dpatrue_disagg-false_spec-mtp_conc68_b200-dgxc_02',
    backend: 'vllm-simple',
    n: 6187,
    input: 684310329,
    output: 5855601,
    rawInput: 1374441208,
    rawOutput: 11789364,
    total: 6938,
    framework: 'vllm',
    offload: 'on',
    pin: 'de6f1c3e81d902815b86d4d62ddfb726a6f21bf7229aeed778156614a6d2b710',
    before: {
      total_prompt_tokens: 1374441208,
      gpu_kv_cache_usage_pct: 0.9161,
      server_cache_incomplete: 1,
      total_generation_tokens: 11789364,
      server_metrics_ingest_version: 1,
      server_token_coverage_mismatch: 1,
    },
  },
  {
    id: 439959,
    run: 31924116400,
    attempt: 2,
    sourceAttempt: 2,
    old: 1226,
    config: 946,
    conc: 128,
    bmk: 9269758891,
    trace: 9269762519,
    bmkHash: 'a8b284e32127b4bc2e0a2eb99f46106db97e4dca1991079d11884d6d76c74cf2',
    traceHash: '8841fd674da7a377061542f7eeb4fc66b8ad85ff94245c968f12e234394611fa',
    csvHash: '3e876601104f0bc3b8567df93585a7369aee73790f0dc503e9e7b29078f10d29',
    dir: '2026-08-16/Run_Sweep_-__AgentX__Retune_B200_vLLM_MTP_aggregate___%E8%B0%83%E4%BC%98_B200_vLLM_MTP_%E8%81%9A%E5%90%88%E9%85%8D%E7%BD%AE_31924116400',
    key: 'dsv4_tp8_conc128_kvdram-vllm-simple_spec-mtp_fp4_vllm_tp8-pp1-dcp1-pcp1-ep8-dpatrue_disagg-false_spec-mtp_conc128_b200-dgxc_00_recipe-b74e69a6093f04a1',
    backend: 'vllm-simple',
    n: 11785,
    input: 1343559513,
    output: 11547540,
    rawInput: 2705399402,
    rawOutput: 23360996,
    total: 13207,
    framework: 'vllm',
    offload: 'on',
    pin: '71ac33a07f7458ba762f19b6267cce2a3ca615d3f9a59c99e7ded1f0b664dce8',
    before: {
      total_prompt_tokens: 1328994963,
      gpu_kv_cache_usage_pct: 0.9344,
      server_cache_incomplete: 1,
      total_generation_tokens: 11470684,
      server_metrics_ingest_version: 1,
    },
  },
  {
    id: 440062,
    run: 31765309673,
    attempt: 2,
    sourceAttempt: 1,
    old: 1312,
    config: 2394,
    conc: 8,
    bmk: 9210205002,
    trace: 9210205845,
    bmkHash: '29a10c655d2989a2be37f7ef9cfac995f3820c724eb2109cbf8c7de0e5b543bf',
    traceHash: '026452b6d0cf9e26b8f51868632a41abdbddcf67fa23084b971bb3ae19d4846f',
    csvHash: '2abd5949ddb40c4675a8db2ecd116cef88304a40e0287cbb61a794ccf00aad35',
    dir: '2026-08-14/Run_Sweep_-__AMD___AGENTX__GLM-5_2_FP4_MI355X_ATOM_Agentic_MTP_31765309673',
    key: 'glm5.2_tp4_conc8_kvdram-lmcache_spec-mtp_fp4_atom_tp4-pp1-dcp1-pcp1-ep1-dpafalse_disagg-false_spec-mtp_conc8_mi355x-amds_08',
    backend: 'lmcache',
    n: 842,
    input: 95473424,
    output: 726690,
    rawInput: 112439468,
    rawOutput: 704779,
    total: 929,
    framework: 'atom',
    offload: 'on',
    pin: '2f25d80ea7e54cd0c44a9320680b7218866b7ab4680e1def66adff888f4091d9',
    before: {
      total_prompt_tokens: 112439468,
      gpu_kv_cache_usage_pct: 0.9343,
      server_cache_incomplete: 1,
      total_generation_tokens: 704779,
      server_metrics_ingest_version: 1,
      server_token_coverage_mismatch: 1,
    },
  },
  {
    id: 440241,
    run: 32526153588,
    attempt: 3,
    sourceAttempt: 1,
    old: 1476,
    config: 944,
    conc: 8,
    bmk: 9465059091,
    trace: 9465060958,
    bmkHash: '09455d7fc1791562fcb03a98273e4814d52fdfd310b93088a4564ca11b920a4d',
    traceHash: '93a852dc4f50c48e8beb9f29344713dc09d62b884e370a7a67690625d13a6959',
    csvHash: 'ec1423f315ac9df110feb3e3a3cf30fca6bd29ce9761b9f57e58cadc070aa9b2',
    dir: '2026-08-21/Run_Sweep_-__nv__dsv4_b200_tp8_agentic_full_and_piecewise_cudagraphs_32526153588',
    key: 'dsv4_tp8_conc8_kvdram-vllm-simple_spec-mtp_fp4_vllm_tp8-pp1-dcp1-pcp1-ep1-dpafalse_disagg-false_spec-mtp_conc8_b200-dgxc_07_recipe-3d6643e1f0bf6e78',
    backend: 'vllm-simple',
    n: 1114,
    input: 158859053,
    output: 1233605,
    rawInput: 159650171,
    rawOutput: 1233692,
    total: 1201,
    framework: 'vllm',
    offload: 'on',
    pin: 'd247f1529c95738fd127ca7cff4f6db2d332527f35c98a0862da9f65c77d1c29',
    before: {
      total_prompt_tokens: 159276208,
      gpu_kv_cache_usage_pct: 0.5987,
      server_cache_incomplete: 1,
      total_generation_tokens: 1237552,
      server_metrics_ingest_version: 1,
    },
  },
  {
    id: 440242,
    run: 32526153588,
    attempt: 3,
    sourceAttempt: 2,
    old: 1477,
    config: 944,
    conc: 4,
    bmk: 9468463919,
    trace: 9468464971,
    bmkHash: '0dc09823ea5964c8f29b456b96526608844d5689bf88e8c2b30066eb0c42decd',
    traceHash: '66b506780e52b8003a9b99cae672b0cb151f608051c75fceb12df0ebc9764418',
    csvHash: '54a2fbd75d0f925f95ed60286e5d5e7fddf93b9497a9d1f518ea09675301ccd1',
    dir: '2026-08-21/Run_Sweep_-__nv__dsv4_b200_tp8_agentic_full_and_piecewise_cudagraphs_32526153588',
    key: 'dsv4_tp8_conc4_kvdram-vllm-simple_spec-mtp_fp4_vllm_tp8-pp1-dcp1-pcp1-ep1-dpafalse_disagg-false_spec-mtp_conc4_b200-dgxc_05_recipe-3d6643e1f0bf6e78',
    backend: 'vllm-simple',
    n: 512,
    input: 87727774,
    output: 664701,
    rawInput: 88186718,
    rawOutput: 664745,
    total: 556,
    framework: 'vllm',
    offload: 'on',
    pin: '4bd170d33643c96564ba7c1787908f451cff7fc2e8b2871e02f57ca44ec07c02',
    before: {
      total_prompt_tokens: 88444869,
      gpu_kv_cache_usage_pct: 0.4976,
      server_cache_incomplete: 1,
      total_generation_tokens: 672501,
      server_metrics_ingest_version: 1,
    },
  },
  {
    id: 440243,
    run: 32526153588,
    attempt: 3,
    sourceAttempt: 1,
    old: 1481,
    config: 946,
    conc: 160,
    bmk: 9465059097,
    trace: 9465065487,
    bmkHash: 'b466880ff959b7a2d067935ac92f39567eedc37b19f73b3a8a393011fac5cf2f',
    traceHash: 'b7cd4d37376c984012e55acbdbe8b6310d0861a22a035c6a968a4eb3b62ce4b9',
    csvHash: '5582e34d836eaa8412270d5a9accfc190b632c972e69ab0dd7b16d592e320089',
    dir: '2026-08-21/Run_Sweep_-__nv__dsv4_b200_tp8_agentic_full_and_piecewise_cudagraphs_32526153588',
    key: 'dsv4_tp8_conc160_kvdram-vllm-simple_spec-mtp_fp4_vllm_tp8-pp1-dcp1-pcp1-ep8-dpatrue_disagg-false_spec-mtp_conc160_b200-dgxc_04_recipe-b74e69a6093f04a1',
    backend: 'vllm-simple',
    n: 13553,
    input: 1615121203,
    output: 12928992,
    rawInput: 3251874064,
    rawOutput: 26256114,
    total: 15329,
    framework: 'vllm',
    offload: 'on',
    pin: 'a9f5727bde8a9272fdf7113a8233eb72ab12ad9f0b17b47703f2f4a84c85d872',
    before: {
      total_prompt_tokens: 1595054316,
      gpu_kv_cache_usage_pct: 0.9606,
      server_cache_incomplete: 1,
      total_generation_tokens: 12952417,
      server_metrics_ingest_version: 1,
    },
  },
  {
    id: 440244,
    run: 32526153588,
    attempt: 3,
    sourceAttempt: 1,
    old: 1478,
    config: 944,
    conc: 1,
    bmk: 9465059068,
    trace: 9465060628,
    bmkHash: '118a1113d95c1f696e013eb80e5fa082a112dcb18c642752425c7204cd6baf9e',
    traceHash: '320e661698c9854f5104bc81cefde08eac01dca6b9e7b2b4db0088b0d91e7afd',
    csvHash: '9c86450a377bcb80f6da43b3037aa8807daebfffcabcdd1e3f12b32d6c06e981',
    dir: '2026-08-21/Run_Sweep_-__nv__dsv4_b200_tp8_agentic_full_and_piecewise_cudagraphs_32526153588',
    key: 'dsv4_tp8_conc1_kvdram-vllm-simple_spec-mtp_fp4_vllm_tp8-pp1-dcp1-pcp1-ep1-dpafalse_disagg-false_spec-mtp_conc1_b200-dgxc_02_recipe-3d6643e1f0bf6e78',
    backend: 'vllm-simple',
    n: 219,
    input: 48379758,
    output: 398895,
    rawInput: 48711931,
    rawOutput: 398906,
    total: 230,
    framework: 'vllm',
    offload: 'on',
    pin: '99a0a230c4c2d5c38d41c40ef046efedeff66da99c09c8e0712dc707312e1ee5',
    before: {
      total_prompt_tokens: 48286675,
      gpu_kv_cache_usage_pct: 0.3769,
      total_generation_tokens: 394088,
      server_gpu_cache_hit_rate: 0.9632570839675021,
      server_cache_hit_rate_source: 'trace_counters',
      server_metrics_ingest_version: 1,
      server_external_cache_hit_rate: 0,
    },
  },
  {
    id: 440550,
    run: 33351746542,
    attempt: 2,
    sourceAttempt: 1,
    old: 1570,
    config: 2313,
    conc: 1,
    bmk: 9745050622,
    trace: 9745051195,
    bmkHash: '150cb2b42e8c2221f99bec3a6d70ec43807a8f6d91ef8a906e180da443725a58',
    traceHash: '6370fd0f6629dec91ca3f46b7ec70fa1dfdbc3ebd27ce2145317e8a708dc6e18',
    csvHash: 'b06fcf8ea25330485d3f15969a3e20b80a3c0abe9360bb64b3d5ee1ee549050c',
    dir: '2026-08-31/Run_Sweep_-_perf_agentx___retune_Kimi-K3_FP4_MI355X_vLLM_agentic_MTP_recipe_33351746542',
    key: 'kimik3_tp8_conc1_kvnone_spec-mtp_fp4_vllm_tp8-pp1-dcp1-pcp1-ep1-dpafalse_disagg-false_spec-mtp_conc1_mi355x-amds_06_recipe-571fe4cf6eea0d18',
    backend: null,
    n: 184,
    input: 34980798,
    output: 292725,
    rawInput: 38962280,
    rawOutput: 292737,
    total: 196,
    framework: 'vllm',
    offload: 'off',
    pin: '16634157adac9a1903b245e92a337c5812a28d91b0ce5ca8e0665341d276a778',
    before: {
      total_prompt_tokens: 38962280,
      gpu_kv_cache_usage_pct: 0.1443,
      server_cache_incomplete: 1,
      total_generation_tokens: 292737,
      server_metrics_ingest_version: 1,
      server_token_coverage_mismatch: 1,
    },
  },
  {
    id: 440926,
    run: 33219853877,
    attempt: 2,
    sourceAttempt: 2,
    old: 1734,
    config: 2386,
    conc: 20,
    bmk: 9708827133,
    trace: 9708828706,
    bmkHash: 'dfd521fe41dd8eb93c69afc8f628ec75072c5fba3f7eb7ae1b007fc5602da128',
    traceHash: '93813df7a1a81b501faca760b7ab5c3630d11ebce02cb592cce0c954940d291b',
    csvHash: '820799b83f35c1bd8e082840d13c8380a34208bf96c790ca27737f203f098c24',
    dir: '2026-08-28/Run_Sweep_-_Refresh_MiniMax_M3_B200_TRT-LLM_AgentX_metrics_33219853877',
    key: 'minimaxm3_tp4_conc20_kvdram-native_spec-mtp_fp4_trt_tp4-pp1-dcp1-pcp1-ep1-dpafalse_disagg-false_spec-mtp_conc20_b200-nscale-slurm_00_recipe-fec2b0b42d683fa6',
    backend: 'native',
    n: 3038,
    input: 484606540,
    output: 3186209,
    rawInput: 484606540,
    rawOutput: 3186209,
    total: 3264,
    framework: 'trt',
    offload: 'on',
    pin: '4a4aeb45c6ed89531a0aa9f18fb18721f0d0c4842ef70e22ec0b7455ef301d70',
    before: {
      total_prompt_tokens: 484606540,
      gpu_kv_cache_usage_pct: 0.7197,
      total_generation_tokens: 3066781,
      server_gpu_cache_hit_rate: 0.9731945200649447,
      server_metrics_ingest_version: 1,
    },
  },
  {
    id: 442893,
    run: 35683233478,
    attempt: 2,
    sourceAttempt: 1,
    old: 2796,
    config: 2658,
    conc: 2,
    bmk: 10693536521,
    trace: 10693641283,
    bmkHash: 'a9d5ded3059673438d1be3bb84a3b7bb9dd5dfd388916dd265f856130e3509bf',
    traceHash: '6c3c3d12a2960d6aac2a3533acdf0a0de55fa3db675a99d452706e5899d104a3',
    csvHash: '75ebeadd2330f5a5e347802b9350e6bbe25fb4e412a56ed76dd47b08d0289fe4',
    dir: '2026-09-22/Run_Sweep_-__B200__SGLang__AgentX__Improve_DeepSeek_V4_1_Flash_performance_35683233478',
    key: 'dsv41flash_tp2_conc2_kvnone_spec-mtp_fp4_sglang_tp2-pp1-dcp1-pcp1-ep2-dpafalse_disagg-false_spec-mt-61af342f59d2bbc4b4be',
    backend: null,
    n: 423,
    input: 83626155,
    output: 638017,
    rawInput: 83626155,
    rawOutput: 638017,
    total: 445,
    framework: 'sglang',
    offload: 'off',
    pin: '5fa31c6a681bebad65cc07361f3a4bbe8462378ba4b78db813f4d565e02cff4d',
    before: {
      total_prompt_tokens: 85421070,
      gpu_kv_cache_usage_pct: 0.1,
      total_generation_tokens: 668260,
      server_gpu_cache_hit_rate: 0.9695691238707265,
      server_cache_hit_rate_source: 'trace_counters',
      server_metrics_ingest_version: 1,
    },
  },
  {
    id: 444517,
    run: 37809542821,
    attempt: 5,
    sourceAttempt: 2,
    old: 3658,
    config: 2313,
    conc: 14,
    bmk: 11601140649,
    trace: 11600518893,
    bmkHash: 'a296b512675ace8f19da1521ca5f69b9a0ba4bb23467ba680f2a5c835819638d',
    traceHash: '394075dd411670471e68284adaf058c44e3d6b059fceb78365a9aa397eeb5503',
    csvHash: 'b7296f012bd9c098a4c4c3a4c5aca2df321fcc571db0e061f9a0c8323bcb3b4b',
    dir: '2026-10-08/Run_Sweep_-__AMD__MI355X__Kimi-K3_vLLM_AgentX_nightly_81198e97_with_dcp8_c1-c48_sweep____AMD__MI355X_37809542821',
    key: 'kimik3_tp8_conc14_kvdram-vllm-simple_spec-mtp_fp4_vllm_tp8-pp1-dcp8-pcp1-ep1-dpafalse_disagg-false_-4d97712d04879177e608',
    backend: 'vllm-simple',
    n: 1671,
    input: 209739593,
    output: 1702625,
    rawInput: 242518566,
    rawOutput: 1722086,
    total: 1828,
    framework: 'vllm',
    offload: 'on',
    pin: 'c571dfc672d4c5f704fb0f2ef53391b087236a9789630dd46a764815eb4feea1',
    before: {
      total_prompt_tokens: 242518566,
      gpu_kv_cache_usage_pct: 0.019,
      server_cache_incomplete: 1,
      total_generation_tokens: 1722086,
      server_metrics_ingest_version: 1,
      server_token_coverage_mismatch: 1,
    },
  },
  {
    id: 444916,
    run: 36425419107,
    attempt: 3,
    sourceAttempt: 3,
    old: 3797,
    config: 2815,
    conc: 32,
    bmk: 11092304949,
    trace: 11092647256,
    bmkHash: '113cf89286ff95e60f2464be69de299fd6f9fb5a583837134476c42600b7fab2',
    traceHash: '207500a11f1eeb59ee129393299a317139e3f32e2d8c4572ba4e3b25f2a910d5',
    csvHash: 'a2db79f71d830db3e2fae78348a1fe04364df6afeab80d59e76b1afe481a1748',
    dir: '2026-09-28/Run_Sweep_-_config__add_GB200_DSpark_AgentX_recipes___添加_GB200_DSpark_AgentX_配置_36425419107',
    key: 'dsv4_p1x8ep8dpa_d1x8ep8dpa_conc32_fp4_dynamo-vllm_prefill-tp8-pp1-dcp1-pcp1-ep8-dptrue-nw1_decode-t-81f6b87f22f924821544',
    backend: null,
    n: 4218,
    input: 717537190,
    output: 4347870,
    rawInput: 785865917,
    rawOutput: 4355565,
    total: 4587,
    framework: 'dynamo-vllm',
    offload: 'off',
    pin: '95226ea8dceab881e85958978c19f466d6473590a143cfb2301089c46c3f4378',
    before: {
      total_prompt_tokens: 785865917,
      gpu_kv_cache_usage_pct: 0.5496,
      server_cache_incomplete: 1,
      total_generation_tokens: 4355565,
      server_metrics_ingest_version: 1,
      server_token_coverage_mismatch: 1,
    },
  },
] as const;
const scope = points.map((p) => p.id).join(',');

type Point = (typeof points)[number];
const sha = (b: Buffer) => createHash('sha256').update(b).digest('hex');
function releaseBuffers() {
  (globalThis as { Bun?: { gc: (force: boolean) => void } }).Bun?.gc(true);
}
export function checkScope(args: string[], url: string, identity: string) {
  const correct = args[0] === '--correct-producer-br-dry-hill-aib9iap4';
  assert.deepEqual(
    args,
    correct
      ? ['--correct-producer-br-dry-hill-aib9iap4', '--points=440926']
      : ['--relink-br-dry-hill-aib9iap4', '--points=registered'],
  );
  assert.equal(
    sha(Buffer.from(JSON.stringify(points))),
    'bd8b73f500e967fa30ea5d1e1c68a99037d1f41358cea0ebe19262e65f00dc54',
  );
  checkReviewUrl(url, identity);
  return correct;
}

export function exactTotal(mean: number, n: number, total: number) {
  // Five-decimal BMK means bound the original integer to a singleton.
  assert.ok(Number.isSafeInteger(n) && n > 0 && n < 100000 && Number.isSafeInteger(total));
  assert.ok(Math.abs(mean * n - total) <= n * 0.000005 + 1e-6);
}

async function archive(p: Point, bmk: boolean) {
  assert.ok(p.dir.endsWith(`_${p.run}`));
  const name = `${bmk ? 'bmk_' : ''}agentic_${p.key}_${bmk ? p.bmk : p.trace}.zip`;
  const res = await fetch(
    `https://storage.googleapis.com/inferencemax-gha-backup/${p.dir}/artifacts/${name}`,
    { redirect: 'error' },
  );
  assert.ok(res.ok, `Archive HTTP ${res.status}`);
  const data = Buffer.from(await res.arrayBuffer());
  assert.equal(sha(data), bmk ? p.bmkHash : p.traceHash);
  return new AdmZip(data);
}

const verified = { server_metrics_ingest_version: 1, server_counter_pair_verified: 1 };
const held = { ...verified, server_cache_incomplete: 1 };
function pair(
  total_prompt_tokens: number,
  total_generation_tokens: number,
  gpu_kv_cache_usage_pct: number,
) {
  return { ...held, total_prompt_tokens, total_generation_tokens, gpu_kv_cache_usage_pct };
}
const expected = {
  440550: {
    server_token_coverage_mismatch: 1,
    total_prompt_tokens: 38962280,
    total_generation_tokens: 292737,
    gpu_kv_cache_usage_pct: 0.1443,
    server_metrics_ingest_version: 1,
    server_cache_incomplete: 1,
    server_response_prompt_tokens: 34980798,
    server_response_generation_tokens: 292725,
    server_response_requests: 184,
  },
  440926: {
    total_prompt_tokens: 484606540,
    total_generation_tokens: 3186209,
    server_cache_incomplete: 1,
    server_token_coverage_mismatch: 1,
    gpu_kv_cache_usage_pct: 0.7305,
    server_metrics_ingest_version: 1,
    server_response_prompt_tokens: 484606540,
    server_response_generation_tokens: 3186209,
    server_response_requests: 3038,
  },
  442893: {
    ...verified,
    total_prompt_tokens: 83626155,
    total_generation_tokens: 638017,
    gpu_kv_cache_usage_pct: 0.1,
    server_gpu_cache_hit_rate: 0.971323289944396,
    server_cache_hit_rate_source: 'trace_counters',
  },
  444517: {
    server_token_coverage_mismatch: 1,
    total_prompt_tokens: 242518566,
    total_generation_tokens: 1722086,
    gpu_kv_cache_usage_pct: 0.2412,
    server_metrics_ingest_version: 1,
    server_cache_incomplete: 1,
    server_response_prompt_tokens: 209739593,
    server_response_generation_tokens: 1702625,
    server_response_requests: 1671,
  },
  444916: {
    server_token_coverage_mismatch: 1,
    total_prompt_tokens: 785865917,
    total_generation_tokens: 4355565,
    gpu_kv_cache_usage_pct: 0.3567,
    server_metrics_ingest_version: 1,
    server_cache_incomplete: 1,
    server_response_prompt_tokens: 717537190,
    server_response_generation_tokens: 4347870,
    server_response_requests: 4218,
  },
  438947: {
    ...verified,
    total_prompt_tokens: 47550388,
    total_generation_tokens: 483232,
    gpu_kv_cache_usage_pct: 0.15,
    server_gpu_cache_hit_rate: 0.911633865111679,
    server_cache_hit_rate_source: 'trace_counters',
  },
  439242: { ...pair(55129621, 426715, 1), server_warmup_requests_excluded: 177 },
  439262: pair(153697168, 1200374, 0.6521),
  439273: pair(687220604, 5894682, 0.694),
  439959: pair(1352699701, 11680498, 0.6435),
  440062: {
    total_prompt_tokens: 112439468,
    total_generation_tokens: 704779,
    gpu_kv_cache_usage_pct: 0.9305,
    server_token_coverage_mismatch: 1,
    server_response_prompt_tokens: 95473424,
    server_response_generation_tokens: 726690,
    server_response_requests: 842,
    server_cache_incomplete: 1,
    server_metrics_ingest_version: 1,
  },
  440241: pair(159650171, 1233692, 0.649),
  440242: pair(88186718, 664745, 0.4912),
  440243: pair(1625937032, 13128057, 0.8417),
  440244: {
    ...verified,
    total_prompt_tokens: 48711931,
    total_generation_tokens: 398906,
    gpu_kv_cache_usage_pct: 0.3769,
    server_gpu_cache_hit_rate: 0.9635119125380581,
    server_external_cache_hit_rate: 0,
    server_cache_hit_rate_source: 'trace_counters',
  },
};
function serverFields(metrics: Record<string, number>) {
  return Object.fromEntries(
    Object.entries(metrics).filter(
      ([key]) =>
        (key.startsWith('server_') && key !== 'server_kv_ingest_version') ||
        ['total_prompt_tokens', 'total_generation_tokens', 'gpu_kv_cache_usage_pct'].includes(key),
    ),
  );
}

// A generation-only scrape cannot replace one side of the source attempt's
// pair. Retain producer observations without upgrading their public status.
export function holdPartialPair(
  metrics: Record<string, number>,
  producer: { rawInput: number; rawOutput: number },
) {
  assert.ok(!metrics.server_counter_pair_verified);
  Object.assign(metrics, {
    total_prompt_tokens: producer.rawInput,
    total_generation_tokens: producer.rawOutput,
    server_cache_incomplete: 1,
    server_token_coverage_mismatch: 1,
  });
}

async function prepare(p: Point) {
  const bmk = await archive(p, true);
  const bytes = bmk.readFile(`${p.key}${p.id === 444916 ? '_conc32' : ''}.json`);
  assert.ok(bytes);
  const raw = JSON.parse(bytes.toString());
  assert.equal(raw.conc, p.conc);
  const mapped = mapBenchmarkRow(raw, createSkipTracker(), null, p.run);
  assert.ok(mapped && mapped.benchmarkType === 'agentic_traces');
  const { config } = mapped;
  assert.equal(config.framework, p.framework);
  assert.equal(mapped.offloadMode, p.offload);
  assert.equal(raw.kv_offload_backend?.name ?? null, p.backend);
  assert.equal(raw.num_requests_successful, p.n);
  assert.equal(raw.num_requests_total, p.total);
  assert.equal(raw.server_metrics.tokens.prompt_total, p.rawInput);
  assert.equal(raw.server_metrics.tokens.generation_total, p.rawOutput);
  assert.equal(mapped.metrics.total_prompt_tokens, p.rawInput);
  assert.equal(mapped.metrics.total_generation_tokens, p.rawOutput);
  const input = raw.request_metrics.tokens.input.mean,
    output = raw.request_metrics.tokens.output_actual.mean;
  exactTotal(input, p.n, p.input);
  exactTotal(output, p.n, p.output);
  const zip = await archive(p, false);
  const prefix = p.id === 444916 ? 'conc_32/' : '';
  const profile = zip.readFile(`${prefix}aiperf_artifacts/profile_export.jsonl`);
  assert.ok(profile);
  const lines = profile.toString().trim().split('\n');
  assert.equal(lines.length, p.total);
  const usage = completedUsageAccumulator(p.n);
  for (const line of lines) usage.add(line);
  assert.deepEqual(usage.result(), {
    server_response_prompt_tokens: p.input,
    server_response_generation_tokens: p.output,
    server_response_requests: p.n,
  });
  const metrics: Record<string, number> = {
    total_prompt_tokens: mapped.metrics.total_prompt_tokens,
    total_generation_tokens: mapped.metrics.total_generation_tokens,
    total_requests_completed: p.n,
    mean_input_tokens: input,
    mean_output_tokens_actual: output,
  };
  const t = await prepareReviewTrace(
    zip,
    p,
    {
      ...clientCoverage(raw, metrics),
      framework: config.framework,
      disagg: config.disagg,
    },
    prefix,
  );
  const candidate = applyAgentxScrape(
    { metrics, benchmarkType: 'agentic_traces', config },
    raw,
    t.serverMetricsCsv,
  );
  await processAgentxProfile(metrics, candidate, lines);
  if (p.id === 440926 || p.id === 444916) holdPartialPair(metrics, p);
  const patch = serverFields(metrics);
  assert.deepEqual(patch, expected[p.id]);
  assert.equal(sha(t.serverMetricsCsv), p.csvHash);
  return {
    p,
    t,
    patch,
    input,
    output,
    image: mapped.image,
    recipe: raw.recipe_fingerprint ?? null,
    config,
  };
}

const view = (metrics: Record<string, number>) =>
  publicServerEvidence({ benchmark_type: 'agentic_traces', metrics });

async function correctProducer(url: string) {
  const point = points.find((p) => p.id === 440926);
  assert.ok(point);
  // Revalidate both original GitHub artifact digests and the response ledger
  // before opening a connection. Do not insert or relink any replay.
  const { patch, t } = await prepare(point);
  assert.equal(patch.total_generation_tokens, 3186209);
  const sql = createAdminSql({ url, max: 1 });
  try {
    await sql.begin(async (tx) => {
      const [session] =
        await tx`select current_database() db,current_setting('neon.branch_id') br,current_setting('neon.endpoint_id') ep`;
      checkSession(session);
      const [row] = await tx`
        select b.metrics,encode(sha256(convert_to(to_jsonb(b)::text,'UTF8')),'hex') prior_hash,
          encode(sha256(a.server_metrics_csv),'hex') csv,encode(sha256(a.profile_export_jsonl_gz),'hex') profile,
          encode(sha256(a.server_metrics_json_gz),'hex') server_json
        from benchmark_results b join workflow_runs w on w.id=b.workflow_run_id
        join agentic_trace_replay a on a.id=b.trace_replay_id join agentic_trace_replay o on o.id=1734
        where b.id=440926 and a.id=8056 and b.config_id=2386 and b.conc=20
          and w.github_run_id=33219853877 and w.run_attempt=2 and b.benchmark_type='agentic_traces'
          and b.recipe_fingerprint='fec2b0b42d683fa672fa03ac7d52d592ebe7133033ec3dff05683030c0d579c0'
          and encode(sha256(o.server_metrics_csv),'hex')='75f96ac3bae8150f3846114f246dc4f9befebfc28c14b367c0bbdc843b70ed94'
          and encode(sha256(o.profile_export_jsonl_gz),'hex')='0e43afae6eb4397f96ecf1d57141b1ef970d414a7ee559fce1b2c0fbe2fd4374'
          and encode(sha256(o.server_metrics_json_gz),'hex')='608497d4549225d232e1d37b3a1c2823c411ee2003572276f86a8c5c3522df0a'
        for update of b for share of a,o,w`;
      assert.ok(row);
      assert.equal(
        row.prior_hash,
        'f827f147f352b5311dc89d525cc5208b1798095db3e4a9176801280b435fed12',
      );
      assert.equal(row.csv, point.csvHash);
      assert.equal(row.profile, '537543e440c247d1d8f11592d3f2830491ce39f634dea164bea9b5ee01e7463f');
      assert.equal(
        row.server_json,
        'f6b56fed5581f33ae7e6078519918f2c6a21c4962de6cfd5fed8c884d3ba0cd8',
      );
      assert.equal(row.profile, sha(t.profileGz));
      assert.equal(row.server_json, sha(t.serverMetricsJsonGz));
      assert.deepEqual(serverFields(row.metrics), { ...patch, total_generation_tokens: 3066781 });
      const changed = await tx`
        update benchmark_results b set metrics=jsonb_set(metrics,'{total_generation_tokens}','3186209'::jsonb,false)
        where id=440926 and trace_replay_id=8056 and metrics->>'total_generation_tokens'='3066781'
        returning metrics,encode(sha256(convert_to(to_jsonb(b)::text,'UTF8')),'hex') after_hash`;
      assert.equal(changed.length, 1);
      assert.equal(
        changed[0]?.after_hash,
        'e62f692fa2d9a1293c70b92999366873e6293adee91f7f8cd1755b1d8e0defe3',
      );
      assert.deepEqual(view(changed[0]!.metrics), view(row.metrics));
    });
    console.log('Corrected only the withheld producer generation on 440926, trace 8056');
  } finally {
    await sql.end();
  }
}

async function main(args: string[]) {
  const checkOnly = args.length === 1 && args[0] === '--check-archives';
  const url = checkOnly ? '' : (process.env.REVIEW_CHILD_URL ?? '');
  if (!checkOnly && checkScope(args, url, process.env.REVIEW_CHILD_IDENTITY ?? ''))
    return correctProducer(url);
  const dir = await mkdtemp(join(tmpdir(), 'review-relink-'));
  try {
    const prepared: Awaited<ReturnType<typeof stage>>[] = [];
    for (const p of checkOnly ? points.toReversed() : points) {
      prepared.push(await stage(p, dir));
      releaseBuffers();
    }
    if (checkOnly) return;
    const sql = createAdminSql({ url, max: 1 });
    try {
      await sql.begin(async (tx) => {
        const [session] =
          await tx`select current_database() db,current_setting('neon.branch_id') br,current_setting('neon.endpoint_id') ep`;
        checkSession(session);
        const before = new Map<number, string>();
        for (const { p, image, recipe, input, output, config } of prepared) {
          // Pin the full original config, non-metric benchmark, client counts and old replay digests.
          const [row] = await tx`
          select b.metrics,encode(sha256(a.server_metrics_csv),'hex') old_csv,md5((to_jsonb(b)-'metrics'-'trace_replay_id')::text) unchanged,
            encode(sha256(convert_to(jsonb_build_array(to_jsonb(b)-'metrics',to_jsonb(c),w.github_run_id,w.run_attempt,
            b.metrics->'total_requests_completed',b.metrics->'mean_input_tokens',b.metrics->'mean_output_tokens_actual',
            encode(sha256(a.server_metrics_csv),'hex'),encode(sha256(a.server_metrics_json_gz),'hex'),
            coalesce(a.profile_export_sha256,encode(sha256(a.profile_export_jsonl_gz),'hex')))::text,'UTF8')),'hex') pin
          from benchmark_results b join configs c on c.id=b.config_id join workflow_runs w on w.id=b.workflow_run_id
          join agentic_trace_replay a on a.id=b.trace_replay_id
          where b.id=${p.id} and a.id=${p.old} and c.id=${p.config} and b.conc=${p.conc}
            and w.github_run_id=${p.run} and w.run_attempt=${p.attempt} and b.benchmark_type='agentic_traces'
            and b.image=${image} and b.recipe_fingerprint is not distinct from ${recipe}
            and c.model=${config.model} and c.framework=${p.framework} and c.precision=${config.precision}
            and c.hardware=${config.hardware} and c.spec_method=${config.specMethod}
            and c.prefill_tp=${config.prefillTp} and c.decode_tp=${config.decodeTp}
            and c.prefill_ep=${config.prefillEp} and c.decode_ep=${config.decodeEp}
            and c.prefill_dp_attention=${config.prefillDpAttn} and c.decode_dp_attention=${config.decodeDpAttn}
            and c.prefill_num_workers=${config.prefillNumWorkers} and c.decode_num_workers=${config.decodeNumWorkers}
            and c.disagg=${config.disagg} and b.offload_mode=${p.offload}
          for update of b for share of a,c,w`;
          assert.ok(row && row.pin === p.pin, `Wrong original point ${p.id}`);
          assert.notEqual(row.old_csv, p.csvHash);
          assert.equal(row.metrics.total_requests_completed, p.n);
          assert.equal(row.metrics.mean_input_tokens, input);
          assert.equal(row.metrics.mean_output_tokens_actual, output);
          assert.deepEqual(serverFields(row.metrics), {
            ...p.before,
            ...(Object.hasOwn(row.metrics, 'server_trace_identity_mismatch')
              ? { server_trace_identity_mismatch: 1 }
              : {}),
          });
          before.set(p.id, row.unchanged);
        }
        for (const { p, file, digest: stagedHash, patch } of prepared) {
          releaseBuffers();
          const t = await unstage(file, stagedHash);
          const trace = await insertReviewTrace(tx, t);
          const removed = ['server_trace_identity_mismatch', 'server_token_coverage_mismatch'];
          if (p.id === 440926) removed.push('server_gpu_cache_hit_rate');
          const touched = [...removed, ...Object.keys(patch)];
          // The old replay (including any other owner's data) is never updated or deleted.
          const changed = await tx`
          with prior as materialized (select id,metrics from benchmark_results where id=${p.id} and trace_replay_id=${p.old})
          update benchmark_results b set trace_replay_id=${trace.id},
            metrics=(prior.metrics-${removed}::text[])||${tx.json(patch)}
          from prior where b.id=prior.id and b.trace_replay_id=${p.old}
          returning b.metrics,md5((to_jsonb(b)-'metrics'-'trace_replay_id')::text) unchanged,
            (b.metrics-${touched}::text[])=(prior.metrics-${touched}::text[]) preserved`;
          assert.equal(changed.length, 1);
          assert.equal(changed[0]?.unchanged, before.get(p.id));
          assert.equal(changed[0]?.preserved, true);
          assert.deepEqual(serverFields(changed[0]!.metrics), patch);
          const [after] = await tx`select encode(sha256(a.server_metrics_csv),'hex') csv,
          encode(sha256(a.server_metrics_json_gz),'hex') metrics from benchmark_results b
          join agentic_trace_replay a on b.trace_replay_id=a.id where b.id=${p.id} and a.id=${trace.id}
          and exists(select 1 from agentic_trace_replay where id=${p.old})`;
          assert.equal(after?.csv, sha(t.serverMetricsCsv));
          assert.equal(after?.metrics, sha(t.serverMetricsJsonGz));
          const digest = createHash('sha256');
          for await (const part of readTraceProfileChunks(tx, trace.id)) digest.update(part);
          assert.equal(digest.digest('hex'), sha(t.profileGz));
        }
      });
      console.log(`Relinked review child points ${scope}`);
    } finally {
      await sql.end();
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

async function stage(p: Point, dir: string) {
  const { t, ...metadata } = await prepare(p);
  const file = join(dir, String(p.id));
  const bytes = serialize(t);
  const digest = sha(bytes);
  await writeFile(file, bytes, { mode: 0o600, flag: 'wx' });
  const restored = await unstage(file, digest);
  for (const key of ['serverMetricsCsv', 'serverMetricsJsonGz', 'profileGz'] as const) {
    assert.ok(Buffer.isBuffer(restored[key]) && restored[key].equals(t[key]));
  }
  return { ...metadata, file, digest };
}

async function unstage(file: string, digest: string) {
  const bytes = await readFile(file);
  assert.equal(sha(bytes), digest);
  return deserialize(bytes) as Awaited<ReturnType<typeof prepareReviewTrace>>;
}

if (import.meta.main)
  main(process.argv.slice(2)).catch((error: unknown) => {
    console.error(error instanceof assert.AssertionError ? error.message : 'Child relink failed');
    process.exitCode = 1;
  });
