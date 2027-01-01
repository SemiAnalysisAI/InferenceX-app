export const METRIC_HELP = {
  en: {
    stage:
      'Profiling shows the measured run. Warmup shows the requests used to prepare the server before measurement.',
    source:
      'Service counts each prompt once. Do not add prefill and decode totals: both stages can report the same prompt when they transfer KV cache.',
    worker:
      'A worker shows one reporting source. A role total sums the workers in that stage, so do not add it to individual workers.',
    coverage:
      'The first number counts sources reporting that stage. The second is the configured worker count; matching counts do not prove the counters cover the same requests.',
    verification:
      'We check server token counts against completed profiling requests. Even when the totals agree, overlapping worker samples can prevent a reliable rate for each interval.',
    queue:
      'Running and waiting are counts of tasks on each reporting worker. A single client request can have tasks on several workers at once.',
    completed:
      'The client counts each request at its recorded end time and skips cancellations. Switching workers does not change this count.',
    kv: 'Chip usage averages reporting ranks. HiCache divides used host KV space by capacity on ranks reporting both. TokenSpeed counts occupied host blocks, including cached prefixes it can evict. TensorRT-LLM and ATOM report host utilization directly. Missing ranks are excluded.',
    prefix:
      'The chart uses valid hit rates or matched hit and prompt counts over a rolling window of 50 samples. The profiling total covers the full measured phase and can differ.',
    omitted:
      'The count covers the full trace, including warmup. We exclude invalid hit rates instead of treating them as zero.',
    throughput:
      'Input and decode show tokens per second for the selected source. Worker totals can count transferred prompts again, so use Service to compare with the client.',
    shares:
      'Each share is the running total for that source divided by all classified prompt tokens so far. A combined hit does not tell us where the cache was stored.',
    unique:
      'The chart adds newly computed prompt tokens over time. When only input and cache counters are available, it subtracts cache hits from input.',
    inflight:
      'The client estimates active input tokens from requests in progress, counting the longest active prompt per conversation. The reference line shows measured KV capacity when available.',
    window:
      'Client requests and server samples can start or stop at different times. The chart shows the recorded intervals without filling missing time with zeros.',
    partial:
      'Only the endpoints that reported data contribute to these charts. Their gauges can still be useful even when the capture cannot establish service throughput.',
  },
  zh: {
    stage: 'profiling 显示正式测量阶段，warmup 显示测量前用于预热服务器的请求。',
    source:
      '服务指标中每条 prompt 只计一次。传输 KV cache 时，预填充端和解码端可能都会统计同一条 prompt，因此不要把两个阶段的合计相加。',
    worker:
      '单个 worker 只显示一个数据源。阶段合计已包含该阶段的各个 worker，不要再与单个 worker 的数值相加。',
    coverage:
      '前一个数字是该阶段上报数据的端点数，后一个是配置的 worker 数。两者相等也不能证明各计数器覆盖的是同一批请求。',
    verification:
      '我们用 profiling 阶段已完成的请求核对服务端 token 总数。即使总数一致，各 worker 的采样也可能重叠，导致无法核实每个区间的吞吐率。',
    queue:
      '运行中和等待中分别统计各个上报数据的 worker 上的任务数。一个客户端请求可能同时在多个 worker 上产生任务。',
    completed: '客户端按记录的结束时间累计请求数，跳过已取消的请求。切换 worker 不会改变这个数值。',
    kv: '芯片利用率取已上报数据的 rank 的平均值。HiCache 只统计同时上报主机 KV cache 用量和容量的 rank，用总用量除以总容量。TokenSpeed 统计已占用的主机 block，包括可淘汰的 prefix cache。TensorRT-LLM 和 ATOM 直接上报主机利用率。未上报的 rank 不参与计算。',
    prefix:
      '图表按 50 个采样点的滚动窗口计算，使用有效命中率或配对的命中量和 prompt token 数。profiling 汇总值覆盖整个测量阶段，可能与曲线不同。',
    omitted: '排除数按完整 trace 统计，包含 warmup。无效命中率会被排除，不按零计算。',
    throughput:
      '输入和解码曲线显示所选数据源每秒处理的 token 数。worker 汇总值可能重复统计传输的 prompt，与客户端比较时请使用服务指标。',
    shares:
      '各来源的占比是该来源累计的 prompt token 数除以截至当前已分类的 prompt token 总数。综合命中量无法说明缓存存放在哪一层。',
    unique: '曲线累计新计算的 prompt token 数。只有输入和命中计数时，用输入量减去缓存命中量。',
    inflight:
      '客户端按每个会话中正在处理的最长 prompt 估算在途输入 token 数。有实测 KV 容量时，图中会显示对应的参考线。',
    window:
      '客户端请求与服务端采样的起止时间可能不同。图表只显示已记录的区间，不会用零填补缺失时段。',
    partial:
      '这些图表只统计上报数据的端点。即使采集结果不足以核实服务吞吐率，仍可查看这些端点的实测值。',
  },
} as const;
