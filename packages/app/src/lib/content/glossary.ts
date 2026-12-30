import { acceleratorEntries } from './glossary-accelerators';

export const GLOSSARY_CATEGORIES = [
  'Benchmark metrics',
  'Serving',
  'Agentic inference',
  'Parallelism',
  'Hardware',
  'Numerical precision',
  'Model architecture',
  'Software',
] as const;

export type GlossaryCategory = (typeof GLOSSARY_CATEGORIES)[number];

export interface GlossaryEntry {
  slug: string;
  term: string;
  abbreviation?: string;
  /** Spelled-out name shown in the search title when the term is itself an acronym. */
  expansion?: string;
  aliases?: readonly string[];
  category: GlossaryCategory;
  plainEnglish: string;
  definition: string;
  explanation: string;
  significance: string;
  benchmarkContext: string;
  measurement?: {
    label: string;
    value: string;
  };
  figure?: GlossaryFigure;
  relatedTerms: readonly string[];
  articleSlugs: readonly string[];
}

/** One image in a glossary figure. */
export interface GlossaryFigureImage {
  /** Path under `public/`. */
  src: string;
  width: number;
  height: number;
  alt: string;
}

/**
 * Images shown side by side, at equal height, under the technical definition.
 * `caption` accepts inline `[label](https://…)` links.
 */
export interface GlossaryFigure {
  images: readonly GlossaryFigureImage[];
  caption: string;
}

const INFERENCEMAX = 'inferencemax-open-source-inference-benchmarking';
const INFERENCEX_V2 = 'inferencex-v2-nvidia-blackwell-vs-amd-vs-hopper';
const DEEPSEEK_V4 = 'deepseekv4-16t-day-0-to-day-43-performance';
const GB200_R1 = 'gb200-nvl72-vs-b200-disagg-deepseek-r1-fp4-dynamo-trt';
const GB300_DSV4 = 'gb300-nvl72-vs-gb200-nvl72-dsv4-pro-vllm-fp4';
const GB200_KIMI = 'gb200-nvl72-kimi-k2-5-vllm-wide-ep-3x-vs-b200';
const MI355X_KIMI = 'mi355x-kimi-k2-5-vllm-aiter-7x-speedup';
const MI355X_DSV4 = 'mi355x-deepseek-v4-pro-sglang-110x-in-26-days';
const MI355X_GLM5 = 'mi355x-glm5-fp8-sglang-40-cheaper-than-b200';
const MI355X_QWEN = 'mi355x-qwen3-5-sglang-v0-5-12-up-to-17x';
const B200_GLM5 = 'b200-glm5-nvfp4-vs-h200-fp8-3-6x-perf-per-dollar';
const B200_MINIMAX = 'b200-minimax-m2-5-vllm-nvfp4-vs-h100-fp8-perf-per-dollar';
const B200_KIMI = 'b200-nvfp4-vs-h200-int4-kimi-k2-vllm-perf-per-dollar';
const SGLANG_056 = 'sglang-0-5-6-b200-deepseek-r1-fp4-up-to-1-8x';
const VR_RUBIN = 'vera-rubin-nvl72-vs-gb200-nvl72-inference';
const VR_RUBIN_AGENTIC = 'vera-rubin-nvl72-agentic-inference';
const KIMI_K3 = 'kimi-k3-the-manos-the-mythos-the';
const TILERT = 'ultra-high-interactivity-on-nvidia';
const AGENT_BENCHMARK = 'agentic-benchmark-agent-benchmark-guide';
const AGENTIC_WORKLOADS = 'brief-overview-of-agentic-workloads';
const AGENTX_V3 = 'agentx-inferencexv3-does-cuda-moat';
const AGENTX_DSV4_MI355X_B200 = 'deepseek-v4-pro-agentx-mi355x-vs-b200-august';
const AGENTX_DSV4_B200_B300 = 'deepseek-v4-pro-agentx-b200-vs-b300-kv-working-set';
const AGENTX_DSV4_GB200_GB300 = 'deepseek-v4-pro-agentx-gb200-vs-gb300-disagg';
const AGENTX_K3_ATOM = 'kimi-k3-agentx-mi355x-atom-vs-gb300-nvl72';
const AGENTX_M3_TRT = 'minimax-m3-agentx-b300-trtllm-tp2-vs-the-field';
const AGENTX_M3_RACK = 'minimax-m3-agentx-b200-b300-vs-rack-scale';
const AGENTX_QWEN_SGLANG = 'qwen3-5-397b-agentx-nvidia-vs-amd-sglang';
const AGENTX_QWEN_B300 = 'qwen3-5-397b-agentx-b300-fp4-vs-h100';
const AGENTX_GLM_SGLANG = 'glm-5-3-agentx-nvidia-vs-amd-sglang-150-toks';
const AGENTX_GLM_ATOM = 'glm-5-3-agentx-mi355x-atom-vs-gb300-nvl72';
const JALAPENO = 'openai-jalapeno-better-than-nvidia';
const TPU_IRONWOOD = 'tpu-inferencex-full-steam';
const TPU_AGENTX = 'tpu-strikes-the-king';
const ENGRAM = 'engrams-embedding-entendre-codesign';

const entries = [
  ...acceleratorEntries,
  {
    slug: 'decode-megakernel',
    term: 'Decode megakernel',
    aliases: ['megakernel', 'whole-model kernel', 'MonoKernel'],
    category: 'Software',
    plainEnglish:
      'A decode megakernel combines many operations across model layers into a long-running device program, reducing gaps between launches while overlapping weight transfers with computation.',
    definition:
      'A decode megakernel fuses a substantial part of the model forward pass across operations or layers, with explicit scheduling of computation, data movement, and sometimes collectives.',
    explanation:
      'Conventional execution launches many separate kernels for attention, projections, expert routing, and other operations. A megakernel can prefetch the next layer’s weights while computing the current layer. Implementations differ in how much they fuse; the name does not guarantee that every operation, communication step, or request runs in one launch. Engine scheduling and prefix-cache management can remain outside the fused forward path.',
    significance:
      'At low concurrency, short operations may leave the accelerator idle between launches. Reducing those gaps can improve interactivity, but long-context attention, prefill, cache transfers, and high-concurrency throughput still need separate measurement.',
    benchmarkContext:
      'The November 2026 TPU AgentX article describes SGLang and vLLM megakernel paths and AMD’s MonoKernel. Inferact integrates its fused forward path with vLLM scheduling and KV transfer; these results do not imply that the full serving system is a single kernel.',
    relatedTerms: [
      'kernel-launch-overhead',
      'kernel-fusion',
      'double-buffering',
      'decode',
      'torchtpu',
    ],
    articleSlugs: [TPU_AGENTX, TILERT],
  },
  {
    slug: 'kernel-launch-overhead',
    term: 'Kernel launch overhead',
    aliases: ['launch latency', 'kernel dispatch overhead', 'launch-bound execution'],
    category: 'Software',
    plainEnglish:
      'Kernel launch overhead is the work needed to dispatch device operations; when operations are short, dispatch gaps can take a noticeable share of a decode step.',
    definition:
      'Kernel launch overhead is the host and runtime cost of submitting device work, together with dispatch-related delays that can leave gaps between useful device operations.',
    explanation:
      'A CPU-side launch duration is not automatically equal to accelerator idle time because dispatch and execution may overlap. A timeline distinguishes submission work, synchronization, dependency stalls, and actual device gaps. Graph replay and fusion reduce different parts of this overhead. Neither technique eliminates the need to launch work or makes memory transfers and collectives free.',
    significance:
      'Low-batch decode can be launch-bound even when peak compute capability is high. Counting launches alone cannot establish speedup: the remaining kernels may take longer, and the critical path can move to memory or communication.',
    benchmarkContext:
      'The TPU article contrasts conventional decode with megakernels and cites an AMD reduction in launch count. Treat that count and the reported speedup as properties of the named model and recipe, not as a universal conversion between launches and tokens per second.',
    relatedTerms: ['decode-megakernel', 'kernel-fusion', 'cuda-graphs', 'interactivity'],
    articleSlugs: [TPU_AGENTX, TILERT],
  },
  {
    slug: 'decode-context-parallelism',
    term: 'Decode context parallelism',
    abbreviation: 'DCP',
    aliases: ['DCP', 'KV sequence sharding'],
    category: 'Parallelism',
    plainEnglish:
      'Decode context parallelism spreads a sequence’s KV cache across ranks, so each rank reads part of the history and their partial attention results are combined.',
    definition:
      'Decode context parallelism shards attention KV state along the sequence dimension and merges partial attention outputs with their normalization statistics across the participating ranks.',
    explanation:
      'This can reduce KV duplication when tensor parallelism has more ranks than independently shardable KV heads, especially with MLA’s shared latent cache. Each rank attends to its local token slice, and a numerically correct merge combines the results. The name describes its usual motivation, not a decode-only restriction: an implementation can use the same sharded cache during prefill.',
    significance:
      'Sharding increases effective KV capacity and distributes cache reads, but adds communication and merge work. The best degree depends on context length, attention structure, topology, and the engine’s supported combinations with tensor and prefill context parallelism.',
    benchmarkContext:
      'The TPU AgentX article explains DCP for GLM and Kimi K3. K3 uses the sharded layout during prefill too, avoiding the assumption that a DCP label means the prefill cache is replicated. Compare actual rank groups and cache layouts, not just the acronym.',
    relatedTerms: [
      'context-parallelism',
      'prefill-context-parallelism',
      'kv-head-replication',
      'multi-head-latent-attention',
    ],
    articleSlugs: [TPU_AGENTX, AGENTX_V3],
  },
  {
    slug: 'prefill-context-parallelism',
    term: 'Prefill context parallelism',
    abbreviation: 'PCP',
    aliases: ['PCP', 'prefill sequence splitting'],
    category: 'Parallelism',
    plainEnglish:
      'Prefill context parallelism divides a long prompt’s new-token computation across ranks so one accelerator does not have to process the entire prompt alone.',
    definition:
      'Prefill context parallelism distributes query-token computation for a prompt across ranks, exchanging the key and value information needed to preserve the model’s attention semantics.',
    explanation:
      'One implementation gathers keys and values while each rank owns a query chunk; another circulates KV chunks to avoid keeping the complete history on every rank. Causal attention requires load balancing because later queries can attend to more tokens. PCP’s execution partition and DCP’s KV-storage partition are related but distinct, and supported combinations vary across engines and models.',
    significance:
      'PCP can reduce long-prompt processing time, but additional communication, replicated weights, or a different parallel layout may consume capacity needed for KV state. The smallest prefill latency does not necessarily produce the best end-to-end serving configuration.',
    benchmarkContext:
      'The Kimi K3 discussion in the TPU article explains why that recipe used a DCP-sharded cache during prefill instead of its alternative PCP configuration. This is a recipe-specific memory trade-off, not a rule that PCP and DCP can never be combined.',
    relatedTerms: [
      'context-parallelism',
      'decode-context-parallelism',
      'prefill',
      'time-to-first-token',
    ],
    articleSlugs: [TPU_AGENTX, AGENTX_V3],
  },
  {
    slug: 'attention-head-dimension',
    term: 'Attention head dimension',
    aliases: ['head dimension', 'head_dim', 'head dim'],
    category: 'Model architecture',
    plainEnglish:
      'Attention head dimension is the vector width used by an attention head, which affects its arithmetic, cache footprint, and fit to accelerator matrix tiles.',
    definition:
      'An attention head dimension is the feature width of a per-head query, key, or value representation; those widths need not all be equal in every architecture.',
    explanation:
      'Matrix engines compute fixed tile shapes. A kernel may pad, pack, or reshape attention dimensions to fit those tiles. Consequently, a head width smaller than a matrix array can waste work in one layout while a different mapping fills more of the array. Head count, sequence length, precision, sharding, and the query-key versus value dimensions all influence the actual utilization.',
    significance:
      'A dimension favorable for model quality or a GPU kernel may require a different layout on a TPU. Dividing head dimension by array width is not a universal estimate of model throughput or even of every attention matmul’s utilization.',
    benchmarkContext:
      'The TPU AgentX article discusses Muse Spark Open’s head dimension of 64 and the fit of model shapes to TPU matrix hardware. Read that example together with its kernel and layout context rather than turning the dimensional ratio into a whole-model performance prediction.',
    relatedTerms: ['tile-padding', 'mxu', 'systolic-array', 'grouped-query-attention'],
    articleSlugs: [TPU_AGENTX, TPU_IRONWOOD],
  },
  {
    slug: 'hicache',
    term: 'HiCache',
    expansion: 'Hierarchical KV caching',
    aliases: ['SGLang HiCache', 'hierarchical KV cache'],
    category: 'Software',
    plainEnglish:
      'HiCache extends SGLang’s prefix cache beyond accelerator memory, retaining reusable attention state in host memory and optionally a storage backend.',
    definition:
      'HiCache is SGLang’s hierarchical KV-cache system, extending radix-based prefix reuse across accelerator memory, instance-local host memory, and an optional storage tier.',
    explanation:
      'The hierarchy tracks where cached state resides and manages loading, prefetching, and write-back. A host-memory hit still needs a transfer before device computation can reuse the state. Host memory is private to an inference instance; cross-instance reuse requires a storage backend configured for the intended sharing scope. Transfer implementations and supported model state depend on the serving stack.',
    significance:
      'A larger retained prefix cache can reduce repeated prefill in long multi-turn workloads, but transfer latency, bandwidth, and eviction policy determine whether a hit actually improves service time. High hit rate alone is not proof of lower end-to-end latency.',
    benchmarkContext:
      'The TPU article describes SGLang HiCache host-DRAM offload through TPU-Sync for Muse Spark Open at high concurrency. That measured recipe does not imply that every HiCache backend or configuration supports the same accelerator and model combinations.',
    relatedTerms: [
      'sglang',
      'tpu-sync',
      'kv-cache-offload',
      'prefix-cache-hit-rate',
      'mooncake-store',
    ],
    articleSlugs: [TPU_AGENTX, AGENTX_V3],
  },
  {
    slug: 'decode-admission-control',
    term: 'Decode admission control',
    aliases: ['decode concurrency cap', 'decode request limit'],
    category: 'Serving',
    plainEnglish:
      'Decode admission control limits how many requests enter a decode worker, trading faster generation for admitted requests against waiting time for those still queued.',
    definition:
      'Decode admission control is the policy that determines when a request may occupy a decode worker’s active capacity, often using a request-count or resource limit.',
    explanation:
      'A request may wait at the router or engine until an eligible worker has room. A lower cap can reduce the active batch and improve per-user generation speed, while a higher cap can increase throughput through batching. The location of the queue determines which latency interval includes the wait. A router cap is distinct from client concurrency and from a physical KV-memory limit.',
    significance:
      'A fast decode curve can coexist with slow time to first token when requests wait outside the worker. Evaluate admission policies with queueing, TTFT, end-to-end latency, and completed work under the same offered load.',
    benchmarkContext:
      'The TPU article’s llm-d Qwen3.5 comparison varies the number of requests admitted to a decode host. It explicitly discusses the resulting TTFT and end-to-end trade-offs, so its fastest decode point should not be treated as the fastest complete response.',
    relatedTerms: [
      'llm-d',
      'request-queue-depth',
      'queueing-latency',
      'concurrency',
      'end-to-end-latency',
    ],
    articleSlugs: [TPU_AGENTX],
  },
  {
    slug: 'kv-cache-affinity',
    term: 'KV-cache affinity',
    aliases: ['cache affinity', 'session affinity', 'rank-aware routing'],
    category: 'Serving',
    plainEnglish:
      'KV-cache affinity sends related requests back to a worker or rank that already holds their prefix, avoiding unnecessary cache transfers or repeated prefill.',
    definition:
      'KV-cache affinity is a routing preference that preserves locality between a request’s reusable state and the worker or rank chosen to serve it.',
    explanation:
      'A host can contain multiple data-parallel ranks with separate cache ownership. Routing to the correct host alone may therefore miss the useful prefix. A policy can track prefix locations or keep a session attached to its previous worker, while allowing reassignment when the worker is full or unavailable. Affinity is a preference, not a guarantee that state has survived eviction.',
    significance:
      'Locality can improve cache reuse but concentrate load on a subset of workers. A scheduler must balance the saved computation or transfer against queueing, capacity, and failover. Session affinity and general prefix-aware routing overlap without being identical policies.',
    benchmarkContext:
      'The TPU Qwen3.5 article attributes a decode cache-hit improvement to routing to the exact data-parallel rank. It also describes keeping sessions on a decode host unless the host is full, connecting cache locality to admission control.',
    relatedTerms: [
      'kv-aware-routing',
      'prefix-caching',
      'dp-attention',
      'decode-admission-control',
    ],
    articleSlugs: [TPU_AGENTX, AGENTX_V3],
  },
  {
    slug: 'open-loop-benchmark',
    term: 'Open-loop benchmark',
    aliases: ['open-loop load test', 'arrival-driven load'],
    category: 'Benchmark metrics',
    plainEnglish:
      'An open-loop benchmark schedules new requests independently of when earlier requests finish, exposing what happens when arrivals exceed serving capacity.',
    definition:
      'An open-loop benchmark schedules request arrivals from an external rate or timestamp sequence rather than waiting for each client’s previous response.',
    explanation:
      'Arrivals may be evenly spaced, sampled from a distribution, or replayed from timestamps. When service slows, the offered load can continue and the queue can grow. A client-side concurrency cap or backpressure can prevent scheduled arrivals from being dispatched, so the requested rate and actual send rate must be distinguished.',
    significance:
      'This load model exposes overload and queueing that a completion-driven client can hide by sending fewer requests as latency rises. Results depend on arrival burstiness and the duration of the measurement window, as well as the mean rate.',
    benchmarkContext:
      'AgentX uses dependent, closed-loop agent sessions. Do not interpret its client concurrency as an open-loop request rate or compare the two load models without identifying their arrival rules.',
    relatedTerms: ['closed-loop-benchmark', 'request-rate', 'request-queue-depth', 'concurrency'],
    articleSlugs: [AGENT_BENCHMARK, AGENTX_V3],
  },
  {
    slug: 'request-rate',
    term: 'Request rate',
    abbreviation: 'RPS',
    aliases: ['arrival rate', 'offered load', 'requests per second'],
    category: 'Benchmark metrics',
    plainEnglish:
      'Request rate describes how quickly new requests arrive, rather than how many requests are already running or have finished.',
    definition:
      'Request arrival rate is the number of new requests offered or dispatched per unit of time, usually expressed in requests per second.',
    explanation:
      'A configured target rate, the actual client dispatch rate, and the rate observed by the server can differ. Network delays, client limits, and backpressure affect delivery. The same average rate can describe smooth arrivals or sharp bursts, and different prompt lengths can impose very different work at that rate.',
    significance:
      'Arrival rate sets demand; request throughput measures completions. If demand persistently exceeds capacity, requests accumulate, fail, or time out. Comparing only completed throughput can hide this overload and the associated latency.',
    benchmarkContext:
      'Read the workload’s arrival model alongside its sequence lengths and concurrency. AgentX client counts describe active sessions whose requests depend on prior completions and tool pauses; they do not specify a fixed requests-per-second load.',
    measurement: { label: 'Typical unit', value: 'requests per second (requests/s)' },
    relatedTerms: [
      'open-loop-benchmark',
      'request-throughput',
      'concurrency',
      'request-queue-depth',
    ],
    articleSlugs: [AGENT_BENCHMARK, AGENTX_V3],
  },
  {
    slug: 'request-throughput',
    term: 'Request throughput',
    aliases: ['completed requests per second', 'completion rate'],
    category: 'Benchmark metrics',
    plainEnglish:
      'Request throughput counts finished requests per second; token throughput counts how much generated text the system delivers in that time.',
    definition:
      'Request throughput is the number of successfully completed requests divided by the elapsed time in a specified measurement window.',
    explanation:
      'A short response and a long response each count as one completed request. Completion rate therefore changes with the request mix even when token throughput stays similar. Report how failures, timeouts, warmup, and requests crossing the measurement boundary are handled; different window rules change the result.',
    significance:
      'A high completion rate can come from serving shorter requests rather than a faster system. It also does not establish that completed requests met their latency targets. Goodput adds an explicit service-level requirement to the counted work.',
    benchmarkContext:
      'InferenceX throughput curves primarily compare token rates, with the selected normalization shown on the axis. Do not relabel tokens per second as requests per second or interpret completed AgentX requests as completed agent sessions.',
    measurement: {
      label: 'Relationship',
      value: 'request throughput = successful completed requests / measurement seconds',
    },
    relatedTerms: ['request-rate', 'throughput', 'goodput', 'multi-turn-inference'],
    articleSlugs: [INFERENCEX_V2, AGENTX_V3],
  },
  {
    slug: 'request-queue-depth',
    term: 'Request queue depth',
    aliases: ['waiting requests', 'pending requests', 'scheduler queue'],
    category: 'Benchmark metrics',
    plainEnglish:
      'Queue depth counts requests waiting for service, which can rise even while the accelerators remain busy producing tokens.',
    definition:
      'Request queue depth is the number of requests waiting at a specified scheduling or admission boundary at a given time.',
    explanation:
      'A deployment can have separate queues at the frontend, router, and engine. A server’s waiting-request metric describes its own boundary, not every outstanding client request. Requests may wait for compute, available KV-cache blocks, or a compatible batch. A sampled queue depth is an instantaneous count rather than a duration.',
    significance:
      'A growing queue can explain rising time to first token without a change in prefill kernel speed. Brief spikes may reflect subagent bursts; a sustained increase can indicate that arrivals exceed the system’s ability to admit work.',
    benchmarkContext:
      'AgentX detailed-point telemetry includes request queue depth when available. Read it alongside running requests, KV-cache utilization, and throughput, and check which engine exported the metric before comparing values across serving stacks.',
    measurement: { label: 'Typical unit', value: 'waiting requests at the sampled boundary' },
    relatedTerms: ['queueing-latency', 'request-rate', 'subagent-bursts', 'kv-working-set'],
    articleSlugs: [AGENTX_V3, AGENTIC_WORKLOADS],
  },
  {
    slug: 'queueing-latency',
    term: 'Queueing latency',
    aliases: ['queue latency', 'queueing time', 'queuing latency', 'scheduler wait time'],
    category: 'Benchmark metrics',
    plainEnglish:
      'Queueing latency is time a request spends waiting for resources before the serving system can schedule its work.',
    definition:
      'Queueing latency measures the elapsed time a request waits at a defined admission or scheduling queue before it is selected for execution.',
    explanation:
      'Frontend waiting, engine admission, and later scheduler stalls can have different timing boundaries. State which interval a metric records. Client-observed time to first token also includes network delivery, prompt processing, and first-token generation, so it cannot by itself isolate time spent in the queue.',
    significance:
      'Near saturation, waiting can dominate the response delay even if kernels run at their usual speed. Faster prefill does not necessarily fix an overloaded queue; admission policy, request mix, and available capacity also determine waiting time.',
    benchmarkContext:
      'Use queue depth and server timing metrics, when present, to investigate TTFT changes across concurrency points. Do not subtract an unrelated prefill estimate from client TTFT and report the remainder as measured queueing latency.',
    measurement: { label: 'Typical unit', value: 'milliseconds or seconds of queue wait' },
    relatedTerms: ['request-queue-depth', 'time-to-first-token', 'tail-latency', 'prefill'],
    articleSlugs: [AGENTX_V3, INFERENCEX_V2],
  },
  {
    slug: 'kv-working-set',
    term: 'KV working set',
    aliases: ['KV cache working set', 'active KV footprint'],
    category: 'Serving',
    plainEnglish:
      'The KV working set is the attention state needed by the requests and reusable prefixes active over a particular interval.',
    definition:
      'A KV working set is the collection of attention key and value states used by a workload over a specified interval and memory tier.',
    explanation:
      'Its footprint depends on context lengths, concurrent sequences, shared prefixes, cache precision, and model architecture. Shared blocks should not be counted once per request when measuring physical residency. Allocated cache capacity can also include unused blocks or retained prefixes that are not part of the current working set.',
    significance:
      'When frequently reused state no longer fits in accelerator memory, the system must transfer, evict, or recompute it. This can produce a sharp latency change as concurrency rises, even though the model weights still fit comfortably.',
    benchmarkContext:
      'AgentX’s long sessions and overlapping branches stress the KV working set. Compare cache capacity and offload policy alongside throughput; raw accelerator memory capacity alone does not reveal how much useful state a serving configuration can retain.',
    relatedTerms: ['kv-cache', 'kv-cache-eviction', 'kv-cache-offload', 'prefix-caching'],
    articleSlugs: [AGENTX_DSV4_B200_B300, AGENTX_V3, AGENTIC_WORKLOADS],
  },
  {
    slug: 'kv-cache-eviction',
    term: 'KV cache eviction',
    aliases: ['prefix eviction', 'cache replacement'],
    category: 'Serving',
    plainEnglish:
      'KV cache eviction removes retained attention state from a cache tier so its space can be reused for other work.',
    definition:
      'KV cache eviction reclaims cached attention-state blocks according to a replacement policy when they are no longer retained in a memory tier.',
    explanation:
      'A prefix cache can discard inactive blocks while protecting blocks still referenced by running requests. Recency, reuse, and prefix structure can guide replacement. Removing an accelerator copy does not necessarily destroy every copy: a lower-tier cache may retain the state for later reload.',
    significance:
      'Evicting a prefix that is reused soon adds transfer or recomputation work. A high cache occupancy therefore says little about whether useful state survives. Cache hit rate, reuse distance, and the workload’s branching pattern help explain the cost.',
    benchmarkContext:
      'AgentX tool pauses and subagent bursts create competing cache lifetimes. Distinguish eviction of inactive cached prefixes from preemption of an in-progress request, and distinguish discarding state from offloading it to another memory tier.',
    relatedTerms: ['kv-working-set', 'preemption', 'prefix-cache-hit-rate', 'kv-cache-offload'],
    articleSlugs: [AGENTX_V3, AGENTIC_WORKLOADS],
  },
  {
    slug: 'preemption',
    term: 'Request preemption',
    aliases: ['preemption', 'request recomputation', 'scheduler preemption'],
    category: 'Serving',
    plainEnglish:
      'Preemption interrupts an in-progress request so other work can run, sometimes requiring its attention state to be rebuilt before it resumes.',
    definition:
      'Request preemption suspends a scheduled request and reclaims resources needed by other requests, with the suspended work resumed according to the engine’s policy.',
    explanation:
      'KV-cache pressure can force a serving engine to stop a sequence that has already begun generating. The engine may recompute discarded state or restore saved state before continuing. This differs from evicting an unused prefix because an active request now loses progress time, even if its previously emitted tokens remain valid.',
    significance:
      'Repeated preemption adds work and can create long response stalls. High accelerator utilization during recomputation does not imply useful progress at the same rate. Counts of preemptions and request latency together help identify this failure mode.',
    benchmarkContext:
      'Inspect engine telemetry and logs when a concurrency sweep suddenly loses interactivity or throughput. Do not assume every stack exports the same preemption counter or infer preemption solely from a high KV-cache utilization reading.',
    relatedTerms: ['kv-cache-eviction', 'kv-working-set', 'tail-latency', 'concurrency'],
    articleSlugs: [AGENTX_V3, AGENTX_DSV4_B200_B300],
  },
  {
    slug: 'acceptance-rate',
    term: 'Draft acceptance rate',
    aliases: ['acceptance rate', 'speculative acceptance rate', 'draft acceptance ratio'],
    category: 'Benchmark metrics',
    plainEnglish:
      'Draft acceptance rate is the fraction of proposed tokens that pass verification, rather than the number emitted by each verification step.',
    definition:
      'Draft acceptance rate is the number of accepted draft tokens divided by the number of proposed draft tokens over a specified sample.',
    explanation:
      'It is a dimensionless fraction, often reported as a percentage. Acceptance length instead counts tokens per verification step. With a fixed draft length and matching counting rules, the accepted-draft length equals draft length times acceptance rate. An engine may include a target-generated bonus token in its reported length, so that convention must be stated separately.',
    significance:
      'The same acceptance rate can correspond to different numbers of accepted tokens when draft lengths differ. Neither rate nor length alone determines speedup: draft generation, verification cost, batching, and rejected work also matter.',
    benchmarkContext:
      'AgentX uses externally calibrated acceptance behavior for synthetic replay. Compare the draft length, speculator, counting convention, and forced-versus-natural setting before treating two reported acceptance values as equivalent.',
    measurement: {
      label: 'Relationship',
      value: 'draft acceptance rate = accepted draft tokens / proposed draft tokens',
    },
    relatedTerms: [
      'acceptance-length',
      'speculative-decoding',
      'draft-model',
      'multi-token-prediction',
    ],
    articleSlugs: [AGENTX_V3, INFERENCEX_V2],
  },
  {
    slug: 'inter-chunk-latency',
    term: 'Inter-chunk latency',
    abbreviation: 'ICL',
    aliases: ['streaming chunk gap', 'chunk arrival latency'],
    category: 'Benchmark metrics',
    plainEnglish:
      'Inter-chunk latency measures pauses between streamed messages arriving at the client, and each message may contain more than one token.',
    definition:
      'Inter-chunk latency is the elapsed time between consecutive qualifying response chunks received by a streaming client.',
    explanation:
      'A server can buffer multiple generated tokens into one chunk, especially with speculative decoding or a configured streaming interval. Chunk arrival gaps then differ from token-normalized decode latency. An average TPOT can look good while users still see irregular bursts separated by long pauses.',
    significance:
      'Chunk timing describes delivery smoothness at the client boundary. It includes effects of buffering and transport as well as server scheduling. A percentile of chunk gaps and a percentile of per-request average token latency summarize different populations and should not share a label.',
    benchmarkContext:
      'Keep chunk-based timing separate from the selected InferenceX interactivity metric. Check the benchmark client’s content-chunk rules and token-count convention before comparing streamed results from different engines or speculative settings.',
    measurement: {
      label: 'Relationship',
      value: 'chunk gap = current chunk arrival time - previous chunk arrival time',
    },
    relatedTerms: [
      'time-per-output-token',
      'time-to-first-token',
      'interactivity',
      'speculative-decoding',
    ],
    articleSlugs: [AGENTX_V3, INFERENCEX_V2],
  },
  {
    slug: 'ai-inference',
    term: 'AI inference',
    aliases: ['LLM inference', 'model serving'],
    category: 'Serving',
    plainEnglish:
      'You give a trained model something new, such as a prompt, image, or audio. It uses what it learned to produce an answer.',
    definition:
      'AI inference is the process of running a trained model on new input to produce an output. For a large language model, that usually means processing a prompt and generating tokens.',
    explanation:
      'Training changes model weights; inference uses those weights. A production inference system wraps the model in a serving engine that schedules requests, manages memory, batches work, and runs kernels on one or more accelerators. Performance can vary with the surrounding software and hardware stack.',
    significance:
      'Inference performance depends on the system around the model. User experience depends on latency and interactivity, while operator economics depend on throughput, utilization, power, and hardware cost. Optimizing one dimension can make another worse.',
    benchmarkContext:
      'InferenceX benchmarks complete serving recipes because peak chip specifications alone cannot describe serving performance. Each curve captures a model, engine, numerical precision, parallelism strategy, chip system, sequence length, and concurrency sweep.',
    relatedTerms: ['inference-engine', 'prefill', 'decode', 'throughput', 'interactivity'],
    articleSlugs: [INFERENCEMAX, INFERENCEX_V2],
  },
  {
    slug: 'agentic-inference',
    term: 'Agentic inference',
    aliases: ['AI agent inference', 'agent inference'],
    category: 'Agentic inference',
    plainEnglish:
      'Agentic inference serves an AI system that works through a task over many model requests, often using tools and delegating work along the way.',
    definition:
      'Agentic inference is model serving for agents that maintain state across multiple turns, call tools, reuse growing context, and may run subagents in parallel.',
    explanation:
      'A single agent session can alternate between model requests, tool execution, and waiting periods. Later requests often include much of the earlier conversation, so prefix caching and KV-cache capacity affect both speed and cost. Parallel subagents add branches with their own request timing and context growth.',
    significance:
      'Fixed input and output lengths miss several pressures created by agents. Long shared prefixes change cache behavior, tool delays make traffic bursty, and concurrent branches compete for serving capacity. Hardware and software can rank differently under this request pattern.',
    benchmarkContext:
      'InferenceX uses AgentX to measure agentic inference. Read AgentX results alongside fixed-sequence scenarios because they answer different capacity questions. AgentX reports the behavior of a closed-loop session replay instead of treating every request as an independent batch item.',
    relatedTerms: ['agentx', 'agentic-coding-workload', 'subagent', 'prefix-caching', 'kv-cache'],
    articleSlugs: [AGENTIC_WORKLOADS, AGENT_BENCHMARK, TILERT, VR_RUBIN, INFERENCEX_V2, AGENTX_V3],
  },
  {
    slug: 'agentx',
    term: 'AgentX',
    aliases: ['AgentX benchmark', 'AgentX scenario'],
    category: 'Agentic inference',
    plainEnglish:
      'AgentX is the InferenceX workload for testing how inference systems serve complete long-context, multi-turn coding-agent sessions.',
    definition:
      'AgentX is InferenceX’s agentic inference benchmark scenario, built from workload shapes derived from opt-in coding-agent traces after original content is removed.',
    explanation:
      'AgentX reconstructs session structure with deterministic synthetic tokens. Its replay keeps request lengths, turn timing, shared-prefix growth, tool pauses, and main-agent or subagent dependencies while excluding original prompts, generated code, and tool payloads. The serving stack receives the traffic pattern without receiving the source conversation.',
    significance:
      'Long contexts pressure KV-cache capacity, repeated prefixes reward effective cache reuse, and branch timing tests request scheduling. These effects are small or absent in short, independent requests. The resulting curve describes the complete serving system under agent traffic.',
    benchmarkContext:
      'The Agentic scenario appears by default for models with matching AgentX data. Compare its throughput, latency, and interactivity only with other AgentX runs at compatible settings. Use fixed-sequence scenarios when the target workload is a conventional request stream.',
    relatedTerms: [
      'agentic-inference',
      'agentic-coding-workload',
      'trace-replay',
      'closed-loop-benchmark',
      'subagent',
    ],
    articleSlugs: [
      AGENTIC_WORKLOADS,
      AGENT_BENCHMARK,
      TILERT,
      VR_RUBIN,
      AGENTX_V3,
      VR_RUBIN_AGENTIC,
    ],
  },
  {
    slug: 'agentic-coding-workload',
    term: 'Agentic coding workload',
    aliases: ['agentic coding', 'coding-agent workload', 'software-engineering agent workload'],
    category: 'Agentic inference',
    plainEnglish:
      'This is the request pattern created when a coding agent reads a repository, edits code, runs tools, and revisits the model until the task is done.',
    definition:
      'An agentic coding workload is a multi-turn inference workload produced by a software agent that combines model generation with repository inspection, tool calls, code changes, and delegated subtasks.',
    explanation:
      'Request sizes grow as the agent accumulates instructions, files, tool results, and earlier responses. Many turns reuse a large common prefix. Tool execution inserts uneven delays, while subagents can create overlapping request branches. These properties produce a different traffic shape from fixed-length prompt benchmarks.',
    significance:
      'Coding agents can keep a serving system busy for minutes or hours through a chain of dependent calls. Cache policy, scheduler fairness, memory capacity, and tail latency all affect task progress. Peak decode throughput alone cannot describe that behavior.',
    benchmarkContext:
      'AgentX represents this workload with trace-derived request shapes and deterministic synthetic content. It measures inference-system performance. Model coding quality requires a separate evaluation, so quality scores and AgentX serving results answer separate questions.',
    relatedTerms: ['agentic-inference', 'agentx', 'subagent', 'prefix-caching', 'trace-replay'],
    articleSlugs: [AGENTIC_WORKLOADS, AGENT_BENCHMARK, TILERT, VR_RUBIN, INFERENCEX_V2, AGENTX_V3],
  },
  {
    slug: 'trace-replay',
    term: 'Trace replay',
    aliases: ['workload replay', 'session replay'],
    category: 'Agentic inference',
    plainEnglish:
      'Trace replay recreates the timing and shape of recorded sessions so a benchmark sends requests like the original workload.',
    definition:
      'Trace replay is a benchmarking method that converts recorded request relationships, lengths, and timing into a repeatable workload for a system under test.',
    explanation:
      'A replay can preserve a directed graph of main-agent turns, parallel subagent branches, and auxiliary requests. Deterministic synthetic tokens replace private content while retaining token counts and prefix relationships. Recorded gaps between turns reproduce the periods when an agent was using tools or waiting on dependencies.',
    significance:
      'The method captures traffic features that a list of independent prompts cannot express. It also makes repeated hardware and software comparisons possible from the same session shapes. AgentX removes source-conversation content before publishing replay data.',
    benchmarkContext:
      'AgentX replays trace-derived sessions through AIPerf. A fixed seed selects sessions, starting points, and synthetic content. Reported results cover the profiling window after cache warmup, which keeps run-to-run comparisons focused on steady-state serving behavior.',
    relatedTerms: ['agentx', 'closed-loop-benchmark', 'subagent', 'concurrency', 'kv-cache'],
    articleSlugs: [AGENTIC_WORKLOADS, AGENT_BENCHMARK, TILERT, VR_RUBIN, AGENTX_V3],
  },
  {
    slug: 'closed-loop-benchmark',
    term: 'Closed-loop benchmark',
    aliases: ['closed-loop load test', 'closed-loop workload'],
    category: 'Agentic inference',
    plainEnglish:
      'In a closed-loop benchmark, each simulated user waits for one step to finish before sending the next step in that session.',
    definition:
      'A closed-loop benchmark generates new work from each client in response to completion of its previous dependent request, subject to the workload’s recorded delays and branch structure.',
    explanation:
      'Concurrency is the number of active clients or sessions; the simultaneous request count changes over time. Faster systems complete turns sooner and therefore issue more requests during the same profiling period. The exact request mix can vary slightly because progress through each sampled session depends on completion time.',
    significance:
      'This load model resembles interactive agents, where the next action depends on the previous result. Throughput and latency remain coupled: a faster response advances the session and creates later work sooner. Low-concurrency runs can show more sampling variation than large pooled runs.',
    benchmarkContext:
      'AgentX uses closed-loop concurrency. Its concurrency value is the number of agent clients; request batch size changes as the sessions advance. Read throughput, time to first token, and interactivity together.',
    relatedTerms: [
      'agentx',
      'trace-replay',
      'concurrency',
      'throughput',
      'latency',
      'open-loop-benchmark',
    ],
    articleSlugs: [AGENT_BENCHMARK, TILERT, INFERENCEX_V2, AGENTX_V3],
  },
  {
    slug: 'subagent',
    term: 'Subagent',
    aliases: ['child agent', 'delegated agent'],
    category: 'Agentic inference',
    plainEnglish:
      'A subagent is an additional agent started by a main agent to handle a smaller piece of the same task, sometimes at the same time as other work.',
    definition:
      'A subagent is a delegated agent execution with its own conversation state and model requests, connected to a parent session through task and dependency relationships.',
    explanation:
      'The main agent can launch one or more subagents and later consume their results. Their requests may overlap with the parent or with each other, creating branches in the session graph. Each branch can grow a separate context while sharing some initial instructions or repository state.',
    significance:
      'Subagents make agent traffic less sequential. A serving stack may receive bursts of long-context requests from one user task, and scheduler decisions affect how quickly branches finish. Aggregate throughput can rise while an individual branch waits longer for service.',
    benchmarkContext:
      'AgentX preserves subagent branches from the trace-derived workload and replays their dependencies. Delegation quality is outside its scope. The benchmark measures how the inference system serves the resulting parallel requests, shared prefixes, and completion timing.',
    relatedTerms: [
      'agentic-inference',
      'agentic-coding-workload',
      'agentx',
      'trace-replay',
      'concurrency',
    ],
    articleSlugs: [AGENTIC_WORKLOADS, TILERT, VR_RUBIN, AGENTX_V3, AGENTX_DSV4_GB200_GB300],
  },
  {
    slug: 'inference-engine',
    term: 'Inference engine',
    aliases: ['serving engine', 'LLM serving framework'],
    category: 'Serving',
    plainEnglish:
      'The inference engine is the traffic controller behind an AI service: it keeps incoming requests moving and makes sure the chips do the right work at the right time.',
    definition:
      'An inference engine is the software runtime that turns model weights and incoming requests into generated outputs on accelerators.',
    explanation:
      'The engine owns request scheduling, batching, KV-cache allocation, distributed execution, kernel selection, and token sampling. vLLM, SGLang, and TensorRT-LLM can run the same model on the same chip yet produce different curves because their schedulers, kernels, and distributed strategies differ.',
    significance:
      'Engine version and configuration can matter as much as chip choice. A scheduler change, a fused attention kernel, or a corrected model-specific path can move throughput several-fold without any hardware change.',
    benchmarkContext:
      'InferenceX records the engine and container image as part of each reproducible recipe. Historical views are therefore useful for separating software gains from silicon gains.',
    relatedTerms: ['ai-inference', 'vllm', 'sglang', 'tensorrt-llm', 'nvidia-dynamo'],
    articleSlugs: [SGLANG_056, MI355X_KIMI, INFERENCEX_V2],
  },
  {
    slug: 'throughput',
    term: 'Throughput',
    aliases: ['token throughput', 'aggregate throughput'],
    category: 'Benchmark metrics',
    plainEnglish:
      'Throughput is how much total work the system gets done each second across everyone using it.',
    definition:
      'Throughput is the rate of token processing across requests. Output throughput counts generated tokens; total token throughput counts input and output tokens under the stated benchmark accounting.',
    explanation:
      'InferenceX commonly normalizes throughput as tokens per second per chip so systems of different sizes can be compared. Higher batching or concurrency often raises aggregate throughput because weight reads and compute are amortized across more requests, but individual users may receive tokens more slowly.',
    significance:
      'Maximum throughput captures only one operating point. A system can lead in tokens per second while operating at interactivity too low for a real-time product. The useful comparison is throughput at a latency or interactivity target appropriate to the workload.',
    benchmarkContext:
      'On an InferenceX chart, throughput is read together with interactivity across the full concurrency sweep. The Rubin AgentX article reports total token throughput, including reused input, rather than only newly generated output. Check the token accounting before comparing that curve with an output-only result.',
    measurement: { label: 'Typical unit', value: 'tokens/second/chip (tok/s/chip)' },
    relatedTerms: ['interactivity', 'concurrency', 'pareto-frontier', 'iso-interactivity'],
    articleSlugs: [INFERENCEMAX, INFERENCEX_V2, SGLANG_056, VR_RUBIN_AGENTIC],
  },
  {
    slug: 'interactivity',
    term: 'Interactivity',
    aliases: ['generation speed', 'per-user token rate'],
    category: 'Benchmark metrics',
    plainEnglish:
      'Interactivity is how quickly one person sees new words appear after the model starts answering.',
    definition:
      'Interactivity is the rate at which an individual user receives generated tokens during the decode phase.',
    explanation:
      'It is the reciprocal of time per output token when expressed in compatible units. A response at 50 tokens per second per user emits a new token about every 20 milliseconds after generation begins. Interactivity describes streaming responsiveness, not the delay before the first token.',
    significance:
      'Different products need different operating points. Voice and interactive coding demand high token rates, while offline summarization can trade interactivity for much more aggregate throughput. Comparing hardware at unmatched interactivity can therefore produce a misleading winner.',
    benchmarkContext:
      'InferenceX plots tokens per second per user against throughput or cost. The Rubin AgentX article uses the reciprocal of P90 full-response inter-token latency for P90 interactivity. Matching that speed does not match TTFT or end-to-end latency. E2E Normalized Interactivity is a separate metric that includes the initial wait.',
    measurement: { label: 'Typical unit', value: 'tokens/second/user (tok/s/user)' },
    relatedTerms: [
      'time-per-output-token',
      'throughput',
      'iso-interactivity',
      'e2e-normalized-interactivity',
      'latency',
      'p90-interactivity',
      'end-to-end-latency',
    ],
    articleSlugs: [INFERENCEMAX, INFERENCEX_V2, MI355X_KIMI, TILERT, VR_RUBIN_AGENTIC],
  },
  {
    slug: 'latency',
    term: 'Latency',
    aliases: ['response latency', 'inference latency'],
    category: 'Benchmark metrics',
    plainEnglish:
      'Latency is how long you wait. For a streamed answer, that includes both the wait before it starts and the pauses between later words.',
    definition:
      'Latency is elapsed time experienced by a request. In streaming LLM serving it must be decomposed because waiting for the first token and waiting between later tokens are different behaviors.',
    explanation:
      'Time to first token captures queueing and prefill delay. Time per output token captures decode cadence after streaming starts. End-to-end latency also depends on output length, so a single aggregate latency number can hide the part users actually notice.',
    significance:
      'Low latency can require smaller batches or more parallel resources, which may reduce hardware utilization and increase cost. Good serving design chooses a latency service level and then maximizes throughput within it.',
    benchmarkContext:
      'InferenceX exposes workload shape and concurrency alongside interactivity. This keeps a high-throughput batch point from being mistaken for a low-latency serving point.',
    relatedTerms: ['time-to-first-token', 'time-per-output-token', 'tail-latency', 'interactivity'],
    articleSlugs: [INFERENCEMAX, INFERENCEX_V2],
  },
  {
    slug: 'time-to-first-token',
    term: 'Time to first token',
    abbreviation: 'TTFT',
    category: 'Benchmark metrics',
    plainEnglish:
      'TTFT is the “thinking…” pause between sending your prompt and seeing the first piece of the answer.',
    definition:
      'Time to first token is the delay from submitting a request until the first generated token is returned.',
    explanation:
      'TTFT includes queueing, prompt processing, and any routing or KV-cache transfer before decode begins. Longer prompts generally increase prefill work, while overloaded schedulers can add queueing even when the model computation itself is unchanged.',
    significance:
      'Users interpret TTFT as how quickly the system begins responding. A system can stream tokens quickly after startup yet still feel slow if requests wait in a queue or prefill competes with decode work.',
    benchmarkContext:
      'Read TTFT alongside input sequence length, concurrency, and whether prefill is disaggregated. Those details explain why two recipes with similar decode interactivity may begin responses at different speeds.',
    measurement: { label: 'Typical unit', value: 'milliseconds or seconds' },
    relatedTerms: ['prefill', 'latency', 'time-per-output-token', 'disaggregated-inference'],
    articleSlugs: [INFERENCEX_V2, INFERENCEMAX],
  },
  {
    slug: 'time-per-output-token',
    term: 'Time per output token',
    abbreviation: 'TPOT',
    aliases: ['inter-token latency', 'ITL'],
    category: 'Benchmark metrics',
    plainEnglish:
      'TPOT is the gap between each new piece of a streamed answer. Smaller gaps make the response feel faster and smoother.',
    definition:
      'Time per output token is the average delay between generated tokens after the first token has arrived.',
    explanation:
      'A common per-request calculation is the time from first to last output divided by the number of output tokens after the first. Streaming chunks may contain multiple tokens, so check the client’s first-chunk counting convention. For a matching per-request metric, 20 ms per token corresponds to 50 tokens per second; taking reciprocals does not commute with averaging across requests.',
    significance:
      'TPOT isolates the part of latency that controls how fluid a streamed answer feels. It normally worsens as more requests share the system, even while aggregate throughput rises.',
    benchmarkContext:
      'InferenceX often presents the reciprocal measure, tok/s/user, because higher is visually better. Recipe tables may include TPOT directly, especially when comparing scheduler or kernel changes at matched concurrency.',
    measurement: { label: 'Relationship', value: 'interactivity ≈ 1000 / TPOT(ms)' },
    relatedTerms: [
      'interactivity',
      'time-to-first-token',
      'decode',
      'concurrency',
      'inter-chunk-latency',
    ],
    articleSlugs: [INFERENCEX_V2, SGLANG_056, MI355X_GLM5, TILERT],
  },
  {
    slug: 'concurrency',
    term: 'Concurrency',
    aliases: ['concurrent requests', 'batch concurrency'],
    category: 'Benchmark metrics',
    plainEnglish: 'Concurrency is how many people or requests the system is serving at once.',
    definition:
      'Concurrency is the number of requests being served at the same time during a benchmark or deployment.',
    explanation:
      'Raising concurrency gives the scheduler more work to batch, which can improve accelerator utilization and aggregate throughput. The tradeoff is that each request receives a smaller share of compute and memory bandwidth, so interactivity usually falls.',
    significance:
      'A single concurrency value reveals only one operating point. Production traffic changes over time, and a recipe that looks best at low concurrency may be overtaken when batches become large or communication begins to dominate.',
    benchmarkContext:
      'InferenceX sweeps concurrency to build a throughput-interactivity curve. Fixed-sequence concurrency controls outstanding requests; AgentX concurrency counts agent clients whose tool pauses and branches change the simultaneous request count. Neither value is necessarily the engine’s scheduled batch size or a fixed request arrival rate.',
    relatedTerms: ['throughput', 'interactivity', 'batching', 'pareto-frontier', 'request-rate'],
    articleSlugs: [SGLANG_056, GB200_KIMI, MI355X_QWEN],
  },
  {
    slug: 'batching',
    term: 'Batching',
    aliases: ['continuous batching', 'dynamic batching'],
    category: 'Serving',
    plainEnglish:
      'Batching is like putting several passengers on one bus: the chip handles multiple requests together so each trip does more useful work.',
    definition:
      'Batching groups work from multiple requests so an accelerator can process their tokens together.',
    explanation:
      'Large matrix operations use chips more efficiently than many tiny operations. Modern serving engines continuously add and remove sequences as requests arrive and finish, without waiting for a fixed batch to complete. The resulting batch shape changes throughout prefill and decode.',
    significance:
      'Batching creates the core throughput-latency tradeoff. Larger effective batches amortize weight reads and launch overhead but generally increase the time between tokens for each user.',
    benchmarkContext:
      'Concurrency supplies work to the batcher. Parallelism, sequence lengths, request completion, and scheduler policy determine the effective batch observed by the chip.',
    relatedTerms: ['concurrency', 'throughput', 'decode', 'interactivity'],
    articleSlugs: [INFERENCEMAX, INFERENCEX_V2, SGLANG_056],
  },
  {
    slug: 'pareto-frontier',
    term: 'Pareto frontier',
    aliases: ['performance frontier', 'Pareto-optimal curve'],
    category: 'Benchmark metrics',
    plainEnglish:
      'The Pareto frontier is the line of best available tradeoffs. Each point remains viable because improving one dimension would require giving up ground on another.',
    definition:
      'A Pareto frontier contains the operating points for which no other measured point is better on both compared dimensions.',
    explanation:
      'For throughput versus interactivity, a point is dominated if another point serves more total tokens and also streams faster to each user. Removing dominated points leaves the efficient boundary of the measured configurations.',
    significance:
      'The frontier prevents noisy or poorly tuned points from distorting comparisons and makes the real tradeoff visible. There is still no universal winner along the curve: the best point depends on the user’s minimum interactivity or maximum cost target.',
    benchmarkContext:
      'InferenceX connects Pareto-optimal points from a concurrency and configuration sweep. Iso-interactivity comparisons interpolate along those frontiers because direct comparisons of arbitrary raw points can mislead. Best-per-SKU views now merge the permitted optimizations into one curve per model, chip SKU, and engine, so adjacent points on a single line may differ in speculative decoding, disaggregation, or KV cache offload. Each point still exposes the exact configuration that produced it.',
    relatedTerms: [
      'throughput',
      'interactivity',
      'iso-interactivity',
      'kv-cache-offload',
      'concurrency',
    ],
    articleSlugs: [INFERENCEMAX, INFERENCEX_V2, MI355X_GLM5],
  },
  {
    slug: 'iso-interactivity',
    term: 'Iso-interactivity',
    aliases: ['matched interactivity', 'equal token rate'],
    category: 'Benchmark metrics',
    plainEnglish:
      'Iso-interactivity compares systems while users see words appear at the same speed. This provides an apples-to-apples view of the hardware behind the experience.',
    definition: 'Iso-interactivity means comparing systems at the same per-user generation rate.',
    explanation:
      'Benchmark runs rarely land at identical tok/s/user values because each recipe has different concurrency points. An iso-interactivity comparison interpolates each Pareto frontier at a shared target and then compares throughput, cost, or efficiency there.',
    significance:
      'Matching streaming speed avoids declaring a system faster merely because it serves more requests at a slower token rate. It does not hold the entire user experience constant: initial waiting time and total response duration still need separate comparisons.',
    benchmarkContext:
      'InferenceX articles use iso-interactivity tables for hardware, precision, and software comparisons. Values outside a measured frontier are marked unreachable and are not extrapolated beyond observed data. The frontier is always built on throughput against interactivity; cost per million tokens and joules per token are then derived from the interpolated throughput rather than splined on their own, because each is a per-chip constant divided by that throughput and splining it separately would break the identity between knots.',
    relatedTerms: ['interactivity', 'pareto-frontier', 'throughput', 'performance-per-dollar'],
    articleSlugs: [
      B200_GLM5,
      B200_MINIMAX,
      B200_KIMI,
      GB300_DSV4,
      AGENTX_GLM_SGLANG,
      VR_RUBIN_AGENTIC,
    ],
  },
  {
    slug: 'input-output-sequence-length',
    term: 'Input and output sequence length',
    abbreviation: 'ISL / OSL',
    aliases: ['prompt length', 'generation length', '8K/1K'],
    category: 'Benchmark metrics',
    plainEnglish:
      'Input length is how much the model reads; output length is how much it writes. “8K/1K” means a long prompt followed by a shorter answer.',
    definition:
      'Input sequence length is the number of prompt tokens supplied to the model; output sequence length is the number of tokens generated in response.',
    explanation:
      'The pair defines the workload shape. An 8K/1K test uses roughly 8,192 input tokens and generates 1,024 output tokens. Long inputs increase prefill work and KV-cache size, while long outputs spend more time in the autoregressive decode loop.',
    significance:
      'Results from different sequence lengths are not interchangeable. A configuration tuned for short chat prompts can rank differently on long-context summarization or reasoning because compute, memory capacity, and bandwidth pressure shift.',
    benchmarkContext:
      'InferenceX includes ISL and OSL in chart labels and recipe descriptions. Compare systems on the same workload shape before attributing a difference to hardware or software. Agentic runs have no single pair to quote: lengths follow a roughly lognormal distribution, so the point detail view plots the fitted distribution and reports percentiles, and a p90 or p99 input can be several times the median.',
    relatedTerms: ['prefill', 'decode', 'kv-cache', 'agentx', 'time-to-first-token'],
    articleSlugs: [INFERENCEMAX, B200_GLM5, GB300_DSV4],
  },
  {
    slug: 'cost-per-million-tokens',
    term: 'Cost per million tokens',
    aliases: ['$/M tokens', 'token cost'],
    category: 'Benchmark metrics',
    plainEnglish:
      'This is the estimated infrastructure bill for producing one million tokens, the chunks of text an AI model reads and writes.',
    definition:
      'Cost per million tokens estimates the infrastructure cost of producing one million tokens at a measured operating point.',
    explanation:
      'InferenceX derives the metric from hourly total cost of ownership and measured token throughput. It may be reported for total tokens or separated into input and output tokens, so the denominator must be checked before comparing values.',
    significance:
      'Workload shape, interactivity, utilization, cache behavior, and cost assumptions determine whether two values are comparable. A low-throughput offline point and a high-interactivity endpoint represent different operating regimes.',
    benchmarkContext:
      'Cost curves use the same concurrency sweep as throughput curves. At iso-interactivity, lower $/M means the system delivers the same streaming experience with less modeled infrastructure cost.',
    measurement: {
      label: 'InferenceX form',
      value: '$/M = TCO($/chip-hour) × 1,000,000 / (3600 × tok/s/chip)',
    },
    relatedTerms: [
      'total-cost-of-ownership',
      'throughput',
      'iso-interactivity',
      'performance-per-dollar',
    ],
    articleSlugs: [INFERENCEX_V2, B200_KIMI, B200_GLM5, GB300_DSV4, AGENTX_GLM_SGLANG],
  },
  {
    slug: 'performance-per-dollar',
    term: 'Performance per dollar',
    aliases: ['perf/$', 'cost efficiency'],
    category: 'Benchmark metrics',
    plainEnglish:
      'Performance per dollar measures how much useful AI output the system produces for each dollar spent running it.',
    definition:
      'Performance per dollar expresses how much measured inference work a system delivers for a unit of modeled cost.',
    explanation:
      'For a fixed workload and interactivity target, performance per dollar is the inverse of cost per token. A 2× perf/$ advantage means the system can produce about twice as many comparable tokens for the same infrastructure spend.',
    significance:
      'Peak chip FLOPS account for only part of serving economics. Memory, networking, software maturity, numerical precision, and achievable utilization all affect the measured output behind the ratio.',
    benchmarkContext:
      'InferenceX compares infrastructure perf/$ at matched interactivity and names the TCO inputs used. The Rubin article’s approximately 67x result is scoped to 170 TPS, owning costs, and the specified TRTLLM NVFP4 Dense configurations. It is not a generation-wide multiplier: the ratio changes with the target, comparison engine, and owning versus rental cost basis.',
    relatedTerms: [
      'cost-per-million-tokens',
      'tokens-per-dollar',
      'total-cost-of-ownership',
      'iso-interactivity',
      'throughput',
    ],
    articleSlugs: [
      B200_GLM5,
      B200_MINIMAX,
      B200_KIMI,
      MI355X_GLM5,
      AGENTX_DSV4_MI355X_B200,
      TPU_IRONWOOD,
      VR_RUBIN_AGENTIC,
    ],
  },
  {
    slug: 'total-cost-of-ownership',
    term: 'Total cost of ownership',
    abbreviation: 'TCO',
    category: 'Benchmark metrics',
    plainEnglish:
      'TCO covers the hardware purchase plus the cost of powering, cooling, networking, and operating it over time.',
    definition:
      'Total cost of ownership is an all-in estimate of the cost to provision and operate computing infrastructure over its useful life.',
    explanation:
      'A chip’s purchase price is only one input. TCO models can include host systems, networking, power delivery, cooling, facilities, financing, depreciation, maintenance, and expected utilization, then normalize the result to cost per chip-hour.',
    significance:
      'Using TCO instead of list price makes cross-system economics more realistic, especially for rack-scale products whose networking and power infrastructure differ. The result remains a model and should be read with its assumptions.',
    benchmarkContext:
      'InferenceX combines SemiAnalysis AI Cloud TCO inputs with observed tok/s/chip. The Rubin article distinguishes owning at large hyperscaler volume, including amortized hardware, networking, facilities, power, and capital costs, from the customer price of a three-year cloud reservation. These are alternative cost bases, not costs to add together; rental pricing also reflects the provider’s commercial terms.',
    relatedTerms: [
      'cost-per-million-tokens',
      'performance-per-dollar',
      'tokens-per-megawatt',
      'throughput',
    ],
    articleSlugs: [INFERENCEMAX, INFERENCEX_V2, GB200_R1, VR_RUBIN, JALAPENO, VR_RUBIN_AGENTIC],
  },
  {
    slug: 'tokens-per-megawatt',
    term: 'Tokens per megawatt',
    aliases: ['tokens per MW', 'power-normalized throughput'],
    category: 'Benchmark metrics',
    plainEnglish:
      'Tokens per megawatt asks how much AI output a data center can produce from a fixed amount of available power.',
    definition:
      'Tokens per megawatt measures useful inference throughput relative to a data center power budget.',
    explanation:
      'InferenceX uses all-in provisioned utility power, including overhead for power delivery and cooling. Chip thermal design power covers only the accelerator, so it is less useful for facility-level capacity planning.',
    significance:
      'Power availability is often the binding constraint on new AI deployments. A system that produces more tokens per provisioned megawatt can serve more demand from the same utility allocation even if its individual accelerators draw more power.',
    benchmarkContext:
      'The Rubin article compares total tok/s per utility MW at matched P90 interactivity, with interpolation only inside each engine’s measured range. Preserve the engine, precision, caching, and parallelism labels when quoting a ratio. The provisioned utility-power denominator is a capacity model, distinct from measured accelerator power or energy telemetry.',
    measurement: { label: 'Typical unit', value: 'tokens/second per provisioned utility MW' },
    relatedTerms: [
      'throughput',
      'energy-per-token',
      'interactivity',
      'total-cost-of-ownership',
      'performance-per-dollar',
      'utility-power-budget',
      'annual-revenue-per-gigawatt',
    ],
    articleSlugs: [INFERENCEMAX, DEEPSEEK_V4, VR_RUBIN, JALAPENO, VR_RUBIN_AGENTIC],
  },
  {
    slug: 'prefill',
    term: 'Prefill',
    aliases: ['prompt processing', 'context encoding'],
    category: 'Serving',
    plainEnglish:
      'Prefill is the model reading and understanding your prompt before it begins writing the answer.',
    definition:
      'Prefill is the first inference phase, in which the model processes the input prompt and populates the KV cache before generation begins.',
    explanation:
      'Prompt tokens can be processed in parallel, producing large matrix operations that are usually compute intensive. Prefill cost grows with input length and contributes heavily to time to first token.',
    significance:
      'Prefill has a different resource profile from decode. When both share the same workers, large prompt jobs can interrupt decode batches and make streaming latency less predictable.',
    benchmarkContext:
      'Disaggregated recipes place prefill on a separately sized chip pool. When reading a result, check the prefill tensor parallelism, chip count, input length, and whether KV state must cross a network before decode.',
    relatedTerms: [
      'decode',
      'kv-cache',
      'chunked-prefill',
      'time-to-first-token',
      'arithmetic-intensity',
    ],
    articleSlugs: [INFERENCEX_V2, GB300_DSV4, GB200_KIMI],
  },
  {
    slug: 'decode',
    term: 'Decode',
    aliases: ['autoregressive generation', 'token generation'],
    category: 'Serving',
    plainEnglish:
      'Decode is the model writing its answer one token at a time after it has read the prompt.',
    definition:
      'Decode is the inference phase that generates output tokens autoregressively, normally one accepted token per sequence per model step.',
    explanation:
      'Each new token depends on preceding tokens, which limits parallelism across time. The model repeatedly reads weights and the sequence’s KV cache, making decode especially sensitive to memory bandwidth, batching, and communication.',
    significance:
      'Decode controls streaming interactivity and often dominates the cost of long outputs. Techniques such as speculative decoding, MTP, quantization, and wide expert parallelism aim to reduce the work or time required per accepted token.',
    benchmarkContext:
      'InferenceX decode performance appears as tok/s/user and aggregate tok/s/chip across concurrency. Output sequence length, batch shape, precision, and parallelism must match for a fair comparison.',
    relatedTerms: ['prefill', 'time-per-output-token', 'kv-cache', 'speculative-decoding'],
    articleSlugs: [INFERENCEX_V2, GB300_DSV4, SGLANG_056, TILERT],
  },
  {
    slug: 'kv-cache',
    term: 'KV cache',
    aliases: ['KVCache', 'KV caching', 'key-value cache', 'attention cache'],
    category: 'Serving',
    plainEnglish:
      'The KV cache is the model’s working memory for the current conversation. It keeps useful notes and avoids rereading everything for every new token.',
    definition:
      'The KV cache stores attention key and value states for tokens already processed, allowing each decode step to reuse them.',
    explanation:
      'The cache grows with sequence length, batch size, layer count, and the number and width of stored attention heads. During decode it is repeatedly read from accelerator memory, so both capacity and bandwidth matter.',
    significance:
      'KV-cache pressure limits concurrency and long-context serving. Cache quantization, paged allocation, latent attention, prefix reuse, and disaggregated transfer systems all target its capacity or movement cost.',
    benchmarkContext:
      'InferenceX disables prefix caching for fixed-sequence comparisons on random data unless a recipe states otherwise, which keeps unrelated requests from receiving artificial cache hits. AgentX is the deliberate exception: its replayed sessions are built to reuse prefixes, so cache capacity, eviction policy, and offload are part of what the scenario measures.',
    relatedTerms: [
      'prefill',
      'decode',
      'prefix-caching',
      'kv-cache-offload',
      'multi-head-latent-attention',
      'high-bandwidth-memory',
    ],
    articleSlugs: [INFERENCEX_V2, MI355X_KIMI, SGLANG_056, KIMI_K3, AGENTX_V3],
  },
  {
    slug: 'prefix-caching',
    term: 'Prefix caching',
    aliases: ['prompt caching', 'automatic prefix caching'],
    category: 'Serving',
    plainEnglish:
      'Prefix caching remembers the work for a repeated beginning, such as the same system prompt, so the model can skip that work next time.',
    definition:
      'Prefix caching reuses KV-cache state when multiple requests begin with the same token sequence.',
    explanation:
      'A repeated system prompt, shared document, or common conversation prefix can reuse cached states. In a growing agent session, earlier outputs become part of later inputs, increasing potential prefix reuse. Actual hits still depend on the state remaining available and reachable; eviction or fresh subagent contexts can require new prefill.',
    significance:
      'Production workloads with repeated prefixes may outperform synthetic random-token benchmarks. The benefit depends on hit rate, cache capacity, eviction policy, and whether requests route to workers that hold the needed state.',
    benchmarkContext:
      'InferenceX disables prefix caching on random fixed-sequence datasets to isolate full prompt processing from cache policy, so treat those numbers as a no-hit baseline. AgentX inverts this: hit rate is a reported quantity there, shown per point alongside the offload tier it was served from, because reuse is the defining property of the workload.',
    relatedTerms: [
      'kv-cache',
      'kv-cache-offload',
      'kv-aware-routing',
      'prefill',
      'time-to-first-token',
      'nvidia-dynamo',
      'multi-turn-inference',
      'cached-input-tokens',
    ],
    articleSlugs: [
      AGENTIC_WORKLOADS,
      INFERENCEX_V2,
      GB200_KIMI,
      KIMI_K3,
      AGENTX_V3,
      VR_RUBIN_AGENTIC,
    ],
  },
  {
    slug: 'disaggregated-inference',
    term: 'Disaggregated inference',
    abbreviation: 'PD disaggregation',
    aliases: ['disaggregated prefill', 'disagg'],
    category: 'Serving',
    plainEnglish:
      'Disaggregated inference gives prompt reading and answer writing to separate chip teams, so each team can be tuned for its own job.',
    definition:
      'Disaggregated inference runs prefill and decode on separate worker pools and transfers request state between them.',
    explanation:
      'Prefill is usually compute heavy, while decode is often memory-bandwidth and communication heavy. Separating them lets each pool use different chip counts, parallelism, batch policy, and scaling behavior instead of compromising on one shared configuration.',
    significance:
      'Disaggregation can isolate decode from prompt spikes and improve throughput or service-level predictability. It also adds routing and KV-transfer overhead, so weak networking or immature kernels can make it slower than aggregated serving.',
    benchmarkContext:
      'A disagg label identifies the serving layout, not its performance. Judge it from the prefill and decode world sizes, TP/EP layout, framework, network domain, and the interactivity range where its frontier leads.',
    relatedTerms: ['prefill', 'decode', 'kv-cache', 'nvidia-dynamo', 'wide-expert-parallelism'],
    articleSlugs: [
      INFERENCEX_V2,
      GB200_R1,
      GB300_DSV4,
      GB200_KIMI,
      TILERT,
      AGENTX_V3,
      AGENTX_DSV4_GB200_GB300,
      JALAPENO,
    ],
  },
  {
    slug: 'speculative-decoding',
    term: 'Speculative decoding',
    aliases: ['spec decode', 'draft-and-verify decoding'],
    category: 'Serving',
    plainEnglish:
      'Speculative decoding lets a cheaper helper draft several tokens ahead, then asks the full model to approve them together instead of generating each one separately.',
    definition:
      'Speculative decoding proposes several future tokens cheaply and verifies them together with the target model, reducing the number of expensive serial decode steps.',
    explanation:
      'A draft model or built-in prediction heads generate candidates. The target model evaluates those candidates in a batched verification pass and accepts the valid prefix without changing the target distribution when the algorithm is implemented exactly.',
    significance:
      'The speedup depends on how many draft tokens are accepted and on the cost of drafting and verification. Dense and MoE models can behave differently because verifying several positions may activate more expert weights.',
    benchmarkContext:
      'Fixed-sequence scenarios keep speculative decoding as part of a curve’s identity, so MTP-enabled and disabled recipes plot separately. Agentic curves instead treat it as point-level metadata and merge the points, with the method named in each tooltip, because AgentX reports the best available curve per model, chip SKU, and engine. Since replayed AgentX content is synthetic, a speculator would accept an unrepresentative number of draft tokens, so runs apply an acceptance length collected per model, speculator, draft length, and thinking mode on an external agentic coding dataset. The Huawei execution profile separates DSpark drafting, sequential token sampling, and target verification. An apparently short draft block does not by itself establish the full-step gain; accepted tokens and all dependent work determine delivered decode progress.',
    relatedTerms: [
      'microbenchmark',
      'multi-token-prediction',
      'acceptance-length',
      'decode',
      'batching',
      'agentx',
    ],
    articleSlugs: ['huawei-deepseek', INFERENCEX_V2, DEEPSEEK_V4, B200_GLM5, KIMI_K3, AGENTX_V3],
  },
  {
    slug: 'multi-token-prediction',
    term: 'Multi-token prediction',
    abbreviation: 'MTP',
    aliases: ['multi-token prediction heads'],
    category: 'Serving',
    plainEnglish:
      'MTP lets the model guess several upcoming tokens at once and then verify them, reducing the number of slow one-token-at-a-time steps.',
    definition:
      'Multi-token prediction uses auxiliary heads trained with the model to propose multiple future tokens for speculative verification.',
    explanation:
      'Unlike a separate draft model, MTP proposals come from the target model’s own representation. This can improve proposal alignment and simplify deployment, but it requires a checkpoint trained with compatible MTP modules and engine support for the verification path.',
    significance:
      'MTP can exchange otherwise underused compute for fewer memory-bound decode steps. Gains are largest when draft acceptance is high and verification fits into available compute; at large batches the extra work may provide less benefit.',
    benchmarkContext:
      'InferenceX reports MTP as a recipe dimension. Acceptance rate or acceptance length, workload distribution, numerical quality checks, and matched interactivity all matter when translating a benchmark gain to production.',
    relatedTerms: ['speculative-decoding', 'decode', 'interactivity', 'eagle'],
    articleSlugs: [INFERENCEX_V2, DEEPSEEK_V4, B200_GLM5, MI355X_GLM5],
  },
  {
    slug: 'eagle',
    term: 'EAGLE',
    aliases: ['EAGLE speculative decoding', 'EAGLE-3'],
    category: 'Serving',
    plainEnglish:
      'EAGLE is a particular way to draft several likely next tokens for the main model to check, which can make answers stream faster.',
    definition:
      'EAGLE is a family of speculative-decoding methods that predicts draft continuations from features associated with the target language model and then verifies them with the target model.',
    explanation:
      'Serving frameworks expose EAGLE through settings such as the number of speculative steps, draft tokens, and candidate width. Model checkpoints and draft components must match the engine implementation.',
    significance:
      'EAGLE can raise accepted tokens per target-model step, but its result is workload dependent. Acceptance behavior, draft overhead, model architecture, and batch size determine whether the extra path improves end-to-end serving.',
    benchmarkContext:
      'Some InferenceX curves label the feature MTP because the model supplies multi-token heads while the engine uses EAGLE-style speculative plumbing. The recipe flags and checkpoint details identify the exact implementation.',
    relatedTerms: ['speculative-decoding', 'multi-token-prediction', 'decode', 'sglang'],
    articleSlugs: [B200_GLM5, DEEPSEEK_V4],
  },
  {
    slug: 'tensor-parallelism',
    term: 'Tensor parallelism',
    abbreviation: 'TP',
    category: 'Parallelism',
    plainEnglish:
      'Tensor parallelism splits one large calculation across several chips so they solve it together.',
    definition:
      'Tensor parallelism shards individual tensor operations and model weight matrices across multiple accelerators.',
    explanation:
      'Each layer executes cooperatively across ranks. Partial results must be combined with collective communication, commonly all-reduce operations after parallel matrix multiplications.',
    significance:
      'TP lets a model fit across devices and can improve low-batch interactivity by pooling compute and memory bandwidth. Communication occurs frequently, so scaling eventually runs into the bandwidth and latency of the interconnect.',
    benchmarkContext:
      'InferenceX recipe labels such as TP=4 or TP=8 state how many ranks participate in each tensor-parallel group. Compare TP together with EP, DP, node count, and network domain.',
    relatedTerms: ['expert-parallelism', 'data-parallelism', 'all-reduce', 'nvlink'],
    articleSlugs: [INFERENCEX_V2, SGLANG_056, MI355X_QWEN],
  },
  {
    slug: 'expert-parallelism',
    term: 'Expert parallelism',
    abbreviation: 'EP',
    category: 'Parallelism',
    plainEnglish:
      'Expert parallelism gives different chips different specialist parts of a model, then sends each token to the specialists it needs.',
    definition:
      'Expert parallelism distributes the experts of a mixture-of-experts model across accelerators and routes tokens to the ranks holding their selected experts.',
    explanation:
      'MoE layers activate only a subset of experts for each token. EP exploits that sparsity so every chip need not store or compute every expert, but it introduces dispatch and combine all-to-all communication around each MoE layer.',
    significance:
      'Wider EP reduces the expert-weight footprint per chip and can improve decode batching and capacity. Its benefit depends on balanced routing and an interconnect fast enough to move tokens among ranks.',
    benchmarkContext:
      'InferenceX reports EP width as part of distributed recipes. NVL72 systems can keep much wider groups inside the NVLink scale-up domain than conventional eight-chip nodes.',
    relatedTerms: [
      'mixture-of-experts',
      'wide-expert-parallelism',
      'all-to-all',
      'tensor-parallelism',
    ],
    articleSlugs: [INFERENCEX_V2, GB200_R1, GB200_KIMI, KIMI_K3],
  },
  {
    slug: 'data-parallelism',
    term: 'Data parallelism',
    abbreviation: 'DP',
    category: 'Parallelism',
    plainEnglish:
      'Data parallelism makes multiple copies of the model and divides incoming work among them, like opening more identical checkout lanes.',
    definition:
      'Data parallelism runs replicated model or layer groups on multiple ranks and distributes requests or tokens among those replicas.',
    explanation:
      'Classic DP duplicates the complete model. In LLM serving, hybrid forms such as data-parallel attention can replicate attention while expert weights use a different sharding strategy. Each replica handles separate work with less per-layer synchronization than TP.',
    significance:
      'DP scales aggregate capacity cleanly when weights fit, but replication consumes memory and repeats weight reads. Load balancing and cache locality determine how evenly the replicas are used.',
    benchmarkContext:
      'Modern MoE deployments combine DP, TP, and EP. Read the DP count together with the other two dimensions.',
    relatedTerms: ['tensor-parallelism', 'expert-parallelism', 'batching', 'mixture-of-experts'],
    articleSlugs: [INFERENCEX_V2, MI355X_DSV4, GB200_KIMI],
  },
  {
    slug: 'wide-expert-parallelism',
    term: 'Wide expert parallelism',
    abbreviation: 'Wide EP',
    category: 'Parallelism',
    plainEnglish:
      'Wide expert parallelism spreads a model’s specialists across many chips, giving each chip less expert data to hold and move.',
    definition:
      'Wide expert parallelism uses a large number of accelerator ranks for the expert-parallel group of a mixture-of-experts model.',
    explanation:
      'Spreading hundreds of experts across more ranks reduces the number of expert weights stored and streamed by each chip. Tokens from a larger peer group can also form more efficient expert batches, while dispatch and combine traffic grows across the group.',
    significance:
      'Wide EP is most effective inside a high-bandwidth scale-up network. Crossing a slower scale-out fabric can turn the same all-to-all traffic into the bottleneck and erase the memory-side benefit.',
    benchmarkContext:
      'InferenceX uses wide EP in rack-scale disaggregated recipes. Compare the EP width, decode pool size, fabric, and chip model together.',
    relatedTerms: [
      'expert-parallelism',
      'mixture-of-experts',
      'all-to-all',
      'scale-up-vs-scale-out',
    ],
    articleSlugs: [GB200_KIMI, GB200_R1, INFERENCEX_V2, GB300_DSV4],
  },
  {
    slug: 'all-reduce',
    term: 'All-reduce',
    category: 'Parallelism',
    plainEnglish:
      'All-reduce lets every chip solve one piece of a calculation, combines those pieces, and gives the combined result back to everyone.',
    definition:
      'All-reduce is a collective communication operation that combines values from every participating rank and returns the reduced result to every rank.',
    explanation:
      'Tensor-parallel layers use all-reduce to assemble partial matrix-operation results. The collective may sum or otherwise reduce values while moving data through an optimized ring, tree, or fabric-specific algorithm.',
    significance:
      'Because TP can require collectives at many layers for every generated token, all-reduce latency and bandwidth set a hard scaling limit. Small decode batches are especially sensitive to fixed communication latency.',
    benchmarkContext:
      'A higher TP width can add compute and memory bandwidth but also expands the collective group. Results must show whether the interconnect turns that larger group into a net gain.',
    relatedTerms: ['tensor-parallelism', 'all-to-all', 'nvlink', 'scale-up-vs-scale-out'],
    articleSlugs: [INFERENCEX_V2],
  },
  {
    slug: 'all-to-all',
    term: 'All-to-all',
    category: 'Parallelism',
    plainEnglish:
      'All-to-all is a coordinated exchange where every chip sends a different package of data to every other chip.',
    definition:
      'All-to-all is a collective pattern in which every participating rank sends distinct data to every other rank.',
    explanation:
      'Expert-parallel MoE layers use an all-to-all dispatch to send tokens to their selected experts and another combine operation to return expert outputs. Traffic volume and imbalance depend on token routing.',
    significance:
      'All-to-all is more demanding than simple point-to-point transfers and can become network bound as EP grows. Specialized kernels overlap communication with compute and optimize token packing to keep the fabric busy.',
    benchmarkContext:
      'Rack-scale NVLink can keep wide-EP all-to-all traffic inside the scale-up domain. Multi-node recipes over InfiniBand or RoCE must overcome a much lower per-chip scale-out bandwidth.',
    relatedTerms: [
      'expert-parallelism',
      'wide-expert-parallelism',
      'all-reduce',
      'scale-up-vs-scale-out',
    ],
    articleSlugs: [GB200_R1, GB200_KIMI, INFERENCEX_V2],
  },
  {
    slug: 'scale-up-vs-scale-out',
    term: 'Scale-up vs. scale-out networking',
    aliases: ['scale-up domain', 'scale-out fabric'],
    category: 'Parallelism',
    plainEnglish:
      'Scale-up is the ultra-fast network inside one tightly connected chip system. Scale-out is the broader network connecting separate servers or racks.',
    definition:
      'Scale-up networking connects accelerators inside one tightly coupled system, while scale-out networking connects multiple systems or racks into a larger cluster.',
    explanation:
      'Scale-up fabrics such as NVLink offer very high per-chip bandwidth and low latency for fine-grained collectives. Scale-out fabrics such as InfiniBand or RoCE reach more machines but usually provide much less bandwidth per accelerator.',
    significance:
      'Distributed inference crosses both domains. Frequent TP or EP collectives benefit disproportionately from staying inside scale-up, while coarser request routing and some prefill/decode transfers can tolerate scale-out.',
    benchmarkContext:
      'System topology determines the communication domain. A B200 in an eight-chip node and a GB200 NVL72 expose related silicon through different scale-up group sizes.',
    relatedTerms: ['nvlink', 'wide-expert-parallelism', 'all-to-all', 'tensor-parallelism'],
    articleSlugs: [INFERENCEX_V2, GB200_R1, GB200_KIMI, JALAPENO],
  },
  {
    slug: 'high-bandwidth-memory',
    term: 'High-bandwidth memory',
    abbreviation: 'HBM',
    category: 'Hardware',
    plainEnglish:
      'HBM is the chip’s small pool of extremely fast nearby memory, where model weights and working data must fit while inference runs.',
    definition:
      'High-bandwidth memory is stacked memory placed close to an accelerator to provide much higher bandwidth than conventional server memory.',
    explanation:
      'HBM stores model weights, activations, workspace, and KV cache. Capacity determines which models, batch sizes, and parallel layouts fit; bandwidth determines how quickly memory-bound kernels can stream that state.',
    significance:
      'LLM decode often reads far more data than it computes per token, making HBM bandwidth a primary performance limit. Extra capacity can also enable a more efficient recipe even when nominal compute remains similar.',
    benchmarkContext:
      'InferenceX hardware comparisons separate HBM capacity from bandwidth. For example, GB300’s larger capacity fits wider prefill/decode layouts than GB200 despite similar bandwidth per chip.',
    relatedTerms: ['memory-bandwidth', 'decode', 'kv-cache', 'quantization'],
    articleSlugs: [GB300_DSV4, B200_KIMI, MI355X_DSV4, JALAPENO],
  },
  {
    slug: 'memory-bandwidth',
    term: 'Memory bandwidth',
    aliases: ['HBM bandwidth'],
    category: 'Hardware',
    plainEnglish:
      'Memory bandwidth is the width of the pipe feeding data to the chip’s compute units. A wider pipe keeps them from sitting idle.',
    definition:
      'Memory bandwidth is the rate at which data can be transferred between accelerator memory and the compute units.',
    explanation:
      'A kernel is memory-bandwidth bound when moving its required bytes takes longer than performing its arithmetic. LLM decode frequently enters this regime because each step streams model or expert weights and KV-cache state for relatively little new-token computation.',
    significance:
      'A kernel waiting on memory gains little from additional tensor-core FLOPS. Quantization, batching, cache compression, and expert sharding help by reducing bytes moved or amortizing each weight read across more tokens.',
    benchmarkContext:
      'Use the shape of the concurrency curve to infer regime changes carefully: low batches may be launch or bandwidth bound, while large batches can raise arithmetic intensity and approach compute saturation. Identify the measured path and byte denominator. The Blackwell port separates DRAM bandwidth, SMEM fill throughput, and L2 traffic; multicast can deliver the same input to multiple destinations without fetching every delivered byte from HBM.',
    relatedTerms: [
      'bytes-in-flight',
      'high-bandwidth-memory',
      'decode',
      'quantization',
      'wide-expert-parallelism',
    ],
    articleSlugs: ['dissecting-nvidia-blackwell-tensor', B200_KIMI, GB300_DSV4, SGLANG_056],
  },
  {
    slug: 'nvlink',
    term: 'NVLink',
    aliases: ['NVIDIA NVLink'],
    category: 'Hardware',
    plainEnglish:
      'NVLink is NVIDIA’s high-speed highway between chips, allowing them to cooperate much faster than over ordinary server networking.',
    definition:
      'NVLink is NVIDIA’s high-bandwidth accelerator interconnect for moving data directly among chips within a scale-up domain.',
    explanation:
      'NVSwitch systems connect multiple NVLink endpoints so collectives can span a node or a 72-chip rack-scale domain. The generation depends on the platform: Blackwell NVL72 uses NVLink 5, while the Rubin article identifies NVLink 6 Switch as part of Vera Rubin. This scale-up fabric is distinct from the networking used between systems.',
    significance:
      'Large TP and especially wide-EP groups exchange data at every generated token. Keeping those collectives on NVLink can make a rack-scale recipe faster than a similar chip count spread across scale-out links.',
    benchmarkContext:
      'InferenceX compares both node-level chips and NVL72 systems. Interpret the system topology and parallel group width before attributing the entire result to per-chip compute.',
    relatedTerms: ['scale-up-vs-scale-out', 'all-to-all', 'all-reduce', 'wide-expert-parallelism'],
    articleSlugs: [GB200_R1, GB200_KIMI, INFERENCEX_V2, VR_RUBIN, VR_RUBIN_AGENTIC],
  },
  {
    slug: 'quantization',
    term: 'Quantization',
    aliases: ['low-precision inference', 'weight quantization'],
    category: 'Numerical precision',
    plainEnglish:
      'Quantization stores the model’s numbers with fewer bits, making it smaller and faster to move, usually with a carefully controlled loss of precision.',
    definition:
      'Quantization represents model weights, activations, or cache values with fewer bits than a higher-precision baseline.',
    explanation:
      'Lower precision reduces memory footprint and bytes transferred and can use faster low-precision tensor-core paths. A complete recipe must specify what is quantized, the format, scaling method, kernel support, and any higher-precision operations retained for stability.',
    significance:
      'A nominal format alone says little about speed or quality. Conversion quality, model calibration, outliers, kernel maturity, and hardware support determine the result.',
    benchmarkContext:
      'InferenceX treats precision as a first-class recipe dimension and pairs throughput measurements with accuracy checks. Compare FP8, FP4, NVFP4, MXFP4, and INT4 only when the model, workload, engine, and quality bar are compatible.',
    relatedTerms: ['fp8', 'fp4', 'int4', 'bf16', 'kv-cache-quantization'],
    articleSlugs: [INFERENCEX_V2, B200_KIMI, B200_GLM5, MI355X_DSV4],
  },
  {
    slug: 'fp8',
    term: 'FP8',
    aliases: ['8-bit floating point'],
    category: 'Numerical precision',
    plainEnglish:
      'FP8 is a compact 8-bit way to store and calculate with model numbers, reducing memory use and often speeding up inference.',
    definition:
      'FP8 is a family of eight-bit floating-point formats used to reduce model storage, memory traffic, and compute cost relative to FP16 or BF16.',
    explanation:
      'Common FP8 encodings trade exponent range against mantissa precision. Serving recipes may use FP8 for weights, activations, KV cache, or selected kernels, with scaling metadata and higher-precision accumulation where needed.',
    significance:
      'FP8 is broadly supported on recent NVIDIA and AMD accelerators and often serves as a stable low-precision baseline. Actual performance depends on end-to-end kernel coverage; fallback operations can erase theoretical gains.',
    benchmarkContext:
      'An InferenceX FP8 label covers the complete recipe. The checkpoint filename, engine, attention backend, KV-cache format, chip generation, and MTP setting can all change the curve.',
    relatedTerms: ['quantization', 'fp4', 'high-bandwidth-memory', 'rocm', 'cuda'],
    articleSlugs: [INFERENCEX_V2, MI355X_GLM5, B200_MINIMAX],
  },
  {
    slug: 'fp4',
    term: 'FP4',
    aliases: ['4-bit floating point'],
    category: 'Numerical precision',
    plainEnglish:
      'FP4 compresses model numbers into just 4 bits. That can make inference much faster and smaller, but leaves less room for numerical detail.',
    definition:
      'FP4 refers to four-bit floating-point formats used for very low-precision model representation and accelerated matrix operations.',
    explanation:
      'Four-bit formats roughly halve weight storage and traffic again relative to FP8, but their tiny value space requires carefully chosen scaling and hardware-specific kernels. The FP4 label covers several concrete formats.',
    significance:
      'For memory-bound LLM inference, reducing weight bytes can deliver large throughput and capacity gains. Model quality and unsupported operations must be checked because aggressive precision reduction can also introduce error or fallback overhead.',
    benchmarkContext:
      'InferenceX identifies concrete recipe formats such as NVFP4 and MXFP4 where possible and validates representative configurations. Each FP4 line still has its own numerical and operational behavior.',
    relatedTerms: ['quantization', 'nvfp4', 'mxfp4', 'fp8', 'memory-bandwidth'],
    articleSlugs: [INFERENCEX_V2, B200_KIMI, MI355X_DSV4, SGLANG_056, AGENTX_QWEN_B300],
  },
  {
    slug: 'nvfp4',
    term: 'NVFP4',
    expansion: 'NVIDIA 4-Bit Floating Point',
    aliases: ['NVIDIA FP4'],
    category: 'Numerical precision',
    plainEnglish:
      'NVFP4 is NVIDIA’s Blackwell-optimized version of 4-bit model math, designed to move less data and use the chip’s fastest low-precision hardware.',
    definition:
      'NVFP4 is NVIDIA’s block-scaled four-bit floating-point quantization format for Blackwell-generation tensor-core inference.',
    explanation:
      'Weights and activations are represented with compact FP4 values plus scaling information for small blocks. The exact checkpoint, scaling recipe, and kernel path determine both model quality and achieved throughput.',
    significance:
      'NVFP4 can reduce weight bandwidth and activate Blackwell FP4 compute paths, which is especially valuable for large MoE decode. The gain appears only when the serving engine supports the model’s attention, routing, and expert kernels end to end.',
    benchmarkContext:
      'InferenceX articles compare NVFP4 with FP8 or INT4 at matched interactivity. Model workload and cost assumptions stay explicit because a precision label alone cannot establish a fair benchmark.',
    relatedTerms: ['fp4', 'quantization', 'fp8', 'memory-bandwidth', 'cuda'],
    articleSlugs: [
      B200_GLM5,
      B200_MINIMAX,
      B200_KIMI,
      SGLANG_056,
      'aws-trainium3-deep-dive-a-potential',
    ],
  },
  {
    slug: 'mxfp4',
    term: 'MXFP4',
    aliases: ['microscaling FP4', 'OCP MX FP4'],
    category: 'Numerical precision',
    plainEnglish:
      'MXFP4 is a 4-bit format that gives small groups of numbers their own scale, helping very compact values keep enough useful range.',
    definition:
      'MXFP4 is a microscaling four-bit floating-point format that shares a scale across small blocks of values.',
    explanation:
      'Block-level scaling gives four-bit values a useful local dynamic range while keeping storage and movement compact. Hardware and software must agree on the block layout, scale representation, and supported matrix kernels.',
    significance:
      'MXFP4 is used in AMD and cross-vendor low-precision inference paths. Checkpoint preparation and kernel coverage determine the practical result; bit width alone does not capture it.',
    benchmarkContext:
      'InferenceX records MXFP4 as part of a complete engine and hardware recipe. Comparisons with NVFP4 or FP8 should use the same model, sequence length, quality requirements, and interactivity target.',
    relatedTerms: ['fp4', 'quantization', 'nvfp4', 'rocm', 'memory-bandwidth'],
    articleSlugs: [MI355X_KIMI, INFERENCEX_V2, JALAPENO, 'aws-trainium3-deep-dive-a-potential'],
  },
  {
    slug: 'mixture-of-experts',
    term: 'Mixture of experts',
    abbreviation: 'MoE',
    aliases: ['sparse MoE'],
    category: 'Model architecture',
    plainEnglish:
      'A mixture-of-experts model is like a large team of specialists: it calls only the few experts best suited to each token instead of using the whole team every time.',
    definition:
      'A mixture-of-experts model contains many feed-forward expert networks but routes each token through only a selected subset.',
    explanation:
      'A router scores experts for each token, and top-k routing activates the chosen experts plus any shared experts. This lets total parameter count grow much larger than the computation used for one token.',
    significance:
      'MoE inference trades arithmetic sparsity for systems complexity. Expert weights still consume memory, routing can become imbalanced, and distributed deployments require all-to-all communication for dispatch and combine.',
    benchmarkContext:
      'InferenceX covers models with hundreds of experts and reports both total and activated parameters where relevant. TP, EP, DP, precision, and network topology determine whether MoE sparsity becomes a real serving advantage.',
    relatedTerms: [
      'expert-parallelism',
      'wide-expert-parallelism',
      'all-to-all',
      'speculative-decoding',
    ],
    articleSlugs: [GB300_DSV4, B200_KIMI, B200_MINIMAX, MI355X_KIMI, KIMI_K3],
  },
  {
    slug: 'multi-head-latent-attention',
    term: 'Multi-head latent attention',
    abbreviation: 'MLA',
    category: 'Model architecture',
    plainEnglish:
      'MLA compresses the model’s notes about earlier tokens so long conversations use less memory and are cheaper to continue.',
    definition:
      'Multi-head latent attention compresses attention key and value state into a lower-dimensional latent representation to reduce KV-cache size and memory traffic.',
    explanation:
      'Instead of storing full per-head keys and values for every prior token, MLA stores compressed state and reconstructs or consumes the needed representations through model-specific projections. Implementations require specialized attention kernels.',
    significance:
      'Reducing KV-cache bytes increases feasible context length and concurrency and can lower decode bandwidth pressure. Kernel shape support and tensor-parallel layout can still create large performance differences.',
    benchmarkContext:
      'Several DeepSeek-derived models in InferenceX use MLA. Articles track fixes where an attention backend handled one heads-per-rank shape efficiently but failed or fell back on another.',
    relatedTerms: ['kv-cache', 'decode', 'sparse-attention', 'tensor-parallelism'],
    articleSlugs: [MI355X_KIMI, B200_GLM5, MI355X_DSV4, SGLANG_056, KIMI_K3],
  },
  {
    slug: 'sparse-attention',
    term: 'Sparse attention',
    aliases: ['DeepSeek Sparse Attention', 'DSA'],
    category: 'Model architecture',
    plainEnglish:
      'Sparse attention lets the model look back at only the most useful parts of a long context instead of rereading every earlier token.',
    definition:
      'Sparse attention limits which prior tokens each query attends to instead of computing attention over the entire available context.',
    explanation:
      'The sparsity pattern may select local, compressed, indexed, or learned subsets of the context. This reduces work and memory movement for long sequences, but the model architecture and runtime need matching indexer and attention kernels.',
    significance:
      'Sparse attention can make very long context practical, but theoretical sparsity alone says little about runtime. Index construction, irregular access, kernel fusion, and precision support determine the realized speedup.',
    benchmarkContext:
      'InferenceX tracks model-specific sparse-attention stacks such as DSA on GLM-5 and DeepSeek-V4. Engine versions and backend choices are part of the result because support has changed rapidly. On Ascend, selected KV data must still be fetched in a hardware-friendly layout. Reducing the number of attended tokens does not automatically minimize physical transfers when alignment, transfer granularity, and index processing add work.',
    relatedTerms: [
      'memory-transfer-engine',
      'multi-head-latent-attention',
      'kv-cache',
      'decode',
      'inference-engine',
    ],
    articleSlugs: [
      'huawei-deepseek',
      B200_GLM5,
      MI355X_DSV4,
      GB300_DSV4,
      KIMI_K3,
      'sparse-savings-persistent-demand-inside-glm53',
    ],
  },
  {
    slug: 'cuda',
    term: 'CUDA',
    aliases: ['NVIDIA CUDA'],
    category: 'Software',
    plainEnglish: 'CUDA is NVIDIA’s software toolbox for making programs run on its chips.',
    definition:
      'CUDA is NVIDIA’s chip computing platform, programming model, compiler toolchain, and library ecosystem.',
    explanation:
      'LLM engines use CUDA kernels and libraries for matrix multiplication, attention, collectives, graph capture, memory management, and custom fused operations. Container, driver, CUDA, and chip architecture versions must be compatible.',
    significance:
      'Serving performance depends on the software above the silicon. New kernels, CUDA Graph usage, compiler specialization, and library releases can move the benchmark curve without changing the chip.',
    benchmarkContext:
      'InferenceX recipes pin container images and therefore a concrete CUDA stack. Historical comparisons can isolate the effect of an engine image bump on otherwise identical hardware and configuration.',
    relatedTerms: ['inference-engine', 'nvfp4', 'nvlink', 'rocm', 'tensorrt-llm'],
    articleSlugs: [SGLANG_056, B200_GLM5, INFERENCEX_V2, TILERT],
  },
  {
    slug: 'rocm',
    term: 'ROCm',
    aliases: ['AMD ROCm'],
    category: 'Software',
    plainEnglish:
      'ROCm is AMD’s software toolbox for running AI and other high-performance programs on AMD chips.',
    definition:
      'ROCm is AMD’s open chip computing software platform, including runtimes, compilers, communication libraries, and optimized math and AI kernels.',
    explanation:
      'vLLM and SGLang use ROCm plus AMD-specific libraries and kernel projects to run on Instinct accelerators. Model support depends on compatible attention, MoE, quantization, collective, and graph-execution paths.',
    significance:
      'Software maturity can dominate cross-vendor inference results. Rapid kernel and engine work has produced multi-fold gains on unchanged MI355X hardware, while missing paths can leave strong theoretical silicon underused.',
    benchmarkContext:
      'InferenceX preserves engine versions and run dates so ROCm improvements can be measured over time. A point-in-time comparison should not be generalized to a later software release.',
    relatedTerms: ['inference-engine', 'mxfp4', 'cuda', 'vllm', 'sglang'],
    articleSlugs: [MI355X_KIMI, MI355X_DSV4, MI355X_QWEN, INFERENCEX_V2],
  },
  {
    slug: 'vllm',
    term: 'vLLM',
    category: 'Software',
    plainEnglish:
      'vLLM is open-source software that organizes requests and chip memory so language models can serve many users efficiently.',
    definition:
      'vLLM is an open-source LLM inference and serving engine focused on high-throughput scheduling, memory-efficient KV-cache management, and broad model and hardware support.',
    explanation:
      'Its runtime coordinates continuous batching, distributed workers, attention backends, quantized kernels, and OpenAI-compatible serving. Production recipes may also run vLLM workers beneath an orchestration layer such as NVIDIA Dynamo.',
    significance:
      'vLLM releases and backend changes can alter performance across the curve. Model-specific MoE kernels, attention dispatch, wide-EP communication, and scheduler paths all contribute to the result.',
    benchmarkContext:
      'InferenceX treats vLLM as one engine option and pins the exact image in each recipe. Engine name alone does not set a fixed performance level, so comparisons must match model, precision, workload, and topology.',
    relatedTerms: ['inference-engine', 'nvidia-dynamo', 'kv-cache', 'sglang', 'rocm'],
    articleSlugs: [MI355X_KIMI, GB200_KIMI, B200_MINIMAX, B200_KIMI, KIMI_K3, TILERT],
  },
  {
    slug: 'sglang',
    term: 'SGLang',
    category: 'Software',
    plainEnglish:
      'SGLang is open-source software for serving language models quickly, with scheduling and optimization features for complex AI workloads.',
    definition:
      'SGLang is an open-source serving engine and language-model programming system optimized for high-performance LLM and multimodal inference.',
    explanation:
      'The serving runtime includes continuous batching, prefix-aware scheduling, distributed parallelism, speculative decoding, and multiple attention and MoE kernel backends across NVIDIA and AMD chips.',
    significance:
      'SGLang releases and model-specific kernel work can change throughput on the same hardware. Scheduler overhead matters at low concurrency, while attention, MoE, and communication kernels dominate other regions.',
    benchmarkContext:
      'InferenceX continuously reruns pinned SGLang recipes. Version-to-version curves show where a change affects performance across the operating range and reveal regressions or gains hidden by one peak point.',
    relatedTerms: ['inference-engine', 'eagle', 'vllm', 'rocm', 'cuda'],
    articleSlugs: [
      SGLANG_056,
      B200_GLM5,
      MI355X_DSV4,
      MI355X_GLM5,
      MI355X_QWEN,
      AGENTX_QWEN_SGLANG,
    ],
  },
  {
    slug: 'tensorrt-llm',
    term: 'TensorRT-LLM',
    aliases: ['TRT-LLM', 'TRTLLM'],
    category: 'Software',
    plainEnglish:
      'TensorRT-LLM is NVIDIA’s optimized software stack for getting high inference performance from NVIDIA chips.',
    definition:
      'TensorRT-LLM is NVIDIA’s inference stack for compiling, optimizing, and serving large language models on NVIDIA chips.',
    explanation:
      'It provides NVIDIA-tuned kernels, quantization paths, distributed execution, and model-specific optimizations. It can run as a serving backend and its kernels can also appear inside other engines through integrations.',
    significance:
      'Tight hardware integration can expose Blackwell and NVL72 features quickly, but model support and engine compatibility remain version specific. A TensorRT-LLM label therefore needs a concrete container and recipe.',
    benchmarkContext:
      'InferenceX includes direct TensorRT-LLM and Dynamo TensorRT-LLM configurations and also tracks cases where SGLang or vLLM uses a TRT-LLM-derived kernel backend.',
    relatedTerms: ['inference-engine', 'cuda', 'nvidia-dynamo', 'nvfp4', 'sglang'],
    articleSlugs: [GB200_R1, INFERENCEX_V2, B200_GLM5, B200_MINIMAX, AGENTX_M3_TRT],
  },
  {
    slug: 'nvidia-dynamo',
    term: 'NVIDIA Dynamo',
    aliases: ['Dynamo'],
    category: 'Software',
    plainEnglish:
      'NVIDIA Dynamo coordinates many chip workers. It routes requests, moves model memory, and assigns prompt reading and answer generation to the right pools.',
    definition:
      'NVIDIA Dynamo is a distributed inference framework that orchestrates request routing, worker pools, KV-cache movement, and disaggregated serving.',
    explanation:
      'Dynamo can place prefill and decode on separately scaled pools and use engines such as vLLM or TensorRT-LLM as worker runtimes. Kernels remain inside those engines while Dynamo handles the surrounding data and control paths.',
    significance:
      'Rack-scale performance depends on the single-chip runtime plus routing, cache transfer, topology awareness, and pool sizing. Together they determine whether wide parallelism and disaggregation improve end-to-end performance.',
    benchmarkContext:
      'Labels such as Dynamo vLLM and Dynamo TRT-LLM identify both layers of the recipe. InferenceX articles specify the prefill/decode topology because two Dynamo configurations can have very different performance.',
    relatedTerms: [
      'disaggregated-inference',
      'vllm',
      'tensorrt-llm',
      'kv-cache',
      'wide-expert-parallelism',
    ],
    articleSlugs: [GB200_R1, GB300_DSV4, GB200_KIMI, INFERENCEX_V2],
  },
  {
    slug: 'e2e-normalized-interactivity',
    term: 'E2E Normalized Interactivity',
    aliases: ['normalized interactivity', 'OSL/E2EL'],
    category: 'Benchmark metrics',
    plainEnglish:
      'This metric asks how fast a whole answer arrives, counting the wait before the first word as well as the streaming speed after it.',
    definition:
      'E2E Normalized Interactivity is the effective per-user token rate across a complete request: output tokens divided by end to end latency.',
    explanation:
      'Substituting end to end latency for time to first token plus output length times time per output token gives approximately 1 divided by the sum of inter-token latency and TTFT divided by output tokens. The result is ordinary interactivity plus a penalty proportional to first-token wait. Normalized here means normalized by output length, not scaled to a 0 to 1 score or measured against another system.',
    significance:
      'Interactivity alone rewards a recipe that streams quickly after making the user wait, and TTFT alone rewards one that starts fast and then crawls. Folding both into one number exposes operating points that look strong on a single axis. Short responses feel the TTFT penalty most, because there are fewer tokens to amortize the wait across.',
    benchmarkContext:
      'InferenceX exposes this as an experimental x-axis mode for agentic runs, which is why it needs persisted per-request traces and is unavailable for unofficial-run overlays. It is deliberately imperfect: it penalizes high TTFT heavily and does not capture every nuance of prefill and decode disaggregation, so AgentX submissions still optimize interactivity and TTFT separately.',
    measurement: { label: 'Typical unit', value: 'tokens/second/user (tok/s/user)' },
    relatedTerms: ['interactivity', 'time-to-first-token', 'time-per-output-token', 'latency'],
    articleSlugs: [AGENTX_V3, AGENT_BENCHMARK, AGENTX_GLM_ATOM],
  },
  {
    slug: 'tokens-per-dollar',
    term: 'Tokens per dollar',
    abbreviation: 'tok/$',
    aliases: ['tokens per $1 TCO'],
    category: 'Benchmark metrics',
    plainEnglish:
      'Tokens per dollar asks how many tokens one dollar of infrastructure spend can produce under the cost basis named on the chart.',
    definition:
      'Total tokens per dollar divides total tokens produced per chip-hour by the modeled all-in infrastructure cost per chip-hour.',
    explanation:
      'The owned (Large Hyperscaler Volume) and 3-year rental Commit variants use their corresponding TCO hourly rates. Historical Trends interpolates the matching total, input, or output throughput and then applies the hourly-cost multiplier.',
    significance:
      'The metric measures hardware and software cost efficiency, so comparisons must use the same model, workload, interactivity target, token type, and infrastructure cost basis.',
    benchmarkContext:
      'InferenceX exposes separate total-token axes for owned (Large Hyperscaler Volume) and 3-year rental Commit costs. The owned Large Hyperscaler Volume axis is the dashboard default y-axis. Token Revenue per GPU Hour is the separate metric that uses normalized or OpenRouter token sale prices.',
    measurement: { label: 'Typical unit', value: 'tokens per $1 TCO (tok/$)' },
    relatedTerms: [
      'cost-per-million-tokens',
      'performance-per-dollar',
      'total-cost-of-ownership',
      'throughput',
    ],
    articleSlugs: [AGENTX_V3, INFERENCEX_V2, B200_GLM5, AGENTX_QWEN_B300],
  },
  {
    slug: 'energy-per-token',
    term: 'Energy per token',
    abbreviation: 'J/token',
    aliases: ['joules per token', 'joules per query'],
    category: 'Benchmark metrics',
    plainEnglish:
      'Energy per token is how much electricity the system spends to produce one token, the power-side counterpart of cost per token.',
    definition:
      'Energy per token is the electrical energy consumed per token produced, reported either from all-in provisioned power or from measured accelerator telemetry.',
    explanation:
      'The two bases answer different questions and are not interchangeable. All-in provisioned figures divide a facility power budget, including power delivery and cooling overhead, by measured token rates. Measured figures come from accelerator telemetry during the run and describe the chips alone. InferenceX also reports measured energy per successful query and average power as a percentage of thermal design power.',
    significance:
      'Power, not capital, is often the binding constraint on new deployments, and a system that produces more tokens per joule serves more demand from the same utility allocation. The percentage of TDP figure separately reveals how hard a recipe actually drives its accelerators, which a token-normalized number alone hides.',
    benchmarkContext:
      'Read the label before comparing: all-in provisioned and measured values differ by the facility overhead between them. InferenceX withholds measured energy where the underlying telemetry is invalid or its scope is ambiguous, so a missing value means the measurement could not be trusted rather than that the run drew no power.',
    measurement: { label: 'Typical unit', value: 'joules per token (J/tok)' },
    relatedTerms: ['tokens-per-megawatt', 'throughput', 'total-cost-of-ownership', 'concurrency'],
    articleSlugs: [INFERENCEMAX, INFERENCEX_V2, AGENTX_V3, JALAPENO],
  },
  {
    slug: 'context-parallelism',
    term: 'Context parallelism',
    abbreviation: 'CP',
    aliases: ['PCP', 'DCP', 'sequence parallelism'],
    category: 'Parallelism',
    plainEnglish:
      'Context parallelism splits one long prompt across several chips so they share the work of reading it and of scanning its stored attention state.',
    definition:
      'Context parallelism distributes attention computation or KV state along the sequence dimension across accelerators, including prefill context parallelism (PCP) and decode context parallelism (DCP).',
    explanation:
      'PCP partitions new query-token computation and exchanges the needed keys and values, using a gather or a ring depending on the implementation. DCP shards KV state by token position, then combines local attention results and normalization statistics. A DCP-sharded cache can also be used during prefill; the names describe common optimization goals rather than mutually exclusive execution phases.',
    significance:
      'Tensor parallelism can shard KV heads when the architecture has enough independent heads. Replication becomes a problem when the TP degree exceeds that head count or the model shares a latent cache across heads. Context parallelism can reduce that duplication or distribute long-prompt work, with communication and memory trade-offs that depend on the recipe.',
    benchmarkContext:
      'InferenceX surfaces DCP and PCP degrees alongside TP, EP, and DP. The November 2026 TPU AgentX article describes DCP for GLM and its use during Kimi K3 prefill. Support must be checked for the selected engine, model, and version rather than inferred from an older vendor support matrix.',
    relatedTerms: [
      'decode-context-parallelism',
      'prefill-context-parallelism',
      'tensor-parallelism',
      'kv-cache',
      'prefill',
      'decode',
    ],
    articleSlugs: [TPU_AGENTX, AGENTX_V3, INFERENCEX_V2, AGENTX_M3_RACK],
  },
  {
    slug: 'kv-cache-offload',
    term: 'KV cache offloading',
    aliases: ['KV cache offload', 'KV offloading', 'KV cache tiering'],
    category: 'Serving',
    plainEnglish:
      'KV cache offloading parks attention state the chips cannot hold in host memory, so a long session can be resumed instead of recomputed.',
    definition:
      'KV cache offloading moves KV blocks out of accelerator memory into a slower tier, host DRAM first and NVMe below it, and loads them back when a later request reuses that prefix.',
    explanation:
      'Offload is usually a write-through cache: a prefix written to the HBM cache is also written to the slower tier, so it helps most when the offload pool is roughly one and a half to three times HBM capacity. Reloading a long prefix beats recomputing it by a wide margin at agentic context lengths, but the arithmetic reverses for short prompts, where the transfer costs more than the prefill it avoids.',
    significance:
      'Long agentic sessions exceed HBM KV capacity well before they exceed a plausible DRAM budget, so offload decides how many concurrent conversations stay resumable. It also shifts the bottleneck: once prefixes survive, store and load paths, transfer batching, and index bookkeeping become the costs worth optimizing.',
    benchmarkContext:
      'InferenceX rings every point that used KV offload with a dashed halo, whether or not it is Pareto optimal, and the point detail view names the offload type and engine alongside the chip and CPU cache hit rates. Engram parameter offloading moves learned embedding rows, not request-specific attention state; an Engram table outside HBM does not by itself establish that a run used KV offload.',
    relatedTerms: [
      'kv-cache',
      'prefix-caching',
      'cpu-offloading',
      'nvme-offloading',
      'kv-cache-manager',
      'high-bandwidth-memory',
      'parameter-offloading',
    ],
    articleSlugs: [AGENTX_V3, AGENTIC_WORKLOADS, KIMI_K3, AGENTX_DSV4_B200_B300, ENGRAM],
  },
  {
    slug: 'cpu-offloading',
    term: 'CPU offloading',
    aliases: ['CPU offload', 'DRAM offloading', 'host memory offloading'],
    category: 'Serving',
    plainEnglish:
      'CPU offloading keeps model data or reusable attention state in host DRAM, freeing accelerator memory while adding host-memory access costs.',
    definition:
      'CPU offloading stores model parameters or KV cache in host CPU DRAM instead of accelerator HBM. The serving implementation determines whether data is explicitly copied or accessed directly by the GPU.',
    explanation:
      'KV cache offloading preserves request-specific attention state through systems such as LMCache, SGLang HiCache, Mooncake Store, and Dynamo KVBM. Parameter offloading instead places learned model data in DRAM. The Engram article describes a GPU kernel selecting and dequantizing sparse embedding rows directly from pinned host memory through UVA, while retaining full decode graphs. These paths have different access patterns and should be named separately.',
    significance:
      'DRAM offloading decides how many concurrent agent sessions stay resumable once their combined KV working set exceeds HBM. It is not free capacity: at high concurrency, heavy reliance on the DRAM tier adds reload traffic that can push interactivity below acceptable levels, so the useful question is when the tier helps rather than whether it exists.',
    benchmarkContext:
      'AgentX treats CPU KV offloading as an allowed, optional optimization. Its KV-offload markers and cache hit rates describe that path, not Engram parameter placement. The Engram article reports a B300 configuration moving from TP4 to TP2 with DRAM offload and improving its Pareto curve by up to 1.6x; this is a measured configuration result, not a universal DRAM speedup.',
    relatedTerms: [
      'kv-cache-offload',
      'nvme-offloading',
      'kv-cache-manager',
      'kv-cache',
      'high-bandwidth-memory',
    ],
    articleSlugs: [AGENTX_V3, AGENTIC_WORKLOADS, AGENTX_DSV4_B200_B300, ENGRAM],
  },
  {
    slug: 'nvme-offloading',
    term: 'NVMe offloading',
    aliases: ['NVMe offload', 'SSD offloading', 'flash KV cache offload'],
    category: 'Serving',
    plainEnglish:
      'NVMe offloading stores model data or attention state on SSDs, trading cheaper capacity for a more expensive access path.',
    definition:
      'NVMe offloading places model parameters or reusable KV cache on NVMe SSDs below the accelerator and host-memory tiers. Parameter lookup and KV-prefix restoration are distinct uses of the same storage tier.',
    explanation:
      'KV offloading can preserve prefixes after DRAM eviction. Engram offloading instead retrieves learned embedding rows. The article tests a memory-mapped SSD-backed Engram table whose pages may remain in the filesystem cache. Its unoptimized path copies row IDs to the CPU, deduplicates and gathers rows, then transfers them to the GPU. A warm page cache eliminates storage reads but not this coordination or copying.',
    significance:
      'NVMe offloading effectively lengthens cache lifetime for long-lived agent sessions, which matters as agents wait on tools, humans, or CI for minutes at a time. It is workload dependent: a high-concurrency deployment where DRAM offloading already degrades latency will not be rescued by an even slower tier, because the bottleneck is reload bandwidth rather than capacity.',
    benchmarkContext:
      'The Engram article reports about 121 million total tokens per dollar for DRAM versus 52 million for SSD near 125 tokens/s/user on its B200 configurations. GDS was not enabled, and the experiment measures the whole serving path rather than isolated SSD latency. This parameter-offload experiment does not establish support for NVMe KV offloading in AgentX.',
    relatedTerms: [
      'kv-cache-offload',
      'cpu-offloading',
      'kv-cache-manager',
      'kv-cache',
      'prefix-cache-hit-rate',
      'memory-mapped-file',
    ],
    articleSlugs: [AGENTX_V3, AGENTIC_WORKLOADS, ENGRAM],
  },
  {
    slug: 'long-context',
    term: 'Long context',
    aliases: ['long-context inference', 'long-context serving', 'long context length'],
    category: 'Serving',
    plainEnglish:
      'Long context means the model is working over a very large amount of conversation, code, or documents at once, which stresses memory far more than raw compute.',
    definition:
      'Long context describes inference where prompts and accumulated conversation history reach tens or hundreds of thousands of tokens, so KV cache capacity, memory bandwidth, and cache reuse dominate serving behavior.',
    explanation:
      'KV cache size grows with every token in context, and prefill cost grows even faster, so long-context traffic drains HBM well before compute runs out. Coding agents are the canonical source: each turn appends files, tool output, and earlier responses to a session that can span hours. Model architectures respond with sliding window, latent, linear, and sparse attention, while serving stacks respond with prefix caching, KV cache offloading to DRAM and NVMe, and context parallelism.',
    significance:
      'Hardware and engine rankings measured on short fixed sequences do not transfer to long-context traffic, because the binding constraint shifts from arithmetic throughput to KV capacity and movement. Concurrency limits appear as capacity cliffs, and the systems that handle them define whether agents, retrieval pipelines, and document analysis are economical to serve.',
    benchmarkContext:
      'InferenceX covers long context from both directions: fixed sequence scenarios pin lengths such as 8K in and 1K out, while AgentX replays multi-turn coding sessions whose contexts grow turn by turn toward realistic agent working sets, sweeping concurrency across the HBM capacity cliff.',
    relatedTerms: [
      'context-window',
      'kv-cache',
      'kv-cache-offload',
      'agentic-coding-workload',
      'sparse-attention',
      'context-parallelism',
    ],
    articleSlugs: [AGENTIC_WORKLOADS, AGENTX_V3, KIMI_K3],
  },
  {
    slug: 'kv-cache-manager',
    term: 'KV cache manager',
    aliases: ['Mooncake', 'LMCache', 'HiCache'],
    category: 'Software',
    plainEnglish:
      'A KV cache manager is the component that stores attention state outside the chips and decides what to keep, evict, and fetch back.',
    definition:
      'A KV cache manager is a pluggable layer beneath an inference engine that stores reusable KV blocks across memory tiers and manages their placement, eviction, and transfer.',
    explanation:
      'Engines expose a connector interface, so managers such as Mooncake Store, LMCache, and SGLang HiCache can serve different runtimes. The manager keys blocks by prefix hash and places them in host DRAM, local NVMe, or a remote backend, while a separate transfer engine such as Mooncake Transfer Engine or NIXL performs the byte movement. Several paths can coexist inside one engine.',
    significance:
      'Once a workload reuses prefixes heavily, correctness and accounting in this layer matter as much as kernel speed. Hybrid-attention models make it harder still, because a model carrying several cache groups with different shapes and lifetimes cannot be described by a connector that assumes one uniform block geometry.',
    benchmarkContext:
      'InferenceX records the KV offload backend as run metadata and shows it in the AgentX point detail view. Framework labels name the combination rather than the engine alone, so a recipe reads as Mooncake ATOMesh or MoRI SGLang instead of just its engine.',
    relatedTerms: ['kv-cache-offload', 'kv-cache', 'prefix-caching', 'inference-engine'],
    articleSlugs: [AGENTX_V3, KIMI_K3, INFERENCEX_V2],
  },
  {
    slug: 'kv-aware-routing',
    term: 'KV-aware routing',
    aliases: ['cache-aware routing', 'session affinity'],
    category: 'Serving',
    plainEnglish:
      'KV-aware routing sends a request to the worker that already holds its conversation state, instead of to whichever worker is least busy.',
    definition:
      'KV-aware routing selects a worker using where cached prefix state already resides, rather than on queue depth or load alone.',
    explanation:
      'A request carrying no reusable history can go anywhere, and load balancing is the only question worth asking. A request carrying megabytes of cached prefix is different: sending it to an idle worker that lacks that prefix pays for the whole prompt again. Routers therefore track cache events, hash sessions to consistent workers, and keep data-parallel ranks sticky to the sessions whose state they own.',
    significance:
      'Under data-parallel attention each rank owns a private slice of the cache pool, so a long session landing on the wrong rank recomputes everything and the measured hit rate collapses far below its theoretical ceiling. Affinity alone is not enough either, since unchecked stickiness concentrates load on one hot worker, so cache balance has to enter the routing score.',
    benchmarkContext:
      'Routing sits outside the engine, so InferenceX treats it as part of the recipe: labels such as Dynamo vLLM, llm-d vLLM, and Mooncake ATOMesh name the orchestration layer as well as the runtime. Its cost scales with the number and length of live prefixes rather than with tokens generated, which is why it can become the bottleneck on agentic traffic once kernels improve.',
    relatedTerms: [
      'prefix-caching',
      'nvidia-dynamo',
      'data-parallelism',
      'disaggregated-inference',
    ],
    articleSlugs: [AGENTX_V3, AGENTIC_WORKLOADS, AGENTX_M3_RACK],
  },
  {
    slug: 'tilert',
    term: 'TileRT',
    aliases: ['TileRT engine'],
    category: 'Software',
    plainEnglish:
      'TileRT is an inference runtime built for very fast single-user generation, compiling a model into one resident program instead of many separate kernel launches.',
    definition:
      'TileRT is an inference engine that targets ultra-low-latency serving by abolishing the individual kernel as the unit of execution.',
    explanation:
      'A conventional runtime dispatches a sequence of kernels for every decode step, and at very small batch sizes the launch and scheduling overhead between them dominates the arithmetic. A persistent engine kernel keeps the work resident on the accelerator instead, which is what makes the far-right end of the interactivity axis reachable at all.',
    significance:
      'The high-interactivity corner of the frontier is a different engineering problem from the high-throughput corner, and an engine tuned for one rarely wins the other. Recipes that reach hundreds of tokens per second per user matter for latency-critical products even when their aggregate throughput per chip is unremarkable.',
    benchmarkContext:
      'InferenceX reports TileRT as its own framework label and deliberately retains it in best-per-SKU views, because a curve that only survives where it dominates on throughput would drop the operating points TileRT exists to serve. Compare it at matched interactivity rather than on peak throughput alone.',
    relatedTerms: ['inference-engine', 'interactivity', 'decode', 'sglang'],
    articleSlugs: [TILERT, AGENTX_V3],
  },
  {
    slug: 'recipe',
    term: 'Recipe',
    aliases: ['configuration', 'serving recipe'],
    category: 'Benchmark metrics',
    plainEnglish:
      'A recipe is the complete set of choices behind one curve: which model, engine, image, precision, parallelism, and workload were run.',
    definition:
      'A recipe is the fully specified combination of model, inference engine and container image, numerical precision, parallelism strategy, chip system, and workload that produces one measured curve.',
    explanation:
      'Every point on InferenceX belongs to a recipe, and a concurrency sweep across one recipe traces out its curve. Changing any element produces a different recipe rather than a variation of the same one, which is why an engine image bump is reported as its own result rather than folded into an existing line.',
    significance:
      'Peak chip specifications do not describe serving performance, and the same silicon can differ by multiples across recipes. Naming the whole combination is what makes a claim checkable: a number without its recipe cannot be reproduced or fairly compared against another vendor.',
    benchmarkContext:
      'InferenceX benchmark configs mainly track the published vLLM and SGLang cookbooks on upstream images, so results reflect what users can actually deploy rather than images tuned for the benchmark. Point tooltips expose the recipe behind each point along with links to the run provenance.',
    relatedTerms: ['inference-engine', 'pareto-frontier', 'concurrency', 'quantization'],
    articleSlugs: [INFERENCEMAX, INFERENCEX_V2, AGENTX_V3],
  },
  {
    slug: 'tail-latency',
    term: 'Tail latency',
    aliases: ['p90', 'p99', 'percentile latency'],
    category: 'Benchmark metrics',
    plainEnglish:
      'Tail latency describes the slowest requests rather than the typical one, because the unlucky few are what users actually notice.',
    definition:
      'Tail latency is the latency at a high percentile of the request distribution, such as p90 or p99, rather than the mean or median.',
    explanation:
      'A percentile answers a different question from an average. A p90 of five seconds means one request in ten waited at least that long, and that request may be the one blocking an agent from continuing. Distributions in real serving are heavily skewed, so the mean can sit far below the tail and hide it completely.',
    significance:
      'Capacity planning is usually written against a percentile, not an average, because a service that is fast on average and slow at the tail still fails its users. Optimizations can also improve the mean while worsening the tail, which a single-number summary would report as an unambiguous win.',
    benchmarkContext:
      'InferenceX reports percentile-qualified metrics and labels the percentile on the axis, so p90 TTFT and mean TTFT are never mixed on one comparison. Agentic runs are especially skewed, because end to end latency scales with output length and the longest generations dominate the tail.',
    relatedTerms: ['latency', 'time-to-first-token', 'interactivity', 'concurrency'],
    articleSlugs: [AGENTX_V3, INFERENCEX_V2, AGENT_BENCHMARK],
  },
  {
    slug: 'service-level-objective',
    term: 'Service level objective',
    abbreviation: 'SLO',
    aliases: ['latency target', 'SLA target'],
    category: 'Benchmark metrics',
    plainEnglish:
      'An SLO is the performance promise a deployment has to keep, such as a first token within one second for nine requests in ten.',
    definition:
      'A service level objective is a stated target for a serving metric, usually expressed as a percentile bound on latency or interactivity.',
    explanation:
      'A useful SLO names a metric, a percentile, and a threshold together. Serving capacity is then whatever throughput the system sustains without breaching it, which is a smaller number than peak throughput and the only one an operator can safely provision against.',
    significance:
      'Every point on a throughput curve is reachable, but only part of the curve satisfies a given promise. Two systems can look close on peak throughput and differ sharply in how much of that throughput survives an interactivity or first-token bound.',
    benchmarkContext:
      'InferenceX does not impose one industry SLO, because acceptable targets differ by product: interactive coding needs a high token rate, while batch processing tolerates seconds of first-token delay. Read the frontier at your own threshold instead of comparing peak values.',
    relatedTerms: ['latency', 'tail-latency', 'interactivity', 'iso-interactivity'],
    articleSlugs: [AGENTX_V3, INFERENCEMAX, AGENT_BENCHMARK],
  },
  {
    slug: 'acceptance-length',
    term: 'Acceptance length',
    abbreviation: 'AL',
    aliases: ['accepted tokens per verification step', 'draft acceptance length'],
    category: 'Benchmark metrics',
    plainEnglish:
      'Acceptance length counts how many tokens each verification step accepts; check whether the reported count includes a target-generated bonus token.',
    definition:
      'Acceptance length reports average accepted tokens per verification pass. Some engines count only accepted draft tokens, while others include a target-generated bonus token in the reported length.',
    explanation:
      'More accepted tokens can amortize target-model verification across several outputs, but the speedup also depends on draft and verification costs. A value near one has different meanings under draft-only and bonus-inclusive conventions. Unlike acceptance rate, length is a token count rather than a fraction; compare values only after matching the convention and draft length.',
    significance:
      'Because acceptance depends on content, a benchmark can accidentally decide the result. Synthetic or anonymized text is out of distribution for a speculator trained on real language, so measured acceptance drifts away from what production would see, in either direction.',
    benchmarkContext:
      'AgentX replays anonymized traces filled with synthetic tokens, so it does not let acceptance emerge from that content. Runs instead apply a fixed acceptance length collected per model, speculator, draft length, and thinking mode on an external agentic coding dataset, which keeps the comparison vendor neutral.',
    relatedTerms: [
      'speculative-decoding',
      'multi-token-prediction',
      'eagle',
      'agentx',
      'acceptance-rate',
    ],
    articleSlugs: [AGENTX_V3, INFERENCEX_V2, DEEPSEEK_V4],
  },
  {
    slug: 'unofficial-run',
    term: 'Unofficial run',
    aliases: ['unofficial overlay', 'community run'],
    category: 'Benchmark metrics',
    plainEnglish:
      'An unofficial run is a benchmark run that has not been ingested into the published dataset but can still be drawn on top of the charts from its URL.',
    definition:
      'An unofficial run is a CI benchmark run loaded into the dashboard as an overlay from its run identifier, rather than from the published database.',
    explanation:
      'Adding a run identifier to the page URL fetches that run and draws its points, rooflines, and rows alongside the official data in distinct overlay colors. The overlay is a separate rendering path, so it can be toggled per hardware type or dismissed per run without disturbing the official selection underneath.',
    significance:
      'Publishing a result usually lags producing it, and a contributor tuning a recipe needs to see the new curve against the current frontier before anyone decides to ingest it. The overlay makes an in-flight run reviewable without granting it the standing of a published measurement.',
    benchmarkContext:
      'Overlay colors come from a run-index palette rather than the hardware palette, so an overlay is never mistaken for official data. Some views require data that is only persisted for ingested runs, and those views state that overlays are unavailable rather than silently omitting them.',
    relatedTerms: ['recipe', 'pareto-frontier', 'inference-engine', 'agentx'],
    articleSlugs: [INFERENCEMAX, INFERENCEX_V2],
  },
  {
    slug: 'chunked-prefill',
    term: 'Chunked prefill',
    aliases: ['split prefill', 'piecewise prefill'],
    category: 'Serving',
    plainEnglish:
      'Chunked prefill reads a long prompt in slices instead of all at once, so other users keep receiving tokens while it is being read.',
    definition:
      'Chunked prefill splits prompt processing into fixed-size token chunks that the scheduler interleaves with ongoing decode work.',
    explanation:
      'An unsplit prefill occupies the accelerator for as long as the whole prompt takes, and every user already streaming waits behind it. Splitting the prompt lets the scheduler alternate, so decode continues between chunks. The chunk size is a tuning knob: larger chunks prefill more efficiently, smaller chunks interrupt decode less.',
    significance:
      'The technique converts a first-token problem for one user into a small, steady tax on everyone else, which is usually the better trade. It matters far more as prompts grow, since a single unsplit hundred-thousand-token prefill would stall a deployment outright.',
    benchmarkContext:
      'Chunk size is part of the recipe and can differ across points on the same curve, so a jump in throughput may reflect a retune rather than new hardware. Long agentic prompts make the setting consequential in a way fixed short-prompt scenarios never expose.',
    relatedTerms: ['prefill', 'decode', 'batching', 'time-to-first-token'],
    articleSlugs: [AGENTX_V3, INFERENCEX_V2, SGLANG_056],
  },
  {
    slug: 'roofline',
    term: 'Roofline',
    aliases: ['frontier envelope', 'roofline curve'],
    category: 'Benchmark metrics',
    plainEnglish:
      'On InferenceX a roofline is the outer envelope drawn through the best points of one hardware configuration, showing the edge of what it achieved.',
    definition:
      'A roofline on InferenceX is the Pareto envelope curve drawn per hardware configuration through its non-dominated points for the selected pair of axes.',
    explanation:
      'Which corner counts as best depends on the metrics: throughput against interactivity takes the upper right, while a cost axis is better when lower, so the envelope is anchored at whichever corner the selected metric pair defines. Points with a degenerate x value are excluded from eligibility, though they still render in the show-all view.',
    significance:
      'Reading a cloud of raw points invites cherry-picking, since a badly tuned configuration contributes points that no operator would ever choose. The envelope shows the achievable boundary per system, which is the shape a capacity decision is actually made against.',
    benchmarkContext:
      'This is not the classic roofline model from HPC, which plots attainable FLOPS against arithmetic intensity to expose a compute or memory bound. The dashboard borrows only the picture of an upper bound. Roofline direction is configured per metric, so the same points can produce a different envelope on a different axis. The Blackwell microbenchmark article instead uses the classic hardware roofline, including a shared-memory bandwidth slope. That instruction-level ceiling is distinct from the dashboard’s empirical Pareto envelope.',
    relatedTerms: [
      'speed-of-light',
      'pareto-frontier',
      'iso-interactivity',
      'throughput',
      'recipe',
    ],
    articleSlugs: [
      'dissecting-nvidia-blackwell-tensor',
      INFERENCEMAX,
      INFERENCEX_V2,
      B200_GLM5,
      AGENTX_GLM_ATOM,
    ],
  },
  {
    slug: 'arithmetic-intensity',
    term: 'Arithmetic intensity',
    aliases: ['operational intensity', 'compute to memory ratio'],
    category: 'Benchmark metrics',
    plainEnglish:
      'Arithmetic intensity is how much math a computation does per byte it moves, which decides whether the chip or its memory is the limit.',
    definition:
      'Arithmetic intensity is the ratio of arithmetic operations performed to bytes moved between memory and the compute units.',
    explanation:
      'Prefill processes many tokens against one set of weights, so it reuses each loaded byte heavily and is usually compute bound. Decode emits one token per step per sequence and must still read the weights and the KV cache, so it moves a great deal of data for very little arithmetic and is usually memory bandwidth bound.',
    significance:
      'The two phases are limited by different parts of the chip, which is why a specification sheet with impressive peak FLOPS can disappoint on decode and why batching helps: grouping sequences raises intensity by reusing each weight read across more tokens.',
    benchmarkContext:
      'The split explains recurring shapes in the data. Low interactivity points run large batches at high intensity and approach compute limits, while the high interactivity end runs small batches and tracks memory bandwidth, so bandwidth-rich parts often win there despite lower peak throughput. State the memory boundary when quoting FLOPs per byte: HBM, L2, and SMEM traffic give different intensities. Blackwell MMA shapes can be SMEM-bound even when an HBM-based calculation suggests sufficient reuse.',
    relatedTerms: [
      'matrix-multiply-accumulate',
      'prefill',
      'decode',
      'memory-bandwidth',
      'batching',
    ],
    articleSlugs: [
      'dissecting-nvidia-blackwell-tensor',
      INFERENCEMAX,
      INFERENCEX_V2,
      TILERT,
      JALAPENO,
    ],
  },
  {
    slug: 'prefix-cache-hit-rate',
    term: 'Prefix cache hit rate',
    aliases: ['cache hit rate', 'KV reuse rate'],
    category: 'Serving',
    plainEnglish:
      'The hit rate is the share of prompt tokens served from cache instead of being recomputed, which on long sessions is most of the prompt.',
    definition:
      'Prefix cache hit rate is the fraction of input tokens satisfied from cached KV state rather than recomputed during prefill.',
    explanation:
      'A hit rate is only meaningful next to the tier that produced it, since a token served from accelerator memory and one fetched back from host memory cost very differently. It also depends on more than capacity: eviction can discard a prefix that is still wanted, and routing can send a request to a worker that never held it.',
    significance:
      'On multi-turn traffic the hit rate largely determines prefill cost, because each turn resends the whole conversation plus a little more. Once reuse is high, the remaining prefill work is dominated by genuinely new tokens, and the bottleneck moves from computation to cache management.',
    benchmarkContext:
      'The AgentX point view reports hit rate over time, separated by cache tier, alongside the prompt token source breakdown. A run that reports high aggregate throughput on a low hit rate is doing far more prefill work than a well-cached deployment would.',
    relatedTerms: ['prefix-caching', 'kv-cache', 'prefill', 'agentx'],
    articleSlugs: [AGENTX_V3, AGENTIC_WORKLOADS, AGENT_BENCHMARK, AGENTX_DSV4_B200_B300],
  },
  {
    slug: 'warmup',
    term: 'Warmup',
    aliases: ['warmup phase', 'cache priming'],
    category: 'Benchmark metrics',
    plainEnglish:
      'Warmup is the priming pass before measurement starts, so the run is scored on a system in steady state rather than one with an empty cache.',
    definition:
      'Warmup is the phase before the profiling window in which a benchmark primes caches and reaches steady state, and whose requests are excluded from reported results.',
    explanation:
      'A cold system misrepresents production twice over: the cache is empty, and every session starting at turn zero creates a synchronized burst that no real deployment sees. AgentX therefore starts each conversation at a seeded point partway through its history, replays the requests needed to reconstruct that state, then advances each replay lane further before measurement begins.',
    significance:
      'Where the measurement window starts changes the result. Include the priming pass and prefix reuse looks worse than production; skip priming entirely and cache-dependent recipes are scored on a state they would never serve from.',
    benchmarkContext:
      'The AgentX point view separates the two phases, so telemetry can be inspected for either. Warmup requests are capped at a single output token, which is why their output length is about one and their interactivity and decode series are blank: one token has no inter-token latency.',
    relatedTerms: ['prefix-caching', 'agentx', 'trace-replay', 'closed-loop-benchmark'],
    articleSlugs: [AGENTX_V3, AGENT_BENCHMARK, AGENTIC_WORKLOADS],
  },
  {
    slug: 'aiperf',
    term: 'AIPerf',
    aliases: ['replay harness', 'load generator'],
    category: 'Agentic inference',
    plainEnglish:
      'AIPerf is the vendor-neutral client that sends the benchmark traffic, reconstructing recorded agent sessions and timing every request.',
    definition:
      'AIPerf is the open-source HTTP load generation and replay harness that drives AgentX runs against a serving endpoint.',
    explanation:
      'It reconstructs each session as a directed acyclic graph in which nodes are requests and edges carry the delay before a dependent request may be sent. That structure reproduces main-agent turns, parallel subagent branches that join later, one-off auxiliary requests, and the tool-use pauses between turns, none of which a flat list of prompts can express.',
    significance:
      'The client is part of the measurement. A harness that cannot express dependencies would issue an agentic workload as independent requests and erase exactly the burstiness and reuse the scenario exists to test. Keeping it vendor neutral also keeps the load generator from favoring any one serving stack.',
    benchmarkContext:
      'A seed fixes which conversations are sampled, where each starts, and the synthetic content used to fill anonymized blocks, so a rerun of the same recipe replays the same workload. All submissions for a model run the same harness minor version so results stay comparable.',
    relatedTerms: ['trace-replay', 'agentx', 'closed-loop-benchmark', 'subagent'],
    articleSlugs: [AGENTX_V3, AGENT_BENCHMARK, AGENTIC_WORKLOADS],
  },
  {
    slug: 'pipeline-parallelism',
    term: 'Pipeline parallelism',
    abbreviation: 'PP',
    aliases: ['layer parallelism', 'PP'],
    category: 'Parallelism',
    plainEnglish:
      'Pipeline parallelism gives each chip a different slice of the layers, passing activations along the chain instead of splitting each layer.',
    definition:
      'Pipeline parallelism partitions a model by layer across accelerators, so each stage runs its own layers and forwards activations to the next.',
    explanation:
      'Communication is a point to point handoff of activations at stage boundaries, which is far cheaper than the per-layer collectives tensor parallelism requires. The cost is idle time: with one request in flight, every stage but the active one waits, and only a stream of concurrent work keeps the pipeline full.',
    significance:
      'For the largest models this is a capacity technique before it is a speed technique. Some frontier models do not fit in one node at all, and pipeline parallelism is what makes them servable, sometimes as the only option when a competing optimization refuses to compose with anything else.',
    benchmarkContext:
      'InferenceX reports the pipeline degree in point tooltips and parallelism labels alongside TP, EP, and DP, and only when it exceeds one. Composability matters as much as the degree: a stage split that blocks speculative decoding can cost more than the memory it saved.',
    relatedTerms: [
      'tensor-parallelism',
      'expert-parallelism',
      'data-parallelism',
      'high-bandwidth-memory',
    ],
    articleSlugs: [AGENTX_V3, KIMI_K3, INFERENCEX_V2],
  },
  {
    slug: 'dp-attention',
    term: 'Data-parallel attention',
    abbreviation: 'DPA',
    aliases: ['DP attention', 'attention data parallelism'],
    category: 'Parallelism',
    plainEnglish:
      'DP attention gives each rank its own slice of the attention work and its own cache, instead of every rank holding a copy of the same thing.',
    definition:
      'Data-parallel attention replicates attention computation per rank over disjoint sets of sequences, so each rank owns a private share of the KV cache while experts remain shared.',
    explanation:
      'Tensor-parallel attention splits heads and ends up replicating KV state across ranks, which wastes capacity when heads are few. DP attention avoids that duplication by assigning whole sequences to ranks. The ranks still participate together in the MoE collectives, so attention is local while expert dispatch stays global.',
    significance:
      'Because each rank owns a private slice of the pool, placement becomes correctness-adjacent for performance: a long session routed to a rank that does not hold its prefix recomputes everything. Measured hit rates can then land far below the theoretical ceiling for reasons that have nothing to do with cache size.',
    benchmarkContext:
      'InferenceX shows DP attention in the parallelism section of point tooltips. Whether it helps is model dependent, and configurations without it sometimes dominate the frontier when cache locality turns into a routing constraint.',
    relatedTerms: [
      'data-parallelism',
      'tensor-parallelism',
      'kv-cache',
      'mixture-of-experts',
      'prefix-caching',
    ],
    articleSlugs: [AGENTX_V3, INFERENCEX_V2, GB200_KIMI, AGENTX_M3_TRT],
  },
  {
    slug: 'int4',
    term: 'INT4',
    aliases: ['4-bit integer', 'W4A16'],
    category: 'Numerical precision',
    plainEnglish:
      'INT4 stores weights in four-bit integers, shrinking the model enough to move far less memory per token on hardware without native 4-bit floats.',
    definition:
      'INT4 is a four-bit integer format used mainly for weight quantization, typically with a higher-precision scale per group of values.',
    explanation:
      'Integer formats spread their values evenly, unlike floating point, so INT4 depends on grouped scaling factors to track the local range of each block of weights. Activations commonly stay at higher precision, and the matrix multiply dequantizes on the fly, which makes the technique a memory movement optimization more than an arithmetic one.',
    significance:
      'It matters most where 4-bit floating point has no hardware support. On such parts INT4 is the practical route to 4-bit weights, though it usually needs more calibration care than a native format and its accuracy has to be checked rather than assumed.',
    benchmarkContext:
      'InferenceX treats INT4 as its own precision key alongside FP4, FP8, and BF16, and precision is part of the recipe rather than a display option. Compare INT4 against a native FP4 recipe only with the accuracy evaluations in view, since the formats are not interchangeable.',
    relatedTerms: ['quantization', 'fp4', 'fp8', 'memory-bandwidth'],
    articleSlugs: [B200_KIMI, INFERENCEX_V2, MI355X_KIMI],
  },
  {
    slug: 'bf16',
    term: 'BF16',
    aliases: ['bfloat16', 'brain float 16'],
    category: 'Numerical precision',
    plainEnglish:
      'BF16 is the 16-bit format most models are trained in, and serving in it is the accuracy reference the quantized recipes are measured against.',
    definition:
      'BF16 is a 16-bit floating point format with the same exponent range as FP32 and a reduced mantissa, widely used for training and as an unquantized serving baseline.',
    explanation:
      'Keeping the FP32 exponent range makes BF16 tolerant of the value distributions that appear in transformer activations, so conversion rarely needs the scaling machinery narrower formats require. The tradeoff is precision rather than range, and the format is twice the size of FP8 and four times that of a 4-bit format.',
    significance:
      'Its role in a benchmark is usually as a reference point. Weight reads dominate decode, so a BF16 recipe moves far more memory per token than a quantized one and tends to sit lower on the throughput curve while defining the accuracy the others are compared against.',
    benchmarkContext:
      'InferenceX carries BF16 as a precision key and reports peak BF16 dense throughput per accelerator in the specs pages. Quantized recipes are validated with accuracy evaluations rather than assumed lossless, which is what makes a BF16 comparison meaningful.',
    relatedTerms: ['quantization', 'fp8', 'fp4', 'memory-bandwidth'],
    articleSlugs: [INFERENCEMAX, INFERENCEX_V2, DEEPSEEK_V4],
  },
  {
    slug: 'kv-cache-quantization',
    term: 'KV cache quantization',
    aliases: ['FP8 KV cache', 'quantized KV'],
    category: 'Numerical precision',
    plainEnglish:
      'This stores the conversation cache in a smaller format, so a chip holds more context and reads it back faster during generation.',
    definition:
      'KV cache quantization stores attention key and value states in a reduced-precision format, independently of the precision used for model weights.',
    explanation:
      'Weight precision and cache precision are separate choices, and a recipe can serve FP8 weights with a BF16 cache or the reverse. Halving cache width roughly doubles the tokens that fit in accelerator memory and halves the bytes read per decode step, which is the operation decode spends most of its time on.',
    significance:
      'On long-context serving this often buys more than shrinking the weights, because at high concurrency the cache, not the weights, is what exhausts memory. Accuracy sensitivity differs by model and by which of keys and values is quantized, so it needs evaluation rather than a blanket assumption.',
    benchmarkContext:
      'Cache precision is part of the recipe, and mixed layouts exist in practice: some models keep two cache buffers at different widths, which disaggregated transfer paths then have to move as a pair. Read a memory-capacity claim together with the cache format behind it. The Huawei profile highlights quantization work on vector-related paths and opportunities to fuse producer-consumer boundaries. Reduced cache bytes must be weighed against conversion cost, layout requirements, and validated numerical quality.',
    relatedTerms: ['cube-vector-cores', 'kv-cache', 'quantization', 'fp8', 'high-bandwidth-memory'],
    articleSlugs: ['huawei-deepseek', INFERENCEX_V2, AGENTX_V3, GB300_DSV4],
  },
  {
    slug: 'sliding-window-attention',
    term: 'Sliding window attention',
    abbreviation: 'SWA',
    aliases: ['local attention', 'windowed attention'],
    category: 'Model architecture',
    plainEnglish:
      'Sliding window attention lets a layer look only at a recent span of tokens, so its cache stops growing once the window is full.',
    definition:
      'Sliding window attention restricts each query to a fixed span of preceding tokens, bounding the KV state a layer must retain.',
    explanation:
      'Because the span is fixed, the cache for such a layer reaches a ceiling instead of growing with the conversation, and older entries fall out as the window advances. Models usually interleave these layers with full-attention layers, so long-range information still has a path through the network while most layers stay cheap.',
    significance:
      'The bounded cost comes with an allocator problem. Window pages turn over constantly while durable prefix pages sit still, and when both are drawn from one pool the transient allocation tends to evict the valuable one, so a long session can lose its expensive full-attention history to short-lived window state.',
    benchmarkContext:
      'These effects appear only on multi-turn traffic. A single short prompt never laps the window or contends for the pool, which is why window-aware eviction, offload, and branch handling show up as AgentX-driven engine work rather than as fixed-sequence results.',
    relatedTerms: ['sparse-attention', 'kv-cache', 'prefix-caching', 'hybrid-attention'],
    articleSlugs: [AGENTX_V3, KIMI_K3, B200_GLM5],
  },
  {
    slug: 'hybrid-attention',
    term: 'Hybrid attention',
    aliases: ['mixed attention', 'hybrid cache model'],
    category: 'Model architecture',
    plainEnglish:
      'A hybrid model mixes attention types across its layers, so its cache is several different kinds of state rather than one uniform block.',
    definition:
      'A hybrid attention model interleaves layers of different attention types, producing multiple KV cache groups with distinct shapes and lifetimes.',
    explanation:
      'A uniform model has one cache layout per token, so a single block geometry describes everything worth saving. A hybrid model does not: full-attention layers, windowed layers, and recurrent or compressor state coexist, each with its own footprint and its own rules about when it can be discarded and whether it can be rebuilt.',
    significance:
      'The distinction is invisible until state has to leave the accelerator. A connector that assumes one uniform layout cannot say which group a block belongs to, so the models with the longest sessions were for a time the ones that could not use offload at all. Recurrent state is the hardest case, since it accumulates everything before it and cannot be recomputed from neighboring tokens.',
    benchmarkContext:
      'Frontier open-weight models in the InferenceX matrix are increasingly hybrid, so engine support for hybrid cache groups is part of what a recipe is measuring. Offload, disaggregated transfer, and prefix reuse each had to be extended per group rather than inherited from the uniform case.',
    relatedTerms: [
      'sliding-window-attention',
      'kv-cache',
      'linear-attention',
      'sparse-attention',
      'prefix-caching',
    ],
    articleSlugs: [AGENTX_V3, KIMI_K3, DEEPSEEK_V4],
  },
  {
    slug: 'linear-attention',
    term: 'Linear attention',
    aliases: ['GatedDeltaNet', 'recurrent attention', 'constant-state attention'],
    category: 'Model architecture',
    plainEnglish:
      'Linear attention keeps a fixed-size running summary instead of every past token, so its memory does not grow as the conversation does.',
    definition:
      'Linear attention replaces the growing key and value cache with a recurrent state of constant size that is updated as tokens arrive.',
    explanation:
      'Standard attention stores state proportional to sequence length and rereads it every step. A linear or gated recurrent layer carries a fixed-size state instead, trading exact recall of every position for bounded memory. Architectures such as GatedDeltaNet apply this on a fraction of layers, leaving full attention elsewhere to preserve precise long-range lookup.',
    significance:
      'For long context the storage saving is substantial, but the state changes what caching means. It cannot be reconstructed from surrounding tokens the way a window tail can, so if it is dropped the only way back is replaying the sequence, and reuse requires an explicit checkpoint mechanism rather than ordinary block reuse.',
    benchmarkContext:
      'InferenceX serves models using these layers, and engine support for checkpointing and transferring recurrent state is part of the recipe. A model can be day-zero servable and still lack reuse of that state, which shows up as unexpectedly high prefill cost on repeated turns.',
    relatedTerms: ['hybrid-attention', 'kv-cache', 'sparse-attention', 'prefill'],
    articleSlugs: [AGENTX_V3, MI355X_QWEN, KIMI_K3, AGENTX_QWEN_SGLANG],
  },
  {
    slug: 'nvl72',
    term: 'NVL72',
    aliases: ['GB200 NVL72', 'GB300 NVL72', 'Vera Rubin NVL72', 'rack-scale system'],
    category: 'Hardware',
    plainEnglish:
      'NVL72 is a rack where 72 accelerators share one high-speed fabric, so they behave more like a single large machine than a cluster.',
    definition:
      'NVL72 is a rack-scale NVIDIA system that places 72 accelerators in a single NVLink scale-up domain rather than in separate eight-chip nodes.',
    explanation:
      'NVL72 describes the size of the NVLink domain, not one fixed chip generation or bandwidth. GB200 and GB300 systems use Blackwell-generation hardware and NVLink 5; Vera Rubin pairs Rubin GPUs with Vera CPUs and NVLink 6 Switch. Compare the specific platform rather than applying Blackwell specifications to every NVL72 rack.',
    significance:
      'Techniques whose cost is dominated by collectives change economics inside a large domain. Wide expert parallelism spreads experts across many chips and pays all-to-all traffic for every token, which is tolerable at scale-up bandwidth and often is not across a scale-out fabric.',
    benchmarkContext:
      'A rack-scale advantage is not automatic. Higher cost per chip has to be earned back, and on agentic traffic the orchestration layer can become the bottleneck before the fabric does, so NVL72 configurations sometimes trail eight-chip nodes on TCO-normalized throughput for models that do not exercise wide parallelism.',
    relatedTerms: [
      'nvlink',
      'scale-up-vs-scale-out',
      'wide-expert-parallelism',
      'all-to-all',
      'total-cost-of-ownership',
    ],
    articleSlugs: [
      GB200_R1,
      GB300_DSV4,
      GB200_KIMI,
      VR_RUBIN,
      AGENTX_K3_ATOM,
      JALAPENO,
      VR_RUBIN_AGENTIC,
    ],
  },
  {
    slug: 'atom',
    term: 'ATOM',
    aliases: ['AMD ATOM', 'ATOMesh'],
    category: 'Software',
    plainEnglish:
      'ATOM is AMD’s own inference engine, its answer to a vendor runtime rather than an upstream open-source one.',
    definition:
      'ATOM is AMD’s inference engine for Instinct accelerators, positioned as the vendor runtime alongside upstream vLLM and SGLang on ROCm.',
    explanation:
      'It occupies the same role for AMD that a vendor runtime does for NVIDIA: tuned for the vendor’s own hardware and free to move ahead of upstream engines. Its router, ATOMesh, began as a fork of the SGLang router. The engine was built for single-turn serving, so long-context multi-turn support required substantial changes to its cache manager and kernels.',
    significance:
      'A vendor engine can show what silicon is capable of before the open stack catches up, which makes it useful evidence and awkward guidance at the same time. Most labs deploy upstream engines, so a result that exists only under a vendor runtime does not describe what those users will get.',
    benchmarkContext:
      'InferenceX reports ATOM as its own framework label so it is never conflated with a vLLM or SGLang result on the same accelerator. Compare it to other vendor runtimes when asking what the hardware can do, and to upstream engines when asking what a customer can deploy today.',
    relatedTerms: ['inference-engine', 'rocm', 'vllm', 'sglang', 'tensorrt-llm'],
    articleSlugs: [AGENTX_V3, MI355X_DSV4, MI355X_GLM5, AGENTX_DSV4_MI355X_B200, AGENTX_K3_ATOM],
  },
  {
    slug: 'aiter',
    term: 'AITER',
    aliases: ['AMD AITER', 'ROCm kernel library'],
    category: 'Software',
    plainEnglish:
      'AITER is AMD’s tuned kernel library, the layer that decides how fast attention and matrix work actually run on Instinct chips.',
    definition:
      'AITER is AMD’s library of optimized kernels for Instinct accelerators, used by inference engines running on ROCm.',
    explanation:
      'Engines express a strategy; kernels decide whether it is fast. AITER supplies tuned attention, matrix, and fused operations, and an engine dispatches to it in place of a generic path. That dispatch decision is itself tunable, and a kernel that wins on one shape can lose on another, so selection may depend on context length rather than being fixed.',
    significance:
      'A parallelism strategy is only real if the kernels can express it, which is why context parallelism and long-context sparse attention on AMD arrived as kernel work rather than engine work. Very large caches also expose failures short requests never reach, such as address arithmetic that overflows once a pool crosses a size boundary and silently addresses the wrong row.',
    benchmarkContext:
      'The library sits inside the container image a recipe pins, so an AITER improvement can move a curve with no change to the engine version or the hardware. Kernel-level gains measured on uniform shapes do not always survive agentic traces, where cache and scheduling variance can swamp them.',
    relatedTerms: ['rocm', 'inference-engine', 'sparse-attention', 'memory-bandwidth', 'vllm'],
    articleSlugs: [MI355X_KIMI, AGENTX_V3, MI355X_DSV4],
  },
  {
    slug: 'flashinfer',
    term: 'FlashInfer',
    aliases: ['attention kernel library'],
    category: 'Software',
    plainEnglish:
      'FlashInfer is a library of attention kernels that serving engines call instead of writing their own attention implementations.',
    definition:
      'FlashInfer is an open-source library of attention kernels and backends used by inference engines for prefill, decode, and speculative verification.',
    explanation:
      'Attention is where most serving-specific complexity lives: paged caches, variable sequence lengths, grouped query heads, sparsity patterns, and verification of drafted tokens all reshape the kernel. A shared library lets several engines reuse one tuned implementation, and engines select a backend per shape and per hardware target.',
    significance:
      'Because backends are selected rather than fixed, kernel availability becomes a portability question. A feature implemented only for one vendor’s backend leaves the alternative running a generic path, which on long context is not a small compromise but the wrong kernel for the shape.',
    benchmarkContext:
      'The backend in use is part of the recipe, and a change to it can move a curve without any hardware or engine version change. Support for checkpointing recurrent state in these kernels is what allowed hybrid models to participate in prefix reuse at all. The Blackwell port studies copy configurations motivated by FlashInfer attention kernels and distinguishes TMA from LDGSTS paths. Some implementation discussion is explicitly inferred from binaries, not confirmed by publicly available kernel source.',
    relatedTerms: [
      'tensor-memory-accelerator',
      'inference-engine',
      'sparse-attention',
      'kv-cache',
      'vllm',
      'sglang',
    ],
    articleSlugs: ['dissecting-nvidia-blackwell-tensor', AGENTX_V3, SGLANG_056, INFERENCEX_V2],
  },
  {
    slug: 'cuda-graphs',
    term: 'CUDA graphs',
    aliases: ['graph capture', 'full-graph mode'],
    category: 'Software',
    plainEnglish:
      'CUDA graphs record a whole sequence of chip operations once and replay it as a unit, removing the per-step cost of launching each one.',
    definition:
      'CUDA graph capture records a sequence of kernel launches and their dependencies into a replayable graph, so the sequence is submitted once rather than launched operation by operation.',
    explanation:
      'A decode step issues many small kernels, and at small batch sizes the launch and scheduling overhead between them can rival the arithmetic. Capturing the step removes that per-launch cost. The catch is that a graph is fixed: shapes must be stable, so engines capture per bucket and leave genuinely dynamic work outside the graph.',
    significance:
      'This is a latency optimization more than a throughput one, and it matters most exactly where batches are small and interactivity is high. It also interacts with everything that changes shape, which is why variable-length agentic traffic can defeat a runtime that specializes too eagerly and recompiles for nearly every request it sees.',
    benchmarkContext:
      'Graph usage is part of the engine image a recipe pins, so it can move a curve with no change in hardware. Recipes may capture stable producers while leaving request-dependent attention eager, which is a deliberate compromise between capture coverage and shape flexibility.',
    relatedTerms: ['cuda', 'decode', 'interactivity', 'inference-engine', 'batching'],
    articleSlugs: [AGENTX_V3, TILERT, INFERENCEX_V2],
  },
  {
    slug: 'goodput',
    term: 'Goodput',
    aliases: ['SLO-constrained throughput', 'useful throughput'],
    category: 'Benchmark metrics',
    plainEnglish:
      'Goodput counts only the work that meets your latency target, so a fast-looking system that misses deadlines gets no credit for it.',
    definition:
      'Goodput is the portion of throughput that satisfies a stated service level objective, such as a time to first token bound or a minimum tokens per second per user.',
    explanation:
      'Raw throughput rewards a server for finishing requests no matter how slowly each user was served. Goodput applies a filter first: a request only counts if it met the latency or interactivity constraint the operator promised. Two systems with identical throughput can have very different goodput once a deadline is applied, because one may hold latency flat under load while the other lets queueing push every request past the bound.',
    significance:
      'Capacity planning that ignores goodput overbuys or oversells. An operator who quotes peak throughput but serves half of it within the SLO needs twice the fleet they modeled. Goodput is the number that connects a benchmark curve to how many real users a deployment can actually carry.',
    benchmarkContext:
      'InferenceX publishes full throughput versus interactivity Pareto frontiers rather than a single goodput number, which lets readers apply their own SLO. Reading the frontier at a fixed interactivity tier, as the TCO calculator does, is exactly a goodput measurement at that tier.',
    relatedTerms: [
      'service-level-objective',
      'throughput',
      'interactivity',
      'iso-interactivity',
      'tail-latency',
    ],
    articleSlugs: [INFERENCEMAX, INFERENCEX_V2],
  },
  {
    slug: 'model-flops-utilization',
    term: 'Model FLOPs utilization',
    abbreviation: 'MFU',
    aliases: ['MFU', 'model bandwidth utilization', 'MBU'],
    category: 'Benchmark metrics',
    plainEnglish:
      'MFU compares the useful math a model actually performed against the maximum the chip could theoretically perform, giving an efficiency percentage.',
    definition:
      'Model FLOPs utilization is the ratio of the floating point operations a model logically requires to the peak operations the hardware could deliver in the same wall clock time.',
    explanation:
      'Peak TFLOP/s figures assume every tensor core is busy every cycle, which never happens in serving. Kernel launch gaps, memory stalls, communication waits, and imperfect batching all leave compute idle. MFU folds all of that into one number. Decode is usually memory bound, so decode MFU is naturally low, and the bandwidth analog MBU is often the more honest efficiency measure for token generation.',
    significance:
      'MFU separates hardware capability from software maturity. A chip with enormous peak FLOPs but weak kernels can lose to a slower chip that keeps its units fed. Rising MFU on fixed hardware is the signature of software progress, which is where most inference performance gains come from.',
    benchmarkContext:
      'InferenceX tracks delivered tokens per chip over time rather than reporting MFU directly, and the repeated pattern of large gains on unchanged hardware, such as order of magnitude improvements within weeks of a model release, is utilization being recovered by better software.',
    relatedTerms: ['arithmetic-intensity', 'roofline', 'memory-bandwidth', 'throughput'],
    articleSlugs: [MI355X_DSV4, DEEPSEEK_V4, INFERENCEX_V2, 'amazons-trainium-takes-a-strike-at'],
  },
  {
    slug: 'memory-bound-vs-compute-bound',
    term: 'Memory bound vs compute bound',
    aliases: ['bandwidth bound', 'compute limited'],
    category: 'Benchmark metrics',
    plainEnglish:
      'A workload is compute bound when the math units are the bottleneck and memory bound when waiting on data movement is the bottleneck.',
    definition:
      'A kernel is compute bound when its runtime is set by arithmetic throughput and memory bound when its runtime is set by how fast operands move between memory and the compute units.',
    explanation:
      'Every kernel has an arithmetic intensity, the ratio of operations to bytes touched. If that ratio is below the hardware balance point, the memory system saturates before the math units do. LLM prefill runs large matrix multiplies with high intensity and tends to be compute bound, while decode reads the entire working set of weights and KV cache to produce one token per request and is usually memory bound.',
    significance:
      'The binding resource decides which hardware spec matters. Memory bound decode explains why HBM capacity and bandwidth headline every accelerator launch, why quantization speeds up decode by shrinking bytes moved, and why a chip with modest FLOPs but fast memory can win interactive serving.',
    benchmarkContext:
      'InferenceX sweeps concurrency, which walks a system between regimes: low concurrency decode is bandwidth limited while high concurrency batching pushes toward compute limits. The shape of each throughput versus interactivity curve reflects where that transition happens for a given recipe. A memory bottleneck can sit inside the SM rather than at HBM. Blackwell’s SS and TS MMA comparisons change operand placement, so their different throughput limits require a storage-level analysis, not merely peak HBM bandwidth versus peak FLOPs.',
    relatedTerms: [
      'tensor-memory',
      'arithmetic-intensity',
      'roofline',
      'memory-bandwidth',
      'high-bandwidth-memory',
      'decode',
    ],
    articleSlugs: ['dissecting-nvidia-blackwell-tensor', INFERENCEX_V2, TILERT],
  },
  {
    slug: 'gpu-utilization',
    term: 'GPU utilization',
    aliases: ['chip utilization', 'accelerator utilization'],
    category: 'Benchmark metrics',
    plainEnglish:
      'GPU utilization measures how busy an accelerator is, though the common percentage from monitoring tools can look high while real efficiency stays low.',
    definition:
      'GPU utilization is the share of time or capability an accelerator spends doing useful work, reported anywhere from coarse busy percentages to strict measures like model FLOPs utilization.',
    explanation:
      'The utilization number in basic monitoring tools only says a kernel was resident, not that it used the chip well. A kernel occupying one compute unit still reads as busy. Stricter measures compare delivered arithmetic or bandwidth against hardware peaks. In serving, utilization is also shaped by traffic: idle gaps between requests, low concurrency, and tool call pauses in agent sessions all leave paid-for silicon idle.',
    significance:
      'Fleet economics hinge on utilization. The gap between a well batched, well scheduled deployment and a naive one is often several times the cost per token on identical hardware, which is why serving software and request routing get as much attention as the chips themselves.',
    benchmarkContext:
      'InferenceX benchmarks report delivered throughput per chip at each interactivity level rather than a utilization percentage, so utilization differences between engines, precisions, and parallelism plans show up directly as separation between curves on the same hardware. The Huawei profile separately reports stream occupancy and summed task durations. Overlapping streams and mixed task types prevent those durations from being interpreted as exclusive physical Cube or vector utilization. Warp occupancy is another distinct metric.',
    relatedTerms: [
      'cube-vector-cores',
      'model-flops-utilization',
      'batching',
      'concurrency',
      'throughput',
      'total-cost-of-ownership',
    ],
    articleSlugs: ['huawei-deepseek', INFERENCEMAX, AGENTIC_WORKLOADS],
  },
  {
    slug: 'continuous-batching',
    term: 'Continuous batching',
    aliases: ['in-flight batching', 'dynamic batching', 'iteration-level scheduling'],
    category: 'Serving',
    plainEnglish:
      'Continuous batching lets new requests join a running batch the moment old ones finish, instead of waiting for the whole batch to complete.',
    definition:
      'Continuous batching is a scheduling technique that admits and retires requests at every generation step, keeping the batch full as individual sequences finish at different times.',
    explanation:
      'Static batching waits to collect a group of requests, runs them together, and returns them together, so a batch runs as long as its slowest member. Because LLM outputs vary wildly in length, that wastes enormous capacity. Continuous batching reforms the batch every iteration: a sequence that emits its final token leaves immediately and a queued request takes its slot at the next step, so the accelerator stays saturated.',
    significance:
      'This is one of the foundational optimizations of modern LLM serving and a large part of why open source engines displaced naive deployment. It multiplies throughput at a given latency and pairs naturally with paged KV cache memory, which makes slot reuse cheap.',
    benchmarkContext:
      'Every engine InferenceX benchmarks, including vLLM, SGLang, and TensorRT-LLM, uses continuous batching. Concurrency sweeps measure how well each scheduler holds interactivity as the batch fills, which is where implementation differences between engines become visible.',
    relatedTerms: ['batching', 'concurrency', 'paged-attention', 'inference-engine', 'throughput'],
    articleSlugs: [INFERENCEMAX, SGLANG_056],
  },
  {
    slug: 'paged-attention',
    term: 'PagedAttention',
    aliases: ['paged KV cache', 'KV cache paging'],
    category: 'Serving',
    plainEnglish:
      'PagedAttention stores the KV cache in small fixed size blocks, like virtual memory pages, so cache memory is not wasted on unused space.',
    definition:
      'PagedAttention is a KV cache management technique that allocates cache in fixed size blocks addressed through a mapping table, rather than reserving one contiguous region per request.',
    explanation:
      'Contiguous per-request allocation must reserve space for the longest possible output, and most of that reservation is never used. Paging borrows the operating system playbook: cache blocks are allocated on demand as a sequence grows, freed the moment it ends, and shared between sequences with a common prefix through copy on write. Fragmentation drops to near zero, so far more sequences fit in the same HBM.',
    significance:
      'Introduced by vLLM, this idea unlocked the batch sizes that make continuous batching pay off and became standard across serving engines. Effective KV capacity, not raw memory size, is what bounds concurrency for long context and agentic workloads.',
    benchmarkContext:
      'All engines in InferenceX recipes manage KV memory in paged or block based form. High concurrency points on long context scenarios such as AgentX are only reachable because paging keeps cache waste small as hundreds of sessions grow and shrink.',
    relatedTerms: ['kv-cache', 'kv-cache-manager', 'continuous-batching', 'prefix-caching', 'vllm'],
    articleSlugs: [AGENT_BENCHMARK, INFERENCEMAX],
  },
  {
    slug: 'radix-attention',
    term: 'RadixAttention',
    aliases: ['radix tree cache', 'radix prefix cache'],
    category: 'Serving',
    plainEnglish:
      'RadixAttention keeps completed KV cache in a radix tree keyed by token content, so any new request can reuse the longest matching prefix.',
    definition:
      'RadixAttention is a prefix caching design from SGLang that retains KV cache entries in a radix tree after requests finish, enabling automatic reuse across requests that share token prefixes.',
    explanation:
      'A radix tree indexes cached segments by their token content, so lookup finds the longest previously computed prefix of an incoming request in one walk. Reuse is automatic and cross request: multi turn chats, system prompts shared by many users, and agent branches that fork from a common history all hit the same cached nodes. An eviction policy such as least recently used bounds the memory the tree holds.',
    significance:
      'Prefix reuse converts redundant prefill compute into cache hits, and in agent traffic where each turn resends a growing history the savings can dominate end to end cost. Making reuse structural rather than opt in is a large part of why SGLang performs well on such workloads.',
    benchmarkContext:
      'InferenceX AgentX traces preserve real shared prefix structure between turns and subagent branches, so engines with strong radix style reuse show materially better time to first token and throughput on the agentic scenario than the fixed sequence scenarios would predict.',
    relatedTerms: [
      'prefix-caching',
      'prefix-cache-hit-rate',
      'kv-cache',
      'sglang',
      'agentic-inference',
    ],
    articleSlugs: [AGENT_BENCHMARK, AGENTX_QWEN_SGLANG],
  },
  {
    slug: 'draft-model',
    term: 'Draft model',
    aliases: ['draft head', 'speculator'],
    category: 'Serving',
    plainEnglish:
      'A draft model is the small fast model in speculative decoding that guesses several upcoming tokens for the large model to verify in one pass.',
    definition:
      'A draft model is the lightweight proposal component of speculative decoding, producing candidate token sequences that the target model verifies in a single batched forward pass.',
    explanation:
      'Drafts take several forms: a separate small model from the same family, extra prediction heads trained onto the target model as in EAGLE style methods, or the multi token prediction heads some models ship with. The draft races ahead a few tokens cheaply, the target checks all of them at once, and accepted tokens are emitted together. Rejection falls back to the target model output, so results match the target distribution.',
    significance:
      'Draft quality sets acceptance length, and acceptance length sets the speedup. A well matched draft can multiply decode speed at low batch sizes, while a mismatched or overly aggressive draft wastes verify compute and can even slow serving under load.',
    benchmarkContext:
      'InferenceX records the speculative method and acceptance length behind each result and publishes golden acceptance length distributions for reproduction, because an unrealistic acceptance rate is a classic way a benchmark number stops describing production behavior.',
    relatedTerms: [
      'speculative-decoding',
      'eagle',
      'multi-token-prediction',
      'acceptance-length',
      'decode',
    ],
    articleSlugs: [SGLANG_056, GB300_DSV4],
  },
  {
    slug: 'offline-inference',
    term: 'Offline inference',
    aliases: ['batch inference', 'offline batch serving'],
    category: 'Serving',
    plainEnglish:
      'Offline inference processes a large pile of requests with no user waiting, so the only goal is maximum tokens per dollar, not latency.',
    definition:
      'Offline inference is model serving without an interactive deadline, where requests are processed in bulk and the objective is total throughput and cost rather than per-user latency.',
    explanation:
      'Synthetic data generation, document processing, embedding backfills, and evaluation sweeps do not care when any individual request returns. That frees the scheduler to run the largest batches the memory allows, order requests to maximize prefix reuse, and hold the accelerator at its throughput limit. Online serving lives at the opposite end of the same tradeoff, sacrificing throughput to keep every user above an interactivity floor.',
    significance:
      'The same hardware can differ by multiples in tokens per dollar between offline and tight latency operation, so quoting a single price per million tokens without stating the operating point is close to meaningless. Fleets often split into latency tiers for this reason.',
    benchmarkContext:
      'The right edge of an InferenceX throughput versus interactivity curve, where batch size is maximal and per-user speed is lowest, approximates offline operation. Reading one curve at both edges shows the full online to offline cost range for a recipe.',
    relatedTerms: [
      'throughput',
      'interactivity',
      'batching',
      'cost-per-million-tokens',
      'pareto-frontier',
    ],
    articleSlugs: [INFERENCEMAX, B200_MINIMAX],
  },
  {
    slug: 'context-window',
    term: 'Context window',
    aliases: ['context length', 'max sequence length'],
    category: 'Model architecture',
    plainEnglish:
      'The context window is the maximum number of tokens a model can consider at once, covering both the input and everything generated so far.',
    definition:
      'The context window is the maximum sequence length a model supports, bounding the combined token count of prompt, conversation history, retrieved material, and generated output.',
    explanation:
      'Attention lets every token reference earlier tokens, and the KV cache holds state for all of them, so a longer window costs memory and compute that grow with length. Position encoding schemes and training length set the usable window, while serving stacks must budget KV capacity for it. Modern frontier models advertise windows of hundreds of thousands of tokens, but throughput and interactivity degrade as sequences approach those limits.',
    significance:
      'Long context is what makes coding agents, retrieval heavy pipelines, and document analysis workloads possible, and it is also what makes them expensive to serve. Architectural responses such as sliding window layers, latent attention, and linear attention exist mainly to bend the cost curve of the window.',
    benchmarkContext:
      'InferenceX covers the window from both directions: fixed sequence scenarios pin input and output lengths such as 8K in and 1K out, while AgentX replays sessions whose contexts grow turn by turn toward realistic agent working sets.',
    relatedTerms: [
      'long-context',
      'kv-cache',
      'input-output-sequence-length',
      'sliding-window-attention',
      'linear-attention',
      'agentic-coding-workload',
    ],
    articleSlugs: [AGENTIC_WORKLOADS, KIMI_K3],
  },
  {
    slug: 'grouped-query-attention',
    term: 'Grouped-query attention',
    abbreviation: 'GQA',
    aliases: ['GQA', 'multi-query attention', 'MQA'],
    category: 'Model architecture',
    plainEnglish:
      'Grouped-query attention lets several query heads share one set of key and value heads, shrinking the KV cache without giving up much quality.',
    definition:
      'Grouped-query attention is an attention variant where query heads are divided into groups that each share a single key and value head, reducing KV cache size and bandwidth per token.',
    explanation:
      'Standard multi-head attention stores keys and values for every head, so cache size scales with head count. Multi-query attention collapses all heads onto one KV pair, which is maximally cheap but can hurt quality. GQA sits between the two: a model might serve 64 query heads from 8 KV heads, cutting cache size eight fold. Because decode is dominated by reading the KV cache, the saving translates directly into faster token generation.',
    significance:
      'GQA became the default attention layout for dense open models because it attacks the memory side of decode where serving is actually bound. It also set the stage for more aggressive KV compression schemes such as multi-head latent attention.',
    benchmarkContext:
      'Attention layout is fixed by each model architecture, so GQA shows up in InferenceX through model level differences in KV bytes per token, which shape achievable concurrency and interactivity on identical hardware and engine versions.',
    relatedTerms: [
      'kv-cache',
      'multi-head-latent-attention',
      'decode',
      'memory-bandwidth',
      'kv-cache-quantization',
    ],
    articleSlugs: [INFERENCEX_V2, AGENT_BENCHMARK],
  },
  {
    slug: 'active-parameters',
    term: 'Active parameters',
    aliases: ['activated parameters', 'active params'],
    category: 'Model architecture',
    plainEnglish:
      'Active parameters are the weights a mixture of experts model actually uses for each token, a small slice of its much larger total size.',
    definition:
      'Active parameters are the subset of a sparse model, its shared layers plus the experts its router selects, that participate in computing any single token.',
    explanation:
      'A mixture of experts model might hold a trillion total parameters while routing each token through only a few tens of billions. Compute per token scales with the active count, which is why sparse frontier models can be affordable to run. Memory tells a different story: every expert must sit in HBM ready to be selected, so capacity requirements and parallelism plans follow total parameters even though arithmetic follows active ones.',
    significance:
      'The total versus active split explains most modern serving economics. It is why trillion parameter models are deployable at all, why expert parallelism across many chips exists, and why comparing models by total parameter count says little about their serving cost.',
    benchmarkContext:
      'The MoE models InferenceX benchmarks, including the DeepSeek, Kimi, Qwen, and MiniMax families, all have low active to total ratios, and their recipes spread experts across nodes precisely because total parameters set the memory bill.',
    relatedTerms: [
      'mixture-of-experts',
      'expert-parallelism',
      'wide-expert-parallelism',
      'high-bandwidth-memory',
    ],
    articleSlugs: [DEEPSEEK_V4, KIMI_K3],
  },
  {
    slug: 'dense-model',
    term: 'Dense model',
    aliases: ['dense transformer', 'dense LLM'],
    category: 'Model architecture',
    plainEnglish:
      'A dense model applies every one of its parameters to every token it processes, unlike sparse models that route tokens to a few experts.',
    definition:
      'A dense model is a neural network in which all weights participate in every forward pass, so compute per token scales directly with total parameter count.',
    explanation:
      'Dense transformers are the simpler design: every layer processes every token with all of its weights. That makes their behavior predictable, their parallelism straightforward, and their quality per parameter strong, but serving cost grows linearly with size. Mixture of experts models break that link by activating a fraction of their weights per token, which is why the largest frontier models are sparse while small and mid size models often stay dense.',
    significance:
      'The dense versus sparse choice drives serving strategy. Dense models fit on fewer chips and avoid expert routing complexity, while sparse models buy more quality per unit of compute at the price of much larger memory footprints and heavier cross chip communication.',
    benchmarkContext:
      'InferenceX coverage centers on the large sparse models operators actually deploy at the frontier, and dense baselines such as Llama class models provide contrast in how tensor parallelism and memory pressure behave without expert routing.',
    relatedTerms: ['mixture-of-experts', 'active-parameters', 'tensor-parallelism', 'quantization'],
    articleSlugs: [INFERENCEMAX, INFERENCEX_V2],
  },
  {
    slug: 'reasoning-model',
    term: 'Reasoning model',
    aliases: ['thinking model', 'test-time compute', 'chain-of-thought model'],
    category: 'Model architecture',
    plainEnglish:
      'A reasoning model generates long hidden chains of thought before answering, trading extra output tokens for better results on hard problems.',
    definition:
      'A reasoning model is an LLM trained to spend additional generated tokens working through a problem, producing extended intermediate reasoning before or alongside its final answer.',
    explanation:
      'Instead of scaling only training compute, reasoning models scale test time compute: they think in tokens. A single math or coding query can trigger thousands of tokens of internal deliberation, so output lengths explode relative to chat models. For serving, that shifts load heavily toward decode, inflates KV cache residency per request, and makes tokens per second per user the metric that decides whether a hard query answers in seconds or minutes.',
    significance:
      'Reasoning turned inference into the scaling frontier: capability now improves by spending more at serving time, which multiplies demand for decode throughput. It reshaped hardware priorities toward memory bandwidth and interconnect, and it is a core reason agentic workloads dominate current benchmark design.',
    benchmarkContext:
      'The frontier models InferenceX benchmarks are reasoning capable, and its scenarios reflect their traffic: long generations in fixed sequence tests and full agent sessions in AgentX, where deliberation and tool use interleave over many turns.',
    relatedTerms: ['decode', 'interactivity', 'agentic-inference', 'kv-cache', 'throughput'],
    articleSlugs: [AGENTIC_WORKLOADS, GB200_R1],
  },
  {
    slug: 'tokenization',
    term: 'Tokenization',
    aliases: ['tokenizer', 'token', 'byte pair encoding', 'BPE'],
    category: 'Model architecture',
    plainEnglish:
      'Tokenization splits text into the sub word units a model actually reads and writes, and every performance and price number is quoted in them.',
    definition:
      'Tokenization is the conversion between text and the discrete token IDs a model processes, using a fixed vocabulary learned with methods such as byte pair encoding.',
    explanation:
      'A tokenizer maps common words to single tokens and rarer strings to several, with English averaging very roughly four characters per token. Vocabularies differ between model families, so identical text can produce meaningfully different token counts across models. Everything downstream is denominated in tokens: context windows, KV cache size, throughput, latency per token, and price per million tokens all count these units, not characters or words.',
    significance:
      'Token efficiency is a hidden price lever, since a model that needs fewer tokens for the same content is cheaper at an identical per token rate. Comparing providers or benchmarks without normalizing for tokenizer differences quietly distorts cost and speed conclusions.',
    benchmarkContext:
      'InferenceX metrics are token denominated, and its AgentX traces replace original text with deterministic synthetic tokens while preserving per turn token counts, so replayed sessions stress serving systems with the same token arithmetic as the source workload.',
    relatedTerms: ['throughput', 'cost-per-million-tokens', 'context-window', 'trace-replay'],
    articleSlugs: [AGENT_BENCHMARK, INFERENCEMAX],
  },
  {
    slug: 'sequence-parallelism',
    term: 'Sequence parallelism',
    aliases: ['sequence parallel', 'SP'],
    category: 'Parallelism',
    plainEnglish:
      'Sequence parallelism splits a single long sequence across chips, so the tokens of one request are processed by several accelerators at once.',
    definition:
      'Sequence parallelism is a strategy that partitions the token dimension of a sequence across devices, dividing activation memory and attention work for very long inputs.',
    explanation:
      'Tensor parallelism splits weights, while sequence parallelism splits the sequence itself: each chip holds a slice of the tokens and the associated activations and KV state. Attention then needs communication, since queries on one chip must meet keys and values on others, which ring style attention algorithms overlap with compute. In inference the closely related context parallel approach is what makes prefill of contexts with hundreds of thousands of tokens tractable.',
    significance:
      'Sequence style partitioning is the answer when one request, not the batch, is too large: a single million token prefill can exceed the memory and time budget of any one chip. It converts context length from a hard wall into a scaling dimension, at the price of interconnect traffic.',
    benchmarkContext:
      'InferenceX records the full parallelism plan of each recipe, and long context agentic scenarios are where sequence and context partitioning choices, together with interconnect quality, visibly separate systems with similar single chip specifications.',
    relatedTerms: [
      'context-parallelism',
      'tensor-parallelism',
      'context-window',
      'prefill',
      'nvlink',
    ],
    articleSlugs: [AGENT_BENCHMARK, VR_RUBIN],
  },
  {
    slug: 'all-gather',
    term: 'All-gather',
    aliases: ['allgather', 'gather collective'],
    category: 'Parallelism',
    plainEnglish:
      'All-gather is a group communication step where every chip ends up holding the combined data that started out split across all of them.',
    definition:
      'All-gather is a collective operation in which each participating device contributes its shard and every device receives the concatenation of all shards.',
    explanation:
      'Sharded execution constantly needs to reassemble full tensors: weight shards before a matrix multiply in some tensor parallel layouts, or per device activations before an operation that needs the whole hidden state. All-gather moves each shard to every rank, typically over a ring or tree schedule, and its cost grows with tensor size and the number of participants. It is the inverse companion of reduce-scatter, and the two composed together form an all-reduce.',
    significance:
      'Together with all-reduce and all-to-all, all-gather is one of the handful of collectives that decide whether a parallelism plan scales. Its latency sits on the critical path of every layer that uses it, which is why scale up bandwidth between chips is so heavily marketed.',
    benchmarkContext:
      'Every multi chip recipe InferenceX benchmarks exercises collectives through its parallelism plan, and the CollectiveX workstream measures operations like this directly across vendors so communication behavior can be compared outside full model runs.',
    relatedTerms: [
      'all-reduce',
      'reduce-scatter',
      'tensor-parallelism',
      'nvlink',
      'scale-up-vs-scale-out',
    ],
    articleSlugs: [VR_RUBIN, INFERENCEX_V2],
  },
  {
    slug: 'reduce-scatter',
    term: 'Reduce-scatter',
    aliases: ['reduce scatter collective'],
    category: 'Parallelism',
    plainEnglish:
      'Reduce-scatter sums matching data from every chip and leaves each chip holding just its own slice of the combined result.',
    definition:
      'Reduce-scatter is a collective operation that element wise reduces tensors contributed by all devices and distributes the reduced result in shards, one shard per device.',
    explanation:
      'When every rank computes a partial result for the same tensor, the partials must be summed. Reduce-scatter does the summation and hands each rank only the slice it will need next, avoiding the waste of giving everyone the full reduced tensor. An all-reduce is exactly a reduce-scatter followed by an all-gather, so schedulers choose between the fused and split forms depending on what the next operation actually consumes.',
    significance:
      'Using reduce-scatter instead of a full all-reduce halves the data each rank must receive when only a shard is needed, which matters at NVL72 scale where collective traffic competes with the model itself for interconnect bandwidth. Overlap of these collectives with compute is a defining quality of mature serving stacks.',
    benchmarkContext:
      'InferenceX recipes with tensor parallel sharding trigger reduction collectives in every transformer layer, and CollectiveX exists precisely to publish cross vendor measurements of these primitives at the message sizes inference actually uses.',
    relatedTerms: ['all-reduce', 'all-gather', 'tensor-parallelism', 'nvlink'],
    articleSlugs: [VR_RUBIN, GB200_KIMI],
  },
  {
    slug: 'infiniband',
    term: 'InfiniBand',
    abbreviation: 'IB',
    aliases: ['IB', 'InfiniBand networking', 'NDR InfiniBand'],
    category: 'Hardware',
    plainEnglish:
      'InfiniBand is a high speed, low latency network fabric that connects servers in AI clusters, carrying traffic between nodes that NVLink cannot reach.',
    definition:
      'InfiniBand is a switched network fabric with native RDMA support, used as the scale out interconnect between nodes in most large NVIDIA based AI clusters.',
    explanation:
      'Inside a node or rack, chips talk over scale up links such as NVLink. Beyond that boundary, traffic crosses the scale out network, where InfiniBand competes with RDMA capable Ethernet. InfiniBand offers microsecond scale latency, hundreds of gigabits per second per link in current generations, and in network reduction features such as SHARP. Multi node inference, disaggregated prefill and decode, and wide expert parallelism all place their cross node collectives and KV transfers on this fabric.',
    significance:
      'Once a model spans nodes, the network joins the compute as a first order performance component. Fabric choice shapes cluster cost and vendor lock in, and the InfiniBand versus Ethernet contest is one of the central competitive battles in AI infrastructure.',
    benchmarkContext:
      'InferenceX multi node recipes, including disaggregated and rack scale results, run over the scale out fabric of the host cluster, and recipe metadata records the interconnect because it materially affects reproducibility of cross node numbers.',
    relatedTerms: [
      'rdma',
      'nvlink',
      'scale-up-vs-scale-out',
      'disaggregated-inference',
      'wide-expert-parallelism',
    ],
    articleSlugs: [GB200_R1, VR_RUBIN],
  },
  {
    slug: 'rdma',
    term: 'Remote direct memory access',
    abbreviation: 'RDMA',
    aliases: ['RDMA', 'RoCE', 'GPUDirect RDMA'],
    category: 'Hardware',
    plainEnglish:
      'RDMA lets one machine read or write the memory of another directly over the network, without either CPU copying data along the way.',
    definition:
      'Remote direct memory access is a networking capability where the network adapter moves data straight between the memories of two machines, bypassing operating system and CPU copy overhead.',
    explanation:
      'A conventional network stack copies data through kernel buffers on both ends, burning CPU cycles and latency. RDMA adapters transfer directly between registered memory regions, and GPUDirect extends this so adapters write straight into accelerator HBM. InfiniBand has RDMA built in, while RoCE carries the same verbs over Ethernet. Collective libraries such as NCCL and RCCL, and KV cache transfer paths in disaggregated serving, are built on these primitives.',
    significance:
      'RDMA is the floor the whole distributed AI stack stands on: without it, cross node collectives and cache transfers would bottleneck on CPUs long before saturating the links. The RoCE variant is what allows Ethernet based clusters to compete with InfiniBand at lower cost.',
    benchmarkContext:
      'Every InferenceX multi node result depends on RDMA transports underneath its collectives and, for disaggregated recipes, underneath prefill to decode KV movement, so transport maturity is part of what separates otherwise similar cluster results.',
    relatedTerms: [
      'infiniband',
      'nvlink',
      'disaggregated-inference',
      'kv-cache',
      'scale-up-vs-scale-out',
    ],
    articleSlugs: [GB200_R1, AGENTX_DSV4_GB200_GB300],
  },
  {
    slug: 'ualink',
    term: 'UALink',
    aliases: ['Ultra Accelerator Link', 'UALoE'],
    category: 'Hardware',
    plainEnglish:
      'UALink is an open industry standard for the fast scale up links between accelerators in a rack, the ecosystem answer to NVLink.',
    definition:
      'UALink is an open interconnect specification for accelerator to accelerator scale up communication, letting many chips in a rack share memory traffic at switch fabric speeds.',
    explanation:
      'NVLink proved that a rack of chips joined by a low latency memory semantic fabric can behave like one giant accelerator, but it is proprietary. The UALink consortium defines an open equivalent so vendors beyond NVIDIA can build rack scale domains. UALink over Ethernet, shortened to UALoE, runs the protocol over Ethernet switching. AMD Helios generation racks adopt this path to form 72 chip scale up domains comparable in structure to NVL72.',
    significance:
      'Scale up domain size increasingly decides serving architecture, since wide expert parallelism and disaggregation want dozens of chips within one fast fabric. An open standard determines whether rack scale inference stays a single vendor advantage or becomes an ecosystem capability.',
    benchmarkContext:
      'InferenceX lists UALoE72 class systems such as AMD MI455X racks alongside NVL72 systems in its hardware coverage, so rack scale fabrics can be compared head to head on identical model workloads as they reach the market.',
    relatedTerms: ['nvlink', 'nvl72', 'scale-up-vs-scale-out', 'wide-expert-parallelism'],
    articleSlugs: [VR_RUBIN, AGENTX_V3],
  },
  {
    slug: 'tdp',
    term: 'Thermal design power',
    abbreviation: 'TDP',
    aliases: ['TDP', 'thermal power envelope'],
    category: 'Hardware',
    plainEnglish:
      'TDP is the sustained power a chip is designed to draw and shed as heat, the headline wattage on every accelerator spec sheet.',
    definition:
      'Thermal design power is the maximum sustained power envelope a chip is engineered to operate within, which its cooling system must dissipate continuously.',
    explanation:
      'Modern accelerators run around or above the kilowatt mark per chip, and a full rack system multiplies that into six figures of watts. TDP alone also undersells the true bill: memory, networking, CPUs, power conversion losses, and cooling overhead stack on top, which is why all in power per chip is meaningfully higher than the chip TDP. Datacenter capacity is sold in megawatts, so these envelopes translate directly into how many accelerators a site can host.',
    significance:
      'Power has become the binding constraint of AI buildout, ahead of capital in many markets. Rising per chip TDP forced the shift to liquid cooling and made performance per watt, not just performance per dollar, a primary axis for comparing silicon generations.',
    benchmarkContext:
      'The Rubin article specifies a 2300 W TDP production SKU but normalizes facility throughput with all-in utility power. TDP is neither measured inference draw nor total facility power. Its DSX MaxLPS discussion concerns workload-aware power provisioning; the article describes finer-grained PowerX measurements as upcoming rather than treating the displayed curves as measured-power results.',
    relatedTerms: ['energy-per-token', 'tokens-per-megawatt', 'pue', 'total-cost-of-ownership'],
    articleSlugs: [INFERENCEX_V2, VR_RUBIN, VR_RUBIN_AGENTIC],
  },
  {
    slug: 'pue',
    term: 'Power usage effectiveness',
    abbreviation: 'PUE',
    aliases: ['PUE', 'datacenter efficiency ratio'],
    category: 'Hardware',
    plainEnglish:
      'PUE measures how much total datacenter power is consumed for every watt that actually reaches the computing equipment inside it.',
    definition:
      'Power usage effectiveness is the ratio of total facility power to IT equipment power, where a value of 1.0 would mean every watt goes to computing.',
    explanation:
      'Cooling, power conversion, and facility systems consume energy on top of the servers themselves. A PUE of 1.5 means half again as much power is spent on overhead as on IT load, while modern hyperscale AI facilities push toward 1.1 and below with liquid cooling and high efficiency distribution. Because AI campuses are sized in hundreds of megawatts, small PUE differences move enormous absolute energy and cost figures.',
    significance:
      'PUE links chip level efficiency to facility economics: every watt a chip draws is multiplied by PUE at the utility meter. As power availability gates AI buildout, facility efficiency became part of the competitive calculus alongside silicon and software.',
    benchmarkContext:
      'The all in power figures behind InferenceX energy per token and tokens per megawatt metrics incorporate facility overhead consistent with modern AI datacenter PUE, so its cost and energy comparisons reflect delivered facility economics rather than bare chip wattage.',
    relatedTerms: ['tdp', 'energy-per-token', 'tokens-per-megawatt', 'total-cost-of-ownership'],
    articleSlugs: [INFERENCEX_V2, INFERENCEMAX],
  },
  {
    slug: 'int8',
    term: 'INT8',
    aliases: ['8-bit integer quantization', 'W8A8'],
    category: 'Numerical precision',
    plainEnglish:
      'INT8 stores numbers as 8 bit integers with a scale factor, halving memory versus 16 bit formats and doubling math rates on supporting hardware.',
    definition:
      'INT8 is an 8 bit integer numerical format used with per tensor or per channel scale factors to represent model weights and activations in quantized inference.',
    explanation:
      'Integer quantization maps floating point values onto 256 evenly spaced levels via a scale, and sometimes a zero point. Uniform spacing handles outliers poorly, so techniques such as SmoothQuant migrate activation outliers into weights before quantizing both sides, in the W8A8 pattern. On older accelerator generations INT8 was the primary fast path below 16 bits, while newer chips add FP8, whose exponent gives it a wider dynamic range at the same bit width.',
    significance:
      'INT8 defined the first mainstream wave of LLM quantization and remains relevant on hardware without floating point 8 bit support. The INT8 versus FP8 contrast also illustrates the core quantization tradeoff between uniform precision and dynamic range.',
    benchmarkContext:
      'InferenceX labels every result with its precision, and its comparison families exist because format changes moved curves so much. Modern recipes on Blackwell and MI350 class hardware favor FP8 and FP4 paths, with integer formats appearing in specific weight quantized configurations.',
    relatedTerms: ['quantization', 'fp8', 'int4', 'weight-only-quantization', 'bf16'],
    articleSlugs: [B200_KIMI, INFERENCEMAX],
  },
  {
    slug: 'weight-only-quantization',
    term: 'Weight-only quantization',
    aliases: ['W4A16', 'AWQ', 'GPTQ'],
    category: 'Numerical precision',
    plainEnglish:
      'Weight-only quantization compresses just the stored model weights to low precision while the math still runs in higher precision formats.',
    definition:
      'Weight-only quantization stores model weights in a low bit format such as 4 bit integers while keeping activations and arithmetic at higher precision, as in the W4A16 pattern.',
    explanation:
      'Weights are static and can be carefully quantized offline with methods such as GPTQ and AWQ, which choose scales and orderings that minimize quality loss. Activations are dynamic and harder to compress, so leaving them at 16 bits sidesteps their outlier problem. At serve time the kernel dequantizes weights on the fly, so memory traffic shrinks even though the multiply accumulate math itself does not get faster.',
    significance:
      'Because decode is memory bound, cutting weight bytes directly speeds up token generation and lets larger models fit on fewer chips. Weight-only methods made large open models runnable on modest hardware and remain the standard recipe when activation quantization would cost too much quality.',
    benchmarkContext:
      'InferenceX distinguishes weight-only configurations from full low precision paths in its precision labels, since a W4A16 recipe and an NVFP4 recipe make very different claims about which hardware units and bandwidth budgets produced a curve.',
    relatedTerms: ['quantization', 'int4', 'int8', 'kv-cache-quantization', 'memory-bandwidth'],
    articleSlugs: [B200_KIMI, MI355X_KIMI],
  },
  {
    slug: 'block-scaling',
    term: 'Block scaling',
    aliases: ['microscaling', 'MX formats', 'block floating point'],
    category: 'Numerical precision',
    plainEnglish:
      'Block scaling gives each small group of low precision numbers its own shared scale factor, recovering range that tiny formats lack on their own.',
    definition:
      'Block scaling is a quantization structure where values are stored in a very low bit format and each fixed size block of them shares one higher precision scale factor.',
    explanation:
      'A 4 bit number can represent only a handful of distinct magnitudes, far too few to span the dynamic range of model tensors. Grouping values into blocks of around 16 or 32 elements and attaching a shared scale lets each block center the format on its own magnitude. The MX standard formats such as MXFP4 and MXFP8 use power of two scales, while NVFP4 uses FP8 scales over 16 element blocks for finer granularity.',
    significance:
      'Block scaling is the enabling idea behind the FP4 generation of inference: without per block scales, 4 bit floating point would be unusable for frontier models. Scale format and block size choices are now genuine differentiators between hardware vendors and quantization recipes.',
    benchmarkContext:
      'The NVFP4 and MXFP4 results across InferenceX Blackwell and MI355X coverage are block scaled formats, and the compare-precision family exists largely to show what these recipes give up or gain against FP8 baselines on identical hardware. The Blackwell port compares microscaled instruction formats with other formats at matched shapes. Similar saturated throughput does not imply identical single-instruction latency, and instruction-level results do not validate a model’s quantization accuracy.',
    relatedTerms: ['matrix-multiply-accumulate', 'nvfp4', 'mxfp4', 'fp4', 'fp8', 'quantization'],
    articleSlugs: ['dissecting-nvidia-blackwell-tensor', B200_GLM5, GB300_DSV4],
  },
  {
    slug: 'flash-attention',
    term: 'FlashAttention',
    aliases: ['flash attention kernel', 'fused attention'],
    category: 'Software',
    plainEnglish:
      'FlashAttention computes exact attention in fast on-chip memory tiles, avoiding the huge intermediate matrix that made attention slow and memory hungry.',
    definition:
      'FlashAttention is an attention algorithm that tiles the computation through on-chip SRAM and rescales results incrementally, producing exact attention without materializing the full score matrix in HBM.',
    explanation:
      'Naive attention writes a score matrix that grows with the square of sequence length to main memory and reads it back, so bandwidth rather than arithmetic sets its speed. FlashAttention fuses the whole computation into one kernel that streams blocks of keys and values through on-chip memory, using an online softmax to keep results exact. Successive versions and vendor implementations extend the idea to new hardware generations, head layouts, and inference specific decode paths.',
    significance:
      'This kernel family is what made long context practical, turning attention from the dominant cost of long sequences into one manageable component. It is also the canonical example of how a single well engineered kernel can shift performance across the entire industry.',
    benchmarkContext:
      'Every serving engine InferenceX benchmarks relies on fused attention kernels descended from this line, through libraries such as FlashInfer on NVIDIA hardware and AITER on AMD, and kernel improvements there routinely move published curves without any hardware change.',
    relatedTerms: ['flashinfer', 'aiter', 'memory-bandwidth', 'context-window', 'kernel-fusion'],
    articleSlugs: [SGLANG_056, MI355X_QWEN],
  },
  {
    slug: 'triton',
    term: 'Triton',
    aliases: ['OpenAI Triton', 'Triton kernel language'],
    category: 'Software',
    plainEnglish:
      'Triton is a Python-based language for writing custom accelerator kernels, letting ML engineers get near hand-tuned speed without writing low level code.',
    definition:
      'Triton is an open source kernel programming language and compiler that lets developers write high performance accelerator kernels in Python-like code, portable across vendors that maintain backends.',
    explanation:
      'Writing peak performance kernels traditionally requires vendor specific expertise in CUDA or assembly level tuning. Triton raises the abstraction: the developer writes block level programs and the compiler handles memory coalescing, tiling, and scheduling. NVIDIA, AMD, and other vendors maintain backends, so one kernel source can target multiple architectures. Serving engines use it for fused operations, quantization paths, and MoE kernels where no vendor library fits. The name collides with NVIDIA Triton Inference Server, a separate model serving product.',
    significance:
      'Triton lowered the barrier between model researchers and hardware performance, and its cross vendor backends are strategically important because kernels written in it are not locked to one chip family. How well a vendor runs the Triton ecosystem has become part of its software story.',
    benchmarkContext:
      'Engines in InferenceX recipes ship substantial Triton kernel inventories alongside CUDA, CUTLASS, and AITER code, so compiler and backend maturity is one of the quiet forces behind curve movement between engine versions on both NVIDIA and AMD systems.',
    relatedTerms: ['cuda', 'rocm', 'kernel-fusion', 'inference-engine', 'gemm'],
    articleSlugs: [MI355X_DSV4, INFERENCEX_V2],
  },
  {
    slug: 'cutlass',
    term: 'CUTLASS',
    aliases: ['CUDA templates for linear algebra', 'CuTe'],
    category: 'Software',
    plainEnglish:
      'CUTLASS is an NVIDIA template library that provides the building blocks for writing matrix multiply kernels that approach peak hardware speed.',
    definition:
      'CUTLASS is an open source NVIDIA library of composable C++ templates for building GEMM and related kernels that target tensor cores across GPU generations.',
    explanation:
      'Peak matrix multiply performance demands precise choreography of tensor core instructions, shared memory movement, and asynchronous pipelines, and it changes with every architecture. CUTLASS packages that choreography as composable pieces, with its CuTe layer describing data layouts, so kernel authors assemble near peak GEMMs and fuse epilogues such as bias, activation, or quantization scaling instead of starting from scratch. Much of the high performance kernel work in serving engines builds on it directly.',
    significance:
      'CUTLASS is where NVIDIA teaches the ecosystem to use each new tensor core generation, including the FP4 and FP8 paths on Blackwell. The speed at which its patterns propagate into engines is a real component of how quickly new silicon reaches its advertised performance.',
    benchmarkContext:
      'The GEMM and attention kernels behind InferenceX results on NVIDIA hardware lean heavily on CUTLASS derived code, and version bumps of these libraries inside engine images are a recurring source of day over day curve movement the platform tracks. The Blackwell port uses CuTe MMA traits and preferred/fallback cluster examples to explain execution scope and launch placement. Its public section stops before the subscriber-only practical CUTLASS discussion; glossary links do not reproduce that continuation.',
    relatedTerms: ['thread-block-cluster', 'cuda', 'gemm', 'kernel-fusion', 'flashinfer', 'nvfp4'],
    articleSlugs: ['dissecting-nvidia-blackwell-tensor', SGLANG_056, GB300_DSV4],
  },
  {
    slug: 'nccl',
    term: 'NCCL',
    abbreviation: 'NCCL',
    expansion: 'NVIDIA Collective Communications Library',
    aliases: ['NVIDIA Collective Communications Library', 'RCCL'],
    category: 'Software',
    plainEnglish:
      'NCCL is the NVIDIA library that moves data between chips during collective operations, with RCCL as its AMD counterpart.',
    definition:
      'NCCL is the NVIDIA collective communications library implementing operations such as all-reduce, all-gather, and all-to-all across GPUs, over NVLink within nodes and RDMA fabrics between them.',
    explanation:
      'Frameworks do not talk to interconnects directly; they call a collectives library that discovers the topology and picks algorithms and channel schedules for each message size. NCCL handles that for NVIDIA systems, and AMD maintains RCCL with a matching interface for ROCm platforms. Tuning is fabric specific: ring versus tree algorithms, protocol thresholds, and channel counts all shift with topology, which is why the same model can communicate very differently on two clusters.',
    significance:
      'Every multi chip inference and training job stands on this layer, and a collectives regression can silently tax an entire fleet. Interface compatibility between NCCL and RCCL is also load bearing for portability, since engines can target one collectives API across vendors.',
    benchmarkContext:
      'InferenceX multi chip recipes exercise these libraries in every tensor parallel and expert parallel layer, and CollectiveX measures the underlying collective performance directly across vendors at inference relevant message sizes, separating fabric behavior from model behavior.',
    relatedTerms: ['all-reduce', 'all-gather', 'all-to-all', 'nvlink', 'rdma'],
    articleSlugs: [GB200_KIMI, VR_RUBIN],
  },
  {
    slug: 'gemm',
    term: 'GEMM',
    abbreviation: 'GEMM',
    expansion: 'General Matrix Multiply',
    aliases: ['general matrix multiply', 'matrix multiplication kernel'],
    category: 'Software',
    plainEnglish:
      'GEMM is the general matrix multiply operation, the single computation that consumes most of the arithmetic in training and serving neural networks.',
    definition:
      'GEMM is the general matrix to matrix multiply routine, the core primitive that linear layers, attention projections, and expert computations in neural networks reduce to.',
    explanation:
      'Transformers are mostly stacks of linear transformations, so serving a model means executing enormous numbers of matrix multiplies. Tensor cores exist specifically to accelerate them, and peak TFLOP/s specifications are quoted for these dense operations. Shape determines efficiency: prefill produces large square-ish multiplies that saturate compute, while decode produces skinny ones that are bandwidth bound. MoE adds grouped GEMMs, where many small expert multiplies are batched into one efficient launch.',
    significance:
      'GEMM efficiency is the substrate of every performance claim in the industry. The gap between delivered and peak GEMM throughput at real serving shapes, especially the thin matrices of decode, explains much of why spec sheet ratios fail to predict benchmark rankings.',
    benchmarkContext:
      'Behind every InferenceX curve sits a stack of GEMM kernels from libraries such as CUTLASS, hipBLASLt, and Triton generated code, and quantized recipes ultimately stand on how well each vendor executes low precision GEMMs at the shapes its scheduler produces. Blackwell instruction tests show that tile shape, operand placement, and in-flight MMA count change attainable throughput. A saturated instruction stream excludes some load, synchronization, and epilogue costs of a complete GEMM kernel.',
    relatedTerms: [
      'matrix-multiply-accumulate',
      'cutlass',
      'arithmetic-intensity',
      'memory-bound-vs-compute-bound',
      'mixture-of-experts',
      'triton',
    ],
    articleSlugs: ['dissecting-nvidia-blackwell-tensor', INFERENCEX_V2, MI355X_GLM5],
  },
  {
    slug: 'kernel-fusion',
    term: 'Kernel fusion',
    aliases: ['fused kernels', 'operator fusion'],
    category: 'Software',
    plainEnglish:
      'Kernel fusion merges several small chip operations into one, so intermediate data stays in fast memory instead of bouncing through HBM.',
    definition:
      'Kernel fusion combines multiple consecutive operations into a single kernel launch, keeping intermediate results in registers or on-chip memory rather than writing them to main memory between steps.',
    explanation:
      'An unfused sequence like matrix multiply, bias add, and activation writes its intermediate tensor to HBM after each step and reads it back for the next. Fusing them into one kernel eliminates those round trips and the launch overhead between them. Fusion happens by hand in libraries, through template epilogues in CUTLASS style code, and automatically in compilers such as torch.compile and Triton based stacks. FlashAttention is the most famous single example of the idea.',
    significance:
      'In memory bound inference, removing intermediate traffic is worth more than raw arithmetic improvements, so fusion is one of the most reliable levers engines have. A large share of version over version engine speedups reduces to more aggressive or better targeted fusion.',
    benchmarkContext:
      'InferenceX recipes pin engine images whose fusion inventories differ by version and by hardware backend, which is a recurring reason day over day tracking shows curves moving on unchanged silicon as fused kernels land for new models and precisions. The Huawei profile identifies repeated quantization boundaries as fusion opportunities. Removing a boundary can save traffic or launches, but added storage pressure and dependencies may reduce overlap, so summed eliminated task time is not a guaranteed step-time saving.',
    relatedTerms: [
      'auto-scheduling',
      'flash-attention',
      'cuda-graphs',
      'gemm',
      'memory-bandwidth',
      'inference-engine',
    ],
    articleSlugs: ['huawei-deepseek', MI355X_KIMI, SGLANG_056],
  },
  {
    slug: 'tpu',
    term: 'Tensor Processing Unit',
    abbreviation: 'TPU',
    aliases: ['TPU', 'Google TPU', 'Cloud TPU'],
    category: 'Hardware',
    plainEnglish:
      'A TPU is the accelerator Google designs for its own AI workloads and now sells or rents to other companies for inference.',
    definition:
      'A Tensor Processing Unit is a Google-designed accelerator built around large systolic matrix units, an on-chip vector memory, SparseCores for irregular work, and a chip-to-chip fabric called ICI.',
    explanation:
      'TPUs run Search, Ads, YouTube, and every Gemini generation inside Google. Each chip pairs TensorCores, whose MXU systolic arrays do the matrix multiplies, with SparseCores that handle embedding lookups and data movement. The XLA compiler schedules work across those units, and Pallas kernels cover operations the compiler does not tile well. Chips connect through ICI into pods of thousands of devices without passing through a host CPU. Ironwood (TPUv7) is the first generation Google offers for outside inference customers, and the TPUv8 lineup splits into 8t for training and 8i for inference.',
    significance:
      'The design trades single-chip peak for system-level cost. Wide matrix units, a low-latency torus, and compiler-driven scheduling give Google a lower cost per token than a spec sheet would predict, but tile geometry punishes model shapes that do not fill the array. External adoption depends on the PyTorch-native TorchTPU stack reaching parity with the CUDA ecosystem in vLLM and SGLang.',
    benchmarkContext:
      'The September 2026 Official Preview covers FP8 aggregated serving against B200 and B300. The November 2026 follow-up adds TPUv7 AgentX results for Muse Spark Open, GLM, Qwen3.5, and Kimi K3, including llm-d disaggregation. Those workloads, precision choices, cost bases, and latency axes must remain distinct when comparing the two articles.',
    relatedTerms: ['tpuv7-ironwood', 'mxu', 'sparsecore', 'ici', 'torchtpu', 'xla'],
    articleSlugs: [TPU_AGENTX, TPU_IRONWOOD, VR_RUBIN],
  },
  {
    slug: 'tpuv7-ironwood',
    term: 'TPUv7 Ironwood',
    aliases: ['Ironwood', 'TPU v7', 'TPUv7', 'v7x'],
    category: 'Hardware',
    plainEnglish:
      'Ironwood is the seventh-generation TPU and the first one Google sells for other companies to run their own inference on.',
    definition:
      'TPUv7 Ironwood is the Google accelerator with two independent compute dies per chip, native FP8 hardware, a 256x256 MXU, roughly six times the HBM of Trillium, and a 3D torus ICI fabric.',
    explanation:
      'Ironwood drops the MegaCore convention of TPU v4 and v5p, where two cores shared one memory space. Its two dies run as separate logical devices joined by a die-to-die link, so frameworks see two devices per chip. Each chip carries two TensorCores and four third-generation SparseCores. The base pod unit is a 4x4x4 cube of 64 chips, and optical circuit switches stitch cubes into a 9,216-chip superpod. Ironwood lacks native FP4 matrix arithmetic, but a serving recipe can still store quantized FP4 weights and convert them for computation. Weight format and arithmetic support are different properties.',
    significance:
      'This is the first generation where Google competes for outside inference workloads with chips that can be bought outright or rented. Anthropic alone committed to more than one million TPUs. The FP8-only compute path caps the comparison against Blackwell until TPUv8i adds native FP4.',
    benchmarkContext:
      'In the InferenceX Official Preview, Ironwood serving Qwen3.5 397B in FP8 costs about $0.181 per million tokens at 100 tokens per second per user, against $0.222 for B200 and $0.276 for B300. At 20 tokens per second per user it delivers 50.4% more tokens per dollar than B200 and 96.0% more than B300 using external TCO.',
    measurement: {
      label: 'Cost at 100 tok/s/user, FP8 8k1k',
      value: '$0.181 per million tokens vs $0.222 (B200) and $0.276 (B300)',
    },
    figure: {
      images: [
        {
          src: '/images/glossary/tpuv7-ironwood-package-photo.webp',
          width: 780,
          height: 835,
          alt: 'Photo of the TPUv7 Ironwood package on its display stand, with Ironwood engraved below it.',
        },
        {
          src: '/images/glossary/tpuv7-ironwood-package.webp',
          width: 2000,
          height: 1279,
          alt: 'The same photo annotated: two compute dies split by the die-to-die boundary, four HBM3E stacks on each side, the ICI SerDes chiplet above the dies, and a dummy die at each top corner.',
        },
      ],
      caption: 'Source: SemiAnalysis, [Google](https://docs.cloud.google.com/tpu/docs/tpu7x)',
    },
    relatedTerms: [
      'tpu',
      'mxu',
      'sparsecore',
      'ici',
      'fp8',
      'weight-only-quantization',
      'performance-per-dollar',
    ],
    articleSlugs: [TPU_AGENTX, TPU_IRONWOOD],
  },
  {
    slug: 'mxu',
    term: 'Matrix Multiply Unit',
    abbreviation: 'MXU',
    aliases: ['MXU', 'systolic array', 'TPU matrix unit'],
    category: 'Hardware',
    plainEnglish:
      'The MXU is the grid of multiply-accumulate cells inside a TPU that does the matrix math, and it only runs at full speed when every cell has real work.',
    definition:
      'The Matrix Multiply Unit is the systolic array at the center of a TPU TensorCore, a two-dimensional grid of multiply-accumulate cells that holds weights stationary while activations stream through.',
    explanation:
      'Weights load into the array and stay put. Activations enter from one edge, partial sums ripple across the grid cell by cell, and the finished result streams out the far side without touching memory mid-computation. TPU generations through v5 used a 128x128 array, or 16,384 MACs per cycle. From v6e onward, including Ironwood, the array is 256x256, or 65,536 MACs per cycle. The XLA compiler pads any matrix dimension smaller than the array side up to fill the tile, and every padded cell still consumes a MAC that cycle.',
    significance:
      'A wider array is only free when it stays full. A head dimension of 128 on a 256-wide MXU caps the attention matmuls at 50% utilization, and a head dimension of 64 caps them at 25% before any kernel code is written. GPU matrix cores consume small tiles, so the same shapes cost almost nothing on an H100 or B200. Model hyperparameters that were arbitrary on GPUs become a direct throughput tax on TPUs.',
    benchmarkContext:
      'Bring-up cost on TPU correlates with how well a model fits the MXU rather than with how popular the model is. Qwen3.5 was chosen as the first TorchTPU bring-up model partly because its shapes fall out cleanly, and the Pallas kernel work described in the InferenceX Official Preview centers on keeping the array fed.',
    relatedTerms: ['tpu', 'tile-padding', 'gemm', 'vmem', 'pallas', 'arithmetic-intensity'],
    articleSlugs: [TPU_IRONWOOD, JALAPENO],
  },
  {
    slug: 'sparsecore',
    term: 'SparseCore',
    aliases: ['SparseCores', 'TPU SparseCore', 'SC'],
    category: 'Hardware',
    plainEnglish:
      'SparseCores are small helper cores on a TPU chip that handle irregular jobs such as gathers and data movement so the matrix units can keep multiplying.',
    definition:
      'A SparseCore is a specialized TPU core for sparse and irregular operations such as embedding lookups, gathers, permutations, and data movement, running alongside the dense TensorCores on the same chip.',
    explanation:
      'Ironwood has four third-generation SparseCores per chip next to two TensorCores. Dense matrix engines choke on ragged access patterns, so the TPU team moves that work to SparseCores. In the external serving stack, the MoE token permutation that gathers each expert’s tokens into contiguous groups, the top-k weight gather in the ragged gather-reduce path, and the ReduceScatter collective all run on SparseCore. The TensorCore keeps executing expert matmuls while the SparseCore rearranges data and moves partial sums, and double buffering overlaps the two.',
    significance:
      'Offload is not free. A collective that fits in VMEM can be slower on SparseCore than on the TensorCore because of launch overhead, so Qwen3.5 uses a VMEM-derived threshold to decide which all-reduce and all-gather operations move. Getting the split right is a recurring source of per-layer latency wins.',
    benchmarkContext:
      'The SparseCore MoE permutation rewrite reported 12% higher 8k1k serving throughput on Ironwood along with lower TTFT and TPOT. Moving the top-k weight gather cut TensorCore overhead from 29 to 14 microseconds in a DeepSeek-V3 microbenchmark, and the collective threshold gained 2.7% at concurrency 64 and 5.7% at concurrency 128.',
    relatedTerms: ['tpu', 'mxu', 'vmem', 'mixture-of-experts', 'reduce-scatter', 'grouped-gemm'],
    articleSlugs: [TPU_IRONWOOD],
  },
  {
    slug: 'vmem',
    term: 'Vector memory',
    abbreviation: 'VMEM',
    aliases: ['VMEM', 'TPU on-chip memory', 'vector memory'],
    category: 'Hardware',
    plainEnglish:
      'VMEM is the fast on-chip scratch memory a TPU kernel works from, and how much of it a kernel uses decides how far ahead it can prefetch.',
    definition:
      'VMEM is the software-managed on-chip vector memory of a TPU TensorCore, the staging area that Pallas kernels fill from HBM and compute against, analogous to shared memory on a GPU.',
    explanation:
      'A Pallas kernel hides HBM latency by double buffering: it fetches the next block into VMEM while computing on the current one, so both blocks must fit at once. The size of the compute block therefore determines how deep the prefetch can be. The vector unit reads VMEM in tiles whose last dimension is 128 lanes wide, so arrays with a smaller trailing dimension are padded up. Recurrent state for Gated DeltaNet layers stays in FP32 inside VMEM even when it is stored in BF16 in HBM, which halves the HBM footprint without changing the arithmetic.',
    significance:
      'VMEM pressure shows up as regressions in unexpected places. Adding a second buffer set for asynchronous GDN state transfers initially broke data-parallel attention until scratch buffers were reused. Collective offload to SparseCore is gated on whether the message fits in VMEM. Kernel authors on TPU budget VMEM the way GPU kernel authors budget shared memory and registers.',
    benchmarkContext:
      'The ragged paged attention v3 fix split the KV compute block from the fetch block, keeping the fetch at 16k tokens while reducing compute to 4k, which freed VMEM for the prefetch buffer and lifted decode throughput from 64.9k to 96.3k tokens per second on Qwen3-0.6B. The asynchronous GDN state transfer gained 11.3% at concurrency 512 once VMEM capacity was recovered.',
    relatedTerms: ['mxu', 'pallas', 'double-buffering', 'high-bandwidth-memory', 'sparsecore'],
    articleSlugs: [TPU_IRONWOOD],
  },
  {
    slug: 'ici',
    term: 'Inter-Chip Interconnect',
    abbreviation: 'ICI',
    aliases: ['ICI', 'TPU interconnect', 'ICI fabric'],
    category: 'Hardware',
    plainEnglish:
      'ICI is the custom network that lets TPU chips exchange data directly with each other across a whole pod without going through the host CPU.',
    definition:
      'ICI is Google’s chip-to-chip interconnect for TPUs, a point-to-point fabric that carries activations, gradients, and KV-cache traffic between chips without routing through PCIe or a general-purpose NIC.',
    explanation:
      'Each TPU has ICI links to its torus neighbors: four on the 2D torus of v2 and v3, six on the 3D torus from v4 onward. Optical circuit switches join 64-chip cubes into pods of thousands of chips while preserving the wraparound links. The result is NVLink-class bandwidth across an entire pod rather than across eight or 72 devices. TPU 8i doubles ICI bandwidth to 19.2 Tb/s per chip and moves from the torus to the Boardfly topology.',
    significance:
      'Pod-wide bandwidth changes what parallelism is practical. A DeepSeek-V3-scale model can be sharded across a pod with tensor, expert, and data parallelism without pipeline stages, and Ironwood pods scaling past 1,000 chips can run disaggregated serving and ultra-wide expert parallelism that an NVL72 domain cannot. A torus has more hops than a single-hop NVSwitch, so latency depends on message size and topology.',
    benchmarkContext:
      'The InferenceX Official Preview notes that upcoming CollectiveX and NetworkingX results show the TPU torus often has lower latency than a single-hop NVSwitch for the small expert-parallel messages MoE decode produces. The ICI fabric is also where the SparseCore ReduceScatter overlaps die-to-die and chip-to-chip transfers.',
    relatedTerms: [
      'torus-topology',
      'optical-circuit-switch',
      'boardfly',
      'nvlink',
      'scale-up-vs-scale-out',
      'tpu',
    ],
    articleSlugs: [TPU_IRONWOOD],
  },
  {
    slug: 'torus-topology',
    term: 'Torus topology',
    aliases: ['3D torus', 'twisted torus', 'torus network'],
    category: 'Hardware',
    plainEnglish:
      'A torus is a grid network whose edges wrap around and connect to each other, so the farthest chip is never more than half the grid away.',
    definition:
      'A torus topology connects each chip to its nearest neighbors along every axis and adds wraparound links between the ends of each row, forming rings that halve the worst-case hop distance of a plain mesh.',
    explanation:
      'TPU v2 and v3 used a 2D torus with four neighbors per chip. From v4 onward Google uses a 3D torus with six neighbors along the plus and minus X, Y, and Z axes, and Ironwood keeps that layout. The building block is a 4x4x4 cube of 64 chips sized to one rack. A twisted torus offsets the wraparound to shave the average hop count further. Optical circuit switches connect cubes while preserving the wraparound property, which lets Google rewire around a failed chip or link in seconds. Traffic that crosses many hops pays latency at each one, so collectives are scheduled to stay local where possible.',
    significance:
      'Before NVL72 racks, any model that did not fit in an eight-GPU node needed pipeline parallelism because inter-node InfiniBand was slow. The TPU torus gave NVLink-class bandwidth across an entire pod years earlier. The tradeoff is hop count: a 1,024-chip torus has a diameter around 16 hops, which is why TPU 8i moves to the flatter Boardfly network for inference.',
    benchmarkContext:
      'CollectiveX and NetworkingX measure collective latency directly. The InferenceX Official Preview reports that the TPU torus often beats a single-hop NVSwitch on latency for the small expert-parallel messages that dominate MoE decode, even though it has more hops.',
    relatedTerms: ['ici', 'optical-circuit-switch', 'boardfly', 'all-to-all', 'expert-parallelism'],
    articleSlugs: [TPU_IRONWOOD, 'aws-trainium3-deep-dive-a-potential'],
  },
  {
    slug: 'optical-circuit-switch',
    term: 'Optical circuit switch',
    abbreviation: 'OCS',
    aliases: ['OCS', 'optical switching', 'MEMS optical switch'],
    category: 'Hardware',
    plainEnglish:
      'An optical circuit switch uses tiny mirrors to redirect light between fibers, letting Google rewire a TPU pod without touching a cable.',
    definition:
      'An optical circuit switch is a device that steers optical signals between fiber ports with movable mirrors, creating reconfigurable point-to-point links without converting the signal to electrical form or inspecting packets.',
    explanation:
      'Google uses OCS to stitch 4x4x4 TPU cubes into larger pods while preserving the torus wraparound links across the whole topology. Because the switch redirects light rather than routing packets, it adds negligible latency and no per-packet processing, and it can be reconfigured in software. Ironwood pods scale this way to a 9,216-chip superpod with 42.5 FP8 exaflops of aggregate compute. The same mechanism lets an operator carve a pod into smaller slices of arbitrary shape for different jobs.',
    significance:
      'The operational payoff is fault tolerance. A dead chip or failed link is bypassed in seconds by moving mirrors instead of sending a technician to re-splice copper in a live datacenter. Reconfigurability also means the physical pod does not dictate the logical topology, so a job can request the torus dimensions it wants.',
    benchmarkContext:
      'OCS is why TPU results in InferenceX are reported per chip within a pod rather than per fixed rack unit. The Official Preview compares aggregated TPUv7 serving against B200 and B300 nodes, with disaggregated pod-scale comparisons against NVL72 reserved for a follow-up.',
    relatedTerms: ['torus-topology', 'ici', 'tpu', 'scale-up-vs-scale-out', 'infiniband'],
    articleSlugs: [TPU_IRONWOOD],
  },
  {
    slug: 'boardfly',
    term: 'Boardfly',
    aliases: ['Boardfly topology', 'TPU 8i network', 'TPUv8i Boardfly'],
    category: 'Hardware',
    plainEnglish:
      'Boardfly is the new flatter network in Google’s inference-only TPU 8i that cuts the number of hops between chips roughly in half compared with a torus.',
    definition:
      'Boardfly is the high-radix, hierarchical interconnect topology of TPU 8i that replaces the nearest-neighbor 3D torus, named after the dragonfly family of supercomputer networks.',
    explanation:
      'TPU 8t, the training chip, keeps the 3D torus. TPU 8i, the inference chip, switches to Boardfly, a fabric of high-radix switches rather than a mesh of direct neighbor links. At comparable scale in the 1,024 to 1,152 chip range, network diameter falls from roughly 16 hops to about 7. TPU 8i pairs this with 19.2 Tb/s of ICI bandwidth, double the prior generation, and 384 MB of on-chip SRAM, three times the prior generation, sized to hold the KV cache of reasoning and agentic models on chip. It also brings native FP4 compute, which Ironwood lacks.',
    significance:
      'Fewer hops mean lower tail latency on collectives, which matters when tokens route across MoE layers or when a multi-turn agent session compounds every extra hop into user-visible latency. Boardfly also changes networking attachment capex per chip. This is the first time Google has split training and inference into separate architectures.',
    benchmarkContext:
      'SemiAnalysis expects TPUv8i Boardfly to be competitive with Rubin NVL72. When TPUv8i lands on InferenceX and AgentX, the comparison against NVIDIA moves from FP8 versus FP8 to FP4 versus FP4, removing the quality asymmetry in the current Ironwood results.',
    relatedTerms: ['ici', 'torus-topology', 'tpu', 'tail-latency', 'fp4', 'all-to-all'],
    articleSlugs: [TPU_IRONWOOD],
  },
  {
    slug: 'tile-padding',
    term: 'Tile padding',
    aliases: ['shape padding', 'MXU padding', 'lane padding'],
    category: 'Hardware',
    plainEnglish:
      'Tile padding is the wasted work a chip does when a matrix dimension is smaller than its hardware tile and gets filled with zeros to fit.',
    definition:
      'Tile padding is the rounding up of a tensor dimension to the native tile size of a compute or vector unit, with the padded cells occupying hardware cycles while contributing nothing to the result.',
    explanation:
      'On TPU the MXU side length is 128 on older generations and 256 on v6e and v7, and the vector unit works on tiles whose trailing dimension is 128 lanes. XLA pads any smaller axis to fill the tile. Llama 3 8B has a head dimension of 128, exactly half of a 256-wide MXU, which caps its two attention matmuls at 50% utilization. gpt-oss ships head dimension 64 and caps at 25%. DeepSeek MLA splits its query-key dimension into 128 plus 64 for 192, awkward against any power-of-two array. In the batched attention kernel, a single FP8 KV head per device left half of every tile as padding until a sequence-on-lane layout put tokens on the 128-lane axis instead.',
    significance:
      'GPU matrix cores consume small tiles, so head dimensions of 64 or 128 and odd post-sharding KV head counts land near peak on H100 or B200. On TPU the same choices are a direct throughput tax before any kernel is written. Bring-up cost therefore tracks how well a model fits the tile geometry rather than how popular it is.',
    benchmarkContext:
      'The sequence-on-lane KV layout doubled usable KV pages from 5,141 to 10,283 in the reported Ironwood configuration and lifted 8k1k throughput 16.5% at concurrency 128 while cutting median TTFT by 95%. Explicit packing dimensions in ragged paged attention exist to work around XLA default tiling.',
    relatedTerms: [
      'mxu',
      'ragged-paged-attention',
      'grouped-query-attention',
      'gpu-utilization',
      'xla',
    ],
    articleSlugs: [TPU_IRONWOOD],
  },
  {
    slug: 'torchtpu',
    term: 'TorchTPU',
    aliases: ['TorchTPU backend', 'native PyTorch TPU', 'torch device tpu'],
    category: 'Software',
    plainEnglish:
      'TorchTPU makes a TPU look like an ordinary PyTorch device, so vLLM and SGLang can run their existing PyTorch code on Google chips.',
    definition:
      'TorchTPU is Google’s PyTorch-native TPU backend, built on the PrivateUse1 extension point, that exposes a real torch.Tensor on device tpu and lowers compiled graphs through StableHLO and XLA.',
    explanation:
      'The PyTorch dispatcher routes ATen operations to the TPU backend directly instead of translating them into JAX. Developers can run eagerly for bring-up and debugging, or call torch.compile, where TorchDynamo and AOTAutograd produce an FX graph, TorchTPU lowers it to StableHLO, and XLA emits the TPU executable. Inductor and Triton are not used. Native scope covers tensors, dispatch, eager execution, compile entrypoints, and distributed APIs including DDP, FSDP2, DTensor, and both SPMD and MPMD. The kernel layer stays TPU-specific: TorchTPU can call Pallas and JAX-backed custom kernels, so kernels written for the TorchAX stack migrate rather than restart.',
    significance:
      'vLLM and SGLang can reuse upstream model code, schedulers, continuous batching, and feature logic instead of rebuilding them across a PyTorch-to-JAX boundary. That lowers the cost of bringing up new models and moves TPU toward day-zero support alongside NVIDIA. TorchTPU replaces TorchAX, which will be deprecated.',
    benchmarkContext:
      'The September 2026 preview used TorchTPU vLLM for Qwen3.5 FP8 while the stack was in private beta. The November follow-up reports both SGLang-TorchTPU and vLLM-TorchTPU AgentX submissions, and links Inferact’s open-source Kimi K3 megakernel reproduction guide. Availability and model support should be read from the dated release and recipe, not the earlier beta forecast.',
    relatedTerms: ['torchax', 'xla', 'pallas', 'vllm', 'sglang', 'tpu', 'decode-megakernel'],
    articleSlugs: [TPU_AGENTX, TPU_IRONWOOD],
  },
  {
    slug: 'torchax',
    term: 'TorchAX',
    aliases: ['torchax', 'tpu-inference backend', 'PyTorch to JAX translation'],
    category: 'Software',
    plainEnglish:
      'TorchAX let PyTorch model code run on TPUs by secretly translating each operation into JAX, an approach TorchTPU is now replacing.',
    definition:
      'TorchAX is a translation layer that intercepts PyTorch ATen operations through the __torch_dispatch__ hook and executes them as JAX operations, backing each torchax.tensor.Tensor with a jax.Array.',
    explanation:
      'vLLM TPU support went through three stages. The first prototype used PyTorch/XLA lazy execution to collect operations into graphs for XLA. The current public tpu-inference backend uses a TPU-optimized JAX model when one exists and otherwise runs the PyTorch model through TorchAX. State such as weights and the KV cache is exposed to JAX explicitly through functionalization so jax.jit can capture each step, and vLLM bypasses its usual torch.compile path because the JAX pipeline already handles graph capture. SGLang-JAX is a separate JAX-native engine that made a similar trade. Google chose JAX because it had more mature TPU primitives and parallelism support at the time.',
    significance:
      'Translating across two frameworks caused recurring issues with low-level optimization, paged attention, and fitting vLLM’s worker model to TPU execution, and it forced engine features to be reimplemented on the JAX side. Those costs prompted Google, PyTorch, vLLM, and SGLang to build TorchTPU instead.',
    benchmarkContext:
      'The Pallas kernels developed under TorchAX, including the MoE, GDN, and paged attention work described in the InferenceX Official Preview, carry over to TorchTPU because both stacks can invoke Pallas and JAX kernels. TorchAX itself is scheduled for deprecation once TorchTPU ships.',
    relatedTerms: ['torchtpu', 'jax', 'xla', 'pallas', 'vllm'],
    articleSlugs: [TPU_IRONWOOD],
  },
  {
    slug: 'pallas',
    term: 'Pallas',
    aliases: ['Pallas kernels', 'JAX Pallas', 'TPU custom kernels'],
    category: 'Software',
    plainEnglish:
      'Pallas is the way engineers write hand-tuned kernels for TPUs when the compiler alone does not schedule an operation well enough.',
    definition:
      'Pallas is the JAX extension for writing custom TPU and GPU kernels that control tiling, memory movement between HBM and VMEM, and the scheduling of MXU and vector unit work explicitly.',
    explanation:
      'XLA handles most of a model, but performance-critical operations such as ragged paged attention, grouped MoE matmuls, and Gated DeltaNet recurrences need explicit control over block sizes, double buffering, and lane layout. Pallas provides that control in Python. The TPU inference optimizations in the Official Preview are mostly Pallas kernels: GDN v3 fuses Conv1D and GDN into one kernel, the grouped matmul triple-buffers expert weights, and the attention kernel adopts a sequence-on-lane layout. Helion’s TPU backend also emits Pallas. TorchTPU can call Pallas kernels from native PyTorch, so kernels written for TorchAX transfer with wrapper and layout adjustments.',
    significance:
      'Pallas plays the role that CUDA C++, CUTLASS, and Triton play on NVIDIA. Native PyTorch support does not remove the need for it; tensor shapes and layouts still have to be tuned to feed the MXU. How fast the ecosystem writes Pallas kernels for new models sets the pace of TPU externalization.',
    benchmarkContext:
      'Reported Pallas kernel wins on Ironwood include GDN v3 speedups of 1.41x decode, 1.60x prefill, and 2.14x mixed batches at the kernel level, an 11.3% throughput gain at concurrency 512 from asynchronous state transfers, and a 49% decode throughput gain from splitting attention fetch and compute block sizes.',
    relatedTerms: ['xla', 'jax', 'torchtpu', 'vmem', 'kernel-fusion', 'triton'],
    articleSlugs: [TPU_IRONWOOD],
  },
  {
    slug: 'xla',
    term: 'XLA',
    abbreviation: 'XLA',
    expansion: 'Accelerated Linear Algebra',
    aliases: ['Accelerated Linear Algebra', 'StableHLO', 'XLA compiler'],
    category: 'Software',
    plainEnglish:
      'XLA is the compiler that turns a model graph into TPU machine code, deciding how to tile, pad, fuse, and schedule every operation.',
    definition:
      'XLA is the domain-specific compiler for linear algebra that consumes a StableHLO graph and produces executable code for TPUs and other accelerators, handling fusion, layout, tiling, and scheduling.',
    explanation:
      'Every TPU serving path ends in XLA. In the JAX path, jax.jit captures a step and hands it to XLA. In TorchTPU, TorchDynamo and AOTAutograd produce an FX graph that is lowered to StableHLO, the standardized intermediate representation, and XLA compiles it. XLA is the compiler in both cases; Inductor and Triton are not involved. The compiler pads any dimension smaller than the MXU tile, picks default layouts, and fuses elementwise work, which is efficient for regular shapes and costly for shapes that fight the tile geometry. Pallas exists for the cases where XLA’s defaults are not good enough.',
    significance:
      'Co-design between the compiler and the hardware is a large part of Google’s cost-per-token advantage: the chip, fabric, and compiler are designed together so computation and communication can be optimized as one system. The same tight coupling means model shapes and compiled shape buckets have outsized performance effects.',
    benchmarkContext:
      'Several Official Preview optimizations are about steering XLA rather than replacing it, including packing expert ID and token index into one sort key so XLA performs a simpler sort, which cut sort latency from 106.6 to 21.7 microseconds and enabled an FP8 all-gather.',
    relatedTerms: ['torchtpu', 'jax', 'pallas', 'tile-padding', 'shape-bucketing', 'cuda-graphs'],
    articleSlugs: [TPU_IRONWOOD],
  },
  {
    slug: 'jax',
    term: 'JAX',
    aliases: ['JAX framework', 'jax.jit', 'Google JAX'],
    category: 'Software',
    plainEnglish:
      'JAX is Google’s Python framework for array computing that compiles functions through XLA and has been the native way to program TPUs.',
    definition:
      'JAX is a Python library for composable function transformations such as jit, grad, and vmap over NumPy-style arrays, compiled through XLA and used as the primary first-party framework for TPUs.',
    explanation:
      'JAX programs are functional: state such as model weights and the KV cache is passed in and out explicitly so jax.jit can trace a step into a graph. That model fits XLA well and made JAX the mature path for TPU primitives and parallelism, which is why the first external vLLM TPU backend translated PyTorch into JAX through TorchAX and why SGLang-JAX exists as a separate JAX-native engine. TorchTPU changes the relationship: PyTorch becomes the user-facing framework, but JAX-backed custom kernels and Pallas remain callable underneath, and TPU-Sync works natively with both JAX and TorchTPU.',
    significance:
      'The open-source serving ecosystem is written in PyTorch. Requiring engines to cross a PyTorch-to-JAX boundary slowed feature parity and model bring-up on TPU, so Google is moving the serving stack to PyTorch-native while keeping JAX and Pallas for kernels and for its own internal workloads.',
    benchmarkContext:
      'Initial Qwen3.5 TPU support added pure JAX implementations of causal Conv1D and Gated DeltaNet before later Pallas kernels optimized them. The InferenceX Official Preview numbers come from the TorchTPU vLLM stack rather than the JAX-translated tpu-inference backend.',
    relatedTerms: ['xla', 'torchax', 'torchtpu', 'pallas', 'tpu'],
    articleSlugs: [TPU_IRONWOOD, INFERENCEX_V2],
  },
  {
    slug: 'tpu-sync',
    term: 'TPU-Sync',
    aliases: ['TPU-raiden', 'tpu-sync', 'TPU KV transfer library'],
    category: 'Software',
    plainEnglish:
      'TPU-Sync is Google’s library for moving KV cache between TPUs and out to host memory, the plumbing that disaggregated serving and offloading need.',
    definition:
      'TPU-Sync, formerly TPU-raiden, is Google’s open-sourced disaggregated KV-cache transfer library for TPUs that performs zero-copy transfers by extracting native PJRTBuffer hardware descriptors.',
    explanation:
      'Prefill-decode disaggregation needs a fast path to move a finished prefill’s KV cache from one pool of chips to another, and KV-cache offloading needs a path from HBM to host DRAM and back. TPU-Sync supplies both. It works natively with JAX and with the TorchTPU stack, and it supports native TPU KV-cache DRAM offloading for large models and medium-to-large batches where HBM cannot hold every user’s cache. Google has run disaggregation internally for Gemini for years; externalizing it began only a couple of months before the Official Preview, alongside TPU support in llm-d.',
    significance:
      'The transfer path determines whether retained state is cheaper to move than to recompute. Disaggregation requires compatible cache layouts between pools, while offload needs enough host bandwidth and capacity to keep useful prefixes available. A transfer library alone does not establish that a complete serving recipe is faster.',
    benchmarkContext:
      'The November 2026 TPU AgentX article describes TPU-Sync host-DRAM offload for SGLang HiCache and for Qwen3.5 KV and linear-attention state. It also reports llm-d disaggregated serving, superseding the September preview’s plan to benchmark that path later.',
    relatedTerms: [
      'disaggregated-inference',
      'kv-cache-offload',
      'cpu-offloading',
      'mooncake-store',
      'llm-d',
      'torchtpu',
      'hicache',
    ],
    articleSlugs: [TPU_AGENTX, TPU_IRONWOOD],
  },
  {
    slug: 'mooncake-store',
    term: 'Mooncake Store',
    aliases: ['Mooncake', 'Mooncake KV store', 'P2P KV pooling'],
    category: 'Software',
    plainEnglish:
      'Mooncake Store pools the host memory and NVMe drives across many servers into one shared KV-cache store that any accelerator in the cluster can read.',
    definition:
      'Mooncake Store is the open-source distributed KV-cache storage layer from the Mooncake project that aggregates DRAM and NVMe across serving nodes into a single logical pool with peer-to-peer access.',
    explanation:
      'With P2P pooling, the KV-cache storage on each host is presented as one logical memory pool, so an accelerator on any server can fetch cache written by any other server instead of only its own host. Mooncake Store also pools NVMe across servers and supports distributed filesystem backends such as WEKA and VAST. It is used with vLLM and SGLang on GPUs as the industry-standard offloading store, and Google is adding TPU support along with the DRAM P2P pooling mode, likely implemented on TPU-Sync primitives.',
    significance:
      'Agentic and multi-turn workloads reuse long prefixes across many requests and across sub-agent bursts. A cluster-wide pool raises the KV-cache hit rate well beyond what a single host’s DRAM allows, which is what makes high-concurrency agent serving economical once HBM is exhausted.',
    benchmarkContext:
      'AgentX results on GPUs already depend on offloading behavior. The AgentX results on Ironwood, published since October 2026, use TPU-Sync or SGLang HiCache when they offload to host DRAM. The InferenceX Official Preview lists Mooncake support as one of the next externalization steps after disaggregation.',
    relatedTerms: [
      'kv-cache-offload',
      'nvme-offloading',
      'cpu-offloading',
      'tpu-sync',
      'prefix-cache-hit-rate',
      'kv-cache-manager',
    ],
    articleSlugs: [TPU_IRONWOOD, AGENTX_V3, KIMI_K3],
  },
  {
    slug: 'llm-d',
    term: 'llm-d',
    aliases: ['llm-d project', 'Kubernetes LLM serving', 'distributed inference orchestrator'],
    category: 'Software',
    plainEnglish:
      'llm-d is a Kubernetes-native framework that runs vLLM across many nodes with smart routing, prefix-aware scheduling, and disaggregated prefill and decode.',
    definition:
      'llm-d is an open-source distributed inference serving framework built on Kubernetes and vLLM that provides KV-aware routing, prefill-decode disaggregation, and multi-node scheduling for large model deployments.',
    explanation:
      'A single vLLM instance serves one replica. Production deployments need a layer that routes each request to the replica most likely to hold its prefix in cache, splits prefill and decode across separate pools, and scales those pools independently. llm-d supplies that orchestration, backed by Red Hat, Google, and other contributors. TPU support in llm-d is part of Google’s externalization work for prefill-decode disaggregation, alongside the TPU-Sync transfer library, so external TPU customers can run the same disaggregated topology Google uses internally for Gemini.',
    significance:
      'Separating prefill and decode can protect generation from long prefills, while cache-aware routing can reduce repeated work. The router’s admission policy also introduces queueing trade-offs. Evaluate complete request latency and throughput rather than assuming that improved decode interactivity makes every request faster.',
    benchmarkContext:
      'The November 2026 TPU AgentX article reports Qwen3.5 llm-d disaggregation with four TPUv7 chips per host and 24 to 32 chips per result. It distinguishes decode interactivity gains from TTFT and end-to-end trade-offs, and describes rank-aware cache routing and decode admission limits.',
    relatedTerms: [
      'disaggregated-inference',
      'kv-aware-routing',
      'tpu-sync',
      'vllm',
      'nvidia-dynamo',
      'decode-admission-control',
      'kv-cache-affinity',
    ],
    articleSlugs: [TPU_AGENTX, TPU_IRONWOOD, AGENTX_V3, AGENTIC_WORKLOADS],
  },
  {
    slug: 'double-buffering',
    term: 'Double buffering',
    aliases: ['multiple buffering', 'triple buffering', 'prefetch pipelining', 'DMA overlap'],
    category: 'Software',
    plainEnglish:
      'Double buffering fetches the next chunk of data while the chip is still computing on the current one, so memory latency is hidden behind useful work.',
    definition:
      'Double buffering, the two-buffer form of multiple buffering, overlaps a DMA transfer into one on-chip buffer with computation on the other. Kernels use it to hide memory latency, and triple buffering extends the same idea to a deeper pipeline.',
    explanation:
      'On TPU a Pallas kernel hides HBM latency by fetching the next block into VMEM while the MXU works on the current block. Both blocks must fit in VMEM, so compute block size sets how far ahead the prefetch can run. The SparseCore ReduceScatter uses double buffering to transfer one chunk while accumulating another, overlapping local reductions and die-to-die transfers with slower chip-to-chip traffic. The grouped matmul triple-buffers expert weights so the next group’s weights are in flight while the current group computes. Asynchronous GDN state transfers use the same pattern, which initially cost VMEM until scratch buffers were reused.',
    significance:
      'Much of the reported TPU kernel gain comes from overlap rather than from faster arithmetic. Getting the buffer budget wrong shows up as either exposed memory latency or VMEM regressions elsewhere in the kernel.',
    benchmarkContext:
      'Splitting the ragged paged attention compute block from the fetch block gave the prefetch pipeline room and raised decode throughput 49% on Qwen3-0.6B. Asynchronous GDN state transfers gained 11.3% on 8k1k at concurrency 512 once VMEM was recovered. Batched ragged paged attention triple-buffers to reduce padding and improve pipelining.',
    relatedTerms: [
      'vmem',
      'pallas',
      'kernel-fusion',
      'memory-bandwidth',
      'memory-bound-vs-compute-bound',
    ],
    articleSlugs: [TPU_IRONWOOD],
  },
  {
    slug: 'shape-bucketing',
    term: 'Shape bucketing',
    aliases: ['compiled shape buckets', 'padding buckets', 'token buckets'],
    category: 'Software',
    plainEnglish:
      'Shape bucketing rounds each batch up to one of a few precompiled sizes so the compiler does not have to build a new program for every request count.',
    definition:
      'Shape bucketing is the practice of compiling a kernel or graph for a fixed set of tensor shapes and padding each live batch up to the nearest bucket, trading some wasted work for avoiding recompilation.',
    explanation:
      'Ahead-of-time compilers such as XLA specialize on static shapes, so a serving engine cannot compile a fresh program for every combination of request count and sequence length. It picks buckets instead. When the buckets are tuned for hundreds of concurrent requests and only four or eight are in flight, metadata is sized for the configured maximum, padding tokens trigger dummy expert work, and scheduling overhead dominates. The TPU stack now buckets request metadata by active request count, adds a dedicated attention bucket for concurrency four, reduces the minimum token bucket, and routes padding tokens to expert zero so they do not load extra expert weights.',
    significance:
      'InferenceX operating points sit at exactly these low concurrencies, so bucket tuning directly changes reported curves. The same issue appears on GPUs as CUDA graph capture sizes; the TPU version is stricter because XLA compiles whole graphs per shape.',
    benchmarkContext:
      'Bucketing metadata by active requests cut GDN scheduling overhead from 283 to 97 microseconds on 8k1k at concurrency 64 and raised throughput from 2,328 to 2,516 tokens per chip per second. Qwen3.5 InferenceX tuning gained 13.3% on 8k1k and 15.5% on 1k1k at concurrency four, and a further round gained 22.9% on 1k1k at concurrency four.',
    relatedTerms: ['xla', 'cuda-graphs', 'concurrency', 'tile-padding', 'continuous-batching'],
    articleSlugs: [TPU_IRONWOOD, AGENTX_V3],
  },
  {
    slug: 'gated-deltanet',
    term: 'Gated DeltaNet',
    abbreviation: 'GDN',
    aliases: ['GDN', 'Gated Delta Net', 'delta rule attention'],
    category: 'Model architecture',
    plainEnglish:
      'Gated DeltaNet is a linear attention layer that keeps a fixed-size running state per request instead of a KV cache that grows with every token.',
    definition:
      'Gated DeltaNet is a recurrent linear attention mechanism in which, at each step, the running state is decayed by a gate, updated with a rank-one delta-rule correction, and projected by the query to produce the output.',
    explanation:
      'Qwen3.5 interleaves GDN layers with grouped-query attention layers, making it a hybrid model with two kinds of state: GQA layers accumulate a growing KV history while GDN layers hold a fixed-size recurrent state per request. On TPU the recurrence is scheduled across the MXU, VPU, VMEM, and HBM. One optimization rearranges the output projection algebra so the MXU computes the decayed state times the query while the VPU builds the next state, removing the state update from the MXU dependency path; the current token’s contribution is a scalar dot product per head plus a small vector add. Other changes slice Q and K in the decode loop to cut register spills, store state in BF16 in HBM while computing in FP32, and fuse Conv1D with GDN into one kernel.',
    significance:
      'Fixed-size state makes long contexts cheap in memory but complicates prefix caching, because the recurrent state at the end of a cached prefix is normally overwritten as the request continues. Hybrid prefix caching gives GDN separate slots for reading a checkpoint and writing live state, aligned to KV block boundaries.',
    benchmarkContext:
      'Reported Ironwood gains on Qwen3.5 include 4.48% throughput at concurrency 512 from the algebra rearrangement, 11.3% from asynchronous state transfers, 15% on 1k8k from BF16 state storage, and kernel-level speedups of 1.41x decode, 1.60x prefill, and 2.14x mixed batches from GDN v3.',
    relatedTerms: [
      'linear-attention',
      'hybrid-attention',
      'prefix-caching',
      'grouped-query-attention',
      'kv-cache',
      'vmem',
    ],
    articleSlugs: [TPU_IRONWOOD, AGENTX_V3, KIMI_K3, MI355X_QWEN, AGENTX_QWEN_SGLANG],
  },
  {
    slug: 'aggregated-serving',
    term: 'Aggregated serving',
    aliases: ['agg serving', 'colocated prefill and decode', 'non-disaggregated serving'],
    category: 'Serving',
    plainEnglish:
      'Aggregated serving runs prefill and decode on the same set of chips, the default deployment shape before an engine adds prefill-decode disaggregation.',
    definition:
      'Aggregated serving is the deployment mode in which each replica handles both the prefill and decode phases of every request on the same accelerators, as opposed to disaggregated serving with separate prefill and decode pools.',
    explanation:
      'In aggregated mode a scheduler interleaves prompt processing and token generation on one set of devices, usually with chunked prefill so long prompts do not stall decode. It needs no KV-cache transfer between pools and is simpler to operate, but prefill and decode compete for the same compute and memory bandwidth, and neither phase can be scaled or tuned independently. Disaggregation separates them and typically wins at high concurrency on rack-scale systems, at the cost of a fast transfer path such as NIXL on NVIDIA or TPU-Sync on TPU. The external TPU stack currently serves in aggregated mode only.',
    significance:
      'Comparing aggregated against disaggregated is an apples-to-bananas comparison: it mixes a deployment-mode difference into a hardware comparison. InferenceX labels the mode on every curve so readers can separate the two.',
    benchmarkContext:
      'The InferenceX Official Preview compares TPUv7 aggregated FP8 serving against B200 and B300 aggregated FP8 serving, where Ironwood reaches up to 50% better performance per dollar. Against GB300 NVL72 disaggregated serving, TPUv7 aggregated is competitive at low and high end-to-end latency but trails by about 30% in the middle of the curve until TPU disaggregation is optimized.',
    relatedTerms: [
      'disaggregated-inference',
      'chunked-prefill',
      'prefill',
      'decode',
      'apples-to-apples-comparison',
      'tpu-sync',
    ],
    articleSlugs: [TPU_IRONWOOD, GB200_R1, GB300_DSV4],
  },
  {
    slug: 'ragged-paged-attention',
    term: 'Ragged paged attention',
    abbreviation: 'RPA',
    aliases: ['RPA', 'RPA v3', 'batched ragged paged attention'],
    category: 'Serving',
    plainEnglish:
      'Ragged paged attention is the TPU attention kernel that handles a batch of requests with different lengths reading from a paged KV cache in one launch.',
    definition:
      'Ragged paged attention is the Pallas attention kernel for TPU that processes variable-length sequences from a block-table-addressed KV cache, precomputing page metadata and pipelining page fetches across a batch.',
    explanation:
      'A batch of in-flight requests has ragged lengths, and their KV pages are scattered across HBM. The kernel batches sequences together, precomputes page metadata, and triple-buffers page fetches to keep the MXU fed while reducing padding. Layout matters: the original kernel packed keys and values along the head dimension, which wasted half of every 128-lane tile for a single FP8 KV head per device. The sequence-on-lane layout puts tokens on the lane axis and the head dimension on sublanes, doubling usable pages and admitting head dimension 64. A separate fix split the KV compute block from the fetch block so the prefetch pipeline had VMEM to run ahead of the MXU. Removing a hybrid page-size alignment constraint let batched attention use a 256-token page.',
    significance:
      'Attention over the paged cache is where TPU tile geometry and VMEM budget collide most directly. Layout and block-size decisions in this one kernel moved usable KV capacity, TTFT, and decode throughput by tens of percent on unchanged hardware.',
    benchmarkContext:
      'The sequence-on-lane layout raised usable KV pages from 5,141 to 10,283 and lifted 8k1k throughput 16.5% at concurrency 128 with a 95% cut in median TTFT. The block-size split raised decode throughput from 64.9k to 96.3k tokens per second on Qwen3-0.6B, and the 256-token page gave about 7% on 1k8k at concurrency 512.',
    relatedTerms: [
      'paged-attention',
      'kv-cache',
      'pallas',
      'tile-padding',
      'vmem',
      'double-buffering',
    ],
    articleSlugs: [TPU_IRONWOOD],
  },
  {
    slug: 'grouped-gemm',
    term: 'Grouped GEMM',
    aliases: ['grouped matmul', 'GroupedGEMM', 'ragged matmul'],
    category: 'Software',
    plainEnglish:
      'A grouped GEMM runs many small matrix multiplies, one per expert, in a single launch so a mixture-of-experts layer does not pay per-expert overhead.',
    definition:
      'A grouped GEMM is a kernel that executes a set of independent matrix multiplications with different row counts in one launch, used in MoE layers where each expert receives a ragged group of routed tokens.',
    explanation:
      'A mixture-of-experts layer produces irregular groups of tokens for each expert, and those ragged groups must be reshaped into something the matrix units can consume efficiently. On TPU the second grouped matmul version removes redundant tile computation, sizes transfers to the number of valid rows rather than the padded maximum, triple-buffers expert weights so the next group is in flight while the current one computes, and fuses group metadata generation into the kernel. The irregular token permutation moved to SparseCore. For small batches a dedicated path builds one-hot matrices and uses ordinary matmuls to permute and unpermute tokens because the general ragged path costs more than the work it arranges. With DP attention and expert parallelism, the kernel all-gathers token activations and routing metadata first and reduce-scatters weighted outputs back to each attention rank.',
    significance:
      'MoE efficiency on any accelerator reduces to how well the grouped GEMM tolerates ragged group sizes and how much of the routing work can be hidden. On TPU the added constraint is MXU tile geometry, so expert widths and token counts also need to fill 256-wide tiles.',
    benchmarkContext:
      'The SparseCore permutation rewrite reported 12% higher 8k1k throughput on Ironwood, the small-batch one-hot path gained 7.3% at concurrency 64 and 5.1% at 128, and merging the routing all-gathers saved roughly 80 microseconds per layer, about 4.64 ms per forward pass across DeepSeek-V3’s 58 layers.',
    relatedTerms: [
      'gemm',
      'mixture-of-experts',
      'expert-parallelism',
      'sparsecore',
      'all-gather',
      'reduce-scatter',
    ],
    articleSlugs: [TPU_IRONWOOD, DEEPSEEK_V4],
  },
  {
    slug: 'apples-to-apples-comparison',
    term: 'Apples-to-apples comparison',
    aliases: ['apples to apples', 'apples to bananas', 'like-for-like comparison'],
    category: 'Benchmark metrics',
    plainEnglish:
      'An apples-to-apples comparison holds precision, serving mode, and workload constant so a difference in results can be attributed to the hardware.',
    definition:
      'An apples-to-apples comparison in InferenceX matches numerical precision, aggregated or disaggregated serving mode, speculative decoding settings, and workload shape across systems so that only the hardware and its software stack differ.',
    explanation:
      'FP8 on one side and FP4 on the other is not apples to apples, because FP4 carries a quality loss relative to FP8 and reads half the bytes per weight. Aggregated on one side and disaggregated on the other mixes a deployment-mode advantage into the result. Single-token prediction against MTP does the same for speculative decoding. InferenceX calls the mismatched case apples to bananas and still publishes it, labeled, because buyers face those choices, but headline claims come from matched settings. Ironwood has no native FP4, so its fair comparison today is FP8 versus FP8 Blackwell; TPUv8i will be compared FP4 versus FP4.',
    significance:
      'A large share of vendor performance claims rest on mismatched settings. Insisting on matched precision and serving mode is what makes a performance-per-dollar ratio a statement about the chip rather than about the recipe chosen for the marketing slide.',
    benchmarkContext:
      'The InferenceX Official Preview headline, up to 50% better performance per dollar for TPUv7, is an apples-to-apples FP8 aggregated single-token comparison against B200 and B300. The GB300 NVL72 disaggregated versus TPUv7 aggregated chart is explicitly labeled apples to bananas and shows about a 30% GB300 advantage mid-curve.',
    relatedTerms: [
      'performance-per-dollar',
      'pareto-frontier',
      'aggregated-serving',
      'disaggregated-inference',
      'fp8',
      'fp4',
      'recipe',
    ],
    articleSlugs: [TPU_IRONWOOD, INFERENCEMAX, VR_RUBIN, JALAPENO],
  },
  {
    slug: 'internal-vs-external-tco',
    term: 'Internal vs external TCO',
    aliases: ['internal TCO', 'external TCO', 'hyperscaler TCO'],
    category: 'Benchmark metrics',
    plainEnglish:
      'Internal TCO is what a chip costs its own designer to run; external TCO is what a customer pays to buy or rent it, and the two can differ a lot.',
    definition:
      'Internal TCO is the hourly cost of a chip to the company that designs and operates it, while external TCO is the cost to a third party buying or renting the same chip, including the vendor’s margin.',
    explanation:
      'Google both runs TPUs for Gemini and sells or rents them to customers such as Anthropic. The SemiAnalysis TCO Model estimates Ironwood internal TCO at about $1.03 per chip-hour and a higher external TCO that reflects what a hyperscaler lab pays to buy TPUs. Which number to use depends on the question: internal TCO describes Google’s own serving economics, external TCO describes whether a customer should choose TPU over B200 or B300. NVIDIA GPUs only have an external TCO from the buyer’s point of view because NVIDIA does not operate them as a service.',
    significance:
      'Performance-per-dollar rankings move with the TCO basis. Publishing both numbers separates the hardware’s cost structure from the vendor’s pricing decision, and it shows how much room Google has to cut external pricing if it chooses to.',
    benchmarkContext:
      'On external TCO, Ironwood delivers 50.4% more tokens per dollar than B200 and 96.0% more than B300 at concurrency 256 in the InferenceX Official Preview. On internal TCO the same datapoint becomes 76.7% and 130.2%. The article uses external TCO for its headline comparison and internal TCO for the apples-to-bananas chart against GB300 NVL72 disaggregated serving.',
    measurement: {
      label: 'Ironwood internal TCO',
      value: '$1.03 per chip-hour (SemiAnalysis TCO Model)',
    },
    relatedTerms: [
      'total-cost-of-ownership',
      'performance-per-dollar',
      'tokens-per-dollar',
      'cost-per-million-tokens',
      'tpuv7-ironwood',
    ],
    articleSlugs: [TPU_IRONWOOD, VR_RUBIN],
  },
  {
    slug: 'tensorcore',
    term: 'TensorCore (TPU)',
    aliases: ['TensorCore', 'TPU TensorCore', 'TC'],
    category: 'Hardware',
    plainEnglish:
      'A TensorCore is the main compute block inside a TPU chip, holding the matrix units, vector units, and on-chip memory that run dense model math.',
    definition:
      'A TPU TensorCore is the dense compute block on a TPU die that groups one or more MXU systolic arrays, a vector processing unit, and the VMEM scratchpad those units read from and write to.',
    explanation:
      'Ironwood carries two TensorCores per chip, one per compute die, alongside four third-generation SparseCores. The MXUs inside a TensorCore do matrix multiplies, the VPU does elementwise and reduction work, and VMEM stages operands next to both. Google TPU documentation uses the name TensorCore for this block, which is unrelated to the Tensor Cores inside NVIDIA GPU streaming multiprocessors. When a collective or gather runs on the TensorCore, it occupies cycles the MXU and VPU could otherwise spend on the model.',
    significance:
      'Several Ironwood optimizations move irregular work off the TensorCore and onto SparseCores so the dense units keep running. Moving ReduceScatter to SparseCore frees TensorCore execution for other operations, and moving the top-k weight gather in the ragged gather-reduce path cut TensorCore overhead from 29 microseconds to 14 in a DeepSeek-V3 microbenchmark.',
    benchmarkContext:
      'The TPU InferenceX preview attributes part of its 8k1k gains on Qwen3.5 397B to keeping the TensorCore free: the SparseCore expert-input rearrangement raised serving throughput 12% over the original kernels, and a VMEM-derived threshold keeps small collectives on the TensorCore when SparseCore offload would be slower.',
    relatedTerms: ['tpu', 'mxu', 'vpu', 'sparsecore', 'vmem', 'tpuv7-ironwood'],
    articleSlugs: [TPU_IRONWOOD],
  },
  {
    slug: 'vpu',
    term: 'Vector Processing Unit',
    abbreviation: 'VPU',
    aliases: ['VPU', 'TPU vector unit', 'vector unit'],
    category: 'Hardware',
    plainEnglish:
      'The VPU is the part of a TPU that handles elementwise math like activations, softmax, and state updates, working alongside the matrix unit.',
    definition:
      'The Vector Processing Unit is the SIMD engine inside a TPU TensorCore that performs elementwise, reduction, and data-rearrangement operations on tiles whose last dimension is 128 lanes wide.',
    explanation:
      'The MXU handles matrix multiplies and the VPU handles everything around them: activation functions, normalization, softmax, rank-one state updates, and the scaled-vector additions that stitch kernel stages together. The VPU works on tiles with a 128-lane trailing dimension and 8 sublanes, so arrays with a smaller trailing dimension get padded up. Kernels get faster when MXU and VPU work overlap instead of waiting on each other, and slower when too many live values force vector-register spills to VMEM.',
    significance:
      'The Gated DeltaNet output-projection rewrite exists purely to overlap the two units. Previously the VPU applied the rank-one update and the MXU then multiplied the updated state by the query, so the MXU waited. Rearranging the algebra lets the MXU compute Sq from the decayed state while the VPU builds the next state, with the update contribution added as a per-head scalar times a vector.',
    benchmarkContext:
      'That overlap gave 8k1k throughput gains of 2.79% at concurrency 64 and 4.48% at concurrency 512 on Qwen3.5 397B. A follow-up sliced Q and K inside the decode loop to reduce vector-register spills, making the decode-64 kernel about 20% faster with end-to-end gains of 0.8% on 8k1k and 3.8% on 1k8k at concurrency 512.',
    relatedTerms: ['mxu', 'tensorcore', 'vmem', 'gated-deltanet', 'pallas', 'tile-padding'],
    articleSlugs: [TPU_IRONWOOD],
  },
  {
    slug: 'systolic-array',
    term: 'Systolic array',
    aliases: ['systolic array', 'weight-stationary array', 'systolic matrix unit'],
    category: 'Hardware',
    plainEnglish:
      'A systolic array is a grid of tiny multiply-add cells where data flows cell to cell like a heartbeat, so a matrix multiply never touches memory mid-computation.',
    definition:
      'A systolic array is a two-dimensional grid of multiply-accumulate cells in which one operand is held stationary while the other streams through, with partial sums passed between neighbors on every clock cycle.',
    explanation:
      'In a TPU MXU, weights load into the array and stay put. Activations enter from one edge, each cell multiplies its input by its stored weight and adds the partial sum arriving from its neighbor, and the finished result exits the far side. No intermediate value is written to memory. The array has a fixed side length, 128 on TPU generations through v5 and 256 from v6e onward, and any matrix dimension smaller than that is padded to fill it. GPU tensor cores instead consume small tiles fed from registers, which is why they tolerate odd shapes better.',
    significance:
      'A systolic design gives very high MACs per cycle per unit of silicon and power, which is part of why Google can price Ironwood below Blackwell per token. The trade is rigidity: the 256x256 Ironwood array delivers 65,536 MACs per cycle only when both matrix dimensions are multiples of 256, and a head dimension of 128 caps attention matmuls at 50% utilization.',
    benchmarkContext:
      'The TPU InferenceX preview and the OpenAI Jalapeno analysis both treat systolic-array geometry as the main reason bring-up cost varies by model. Models whose shapes fill the array need weeks of tuning; models that fight it need new Pallas kernels before reaching parity.',
    relatedTerms: ['mxu', 'tile-padding', 'gemm', 'model-flops-utilization', 'tensorcore'],
    articleSlugs: [TPU_IRONWOOD, JALAPENO],
  },
  {
    slug: 'megacore',
    term: 'MegaCore',
    aliases: ['MegaCore', 'Megacore mode', 'fused TPU cores'],
    category: 'Hardware',
    plainEnglish:
      'MegaCore was the TPU v4 and v5p design that fused two physical cores into one logical accelerator sharing a single memory space.',
    definition:
      'MegaCore is the TPU v4 and v5p convention in which two physical TensorCores on a chip are presented to software as a single logical device with one unified HBM address space.',
    explanation:
      'Under MegaCore, the compiler and framework saw one large device per chip, and the two cores split work behind the scenes. Ironwood drops this. Its two compute dies each run as an independent logical device with its own memory, joined by a high-bandwidth die-to-die link rather than a unified memory fabric, so JAX and TorchTPU expose two devices per chip. A TP8 configuration on Ironwood therefore spans eight logical devices on four chips.',
    significance:
      'The change moves coordination from hardware into software. Collectives now have an intra-chip stage across the die-to-die link and an inter-chip stage across ICI, and kernels can overlap the two. It also means per-chip figures in benchmarks aggregate two devices, which matters when comparing tokens per second per chip against a single-die GPU.',
    benchmarkContext:
      'The Ironwood ReduceScatter implementation on SparseCore combines contributions within each chip over the die-to-die link before exchanging partial sums across chips, which is only possible because the dies are separate devices. InferenceX reports Ironwood throughput per chip, so its 9,364 tokens per second per chip at 20 tokens per second per user covers both dies.',
    relatedTerms: [
      'tpuv7-ironwood',
      'die-to-die-link',
      'tensorcore',
      'tensor-parallelism',
      'high-bandwidth-memory',
    ],
    articleSlugs: [TPU_IRONWOOD],
  },
  {
    slug: 'die-to-die-link',
    term: 'Die-to-die link',
    abbreviation: 'D2D',
    aliases: ['die-to-die link', 'D2D link', 'intra-chip link', 'inter-die link'],
    category: 'Hardware',
    plainEnglish:
      'A die-to-die link connects two compute dies inside the same chip package, faster than the network between chips but separate from a shared memory space.',
    definition:
      'A die-to-die link is the high-bandwidth interconnect that joins the two compute dies inside an Ironwood package, letting each die run as its own logical device while exchanging data faster than the chip-to-chip ICI network.',
    explanation:
      'Ironwood packages two dies, each with a TensorCore, HBM, and SparseCores. The die-to-die link carries traffic between them without going through ICI. Because the link is faster than ICI, collectives are structured hierarchically: reduce within the chip first, then exchange partial sums between chips. The same idea appears on GPUs, where Blackwell joins two dies with NV-HBI, but Blackwell presents one device while Ironwood presents two.',
    significance:
      'Two-level collectives let kernels overlap the fast intra-chip stage of one microbatch with the slow inter-chip stage of another. In the Ironwood ReduceScatter kernel, the intra-chip DMA ScatterReduce for microbatch 1 runs concurrently with the ICI-dimension ScatterReduce for microbatch 0, shortening end-to-end collective time.',
    benchmarkContext:
      'The SparseCore ReduceScatter that uses the die-to-die link is part of the DP attention plus EP8 serving configuration that produced the Qwen3.5 397B results in the InferenceX Official Preview. Google reports the two-device-per-chip layout as a design change from MegaCore rather than as a separate benchmark line.',
    relatedTerms: [
      'megacore',
      'ici',
      'reduce-scatter',
      'double-buffering',
      'scale-up-vs-scale-out',
      'tpuv7-ironwood',
    ],
    articleSlugs: [TPU_IRONWOOD, VR_RUBIN],
  },
  {
    slug: 'twisted-torus',
    term: 'Twisted torus',
    aliases: ['twisted torus', 'twisted 3D torus', 'Mobius torus'],
    category: 'Hardware',
    plainEnglish:
      'A twisted torus is a torus network whose wraparound links are shifted, like a Mobius strip, so the average number of hops between chips drops further.',
    definition:
      'A twisted torus is a torus topology in which the wraparound connections along one or more dimensions are offset rather than joining a row directly to itself, which lowers the average and worst-case hop count compared with a plain torus of the same size.',
    explanation:
      'A plain torus connects the two ends of each row, turning a line into a ring and halving the worst-case distance from N to N/2. A twisted torus shifts the wraparound so a row connects to a neighboring row on the far side, spreading traffic across more paths and reducing the average distance again. Google uses this variant in TPU pods, built from 4x4x4 cubes of 64 chips and stitched together by optical circuit switches that preserve the wraparound property across the whole pod.',
    significance:
      'Hop count sets latency for small collective messages, and the twist buys a few percent of latency without new hardware. The TPU 8i Boardfly topology goes further by abandoning the torus for a high-radix hierarchical fabric, cutting diameter from roughly 16 hops to about 7 at 1,024 to 1,152 chips.',
    benchmarkContext:
      'The TPU InferenceX preview notes that in many cases the TPU torus has lower latency than a single-hop NVSwitch for small expert-parallel messages, with detailed results deferred to the CollectiveX and NetworkingX lanes.',
    relatedTerms: ['torus-topology', 'ici', 'optical-circuit-switch', 'boardfly', 'all-to-all'],
    articleSlugs: [TPU_IRONWOOD],
  },
  {
    slug: 'superpod',
    term: 'TPU superpod',
    aliases: ['superpod', 'TPU pod', 'Ironwood superpod', 'full pod'],
    category: 'Hardware',
    plainEnglish:
      'A superpod is the largest unit of TPUs wired into one ICI network, up to 9,216 Ironwood chips that can be treated as a single machine.',
    definition:
      'A TPU superpod is the maximum ICI-connected domain of a TPU generation, assembled from 64-chip cubes joined through optical circuit switches; for Ironwood it reaches 9,216 chips and about 42.5 FP8 exaflops.',
    explanation:
      'Each 4x4x4 cube of 64 chips fills one rack. Optical circuit switches link cubes while preserving torus wraparound, so the pod behaves as one large twisted torus. Because ICI bypasses the host CPU and delivers NVLink-class bandwidth across the pod, a model can be sharded across thousands of chips with tensor, expert, and data parallelism without pipeline stages. Customers rent slices of a pod rather than the whole thing, and the OCS layer lets Google route around a failed chip in seconds.',
    significance:
      'The pod is the reason TPU serving strategies differ from GPU ones. An NVL72 domain caps a scale-up group at 72 GPUs, while an Ironwood pod can put more than 1,000 chips in one low-latency domain, which enables ultra-wide expert parallelism and large-model disaggregation that a rack-scale NVIDIA system cannot replicate.',
    benchmarkContext:
      'The InferenceX Official Preview ran aggregated serving on small slices, but the article argues the pod is what will let TPUv7 disaggregated serving compete with GB200 and GB300 NVL72. Disaggregated TPUv7 results have been published since October 2026, such as Kimi K3 on 32 chips and Qwen3.5 on 24 to 32 chips.',
    relatedTerms: [
      'tpu',
      'ici',
      'optical-circuit-switch',
      'torus-topology',
      'nvl72',
      'wide-expert-parallelism',
    ],
    articleSlugs: [TPU_IRONWOOD],
  },
  {
    slug: 'stablehlo',
    term: 'StableHLO',
    aliases: ['StableHLO', 'HLO', 'MHLO'],
    category: 'Software',
    plainEnglish:
      'StableHLO is a standardized intermediate representation that frameworks like PyTorch and JAX emit so the XLA compiler can turn it into TPU machine code.',
    definition:
      'StableHLO is a portable, versioned operation set built on MLIR that describes a machine learning program at the level of high-level tensor operations, serving as the handoff format between frameworks and the XLA compiler.',
    explanation:
      'In the TorchTPU compiled path, TorchDynamo and AOTAutograd capture an FX graph, TorchTPU lowers it to StableHLO, and XLA compiles that into a TPU executable. In the JAX path, jax.jit traces the program to the same representation. Because StableHLO is stable across versions, a serialized program can be compiled later or by a different framework release. It sits above hardware and below the framework, so it carries no knowledge of MXU tile sizes; XLA adds padding and layout decisions afterward.',
    significance:
      'A shared IR is what lets vLLM and SGLang reuse one compiler stack whether the model arrived through PyTorch or JAX. It also means Pallas kernels, which bypass StableHLO for hand-tuned operations, must be called explicitly as custom calls rather than discovered by the compiler.',
    benchmarkContext:
      'All Qwen3.5 397B results in the TPU InferenceX preview flow through StableHLO to XLA. The article contrasts this with the GPU PyTorch path where torch.compile lowers to Inductor and Triton instead.',
    relatedTerms: ['xla', 'torchtpu', 'jax', 'pallas', 'torch-compile'],
    articleSlugs: [TPU_IRONWOOD],
  },
  {
    slug: 'privateuse1-backend',
    term: 'PrivateUse1 backend',
    aliases: ['PrivateUse1', 'PyTorch out-of-tree backend', 'custom device backend'],
    category: 'Software',
    plainEnglish:
      'PrivateUse1 is the PyTorch hook that lets a vendor plug in a new device type, so a tensor can live on device="tpu" just like it would on CUDA.',
    definition:
      'PrivateUse1 is the reserved dispatch key and device type in PyTorch that lets an out-of-tree backend register its own tensors, memory allocator, and operator implementations so the framework treats a new accelerator as a first-class device.',
    explanation:
      'TorchTPU uses PrivateUse1 to expose an ordinary torch.Tensor on device="tpu" rather than a wrapper backed by a JAX array. The PyTorch dispatcher routes ATen operations to the TPU backend, which can execute eagerly for bring-up and debugging or capture graphs through torch.compile. Distributed APIs such as DDP, FSDP2, and DTensor work through the same mechanism. The earlier TorchAX approach instead intercepted operations through __torch_dispatch__ and translated each one into JAX calls.',
    significance:
      'The backend hook is what makes the word native concrete. Serving engines can reuse upstream model code, schedulers, continuous batching, and feature logic without a PyTorch-to-JAX translation layer, which lowers the cost of bringing each new model and engine feature to TPU.',
    benchmarkContext:
      'The TPU InferenceX preview results come from the TorchTPU vLLM stack built on this backend. The AgentX results for vLLM and SGLang on TPUv7, published since October 2026, run on TorchTPU as well.',
    relatedTerms: ['torchtpu', 'torchax', 'torch-compile', 'vllm', 'sglang'],
    articleSlugs: [TPU_IRONWOOD],
  },
  {
    slug: 'torch-compile',
    term: 'torch.compile',
    aliases: ['torch.compile', 'TorchDynamo', 'AOTAutograd', 'Inductor'],
    category: 'Software',
    plainEnglish:
      'torch.compile is the PyTorch entry point that captures a model into a graph and hands it to a compiler backend instead of running each operation one at a time.',
    definition:
      'torch.compile is the PyTorch API that uses TorchDynamo to capture Python-level model code into an FX graph, AOTAutograd to trace forward and backward, and a pluggable backend such as Inductor or XLA to generate device code.',
    explanation:
      'On NVIDIA GPUs, vLLM uses torch.compile with Inductor, which emits Triton kernels. On TPU, TorchTPU keeps the same entry point but swaps the backend: the FX graph is lowered to StableHLO and compiled by XLA. Google made that compiler choice explicit, XLA rather than Inductor and Triton. The earlier TorchAX path bypassed torch.compile entirely because jax.jit already performed graph capture and compilation. Compiled graphs are specialized on tensor shapes, so serving engines bucket request shapes to limit recompilation.',
    significance:
      'Keeping torch.compile as the entry point means TPU-specific compilation hides behind an API vLLM and SGLang already call. Engine features written against the PyTorch compile path carry over, while shape sensitivity from XLA means bucketing and padding still need TPU-specific tuning.',
    benchmarkContext:
      'The Qwen3.5 397B numbers in the TPU InferenceX preview run through torch.compile into XLA. Low-concurrency tuning that bucketed request metadata by active requests rather than the configured maximum cut GDN scheduling overhead from 283 to 97 microseconds and raised 8k1k throughput from 2,328 to 2,516 tokens per chip per second at concurrency 64.',
    relatedTerms: ['torchtpu', 'xla', 'stablehlo', 'shape-bucketing', 'cuda-graphs', 'triton'],
    articleSlugs: [TPU_IRONWOOD, 'amazons-trainium-takes-a-strike-at'],
  },
  {
    slug: 'functionalization',
    term: 'Functionalization',
    aliases: ['functionalization', 'functional state threading', 'explicit state'],
    category: 'Software',
    plainEnglish:
      'Functionalization rewrites code that mutates objects in place into code that takes state as input and returns new state, so a compiler can trace it.',
    definition:
      'Functionalization is the transformation that converts in-place mutations of Python objects, such as writes into a KV cache, into explicit inputs and outputs of a pure function so that a tracing compiler like jax.jit can capture the program as a graph.',
    explanation:
      'vLLM manages state that changes every step, most importantly the KV cache. In the TorchAX path, the model wrapper presents weights and KV cache to JAX as explicit state; each inference step takes the old cache in and returns the updated cache. jax.jit can then capture the step once and replay the compiled graph. PyTorch has its own functionalization pass inside AOTAutograd that serves the same purpose for torch.compile, which is one reason the TorchTPU path can reuse the compile pipeline.',
    significance:
      'The transformation is invisible when it works and painful when it does not. Serving engines were written assuming mutable Python objects, and the mismatch with a functional compiler is one of the translation-layer problems that pushed Google from TorchAX toward the native TorchTPU backend.',
    benchmarkContext:
      'The TPU InferenceX preview describes functionalization as part of how the previous tpu-inference backend got vLLM onto JAX. The TorchTPU path replaces that hand-written state threading with PyTorch dispatch, so the Qwen3.5 397B results depend on the compiler handling it internally.',
    relatedTerms: ['jax', 'torchax', 'torch-compile', 'kv-cache', 'kv-cache-manager'],
    articleSlugs: [TPU_IRONWOOD],
  },
  {
    slug: 'sglang-jax',
    term: 'SGLang-JAX',
    aliases: ['SGLang-JAX', 'sgl-jax', 'SGL-torchtpu'],
    category: 'Software',
    plainEnglish:
      'SGLang-JAX is the JAX-native version of the SGLang serving engine for TPUs, separate from the PyTorch SGLang runtime.',
    definition:
      'SGLang-JAX is a JAX-native serving engine that pairs SGLang-style scheduling and prefix caching with JAX model implementations and TPU-specific kernels, rather than translating the PyTorch SGLang runtime onto TPU.',
    explanation:
      'Where vLLM reached TPU through TorchAX translation, SGLang took a different route and reimplemented its engine in JAX. That gave clean access to mature TPU primitives at the cost of maintaining a second codebase that diverges from upstream SGLang. Google and RadixArk have announced SGL-torchtpu as a PyTorch-native alternative built on TorchTPU, which would let SGLang on TPU share upstream code paths again.',
    significance:
      'Two engines with two different TPU strategies is a sign the ecosystem had not settled. TorchTPU is meant to converge them: both vLLM and SGLang get a native PyTorch device, so kernel work in Pallas can be shared and day-0 model support can land on TPU alongside NVIDIA and AMD.',
    benchmarkContext:
      'The TPU InferenceX preview results use TorchTPU vLLM. The SGLang results on TPUv7, published since November 2026, use TorchTPU SGLang, not SGLang-JAX.',
    relatedTerms: ['sglang', 'jax', 'torchtpu', 'torchax', 'vllm'],
    articleSlugs: [TPU_IRONWOOD],
  },
  {
    slug: 'pjrt',
    term: 'PJRT',
    aliases: ['PJRT', 'PJRT buffer', 'PJRT plugin'],
    category: 'Software',
    plainEnglish:
      'PJRT is the runtime interface that sits between a framework like JAX or TorchTPU and the TPU hardware, managing device memory buffers and execution.',
    definition:
      'PJRT is the plugin runtime API that XLA-based frameworks use to allocate device buffers, launch compiled executables, and transfer data, with PJRTBuffer objects wrapping the raw hardware memory descriptors for a tensor on a device.',
    explanation:
      'JAX arrays and TorchTPU tensors on TPU are backed by PJRT buffers. A library that can extract the native PJRTBuffer hardware descriptor can move data directly between devices without staging through the framework, which is how TPU-Sync performs zero-copy KV cache transfers for disaggregated serving. Because both JAX and TorchTPU speak PJRT, one transfer library serves both stacks.',
    significance:
      'The runtime layer is where disaggregation and offload plumbing lives. Zero-copy transfers avoid an extra HBM round trip per KV block, which matters when a prefill pool ships large caches to decode pools at high request rates. The same descriptors are the likely substrate for Mooncake Store support on TPU.',
    benchmarkContext:
      'The TPU InferenceX preview describes TPU-Sync, formerly TPU-raiden, as extracting native PJRTBuffer descriptors for zero-copy transfers and supporting DRAM offload. Disaggregated TPUv7 results built on it are promised in a follow-up article.',
    relatedTerms: ['tpu-sync', 'jax', 'torchtpu', 'xla', 'disaggregated-inference'],
    articleSlugs: [TPU_IRONWOOD],
  },
  {
    slug: 'triple-buffering',
    term: 'Triple buffering',
    aliases: ['triple buffering', 'three-stage prefetch', 'deeper pipelining'],
    category: 'Software',
    plainEnglish:
      'Triple buffering keeps three data blocks in flight at once, one being computed and two being fetched, so the compute unit rarely waits on memory.',
    definition:
      'Triple buffering is a kernel pipelining technique that allocates three on-chip buffers so the next two blocks of data can be prefetched from HBM while the current block is processed, extending double buffering by one stage.',
    explanation:
      'Double buffering hides HBM latency by fetching block N+1 while computing block N. Triple buffering adds block N+2, which helps when transfer time varies or when the fetch of one block is longer than the compute on another. The cost is VMEM: three buffers must fit alongside everything else the kernel keeps live. On Ironwood the second version of the grouped matmul triple-buffers expert weights so the next expert group is already in flight while the current one is computed, and batched ragged paged attention triple-buffers page data to reduce padding and improve pipelining.',
    significance:
      'Deeper pipelining trades scarce VMEM for MXU utilization. The choice depends on block size, which is why the RPA v3 fix separated the KV fetch block from the KV compute block: shrinking compute to 4k tokens while keeping fetch at 16k freed room for the prefetch buffers.',
    benchmarkContext:
      'The grouped matmul v2 with triple-buffered expert weights is part of the MoE kernel work that fed the Qwen3.5 397B results in the TPU InferenceX preview. The batched RPA change was measured on Qwen3-32B, so its numbers are kept separate from the 397B comparison.',
    relatedTerms: [
      'double-buffering',
      'vmem',
      'grouped-gemm',
      'ragged-paged-attention',
      'pallas',
      'memory-bandwidth',
    ],
    articleSlugs: [TPU_IRONWOOD, INFERENCEX_V2],
  },
  {
    slug: 'sequence-on-lane-layout',
    term: 'Sequence-on-lane layout',
    aliases: ['sequence-on-lane', 'lane-major KV layout', 'token-on-lane layout'],
    category: 'Software',
    plainEnglish:
      'Sequence-on-lane is a KV cache layout that puts a page of tokens along the 128-wide vector lane axis instead of the head dimension, so less memory is wasted on padding.',
    definition:
      'Sequence-on-lane layout is a TPU KV cache arrangement that maps the tokens of a page onto the 128-lane trailing dimension and the head dimension onto the sublane axis, avoiding the padding that occurs when a small head dimension is placed on the lane axis.',
    explanation:
      'The TPU vector unit works on tiles whose last dimension is 128 lanes, so any array with a smaller trailing dimension is padded up. The batched attention kernel originally packed keys and values along the head dimension, and for FP8 the packing factor is four. A model with one KV head per device only has two things to pack, so half of every tile was padding. Putting tokens on the lane axis fills tiles regardless of head count, and the head dimension only needs to be a multiple of 32 rather than 128, which lets models with a head dimension of 64 use the kernel.',
    significance:
      'KV capacity is decode throughput at high concurrency. The layout costs about 3% per-token latency at low concurrency but stops requests from queuing for KV space when the batch is large. It also widens the set of models that run on the shared attention kernel without custom work.',
    benchmarkContext:
      'In the reported Ironwood configuration usable KV pages doubled from 5,141 to 10,283. At concurrency 128 on 8k1k the extra capacity lifted throughput 16.5% and cut median TTFT by 95% because requests no longer waited for KV space.',
    measurement: {
      label: 'Usable KV pages, FP8, one KV head per device',
      value:
        '5,141 to 10,283 pages; +16.5% throughput and -95% median TTFT at concurrency 128 on 8k1k',
    },
    relatedTerms: [
      'tile-padding',
      'paged-attention',
      'ragged-paged-attention',
      'kv-cache',
      'vpu',
      'grouped-query-attention',
    ],
    articleSlugs: [TPU_IRONWOOD],
  },
  {
    slug: 'collective-offload',
    term: 'SparseCore collective offload',
    aliases: ['collective offload', 'SparseCore offload threshold', 'SC collective'],
    category: 'Software',
    plainEnglish:
      'Collective offload runs communication operations like all-reduce on the TPU SparseCore instead of the TensorCore, but only when the message is big enough to be worth it.',
    definition:
      'SparseCore collective offload is the Ironwood technique of executing all-reduce, all-gather, and reduce-scatter collectives on SparseCores so the TensorCore stays free for matrix work, gated by a size threshold below which the collective stays on the TensorCore.',
    explanation:
      'SparseCores are built for irregular data movement, which makes them a natural home for collectives. Google implemented ReduceScatter on SparseCore with a two-level scheme that reduces within a chip over the die-to-die link before exchanging across ICI, using double buffering to overlap stages. Offload is not free: launching on SparseCore has overhead, and for small messages that fit in VMEM the TensorCore finishes faster. For Qwen3.5 a threshold derived from VMEM capacity decides per collective which unit runs it.',
    significance:
      'The threshold is a reminder that moving work off the critical unit can backfire. In some cases offloading a collective to SparseCore worsens performance, so the gain comes from choosing per message size rather than from offload as a blanket policy. It also shows how TPU serving optimization touches scheduling decisions that GPU stacks leave to NCCL.',
    benchmarkContext:
      'The threshold-based offload gave Qwen3.5 397B 8k1k throughput gains of 2.7% at concurrency 64 and 5.7% at concurrency 128. Merging two separate all-gathers of expert IDs and routing weights into one saved about 80 microseconds per layer, or roughly 4.64 milliseconds per forward pass over DeepSeek-V3 style 58 layers.',
    relatedTerms: [
      'sparsecore',
      'tensorcore',
      'all-reduce',
      'all-gather',
      'reduce-scatter',
      'vmem',
      'nccl',
    ],
    articleSlugs: [TPU_IRONWOOD],
  },
  {
    slug: 'kv-head-replication',
    term: 'KV head replication',
    aliases: ['KV head replication', 'replicated KV heads', 'KV head duplication'],
    category: 'Parallelism',
    plainEnglish:
      'KV head replication copies the same key-value heads onto several tensor-parallel ranks when a model has fewer KV heads than the devices it is split across.',
    definition:
      'KV head replication is the tensor-parallel strategy of duplicating key and value heads across ranks when the tensor-parallel degree exceeds the number of KV heads in a grouped-query attention layer, so each rank has the KV data its local query heads need without a communication step.',
    explanation:
      'Qwen3.5 has 32 query heads and 2 shared KV heads. With TP8 each device gets 4 query heads, but 2 KV heads do not divide across 8 devices; each KV head is shared by 16 query heads, so four devices need the same KV data. Replicating both KV heads on every rank avoids an all-to-all exchange of KV tensors at the cost of duplicating KV cache memory on each rank. vLLM already supported this, and the TPU backend needed a compatibility fix to activate the existing behavior.',
    significance:
      'The alternative for high concurrency is DP attention: each device handles a different subset of requests and holds both KV heads for those requests, so KV memory is not duplicated across ranks while the much larger expert weights stay sharded with expert parallelism. Ironwood serving uses TP8 attention at low concurrency and DP8 plus EP8 at high concurrency.',
    benchmarkContext:
      'Activating replication removed unnecessary All-to-All communication in the Qwen3.5 397B TorchTPU bring-up. The low-concurrency tuning round that switched to TP8 attention plus expert parallelism gave 1k1k gains of 22.9% at concurrency four and 18.1% at eight.',
    relatedTerms: [
      'grouped-query-attention',
      'tensor-parallelism',
      'dp-attention',
      'expert-parallelism',
      'all-to-all',
      'kv-cache',
    ],
    articleSlugs: [TPU_IRONWOOD, AGENTX_V3],
  },
  {
    slug: 'recurrent-state',
    term: 'Recurrent state',
    aliases: ['recurrent state', 'GDN state', 'linear attention state', 'SSM state'],
    category: 'Model architecture',
    plainEnglish:
      'Recurrent state is the fixed-size memory a linear-attention or SSM layer keeps per request, unlike a KV cache that grows with every token.',
    definition:
      'Recurrent state is the fixed-size per-request tensor that a linear attention layer such as Gated DeltaNet updates at each step, replacing the growing per-token key-value history that softmax attention layers store.',
    explanation:
      'In a hybrid model like Qwen3.5, GQA layers accumulate a KV history that grows with context while GDN layers hold a fixed-size state per request that is decayed, updated with a rank-one term, and read out each token. Serving engines must allocate slots for this state, decide its storage precision, and handle checkpoints for prefix caching, because the live state is overwritten as soon as the request continues. On Ironwood the state was initially allocated as num_blocks slots per layer group, which wasted HBM, then compacted to roughly one slot per active request.',
    significance:
      'Recurrent state changes the memory budget: it does not grow with context, which is the whole point of hybrid architectures, but it must be stored somewhere and moved between VMEM and HBM every step. Storing it in BF16 while computing in FP32 halves its footprint. Prefix caching for hybrids needs separate read and write slots so a cached checkpoint survives.',
    benchmarkContext:
      'Compact allocation reclaimed about 76 GiB of HBM and expanded the attention block pool 71%, improving Qwen3.5 397B 1k8k throughput 18% at concurrency 64. BF16 state storage gave a further 15% on 1k8k at concurrency 512.',
    measurement: {
      label: 'Compact recurrent-state allocation, Qwen3.5 397B',
      value:
        'About 76 GiB HBM reclaimed, attention block pool +71%, 1k8k throughput +18% at concurrency 64',
    },
    relatedTerms: [
      'gated-deltanet',
      'linear-attention',
      'hybrid-attention',
      'kv-cache',
      'hybrid-prefix-caching',
      'bf16',
    ],
    articleSlugs: [TPU_IRONWOOD, KIMI_K3, AGENTX_V3],
  },
  {
    slug: 'hybrid-prefix-caching',
    term: 'Hybrid prefix caching',
    aliases: ['hybrid prefix caching', 'GDN checkpoint caching', 'aligned checkpoint mode'],
    category: 'Serving',
    plainEnglish:
      'Hybrid prefix caching lets a model with both attention and linear-attention layers reuse a cached prompt by saving the recurrent state alongside the KV blocks.',
    definition:
      'Hybrid prefix caching is the serving technique that stores, for a shared prompt prefix, both the KV blocks of the attention layers and a checkpoint of the recurrent state of the linear-attention layers, so a new request can resume from the prefix without recomputing it.',
    explanation:
      'For a plain attention model, caching a prefix means keeping its KV blocks. For a hybrid, the GDN recurrent state at the end of the prefix must also survive, but the live state is normally overwritten as the request continues. The Ironwood implementation gives GDN separate slots for reading a checkpoint and writing the live state, derives state addresses from the block table that already locates KV blocks, and takes checkpoints at an aligned cache granularity so a saved state always lines up with a KV block boundary. This mode needs a full checkpoint pool rather than the compact per-request allocation, trading HBM for reuse.',
    significance:
      'Agentic and multi-turn workloads reuse long system prompts and conversation histories, and hybrid models cannot benefit unless the recurrent state is cached too. The trade is explicit: prefix caching for hybrids costs the HBM that compact allocation had saved, so the mode pays off only when prefixes are actually shared.',
    benchmarkContext:
      'The Qwen3.5 397B numbers in the TPU InferenceX preview are random-input 8k1k runs with nothing shared between requests, so they do not exercise this path. The AgentX results for Qwen3.5 on TPUv7, published since October 2026, do, because their sessions reuse long prefixes from turn to turn.',
    relatedTerms: [
      'prefix-caching',
      'recurrent-state',
      'gated-deltanet',
      'hybrid-attention',
      'kv-cache-manager',
      'agentic-inference',
    ],
    articleSlugs: [TPU_IRONWOOD, KIMI_K3, AGENTIC_WORKLOADS],
  },
  {
    slug: 'kv-cache-p2p-pooling',
    term: 'KV cache DRAM P2P pooling',
    aliases: ['P2P pooling', 'DRAM pooling', 'pooled KV storage', 'shared KV pool'],
    category: 'Serving',
    plainEnglish:
      'P2P pooling joins the host memory of many servers into one logical KV cache store, so an accelerator on any server can pull cached context from any other.',
    definition:
      'KV cache DRAM P2P pooling is an offload architecture in which the host DRAM contributed by every node in a cluster is aggregated into a single logical memory pool, letting any accelerator read KV cache written by any other node over the network.',
    explanation:
      'Single-node offload moves KV blocks from HBM to the local host DRAM when HBM fills. Pooling goes further: Mooncake Store unifies the DRAM on every TPU host into one shared pool, and can pool NVMe from multiple servers as well or back onto distributed filesystems like WEKA and VAST. A request routed to a different server than the one that computed its prefix can still hit in cache. Google is externalizing its native TPU offload stack through TPU-Sync and supporting Mooncake Store, likely built on TPU-Sync primitives.',
    significance:
      'Pooling raises the achievable prefix cache hit rate for agentic workloads, where sessions run hundreds of turns and sub-agents burst with fresh context. Without it, hit rate is capped by what one node can hold and by how well the router keeps a session on one machine.',
    benchmarkContext:
      'The TPU InferenceX preview lists TPU-Sync DRAM offload and Mooncake Store pooling as next steps. The AgentX results on TPUv7 published since then use TPU-Sync or SGLang HiCache for DRAM offload. The AgentX articles on NVIDIA and AMD already show that KV working set size and offload capacity decide agentic cost per token.',
    relatedTerms: [
      'kv-cache-offload',
      'mooncake-store',
      'tpu-sync',
      'cpu-offloading',
      'nvme-offloading',
      'prefix-cache-hit-rate',
      'kv-aware-routing',
    ],
    articleSlugs: [TPU_IRONWOOD, AGENTX_V3, AGENTIC_WORKLOADS],
  },
  {
    slug: 'multi-turn-inference',
    term: 'Multi-turn inference',
    aliases: ['multi-turn serving', 'multi-turn workload'],
    category: 'Agentic inference',
    plainEnglish:
      'A multi-turn session sends several related requests to the model, carrying earlier conversation and tool results into later prompts.',
    definition:
      'Multi-turn inference serves a sequence of related model requests whose inputs include state or conversation history from earlier turns.',
    explanation:
      'In agentic workloads, a session may span tens or hundreds of turns. Generated output and tool results extend the next prompt, so much of its input may already have cached state. Tool execution and dependent requests also change when work reaches the server.',
    significance:
      'A sequence of independent prompts does not reproduce these dependencies or the growing cache working set. Cache eviction can force repeated prefill, while a slow response can delay the next turn even when aggregate throughput appears high.',
    benchmarkContext:
      'The Rubin article identifies multi-turn structure as a defining AgentX workload property. Compare these results with the same agentic scenario rather than transferring rankings from fixed-length, independent-request tests.',
    relatedTerms: ['agentx', 'trace-replay', 'prefix-caching', 'long-context', 'subagent-bursts'],
    articleSlugs: [VR_RUBIN_AGENTIC, AGENTX_V3],
  },
  {
    slug: 'subagent-bursts',
    term: 'Subagent bursts',
    aliases: ['sub-agent bursts', 'bursty agent traffic'],
    category: 'Agentic inference',
    plainEnglish:
      'An agent can launch several short-lived helpers together, suddenly adding requests and new context for the server to hold.',
    definition:
      'Subagent bursts are short periods of increased inference demand caused by an agent launching multiple subordinate tasks with their own request sequences.',
    explanation:
      'A parent session can have a long reusable prefix while its new branches start with fresh context. These branches create overlapping prefill and decode work and temporarily enlarge the KV-cache working set. Their start times and dependencies matter as much as their request count.',
    significance:
      'A high average cache-hit rate can hide periods of heavy new-prefill demand. Capacity planning must account for burst timing, cache eviction, and the latency of branches whose completion blocks the parent task.',
    benchmarkContext:
      'The Rubin article names subagent bursts alongside multi-turn sessions, long context, and high prefix reuse. AgentX comparisons therefore concern a time-varying request pattern, not a constant batch of identical prompts.',
    relatedTerms: ['subagent', 'multi-turn-inference', 'concurrency', 'kv-cache', 'prefill'],
    articleSlugs: [VR_RUBIN_AGENTIC, AGENTIC_WORKLOADS],
  },
  {
    slug: 'p90-interactivity',
    term: 'P90 interactivity',
    aliases: ['P90 TPS', 'P90 token rate', 'P90 streaming speed'],
    category: 'Benchmark metrics',
    plainEnglish:
      'P90 interactivity expresses a slower-tail streaming interval as a token rate, so higher values mean faster response streaming.',
    definition:
      'In the Rubin AgentX analysis, P90 interactivity is the reciprocal of P90 full-response inter-token latency, expressed in tokens per second per user.',
    explanation:
      'Take the P90 latency statistic first, then invert it with the appropriate unit conversion. A P90 full-response inter-token latency of 10 milliseconds corresponds to 100 tok/s/user. This is not the 90th percentile of token rates: reciprocation reverses the ordering of positive values.',
    significance:
      'The percentile and latency definition determine what speed target a comparison enforces. This metric excludes the initial wait before streaming; equal P90 interactivity can coexist with very different time to first token and end-to-end latency.',
    benchmarkContext:
      'The Rubin article compares engine-specific frontiers at matched P90 interactivity and interpolates only within measured ranges. Preserve the target and the comparison engine when citing its throughput, cost, or power ratios.',
    measurement: {
      label: 'Relationship',
      value: 'P90 interactivity = 1000 / P90 full-response ITL (ms)',
    },
    relatedTerms: [
      'interactivity',
      'time-per-output-token',
      'iso-interactivity',
      'end-to-end-latency',
    ],
    articleSlugs: [VR_RUBIN_AGENTIC],
  },
  {
    slug: 'end-to-end-latency',
    term: 'End-to-end latency',
    abbreviation: 'E2E latency',
    aliases: ['E2EL', 'request completion time', 'P90 E2E latency'],
    category: 'Benchmark metrics',
    plainEnglish:
      'End-to-end latency is the time from sending a model request until its complete answer has arrived, including the initial wait.',
    definition:
      'Request end-to-end latency measures elapsed time from request submission to receipt of the final response token.',
    explanation:
      'It includes time to first token and the subsequent streaming duration. Longer answers take longer even at the same token rate, so comparisons need compatible output-length distributions. P90 E2E latency is the 90th percentile of request completion times, not a sum of separately calculated P90 stage latencies.',
    significance:
      'Agents often wait for a complete response before executing a tool or starting a dependent turn. Fast streaming alone does not bound that wait. Request latency also differs from the duration of a whole agent task, which can include many model calls and tool executions.',
    benchmarkContext:
      'The Rubin article plots P90 E2E latency separately from P90 interactivity. Read both to distinguish improved streaming cadence from reduced queueing, prefill, or overall response time.',
    measurement: { label: 'Typical unit', value: 'seconds per completed request' },
    relatedTerms: [
      'latency',
      'time-to-first-token',
      'p90-interactivity',
      'e2e-normalized-interactivity',
    ],
    articleSlugs: [VR_RUBIN_AGENTIC],
  },
  {
    slug: 'cached-input-tokens',
    term: 'Cached input tokens',
    aliases: ['cached prompt tokens', 'cache-read tokens'],
    category: 'Serving',
    plainEnglish:
      'Cached input tokens are parts of a prompt whose earlier processing can be reused, reducing the work needed to read the prompt again.',
    definition:
      'Cached input tokens are input tokens served using reusable cached model state rather than recomputing their full prefill.',
    explanation:
      'Earlier conversation turns often reappear in later prompts. Whether those tokens hit the cache depends on retained state, routing, and available storage. A provider may price cached input separately from uncached input and generated output, so the three token classes must remain separate in revenue calculations.',
    significance:
      'A cached token still belongs to the served workload but does not imply the same new computation or sales value as an output token. Potential prefix reuse, measured cache-hit rate, and the price charged for a cache hit describe different quantities.',
    benchmarkContext:
      'The Rubin article uses total token throughput for several comparisons and distinguishes cached-input, uncached-input, and output prices in its economics discussion. A total-token multiplier cannot be applied directly to an output-only price to estimate revenue.',
    relatedTerms: [
      'prefix-caching',
      'prefix-cache-hit-rate',
      'throughput',
      'annual-revenue-per-gigawatt',
    ],
    articleSlugs: [VR_RUBIN_AGENTIC, AGENTX_V3],
  },
  {
    slug: 'billable-utilization',
    term: 'Billable utilization',
    aliases: ['billable capacity utilization', 'revenue utilization'],
    category: 'Benchmark metrics',
    plainEnglish:
      'Billable utilization is the share of modeled serving capacity that is actually used for paid traffic over the period being estimated.',
    definition:
      'Billable utilization is the fraction of available serving capacity assumed to produce revenue-generating traffic in an economic model.',
    explanation:
      'A benchmark establishes a token rate at an operating point. Annualization then needs an assumption about how much of that capacity can be sold over time. Idle capacity and insufficient demand reduce billable output even if the serving stack can achieve its measured rate when loaded.',
    significance:
      'This assumption is distinct from GPU utilization telemetry or model FLOPS utilization. A busy accelerator does not prove that its work is billable, and a measured peak-throughput result does not establish year-round customer demand.',
    benchmarkContext:
      'The Rubin article’s annual revenue and modeled profit example uses 60% utilization at 75 TPS. Keep that assumption with the result rather than presenting the estimate as realized revenue or a hardware-only performance measurement.',
    measurement: {
      label: 'Economic assumption',
      value: 'share of serving capacity sold over time (%)',
    },
    relatedTerms: [
      'gpu-utilization',
      'model-flops-utilization',
      'annual-revenue-per-gigawatt',
      'modeled-profit-per-gigawatt',
    ],
    articleSlugs: [VR_RUBIN_AGENTIC],
  },
  {
    slug: 'annual-revenue-per-gigawatt',
    term: 'Annual revenue per gigawatt',
    aliases: ['revenue per GW', 'annual token revenue per utility GW'],
    category: 'Benchmark metrics',
    plainEnglish:
      'This estimate asks how much token sales could earn in a year from a fixed gigawatt of datacenter utility power.',
    definition:
      'Annual revenue per gigawatt is modeled token-sales revenue over one year, normalized to one gigawatt of all-in utility power capacity.',
    explanation:
      'At a chosen interactivity target, convert power-normalized throughput into annual billable token volumes using the utilization assumption. Apply the respective prices to cached input, uncached input, and output volumes, then sum their revenue. A gigawatt is a power allocation; the year supplies the time dimension.',
    significance:
      'The result connects serving efficiency to a power-constrained business model. It depends on demand, prices, token mix, and utilization as well as measured throughput, and it does not show profit until costs and any license fees are deducted.',
    benchmarkContext:
      'The Rubin article presents annual revenue at 75 TPS and 60% utilization. Its per-GW values are normalized estimates, not evidence that a full gigawatt deployment was benchmarked or that the projected token volumes were sold.',
    measurement: { label: 'Typical unit', value: 'USD per utility GW per year' },
    relatedTerms: [
      'tokens-per-megawatt',
      'billable-utilization',
      'cached-input-tokens',
      'modeled-profit-per-gigawatt',
      'utility-power-budget',
    ],
    articleSlugs: [VR_RUBIN_AGENTIC],
  },
  {
    slug: 'modeled-profit-per-gigawatt',
    term: 'Modeled profit per gigawatt',
    aliases: ['profit per GW', 'annual modeled profit per utility GW'],
    category: 'Benchmark metrics',
    plainEnglish:
      'This estimate subtracts modeled serving costs and applicable model-license fees from annual token revenue for a gigawatt of utility power.',
    definition:
      'Modeled profit per gigawatt is annual token revenue less the costs and license fees included in the model, normalized to an all-in utility gigawatt.',
    explanation:
      'The result inherits the revenue model’s interactivity, token prices, cache mix, and utilization assumptions. Compute expense uses the selected owning or rental cost basis. If a license fee is specified as a percentage of revenue, it is calculated on revenue rather than on the amount left after compute costs.',
    significance:
      'This is a defined economic estimate, not audited corporate net income. Costs outside the model can change realized profit, and weak demand or falling token prices can reduce earnings without changing the benchmark performance of the hardware.',
    benchmarkContext:
      'The Rubin article’s 75 TPS example assumes 60% utilization and no model-license fee for MIT-licensed DeepSeek V4 Pro. Its linear conversion from a GW to a smaller deployment holds the same assumptions; it is not a measured fleet-scale profit result.',
    measurement: { label: 'Typical unit', value: 'modeled USD profit per utility GW per year' },
    relatedTerms: [
      'annual-revenue-per-gigawatt',
      'billable-utilization',
      'total-cost-of-ownership',
      'utility-power-budget',
    ],
    articleSlugs: [VR_RUBIN_AGENTIC],
  },
  {
    slug: 'utility-power-budget',
    term: 'Utility power budget',
    aliases: ['all-in utility power', 'provisioned utility power', 'datacenter power allocation'],
    category: 'Hardware',
    plainEnglish:
      'A utility power budget is the electricity capacity available to the whole datacenter, including the equipment that powers and cools the servers.',
    definition:
      'A utility power budget is the provisioned facility power capacity available for IT equipment and supporting infrastructure at the utility boundary.',
    explanation:
      'Accelerator TDP covers a component-level design envelope. A facility budget must also accommodate hosts, networking, power conversion, cooling, and other included overhead. The system boundary must be stated consistently before using the budget to calculate how much hardware or token throughput fits.',
    significance:
      'Comparing one system at chip-only power with another at utility power biases the efficiency ratio. Provisioned capacity and measured operating draw also answer different questions: one describes the deployment allocation, while the other describes consumption during a specific workload.',
    benchmarkContext:
      'The Rubin article normalizes throughput per utility MW and annual economics per all-in utility GW. Its DSX MaxLPS discussion considers using workload power profiles to fit more hardware within that allocation without equating TDP to measured inference power.',
    relatedTerms: ['tdp', 'pue', 'tokens-per-megawatt', 'dsx-maxlps'],
    articleSlugs: [VR_RUBIN_AGENTIC],
  },
  {
    slug: 'dsx-maxlps',
    term: 'DSX MaxLPS',
    aliases: ['NVIDIA DSX MaxLPS', 'dynamic power shifting'],
    category: 'Software',
    plainEnglish:
      'DSX MaxLPS manages datacenter power around workload demand so operators can use capacity that conservative peak-power provisioning would leave unused.',
    definition:
      'DSX MaxLPS is NVIDIA’s power-management approach discussed in the Rubin article for dynamically managing power within a constrained datacenter allocation.',
    explanation:
      'Provisioning every accelerator for simultaneous peak draw can leave unused capacity when inference workloads consume less than their design envelopes. The article describes profiling current and representative future workloads, then steering power across the datacenter to support a denser deployment within the available power footprint.',
    significance:
      'The opportunity depends on actual workload behavior and safe power-control policies. It does not make utility capacity unlimited or guarantee that adding accelerators will preserve latency under every demand pattern. Workload profiles must cover conditions beyond one favorable benchmark point.',
    benchmarkContext:
      'The Rubin article describes MaxLPS alongside an upcoming PowerX integration. It does not isolate a measured MaxLPS speedup in the displayed AgentX curves, so those results should not be presented as a direct measurement of this feature’s contribution.',
    relatedTerms: ['utility-power-budget', 'tdp', 'tokens-per-megawatt', 'energy-per-token'],
    articleSlugs: [VR_RUBIN_AGENTIC],
  },
  {
    slug: 'vera-rubin',
    term: 'Vera Rubin',
    aliases: ['Vera Rubin platform', 'Rubin GPU', 'Vera CPU', 'VR NVL72'],
    category: 'Hardware',
    plainEnglish:
      'Vera Rubin is NVIDIA’s platform combining Rubin GPUs, Vera CPUs, and the interconnect and networking components around them.',
    definition:
      'Vera Rubin is the NVIDIA platform that the article describes as co-designed across Rubin GPU, Vera CPU, NVLink 6 Switch, ConnectX-9, BlueField-4, and Spectrum-6.',
    explanation:
      'The platform name covers more than an accelerator alone. The Rubin NVL72 article evaluates a complete serving configuration with early pre-release TensorRT-LLM software. It specifies a production SKU with 2300 W TDP and 1.5 TB of CPU LPDDR5X per compute tray, rather than treating every announced configuration as identical.',
    significance:
      'Agentic performance reflects the interaction of compute, memory capacity, communication, and serving software. A measured advantage cannot be assigned solely to one component, and a rack-level result does not establish an identical advantage for every model or latency target.',
    benchmarkContext:
      'Use the article’s model, engine, precision, workload, and interactivity target when comparing Vera Rubin with GB300 or single-node systems. The published results are a software snapshot; the article’s expectations for later gains are projections rather than measurements.',
    relatedTerms: ['nvl72', 'nvlink', 'extreme-co-design', 'agentx', 'tensorrt-llm'],
    articleSlugs: [VR_RUBIN_AGENTIC, VR_RUBIN],
  },
  {
    slug: 'extreme-co-design',
    term: 'Extreme co-design',
    aliases: ['platform co-design', 'hardware-software co-design'],
    category: 'Hardware',
    plainEnglish:
      'Co-design means developing connected parts of the system together so a gain in one part is not lost to a bottleneck elsewhere.',
    definition:
      'Extreme co-design is the Rubin article’s term for coordinated platform development across accelerator, host, interconnect, and networking products to serve the target workload.',
    explanation:
      'A faster GPU can still wait for memory, communication, or request scheduling. Designing these components together changes the resources available to the serving stack. The article names six coordinated products: Rubin GPU, Vera CPU, NVLink 6 Switch, ConnectX-9, BlueField-4, and Spectrum-6.',
    significance:
      'The concept directs attention to whole-system performance rather than peak compute alone. It is an architectural approach, not a benchmark metric or an experimentally isolated explanation for a particular throughput multiplier.',
    benchmarkContext:
      'AgentX measures the resulting hardware-and-software configuration under multi-turn traffic. The Rubin article’s comparison does not independently vary all six products, so it cannot allocate the measured gain to each component or establish a universal co-design speedup.',
    relatedTerms: ['vera-rubin', 'nvlink', 'memory-bandwidth', 'inference-engine', 'agentx'],
    articleSlugs: [VR_RUBIN_AGENTIC],
  },
  {
    slug: 'engram',
    term: 'Engram',
    aliases: ['Engram conditional memory'],
    category: 'Model architecture',
    plainEnglish:
      'Engram retrieves learned vectors for recurring token patterns instead of rebuilding every pattern through the model layers.',
    definition:
      'Engram is a learned conditional-memory mechanism that extends single-token embeddings with multi-token lookups and integrates the retrieved features into the model.',
    explanation:
      'Lookup addresses depend on token IDs rather than intermediate hidden states. The runtime can therefore identify needed rows before reaching an Engram layer and overlap their retrieval with earlier computation. The retrieved features interact with downstream layers and expert selection.',
    significance:
      'Sparse access makes a large parameter table a candidate for DRAM offload. Removing the table at inference changes the trained model, so an ablation is not a substitute for comparing separately trained architectures at matched quality.',
    benchmarkContext:
      'The article reports roughly 189 GiB of Engram memory in its DeepSeek-V4.1-Flash configuration. Its DRAM and SSD comparisons retain Engram functionality while changing the serving path; the ablation experiments ask a separate model-quality question. The Huawei profile discusses fetching Engram data from token IDs while layer 0 computes. Its DRAM overlap result depends on that schedule; a slower PCIe SSD path can expose transfer latency rather than preserve the same step time.',
    relatedTerms: [
      'memory-transfer-engine',
      'n-gram-embedding',
      'conditional-memory',
      'parameter-offloading',
      'inference-time-ablation',
    ],
    articleSlugs: ['huawei-deepseek', ENGRAM],
  },
  {
    slug: 'n-gram-embedding',
    term: 'N-gram embedding',
    aliases: ['multi-token embedding'],
    category: 'Model architecture',
    plainEnglish:
      'An n-gram embedding gives a short sequence of tokens a learned vector that the model can look up.',
    definition:
      'An n-gram embedding maps a local sequence of n tokens to learned vector features, extending the vocabulary of patterns beyond individual tokens.',
    explanation:
      'Repeated names, code fragments, and common phrasing can activate these lookups. The article examines examples through Engram gate scores, but selects examples for interest rather than treating them as a representative ranking of memory use.',
    significance:
      'Local token patterns make lookup addresses available without waiting for hidden-state computation. That property supports prefetching and sparse parameter offload, although it does not prove that every retrieved feature is useful on every occurrence.',
    benchmarkContext:
      'The Engram gate scan does not establish how often each pattern appeared during training or how much table capacity a category occupies. A high gate score also does not measure access frequency, so it is insufficient for choosing which rows to cache.',
    relatedTerms: ['engram', 'embedding-table', 'context-dependent-gating', 'cache-hotness'],
    articleSlugs: [ENGRAM],
  },
  {
    slug: 'conditional-memory',
    term: 'Conditional memory',
    category: 'Model architecture',
    plainEnglish:
      'Conditional memory supplies learned information only when the input selects the corresponding memory entries.',
    definition:
      'Conditional memory is a model mechanism that retrieves a selected subset of learned memory parameters for an input rather than accessing the complete memory table on every token.',
    explanation:
      'In the Engram design discussed in the article, token patterns determine row addresses and a gate controls how the retrieved features contribute. The memory parameters are learned model data, unlike the request-specific attention state stored in a KV cache.',
    significance:
      'The total size of a memory table can be much larger than the bytes fetched for one token. Capacity requirements and per-token traffic must therefore be evaluated separately when deciding where the table should reside.',
    benchmarkContext:
      'The article reports a large Engram table but only about 12.4 KiB of row data per processed token position across the model. This sparsity motivates offloading; it does not guarantee that a particular CPU or SSD implementation will improve serving economics.',
    relatedTerms: ['engram', 'sparse-embedding-lookup', 'embedding-table', 'kv-cache'],
    articleSlugs: [ENGRAM],
  },
  {
    slug: 'embedding-table',
    term: 'Embedding table',
    category: 'Model architecture',
    plainEnglish:
      'An embedding table stores learned vectors in rows that the model retrieves using input-derived identifiers.',
    definition:
      'An embedding table is a collection of learned vector parameters indexed by discrete identifiers, such as token IDs or identifiers derived from multi-token patterns.',
    explanation:
      'A lookup selects rows instead of multiplying by the entire table. Engram extends ordinary token embeddings with learned multi-token lookups. The table must be stored somewhere, but sparse access allows its storage tier to differ from that of frequently used dense weights.',
    significance:
      'Table capacity, fetched bytes, and the cost of retrieving those bytes are separate quantities. A large table need not consume accelerator memory if the serving path can access its rows efficiently from another tier.',
    benchmarkContext:
      'The article places the same Engram table in HBM, pinned DRAM, or an SSD-backed mapping. Its comparisons measure complete serving configurations, including coordination and transfer costs, rather than treating table size alone as a prediction of throughput.',
    relatedTerms: [
      'n-gram-embedding',
      'sparse-embedding-lookup',
      'parameter-offloading',
      'high-bandwidth-memory',
    ],
    articleSlugs: [ENGRAM],
  },
  {
    slug: 'parameter-offloading',
    term: 'Parameter offloading',
    aliases: ['model weight offloading', 'Engram offloading'],
    category: 'Serving',
    plainEnglish:
      'Parameter offloading keeps learned model data outside accelerator memory and fetches the portions needed for computation.',
    definition:
      'Parameter offloading stores learned model parameters in a lower memory tier, such as host DRAM or SSD, while the accelerator accesses the data required for inference.',
    explanation:
      'Engram is suited to sparse row retrieval because row addresses follow token IDs. This differs from KV cache offloading, which moves attention state generated for particular requests. The two mechanisms can compete for, or free capacity within, the same memory hierarchy.',
    significance:
      'Moving parameters out of HBM can leave more room for KV cache or allow fewer GPUs per replica. Those benefits must outweigh access costs and depend on the kernel, interconnect, memory allocation, and workload.',
    benchmarkContext:
      'The article reports up to a 1.6x Pareto improvement when its B300 DRAM-offload configuration moves from TP4 to TP2. Its unoptimized B200 SSD path performs worse than DRAM, showing that cheaper storage alone does not establish a lower cost per token.',
    relatedTerms: ['cpu-offloading', 'nvme-offloading', 'kv-cache-offload', 'engram'],
    articleSlugs: [ENGRAM],
  },
  {
    slug: 'sparse-embedding-lookup',
    term: 'Sparse embedding lookup',
    category: 'Model architecture',
    plainEnglish:
      'A sparse lookup reads a few selected embedding rows rather than reading the entire parameter table.',
    definition:
      'Sparse embedding lookup retrieves only the rows selected by an input-dependent index set, so accessed data per token can be small relative to total table capacity.',
    explanation:
      'The Engram configuration in the article requests 24 rows at each of two layers. It reports about 12.4 KiB per processed token position across the model, or 3.1 KiB per GPU when split across four GPUs.',
    significance:
      'Sparse traffic makes offloading plausible but introduces irregular memory access. Row selection, dequantization, transfer overhead, and reuse determine whether a lower memory tier can supply data without delaying the rest of the model.',
    benchmarkContext:
      'Moving the Engram table into HBM accelerates its sparse lookup without directly accelerating decoder computation or communication. The article therefore evaluates full AgentX serving curves instead of assuming a faster lookup must produce a proportionate end-to-end gain.',
    relatedTerms: ['embedding-table', 'engram', 'parameter-offloading', 'memory-bandwidth'],
    articleSlugs: [ENGRAM],
  },
  {
    slug: 'embedding-prefetch',
    term: 'Embedding prefetch',
    aliases: ['Engram prefetch', 'row prefetching'],
    category: 'Serving',
    plainEnglish:
      'Embedding prefetch starts retrieving the rows a later model layer will need while earlier layers are still computing.',
    definition:
      'Embedding prefetch is the early retrieval of selected embedding rows so that memory access can overlap computation preceding their use.',
    explanation:
      'Engram row addresses depend on token IDs rather than hidden states. Once those IDs are available, the runtime can determine the required rows without waiting for the intervening model layers to finish. The useful overlap window ends when the consuming layer needs the data.',
    significance:
      'Prefetch can hide some latency but does not remove transferred bytes or bandwidth limits. A serving system must still allocate buffers, coordinate completion, and avoid consuming data before retrieval has finished.',
    benchmarkContext:
      'The article attributes the competitiveness of its DRAM path to optimizations including asynchronous execution and overlap. It does not isolate a universal prefetch speedup, so compare the full configuration and its concurrency range rather than extrapolating from the mechanism.',
    relatedTerms: ['engram', 'sparse-embedding-lookup', 'double-buffering', 'cpu-offloading'],
    articleSlugs: [ENGRAM],
  },
  {
    slug: 'unified-virtual-addressing',
    term: 'Unified Virtual Addressing',
    abbreviation: 'UVA',
    category: 'Software',
    plainEnglish:
      'UVA lets supported host and device allocations share an address space that GPU code can use.',
    definition:
      'Unified Virtual Addressing provides a unified virtual address space for supported CPU and GPU memory allocations. It does not make host memory physically equivalent to HBM.',
    explanation:
      'In the article, the Engram kernel reads pinned host memory directly through UVA and performs row selection and dequantization on the GPU. This avoids the explicit CPU row-ID round trip used by the experimental SSD-backed implementation.',
    significance:
      'A common address space does not imply automatic page migration or identical access bandwidth. Performance still depends on the memory backing the address and the interconnect used to reach it.',
    benchmarkContext:
      'The HBM and DRAM variants use the same row-selection kernel and both support full decode graphs. The SSD experiment changes that execution path, so its comparison cannot be interpreted as a measurement of storage-device latency alone.',
    relatedTerms: [
      'pinned-host-memory',
      'cpu-offloading',
      'sparse-embedding-lookup',
      'memory-mapped-file',
    ],
    articleSlugs: [ENGRAM],
  },
  {
    slug: 'pinned-host-memory',
    term: 'Pinned host memory',
    aliases: ['page-locked memory'],
    category: 'Hardware',
    plainEnglish:
      'Pinned host memory stays resident in RAM so the device can use a stable host-memory allocation.',
    definition:
      'Pinned host memory is host RAM held resident for device access or transfer, rather than ordinary pageable memory that the operating system may reclaim or move through paging.',
    explanation:
      'The Engram DRAM implementation reads a pinned host table directly through UVA. The SSD experiment instead gathers selected rows into pinned buffers before copying them to the GPU. Both use pinned memory, but they expose different coordination and transfer paths.',
    significance:
      'Pinned memory consumes host capacity and should not be confused with free storage. Its stable residency can support efficient device access, while excessive allocation reduces RAM available to applications and the filesystem cache.',
    benchmarkContext:
      'A warm SSD-backed file is not equivalent to the pinned DRAM table in the article. Cached pages avoid physical disk reads, but the experimental path still gathers rows on the CPU and transfers the resulting buffers between graph segments.',
    relatedTerms: [
      'unified-virtual-addressing',
      'filesystem-page-cache',
      'cpu-offloading',
      'memory-mapped-file',
    ],
    articleSlugs: [ENGRAM],
  },
  {
    slug: 'memory-mapped-file',
    term: 'Memory-mapped file',
    abbreviation: 'mmap',
    aliases: ['file-backed mapping'],
    category: 'Software',
    plainEnglish:
      'A memory-mapped file exposes file contents through memory addresses while the operating system manages which pages are resident.',
    definition:
      'A memory-mapped file maps file-backed data into a process address space, allowing the operating system to load and reclaim pages as they are accessed.',
    explanation:
      'The article replaces the Engram allocation with local SSD-backed mappings. Pages already resident in the filesystem cache can satisfy reads without another SSD access. File backing lets the operating system reclaim those pages when other applications need RAM.',
    significance:
      'The mapped file size is not the same as physical RAM use or bytes read from the SSD during a benchmark. Cache residency and memory pressure must be reported to understand what an experiment actually measures.',
    benchmarkContext:
      'The B200 experiment uses CPU row-ID handling, deduplication, pinned-buffer gathering, and GPU transfers around graph segments. It did not enable GDS. Consequently its measured gap from DRAM includes the implementation overhead as well as any physical storage activity.',
    relatedTerms: [
      'filesystem-page-cache',
      'nvme-offloading',
      'pinned-host-memory',
      'parameter-offloading',
    ],
    articleSlugs: [ENGRAM],
  },
  {
    slug: 'filesystem-page-cache',
    term: 'Filesystem page cache',
    aliases: ['OS page cache', 'warm filesystem cache'],
    category: 'Software',
    plainEnglish:
      'The filesystem page cache keeps recently accessed file data in RAM so later reads can avoid the storage device.',
    definition:
      'The filesystem page cache is operating-system-managed memory holding file data, including resident pages accessed through file-backed mappings.',
    explanation:
      'A warm Engram mapping may serve its requested rows entirely from RAM. Under memory pressure the operating system can reclaim file-backed pages, making later accesses depend on storage again. The table being backed by SSD therefore does not prove that each lookup reads the SSD.',
    significance:
      'Cache state changes the meaning of storage benchmarks. It is necessary to distinguish logical reads from physical device I/O and to account for resident file pages when claiming host-memory savings.',
    benchmarkContext:
      'In the article, a warm cache removes SSD reads but leaves CPU coordination, row gathering, and transfers in the unoptimized path. The measured result supports a comparison of complete serving implementations, not an isolated claim about the latency of NAND flash.',
    relatedTerms: ['memory-mapped-file', 'cache-hotness', 'nvme-offloading', 'pinned-host-memory'],
    articleSlugs: [ENGRAM],
  },
  {
    slug: 'cache-hotness',
    term: 'Cache hotness',
    aliases: ['hot embedding rows', 'row access frequency'],
    category: 'Serving',
    plainEnglish:
      'A hot row is accessed often or recently enough that keeping it in a faster tier may save repeated retrievals.',
    definition:
      'Cache hotness describes the observed access frequency or recency of data within a workload and time window, informing which data may benefit from faster storage.',
    explanation:
      'Recommendation systems commonly retain frequently or recently used embedding rows in faster memory while colder rows remain on SSD. Engram gate scores answer a different question: how strongly retrieved features contribute in a given context.',
    significance:
      'A strongly weighted row is not necessarily frequently requested. Cache policy needs access traces and resource constraints rather than a ranking of interesting examples or large gate activations alone.',
    benchmarkContext:
      'The article explicitly warns that strong gates do not identify cache-hot rows. Its example scan also does not measure table capacity by content category, so it cannot justify a cache allocation or prove that certain learned content wastes memory.',
    relatedTerms: [
      'context-dependent-gating',
      'embedding-table',
      'filesystem-page-cache',
      'engram',
    ],
    articleSlugs: [ENGRAM],
  },
  {
    slug: 'context-dependent-gating',
    term: 'Context-dependent gating',
    aliases: ['Engram gate score'],
    category: 'Model architecture',
    plainEnglish:
      'A gate controls how much a retrieved memory feature contributes in the current model context.',
    definition:
      'Context-dependent gating weights retrieved memory features according to their compatibility with the current representation, rather than always applying a fixed contribution.',
    explanation:
      'The article probes Engram gate scores to find names, code fragments, and recurring phrases. It also notes that calculating the gate requires the retrieved key, so observing a low gate after retrieval does not automatically avoid the memory read.',
    significance:
      'Skipping retrieval would require a separate usefulness predictor that acts before the read. Such a predictor introduces a different implementation and accuracy question; it is not a free consequence of existing gate values.',
    benchmarkContext:
      'The published examples were selected for interest rather than gate strength. Neither those examples nor strong gates establish cache hotness. Gate-based interpretation, storage placement, and serving performance should therefore remain separate measurements when evaluating Engram.',
    relatedTerms: ['engram', 'cache-hotness', 'n-gram-embedding', 'sparse-embedding-lookup'],
    articleSlugs: [ENGRAM],
  },
  {
    slug: 'inference-time-ablation',
    term: 'Inference-time ablation',
    category: 'Model architecture',
    plainEnglish:
      'An inference-time ablation disables part of an already trained model to measure how the model depends on that part.',
    definition:
      'Inference-time ablation changes or removes a component during evaluation without retraining the model to adapt to that change.',
    explanation:
      'Suppressing Engram changes downstream features and expert choices in a model trained to use the memory. The resulting loss therefore measures dependence under a training-inference mismatch, not the quality difference between independently trained models with and without Engram.',
    significance:
      'Different tasks and evaluation procedures can respond differently. The article reports worse token likelihood across evaluated domains while GSM8K accuracy remains within measured run-to-run variation. A single unchanged score cannot establish that the removed component is generally unnecessary.',
    benchmarkContext:
      'The CRUXEval experiment separately tests natural rerouting and fixed original expert choices under teacher forcing. It also evaluates removing Engram during prefill, decode, or both, keeping those interventions distinct from storage-tier changes that retain the memory.',
    relatedTerms: ['engram', 'teacher-forcing', 'prefill', 'decode'],
    articleSlugs: [ENGRAM],
  },
  {
    slug: 'teacher-forcing',
    term: 'Teacher forcing',
    category: 'Model architecture',
    plainEnglish:
      'Teacher forcing supplies the reference token history so different model variants are scored on the same continuation.',
    definition:
      'Teacher forcing conditions a model on reference tokens rather than its own sampled outputs, allowing token-level losses to be compared along a fixed sequence.',
    explanation:
      'The article uses a teacher-forced CRUXEval experiment to hold tokens constant while changing Engram and expert routing. This separates changes in reference-answer likelihood from differences caused by models generating different continuations.',
    significance:
      'Teacher-forced loss and free-generation task accuracy are different measurements. Fixed token histories help isolate an intervention, but they do not measure the entire behavior of a model choosing and extending its own answers.',
    benchmarkContext:
      'Removing Engram raises answer loss from 0.2848 to 0.3093 bits/token; forcing the ablated model to retain the original expert choices raises it further to 0.3375. These results support partial compensation through rerouting in that experiment, not a universal division between memory and reasoning.',
    relatedTerms: ['inference-time-ablation', 'engram', 'mixture-of-experts', 'decode'],
    articleSlugs: [ENGRAM],
  },
] as const satisfies readonly GlossaryEntry[];

export type GlossaryPreview = Pick<
  GlossaryEntry,
  'slug' | 'term' | 'abbreviation' | 'aliases' | 'category' | 'plainEnglish' | 'definition'
>;

const entriesBySlug: Readonly<Record<string, GlossaryEntry>> = Object.fromEntries(
  entries.map((entry) => [entry.slug, entry]),
);

export function getAllGlossaryEntries(): readonly GlossaryEntry[] {
  return entries;
}

export function getGlossaryEntry(slug: string): GlossaryEntry | undefined {
  return entriesBySlug[slug];
}

export function getRelatedGlossaryEntries(entry: GlossaryEntry): GlossaryEntry[] {
  return entry.relatedTerms.flatMap((slug) => {
    const related = entriesBySlug[slug];
    return related ? [related] : [];
  });
}

export function getAdjacentGlossaryEntries(slug: string): {
  previous: GlossaryEntry | null;
  next: GlossaryEntry | null;
} {
  const sorted = entries.toSorted((a, b) => a.term.localeCompare(b.term));
  const index = sorted.findIndex((entry) => entry.slug === slug);
  if (index === -1) return { previous: null, next: null };
  return {
    previous: sorted[index - 1] ?? null,
    next: sorted[index + 1] ?? null,
  };
}
