import { acceleratorTranslations } from './glossary-accelerators-zh';
import {
  GLOSSARY_CATEGORIES,
  type GlossaryCategory,
  type GlossaryEntry,
  getAllGlossaryEntries,
} from './glossary';

export const GLOSSARY_CATEGORY_LABELS_ZH: Readonly<Record<GlossaryCategory, string>> = {
  'Benchmark metrics': '基准指标',
  Serving: '推理服务',
  'Agentic inference': '智能体推理',
  Parallelism: '并行策略',
  Hardware: '硬件',
  'Numerical precision': '数值精度',
  'Model architecture': '模型架构',
  Software: '软件栈',
};

export type GlossaryTranslation = Pick<
  GlossaryEntry,
  | 'term'
  | 'aliases'
  | 'expansion'
  | 'plainEnglish'
  | 'definition'
  | 'explanation'
  | 'significance'
  | 'benchmarkContext'
  | 'measurement'
  | 'figure'
>;

const translations: Readonly<Record<string, GlossaryTranslation>> = {
  ...acceleratorTranslations,
  'decode-megakernel': {
    term: 'Decode megakernel',
    aliases: ['megakernel', '整模型融合 kernel', 'MonoKernel'],
    plainEnglish:
      'Decode megakernel 把多个模型层中的操作合并为长时间运行的设备程序，减少 launch 间隙，并让权重传输与计算重叠。',
    definition:
      'Decode megakernel 跨算子或跨层融合模型前向计算中的较大部分，显式安排计算、数据搬运，有时也包括集合通信。',
    explanation:
      '常规执行会分别为注意力、投影、专家路由等操作启动许多 kernel。Megakernel 可以在计算当前层时预取下一层权重。不同实现的融合范围不同；这个名称并不保证所有算子、通信步骤或请求都在一次 launch 中完成。引擎调度和前缀缓存管理仍可位于融合后的前向路径之外。',
    significance:
      '低并发时，短算子之间的 launch 间隙可能让加速器空闲。减少这些间隙能提高交互速度，但长上下文注意力、prefill、缓存传输和高并发吞吐量仍需单独测量。',
    benchmarkContext:
      '2026 年 11 月的 TPU AgentX 文章介绍了 SGLang、vLLM 的 megakernel 路径和 AMD 的 MonoKernel。Inferact 将融合前向路径接入 vLLM 的调度及 KV 传输系统；这些结果不意味着整个推理服务只有一个 kernel。',
  },
  'kernel-launch-overhead': {
    term: 'Kernel launch 开销',
    aliases: [
      'kernel launch overhead',
      'launch latency',
      'kernel 派发开销',
      'launch-bound execution',
    ],
    plainEnglish:
      'Kernel launch 开销是向设备派发操作所需的工作；算子很短时，派发间隙可能占据 decode 步骤中的相当一部分时间。',
    definition:
      'Kernel launch 开销包括主机和运行时提交设备任务的成本，以及派发过程在有效设备操作之间引入的延迟。',
    explanation:
      'CPU 侧的 launch 耗时不直接等于加速器空闲时间，因为派发与执行可能重叠。时间线需要区分提交工作、同步、依赖停顿和实际的设备空闲间隙。图重放与融合减少的是不同部分的开销，两者都不会免去启动任务的需要，也不会让内存传输和集合通信变得免费。',
    significance:
      '低 batch decode 即使运行在峰值算力很高的设备上，也可能受 launch 限制。仅凭 launch 数量不能推导加速比：剩余 kernel 可能更慢，关键路径也可能转移到内存或通信。',
    benchmarkContext:
      'TPU 文章对比了常规 decode 与 megakernel，并引用 AMD 减少 launch 次数的结果。该次数和加速比属于指定模型与测试配置，不能据此建立 launch 数量与每秒 token 数之间的通用换算关系。',
  },
  'decode-context-parallelism': {
    term: 'Decode 上下文并行',
    aliases: ['DCP', 'decode context parallelism', 'KV 序列切分'],
    plainEnglish:
      'Decode 上下文并行把一条序列的 KV cache 分散到多个 rank，每个 rank 读取部分历史，再合并各自的注意力结果。',
    definition:
      'Decode 上下文并行沿序列维度切分注意力 KV 状态，并跨参与 rank 合并局部注意力输出及其归一化统计量。',
    explanation:
      '当张量并行的 rank 数超过可独立切分的 KV head 数时，这种方式能减少 KV 重复存储，对 MLA 的共享 latent cache 尤其有用。每个 rank 对自己的 token 分片计算注意力，再通过数值正确的归并得到完整结果。名称反映常见优化目标，并非限定只能用于 decode；实现也可以在 prefill 中使用同一套分片缓存。',
    significance:
      '切分能增加有效 KV 容量并分摊缓存读取，但也带来通信与归并开销。最合适的并行度取决于上下文长度、注意力结构、拓扑，以及引擎支持的张量并行和 prefill 上下文并行组合。',
    benchmarkContext:
      'TPU AgentX 文章介绍了 GLM 和 Kimi K3 的 DCP。K3 在 prefill 阶段也采用分片布局，因此不能看到 DCP 标签就认定 prefill 缓存在各 rank 上完整复制。应比较实际 rank 分组与缓存布局，而不只看缩写。',
  },
  'prefill-context-parallelism': {
    term: 'Prefill 上下文并行',
    aliases: ['PCP', 'prefill context parallelism', 'prefill 序列切分'],
    plainEnglish:
      'Prefill 上下文并行把长 prompt 的新增 token 计算分给多个 rank，不让一个加速器独自处理整条 prompt。',
    definition:
      'Prefill 上下文并行把 prompt 的 query-token 计算分配到多个 rank，并交换保持模型注意力语义所需的 key 和 value。',
    explanation:
      '一种实现让每个 rank 持有一段 query，并 gather 所需的 key 和 value；另一种让 KV 分块循环传递，避免每个 rank 都保存完整历史。因果注意力中，靠后的 query 能看到更多 token，因此还需要均衡负载。PCP 的计算分工与 DCP 的 KV 存储分工有关，但并不相同，可用组合随引擎和模型而变。',
    significance:
      'PCP 可以缩短长 prompt 的处理时间，但额外通信、权重复制或不同并行布局也可能占用原本留给 KV 状态的容量。Prefill 延迟最低的方案，不一定是端到端推理服务的最佳配置。',
    benchmarkContext:
      'TPU 文章的 Kimi K3 部分解释了为何该配置在 prefill 中选择 DCP 分片缓存，而没有采用另一种 PCP 配置。这是具体配置下的内存取舍，不是 PCP 与 DCP 永远不能组合使用的规则。',
  },
  'attention-head-dimension': {
    term: '注意力 head dimension',
    aliases: ['attention head dimension', 'head dimension', 'head_dim', 'head dim', '注意力头维度'],
    plainEnglish:
      '注意力 head dimension 是每个注意力头使用的向量宽度，会影响计算量、缓存占用，以及它与加速器矩阵 tile 的匹配程度。',
    definition:
      '注意力 head dimension 是每个头的 query、key 或 value 表示的特征宽度；并非所有架构中这几个宽度都相等。',
    explanation:
      '矩阵引擎按固定 tile 形状计算，kernel 可以通过 padding、打包或改变布局来适配注意力维度。因此，同一个小于矩阵阵列宽度的 head，在一种布局中可能浪费计算，在另一种映射中却能更充分地利用阵列。Head 数、序列长度、精度、切分方式，以及 query-key 与 value 各自的维度都会影响实际利用率。',
    significance:
      '有利于模型质量或 GPU kernel 的维度，在 TPU 上可能需要不同布局。用 head dimension 除以阵列宽度，不能通用地估计整模型吞吐量，甚至不能概括所有注意力矩阵乘法的利用率。',
    benchmarkContext:
      'TPU AgentX 文章讨论了 Muse Spark Open 的 head dimension 64，以及模型形状与 TPU 矩阵硬件的匹配。应结合具体 kernel 和布局理解这一例子，不应把维度比直接当作整模型的性能预测。',
  },
  hicache: {
    term: 'HiCache',
    expansion: '分层 KV 缓存',
    aliases: ['SGLang HiCache', 'hierarchical KV cache', '分层 KV cache'],
    plainEnglish:
      'HiCache 把 SGLang 的前缀缓存扩展到加速器内存之外，在主机内存和可选的存储后端中保留可复用的注意力状态。',
    definition:
      'HiCache 是 SGLang 的分层 KV-cache 系统，将基于 radix 的前缀复用扩展到加速器内存、实例私有的主机内存及可选的存储层。',
    explanation:
      '该系统记录缓存状态所在的层级，并管理加载、预取与回写。命中主机内存后，仍需把状态传入设备才能用于计算。主机内存属于单个推理实例；跨实例复用需要配置具有相应共享范围的存储后端。具体传输实现和可支持的模型状态取决于服务栈。',
    significance:
      '保留更多前缀可减少长多轮负载中的重复 prefill，但缓存命中能否缩短服务时间，还取决于传输延迟、带宽和驱逐策略。高命中率本身不能证明端到端延迟更低。',
    benchmarkContext:
      'TPU 文章介绍了 Muse Spark Open 在高并发下通过 TPU-Sync 使用 SGLang HiCache 进行主机 DRAM offload 的配置。这一实测配置并不意味着所有 HiCache 后端或配置都支持相同的加速器与模型组合。',
  },
  'decode-admission-control': {
    term: 'Decode 准入控制',
    aliases: ['decode admission control', 'decode 并发上限', 'decode 请求限制'],
    plainEnglish:
      'Decode 准入控制限制进入 decode worker 的请求数，在已接纳请求的生成速度与排队请求的等待时间之间取舍。',
    definition:
      'Decode 准入控制决定何时允许请求占用 decode worker 的活跃处理容量，通常依据请求数或资源上限。',
    explanation:
      '请求可能在路由器或引擎中等待，直到合适的 worker 有空位。较低上限可减小活跃 batch、提高单用户生成速度；较高上限则可能借助批处理提高吞吐量。队列所在位置决定等待时间计入哪个延迟区间。路由器的准入上限与客户端并发量不同，也不等于物理 KV 内存上限。',
    significance:
      '请求在 worker 外排队时，即使 decode 曲线很快，首 token 仍可能很慢。应在相同到达负载下，结合排队、TTFT、端到端延迟和完成的工作量评估准入策略。',
    benchmarkContext:
      'TPU 文章中的 llm-d Qwen3.5 对比调整了每个 decode 主机可接纳的请求数，并明确讨论由此产生的 TTFT 与端到端取舍。因此，decode 最快的点不应被当作完整响应最快的点。',
  },
  'kv-cache-affinity': {
    term: 'KV-cache 亲和性',
    aliases: [
      'KV-cache affinity',
      'cache affinity',
      'session affinity',
      'rank-aware routing',
      '会话亲和性',
    ],
    plainEnglish:
      'KV-cache 亲和性让相关请求回到已经保存其前缀的 worker 或 rank，减少不必要的缓存传输或重复 prefill。',
    definition:
      'KV-cache 亲和性是一种路由偏好，让请求复用的状态与被选中处理请求的 worker 或 rank 尽量保持局部性。',
    explanation:
      '一台主机可以包含多个数据并行 rank，各自持有独立缓存，因此只选对主机仍可能无法命中所需前缀。策略可以追踪前缀位置，或让会话继续使用原 worker；当该 worker 满载或不可用时，仍允许改派。亲和性是一种偏好，并不保证状态未被驱逐。',
    significance:
      '局部性可以提高缓存复用，却也可能让负载集中于少数 worker。调度器需要权衡省下的计算或传输与排队、容量及故障切换成本。会话亲和性与一般的前缀感知路由有所重叠，但不是完全相同的策略。',
    benchmarkContext:
      'TPU Qwen3.5 文章将 decode 缓存命中率提升归因于路由到准确的数据并行 rank，也描述了在 decode 主机未满时保持会话绑定的策略，说明缓存局部性与准入控制相互关联。',
  },
  'open-loop-benchmark': {
    term: '开环基准测试',
    aliases: ['open-loop benchmark', '开环负载测试', '按到达时间驱动的负载'],
    plainEnglish:
      '开环基准测试按预定规则发送新请求，不等待先前请求完成，因此能观察请求到达速度超过服务能力时的表现。',
    definition:
      '开环基准测试根据外部设定的速率或时间戳序列安排请求到达，而不是等待每个客户端的上一条响应。',
    explanation:
      '请求可以等间隔到达，也可以按概率分布生成，或按记录的时间戳回放。服务变慢时，外部负载仍可持续到达，队列随之增长。客户端并发上限或背压可能阻止请求按计划发出，因此必须区分目标速率与实际发送速率。',
    significance:
      '闭环客户端会在响应变慢时减少发送请求，可能掩盖过载；开环测试能暴露这类排队问题。结果不仅取决于平均速率，还取决于到达流量的突发程度和测量窗口长度。',
    benchmarkContext:
      'AgentX 使用存在依赖关系的闭环智能体会话。其客户端并发量不等于开环请求速率；比较两种负载模型前，应先说明各自的请求到达规则。',
  },
  'request-rate': {
    term: '请求到达速率',
    aliases: ['request rate', 'arrival rate', 'RPS', '每秒请求数'],
    plainEnglish:
      '请求到达速率描述新请求进入系统的速度，不是正在运行的请求数，也不是已经完成的请求数。',
    definition: '请求到达速率是单位时间内提交或发出的新请求数量，通常以每秒请求数表示。',
    explanation:
      '配置中的目标速率、客户端实际发送速率和服务器观察到的到达速率可能不同。网络延迟、客户端限制和背压都会影响请求投递。相同的平均速率既可能对应平稳流量，也可能包含短时突发；不同的 prompt 长度也会带来不同的工作量。',
    significance:
      '到达速率描述需求，请求吞吐量描述完成速度。如果需求持续超过处理能力，请求就会积压、失败或超时。只看完成吞吐量，会漏掉过载及其造成的延迟。',
    benchmarkContext:
      '应结合序列长度、并发量和到达模型理解负载。AgentX 的客户端数量表示活跃会话数，各会话的请求受前序响应和工具等待影响，并不对应固定的每秒请求数。',
    measurement: { label: '常用单位', value: '每秒请求数（requests/s）' },
  },
  'request-throughput': {
    term: '请求吞吐量',
    aliases: ['request throughput', '请求完成速率', '每秒完成请求数'],
    plainEnglish:
      '请求吞吐量统计每秒完成多少个请求，token 吞吐量则统计同一时间内系统生成了多少文本。',
    definition: '请求吞吐量是指定测量窗口内成功完成的请求数除以该窗口的持续时间。',
    explanation:
      '短响应和长响应都各算一个完成请求。因此，即使 token 吞吐量相近，请求组成变化也会改变完成速率。应说明失败、超时、warmup 以及跨越测量边界的请求如何计数，不同窗口规则会改变结果。',
    significance:
      '更高的完成速率可能只是因为请求更短，并不一定说明系统更快；它也不能证明完成的请求满足延迟目标。有效吞吐量会进一步要求被计入的工作满足明确的服务水平条件。',
    benchmarkContext:
      'InferenceX 吞吐量曲线主要比较 token 速率，坐标轴会标明所选归一化方式。不要把每秒 token 数改称每秒请求数，也不要把已完成的 AgentX 请求数当作已完成的智能体会话数。',
    measurement: { label: '计算关系', value: '请求吞吐量 = 成功完成的请求数 / 测量时长（秒）' },
  },
  'request-queue-depth': {
    term: '请求队列深度',
    aliases: ['request queue depth', '等待请求数', '待处理请求数', '调度队列'],
    plainEnglish:
      '队列深度统计等待服务的请求数；即使加速器一直在生成 token，等待队列也可能持续增长。',
    definition: '请求队列深度是某一时刻在指定调度或准入边界等待处理的请求数量。',
    explanation:
      '前端、路由器和推理引擎可能各自维护队列。服务器导出的等待请求数仅描述其自身边界，不代表客户端所有未完成请求。请求可能在等待计算资源、可用 KV cache 块或合适的 batch。采样得到的队列深度是瞬时数量，不是等待时长。',
    significance:
      '队列增长可以解释 prefill kernel 速度未变时 TTFT 为何升高。短时尖峰可能来自子智能体突发请求，持续增长则可能意味着到达速率超过系统接纳工作的能力。',
    benchmarkContext:
      'AgentX 数据点详情会在有数据时展示请求队列深度。应同时查看运行中的请求数、KV cache 利用率和吞吐量；跨服务栈比较前，先确认指标由哪个引擎导出。',
    measurement: { label: '常用单位', value: '采样边界处的等待请求数' },
  },
  'queueing-latency': {
    term: '排队延迟',
    aliases: ['queueing latency', 'queue latency', '排队时间', '调度等待时间'],
    plainEnglish: '排队延迟是请求等待可用资源、尚未被服务系统调度执行的时间。',
    definition: '排队延迟衡量请求进入指定准入或调度队列后，直到被选中执行之前的等待时长。',
    explanation:
      '前端等待、引擎准入以及后续调度停顿可能采用不同的计时边界，引用指标时应说明它覆盖哪个区间。客户端观察到的 TTFT 还包含网络传输、prompt 处理和首个 token 的生成时间，因此不能单靠 TTFT 分离出排队时间。',
    significance:
      '接近饱和时，即使 kernel 运行速度不变，等待也可能成为响应延迟的主要来源。加速 prefill 不一定能解决队列过载；准入策略、请求组成和可用容量同样影响等待时间。',
    benchmarkContext:
      '分析不同并发点的 TTFT 变化时，应结合队列深度及可用的服务端计时指标。不能从客户端 TTFT 中减去一个无关的 prefill 估计值，就把余下部分报告为实测排队延迟。',
    measurement: { label: '常用单位', value: '排队等待的毫秒数或秒数' },
  },
  'kv-working-set': {
    term: 'KV 工作集',
    aliases: ['KV working set', 'KV cache 工作集', '活跃 KV 占用'],
    plainEnglish: 'KV 工作集是在特定时间段内，活跃请求和复用前缀需要使用的注意力状态。',
    definition: 'KV 工作集是工作负载在指定时间段和存储层级内使用的一组注意力 key、value 状态。',
    explanation:
      '其大小取决于上下文长度、并发序列数、共享前缀、缓存精度和模型架构。统计实际驻留内存时，共享块不应按请求数重复计入。已分配的缓存容量还可能包含空闲块，或暂时不属于当前工作集的保留前缀。',
    significance:
      '当频繁复用的状态无法全部放入加速器内存时，系统必须传输、驱逐或重新计算这些状态。因此，即使模型权重仍有充足空间，并发增加也可能造成延迟突变。',
    benchmarkContext:
      'AgentX 的长会话和重叠分支会给 KV 工作集带来压力。比较吞吐量时应同时查看缓存容量及 offload 策略；仅凭加速器内存总量，无法判断一套配置能保留多少有用状态。',
  },
  'kv-cache-eviction': {
    term: 'KV cache 驱逐',
    aliases: ['KV cache eviction', '前缀驱逐', '缓存替换'],
    plainEnglish: 'KV cache 驱逐会从某一缓存层移除保留的注意力状态，把空间交给其他工作使用。',
    definition: 'KV cache 驱逐按替换策略回收不再保留于某一存储层的注意力状态块。',
    explanation:
      '前缀缓存可以丢弃非活跃块，同时保护运行中请求仍在引用的块。替换策略可依据最近访问时间、复用情况和前缀结构。移除加速器上的副本不一定意味着所有副本都已丢失；更低层缓存可能仍保留状态，供之后重新加载。',
    significance:
      '如果刚被驱逐的前缀很快再次使用，系统就要支付传输或重算成本。因此，缓存占用率高并不能说明有用状态被有效保留。命中率、复用间隔和工作负载的分支结构有助于解释实际代价。',
    benchmarkContext:
      'AgentX 的工具等待和子智能体突发会产生不同的缓存保留需求。应区分非活跃前缀驱逐与执行中请求的抢占，也应区分丢弃状态与将状态 offload 到其他存储层。',
  },
  preemption: {
    term: '请求抢占',
    aliases: ['request preemption', 'preemption', '请求重算', '调度抢占'],
    plainEnglish:
      '抢占会暂停执行中的请求，让其他工作使用资源；被暂停的请求恢复前，有时需要重建注意力状态。',
    definition:
      '请求抢占会暂停已调度的请求，并回收其他请求需要的资源；暂停的工作随后按引擎策略恢复。',
    explanation:
      'KV cache 空间不足时，服务引擎可能被迫停止已经开始生成的序列。继续执行前，引擎可能重新计算被丢弃的状态，或恢复之前保存的状态。这与驱逐未使用的前缀不同：即使已经输出的 token 仍然有效，活跃请求也会因暂停而延后完成。',
    significance:
      '反复抢占会增加工作量，并造成较长的响应停顿。重算期间加速器利用率高，不代表有效输出也保持相同速率。结合抢占次数和请求延迟，可以识别这一性能问题。',
    benchmarkContext:
      '并发扫描中交互性或吞吐量突然下降时，应查看引擎遥测和日志。不要假设所有服务栈都导出相同的抢占计数，也不能仅凭 KV cache 利用率高就断言发生了抢占。',
  },
  'acceptance-rate': {
    term: '草稿接受率',
    aliases: ['draft acceptance rate', 'acceptance rate', '投机接受率', '草稿接受比例'],
    plainEnglish:
      '草稿接受率是通过验证的 token 占所提议 token 的比例，不是每次验证输出的 token 数。',
    definition: '草稿接受率是指定样本中被接受的草稿 token 数除以所提议的草稿 token 总数。',
    explanation:
      '接受率是无量纲比例，通常写成百分比；接受长度则统计每次验证的 token 数。草稿长度固定且计数口径一致时，平均接受的草稿长度等于草稿长度乘以接受率。部分引擎会把目标模型额外生成的 token 计入长度，必须另行说明这一口径。',
    significance:
      '草稿长度不同时，相同接受率可以对应不同的接受 token 数。接受率和接受长度都不能单独决定加速比；草稿生成、验证成本、批处理方式以及被拒绝的工作同样重要。',
    benchmarkContext:
      'AgentX 对合成回放使用外部校准的接受行为。比较两组数值前，应核对草稿长度、speculator、计数口径，以及采用强制接受设置还是自然验证结果。',
    measurement: {
      label: '计算关系',
      value: '草稿接受率 = 被接受的草稿 token 数 / 所提议的草稿 token 数',
    },
  },
  'inter-chunk-latency': {
    term: '流式 chunk 间延迟',
    aliases: ['inter-chunk latency', 'ICL', '流式消息间隔', 'chunk 到达间隔'],
    plainEnglish: '流式 chunk 间延迟衡量相邻消息到达客户端之间的停顿；一条消息可能包含多个 token。',
    definition: '流式 chunk 间延迟是客户端收到相邻两条符合统计条件的响应 chunk 之间的时间差。',
    explanation:
      '服务器可能把多个已生成 token 缓冲到同一个 chunk，尤其是在投机解码或设置流式发送间隔时。因此，chunk 到达间隔不同于按 token 数归一化的解码延迟。即使平均 TPOT 很低，用户仍可能看到文本成批出现，中间夹着较长停顿。',
    significance:
      'chunk 计时描述客户端看到的输出平滑程度，既受服务端调度影响，也包含缓冲与传输的效果。chunk 间隔的分位数和逐请求平均 token 延迟的分位数对应不同样本，不能使用同一个指标名称。',
    benchmarkContext:
      '应把基于 chunk 的计时与所选 InferenceX 交互性指标分开。比较不同引擎或投机配置的流式结果前，先检查基准客户端对内容 chunk 的筛选规则和 token 计数口径。',
    measurement: {
      label: '计算关系',
      value: 'chunk 间隔 = 当前 chunk 到达时间 - 前一 chunk 到达时间',
    },
  },
  engram: {
    term: 'Engram',
    aliases: ['Engram 条件记忆'],
    plainEnglish:
      'Engram 直接检索重复 token 模式对应的已学习向量，减少模型逐层重建这些模式的工作。',
    definition:
      'Engram 是一种可学习的条件记忆机制，在单 token embedding 之外增加多 token 查表，并把取回的特征融入模型计算。',
    explanation:
      '查表地址取决于 token ID，而非中间隐藏状态。因此，运行时可以在到达 Engram 层之前确定所需行，并让检索与前面层的计算重叠。取回的特征会影响下游层及专家选择。',
    significance:
      '稀疏访问使大型参数表具备 offload 到 DRAM 的条件。在推理时移除表会改变已经训练好的模型，因此消融不能代替对分别训练、质量匹配的架构进行比较。',
    benchmarkContext:
      '文章中的 DeepSeek-V4.1-Flash 配置约有 189 GiB 的 Engram 内存占用。DRAM 与 SSD 对比保留了 Engram 功能，只改变服务路径；消融实验回答的则是另一类模型质量问题。Huawei profile 讨论了在第 0 层计算期间，根据 token ID 获取 Engram 数据。DRAM 传输能被隐藏的结果依赖这一调度；较慢的 PCIe SSD 路径可能暴露传输延迟，无法保持相同步骤耗时。',
  },
  'n-gram-embedding': {
    term: 'N-gram embedding',
    aliases: ['多 token embedding'],
    plainEnglish: 'N-gram embedding 为一小段 token 序列提供可直接查表获取的已学习向量。',
    definition:
      'N-gram embedding 将由 n 个 token 组成的局部序列映射为已学习的向量特征，把可表示的模式从单个 token 扩展到多个 token。',
    explanation:
      '重复出现的人名、代码片段和常见表述都可能触发这种查表。文章通过 Engram gate 分数检查示例，但按有趣程度选取，并未将其视为具有代表性的记忆使用排名。',
    significance:
      '局部 token 模式允许在隐藏状态计算完成前确定地址，因此支持 prefetch 和稀疏参数 offload；但这并不证明每次取回的特征在每次出现时都有用。',
    benchmarkContext:
      'Gate 扫描无法确定某类模式在训练中出现的频率，也不能计算其占用的表容量。较高 gate 分数同样不等于高访问频率，不能单凭它决定应缓存哪些行。',
  },
  'conditional-memory': {
    term: '条件记忆',
    aliases: ['conditional memory'],
    plainEnglish: '条件记忆根据输入选择相应条目，仅提供本次计算需要的已学习信息。',
    definition:
      '条件记忆是一种模型机制：根据输入检索已学习记忆参数的一部分，而不是每处理一个 token 都访问整张记忆表。',
    explanation:
      '文章讨论的 Engram 设计由 token 模式决定行地址，再由 gate 控制取回特征的贡献。记忆参数属于已学习的模型数据，与 KV cache 保存的请求相关注意力状态不同。',
    significance:
      '记忆表的总大小可以远大于单 token 实际读取的字节数。因此，决定存放层级时，需要分别评估容量要求与每 token 访问流量，不能把两者混为一谈。',
    benchmarkContext:
      '文章中的 Engram 表很大，但模型每处理一个 token 位置只需约 12.4 KiB 的行数据。这种稀疏性支持尝试 offload，并不保证任意 CPU 或 SSD 实现都能改善服务成本。',
  },
  'embedding-table': {
    term: 'Embedding 表',
    aliases: ['embedding table', '嵌入表'],
    plainEnglish: 'Embedding 表按行保存已学习向量，模型根据输入产生的标识符检索对应行。',
    definition:
      'Embedding 表是一组用离散标识符索引的已学习向量参数，索引可以是 token ID，也可以来自多个 token 构成的模式。',
    explanation:
      '查表只选择部分行，无需与整张表相乘。Engram 在普通 token embedding 之上增加多 token 查表。表必须占用存储容量，但稀疏访问允许它与频繁使用的稠密权重放在不同层级。',
    significance:
      '表容量、实际读取字节数以及获取这些字节的成本是不同量。只要服务路径能高效访问较慢层级中的行，大表就不一定必须驻留在加速器显存。',
    benchmarkContext:
      '文章将同一 Engram 表分别放入 HBM、固定页 DRAM 或 SSD 支持的内存映射。比较涵盖协调和传输成本的完整服务配置，而不是仅凭表大小预测吞吐量。',
  },
  'parameter-offloading': {
    term: '参数 offloading',
    aliases: ['parameter offloading', '模型权重 offload', 'Engram offloading'],
    plainEnglish: '参数 offloading 把已学习的模型数据放到加速器显存之外，只获取计算需要的部分。',
    definition:
      '参数 offloading 将已学习的模型参数存储在主机 DRAM 或 SSD 等较低层级中，再由加速器访问推理所需的数据。',
    explanation:
      'Engram 的行地址由 token ID 决定，适合按行稀疏检索。它与 KV cache offloading 不同，后者搬运的是特定请求生成的注意力状态。两者可能竞争同一存储层级，也可能为彼此释放容量。',
    significance:
      '把参数移出 HBM 可以为 KV cache 腾出空间，或减少每个副本需要的 GPU 数量。但收益必须超过访问成本，并取决于 kernel、互连、内存分配以及工作负载。',
    benchmarkContext:
      '文章报告 B300 的 DRAM offload 配置从 TP4 改为 TP2 后，Pareto 曲线最多改善 1.6x。未经优化的 B200 SSD 路径却落后于 DRAM，说明存储便宜并不直接意味着每 token 成本更低。',
  },
  'sparse-embedding-lookup': {
    term: '稀疏 embedding 查表',
    aliases: ['sparse embedding lookup'],
    plainEnglish: '稀疏查表只读取选中的少量 embedding 行，不读取整张参数表。',
    definition:
      '稀疏 embedding 查表根据输入相关的索引集合，只取回被选中的行，因此每 token 访问的数据量可以远小于表的总容量。',
    explanation:
      '文章中的 Engram 配置在两个层上分别请求 24 行。整个模型每处理一个 token 位置约读取 12.4 KiB；分布到四个 GPU 时，每 GPU 约为 3.1 KiB。',
    significance:
      '稀疏流量使 offload 具备可行性，但也带来不规则访存。行选择、反量化、传输开销和数据复用共同决定较慢层级能否及时供数，避免拖延模型其余部分。',
    benchmarkContext:
      '将 Engram 表放回 HBM 只会加速稀疏查表，并不直接加速 decoder 计算或通信。因此文章比较完整 AgentX 服务曲线，而没有假定查表提速必然按同样比例改善端到端性能。',
  },
  'embedding-prefetch': {
    term: 'Embedding prefetch',
    aliases: ['Engram prefetch', '行预取'],
    plainEnglish: 'Embedding prefetch 在前面层仍在计算时，就开始取回后续层将要使用的行。',
    definition:
      'Embedding prefetch 提前检索指定 embedding 行，使内存访问与使用这些数据之前的模型计算重叠。',
    explanation:
      'Engram 行地址取决于 token ID，而不是隐藏状态。只要 ID 已经可用，运行时就能确定所需行，无需等中间各层执行完毕。可用于重叠的时间窗口在后续层需要这些数据时结束。',
    significance:
      'Prefetch 可以隐藏部分延迟，但不会减少传输字节数，也不能消除带宽限制。服务系统仍需分配缓冲区、协调完成状态，并保证不会在检索完成前使用数据。',
    benchmarkContext:
      '文章把 DRAM 路径的竞争力归因于包括异步执行和重叠在内的优化，并未独立测出通用 prefetch 加速比。应比较完整配置及其并发范围，不能仅从机制推导固定收益。',
  },
  'unified-virtual-addressing': {
    term: '统一虚拟寻址',
    aliases: ['Unified Virtual Addressing', 'UVA'],
    plainEnglish: 'UVA 让支持的主机与设备内存分配共享虚拟地址空间，供 GPU 代码访问。',
    definition:
      '统一虚拟寻址（UVA）为支持的 CPU 和 GPU 内存分配提供统一虚拟地址空间，但不会让主机内存在物理上等同于 HBM。',
    explanation:
      '文章中的 Engram kernel 通过 UVA 直接读取固定页主机内存，在 GPU 上完成行选择与反量化，从而避开实验性 SSD 实现中显式把行 ID 送往 CPU 的往返过程。',
    significance:
      '统一地址空间不意味着自动页面迁移，也不意味着各类内存具有相同带宽。性能仍取决于地址背后的存储介质，以及访问该介质所经过的互连。',
    benchmarkContext:
      'HBM 和 DRAM 版本使用同一行选择 kernel，均支持完整 decode graph。SSD 实验改变了执行路径，因此其对比结果不能解释为仅测量存储设备延迟。',
  },
  'pinned-host-memory': {
    term: '固定页主机内存',
    aliases: ['pinned host memory', 'page-locked memory'],
    plainEnglish: '固定页主机内存驻留在 RAM 中，为设备提供稳定的主机内存分配。',
    definition:
      '固定页主机内存是为设备访问或传输而保持驻留的主机 RAM，不同于操作系统可以回收或通过分页处理的普通可分页内存。',
    explanation:
      'Engram 的 DRAM 实现通过 UVA 直接读取固定页主机表。SSD 实验则先把选中行收集到固定页缓冲区，再复制到 GPU。两者都使用固定页内存，但协调及传输路径不同。',
    significance:
      '固定页内存会消耗主机容量，并非免费存储。稳定驻留有利于高效设备访问，但分配过多会减少应用和文件系统缓存可用的 RAM。',
    benchmarkContext:
      '文章中已经缓存的 SSD 文件不等同于固定页 DRAM 表。缓存页可避免物理磁盘读取，但实验路径仍需由 CPU 收集行，并在 graph 片段之间传输相应缓冲区。',
  },
  'memory-mapped-file': {
    term: '内存映射文件',
    aliases: ['memory-mapped file', '文件支持的映射'],
    plainEnglish: '内存映射文件通过内存地址暴露文件内容，由操作系统管理哪些页面驻留。',
    definition:
      '内存映射文件将文件数据映射到进程地址空间，使操作系统可以根据访问情况加载或回收页面。',
    explanation:
      '文章以本地 SSD 文件支持的映射替代 Engram 分配。文件系统缓存中已经驻留的页面可直接满足读取，无需再次访问 SSD；当其他应用需要 RAM 时，操作系统可以回收这些文件页。',
    significance:
      '映射文件大小并不等于物理 RAM 占用，也不等于基准测试期间从 SSD 读取的字节数。解释实验时，必须说明缓存驻留状态及内存压力。',
    benchmarkContext:
      'B200 实验在 graph 片段之间处理 CPU 行 ID、去重、固定页缓冲区收集以及 GPU 传输，并未启用 GDS。因此，与 DRAM 的实测差距既包含实现开销，也包含可能发生的物理存储活动。',
  },
  'filesystem-page-cache': {
    term: '文件系统页缓存',
    aliases: ['filesystem page cache', 'OS page cache'],
    plainEnglish: '文件系统页缓存把近期访问的文件数据留在 RAM 中，让后续读取可以避开存储设备。',
    definition:
      '文件系统页缓存是操作系统管理的文件数据内存，其中也包括通过文件映射访问的驻留页面。',
    explanation:
      '处于 warm 状态的 Engram 映射可能完全从 RAM 提供所需行。内存紧张时，操作系统可以回收文件页，之后的访问才重新依赖存储设备。因此，文件由 SSD 支持不等于每次查表都读取 SSD。',
    significance:
      '缓存状态会改变存储基准测试的含义。需要区分逻辑读取与物理设备 I/O；声称节省主机内存时，也必须把驻留文件页计入占用。',
    benchmarkContext:
      '文章中 warm cache 消除了 SSD 读取，但未经优化的路径仍保留 CPU 协调、行收集及传输。该结果支持完整服务实现之间的比较，不能独立说明 NAND 闪存的延迟。',
  },
  'cache-hotness': {
    term: '缓存热度',
    aliases: ['cache hotness', '热 embedding 行', '行访问频率'],
    plainEnglish: '热数据行访问频繁或最近被访问，把它留在较快层级可能省去重复检索。',
    definition:
      '缓存热度描述数据在特定工作负载和时间窗口内的访问频率或近期访问情况，用来判断哪些数据可能受益于更快的存储。',
    explanation:
      '推荐系统通常把高频或近期访问的 embedding 行留在快层，把冷行放到 SSD。Engram gate 分数回答的是另一问题：取回的特征在当前上下文中有多大贡献。',
    significance:
      '贡献权重大的行不一定经常被请求。缓存策略需要访问轨迹及资源约束，不能仅根据有趣示例或较大的 gate 激活值来决定。',
    benchmarkContext:
      '文章明确指出，强 gate 不能识别缓存热行。示例扫描也没有测量各类内容占据的表容量，因而无法据此分配缓存，更不能证明某些已学习内容浪费了内存。',
  },
  'context-dependent-gating': {
    term: '上下文相关门控',
    aliases: ['context-dependent gating', 'Engram gate 分数'],
    plainEnglish: 'Gate 根据模型当前上下文，控制取回的记忆特征贡献多少。',
    definition:
      '上下文相关门控根据取回记忆特征与当前表示的匹配程度调整权重，而不是始终给予固定贡献。',
    explanation:
      '文章通过 Engram gate 分数检查名字、代码片段和常见短语。计算 gate 本身需要已经取回的 key，因此读取之后发现 gate 很低，并不会自动省掉这次内存读取。',
    significance:
      '若要跳过检索，需要另一个在读取之前运行的有用性预测器。这会引入新的实现和准确性问题，并不是利用已有 gate 数值就能免费得到的优化。',
    benchmarkContext:
      '公开示例按有趣程度而非 gate 强度选取。示例和强 gate 都不能证明缓存热度，因此评估 Engram 时应将 gate 解读、存储放置以及服务性能分开测量。',
  },
  'inference-time-ablation': {
    term: '推理时消融',
    aliases: ['inference-time ablation'],
    plainEnglish: '推理时消融禁用已训练模型的一部分，用来测量模型对该部分的依赖。',
    definition: '推理时消融在评估期间改变或移除模型组件，但不重新训练模型来适应这种变化。',
    explanation:
      '对于训练时使用 Engram 的模型，抑制 Engram 会改变下游特征和专家选择。损失变化测量的是训练与推理不匹配时的依赖程度，而非分别训练的有 Engram 与无 Engram 模型之间的质量差异。',
    significance:
      '不同任务和评估流程可能反应不同。文章报告所有评估领域的 token 似然均恶化，而 GSM8K 准确率仍处于实测运行波动范围内。一个分数没有变化，不能证明被移除的组件普遍没有必要。',
    benchmarkContext:
      'CRUXEval 实验在 teacher forcing 下分别测试自然重新路由和固定原有专家选择，还比较了仅在 prefill、仅在 decode 和全程移除 Engram。它们与保留记忆、仅更换存储层级的实验不同。',
  },
  'teacher-forcing': {
    term: 'Teacher forcing',
    aliases: ['教师强制'],
    plainEnglish: 'Teacher forcing 提供参考 token 历史，让不同模型版本在同一续写序列上评分。',
    definition:
      'Teacher forcing 以参考 token 而非模型自己采样的输出作为条件，允许沿固定序列比较 token 级损失。',
    explanation:
      '文章使用 teacher forcing 的 CRUXEval 实验，在固定 token 的情况下改变 Engram 和专家路由，从而将参考答案似然的变化与生成不同续写造成的差异区分开。',
    significance:
      'Teacher forcing 下的损失与自由生成任务准确率是不同指标。固定 token 历史有助于隔离干预影响，但不代表模型自行选择并扩展答案时的完整行为。',
    benchmarkContext:
      '移除 Engram 后，答案损失从 0.2848 增至 0.3093 bits/token；再强制使用原有专家选择，损失升至 0.3375。这说明重新路由在该实验中起到部分补偿作用，不能推导出记忆与推理之间的普遍分工。',
  },
  'ai-inference': {
    term: 'AI 推理',
    aliases: ['AI inference', 'LLM 推理', '模型服务'],
    plainEnglish: '把提示词、图片或音频交给已经训练好的模型，它会利用学到的知识给出答案。',
    definition:
      'AI 推理是使用已经训练好的模型处理新输入并生成输出的过程；对大语言模型而言，通常就是处理提示词并生成 token。',
    explanation:
      '训练阶段会更新模型权重，推理阶段则使用这些权重。生产系统还需要推理引擎负责调度请求、管理内存、合并批次，并在一个或多个加速器上执行 kernel。整个系统的性能还会随配套的软硬件栈而变化。',
    significance:
      '推理既是模型问题，也是系统问题。用户体验取决于延迟和交互性，运营成本则取决于吞吐量、利用率、功耗与硬件成本；只优化其中一个维度，往往会牺牲另一个维度。',
    benchmarkContext:
      'InferenceX 测试完整的推理方案，因为芯片峰值规格无法代表实际服务性能。每条曲线都对应明确的模型、引擎、精度、并行策略、芯片系统、序列长度和并发扫描。',
  },
  'agentic-inference': {
    term: '智能体推理',
    aliases: ['agentic inference', 'AI 智能体推理', 'agent 推理'],
    plainEnglish:
      '智能体会通过多次模型请求完成一项任务，期间可能调用工具、保留会话状态，也可能把部分工作交给 subagent。',
    definition:
      '智能体推理是为 AI agent 提供模型服务的过程。此类 agent 会在多个轮次间保留状态、调用工具、复用不断增长的上下文，并可能并行运行 subagent。',
    explanation:
      '一次智能体会话会在模型请求、工具执行和等待之间交替。后续请求通常携带大部分历史对话，因此 prefix cache 和 KV cache 容量会直接影响速度与成本。并行 subagent 还会产生各自具有时间关系和上下文增长过程的请求分支。',
    significance:
      '固定输入和输出长度无法覆盖智能体带来的全部服务压力。长共享前缀会改变 cache 行为，工具等待会让流量呈现突发性，并行分支则会争用推理容量。同一组软硬件在这种请求模式下可能出现不同的性能排序。',
    benchmarkContext:
      'InferenceX 使用 AgentX 测量智能体推理。AgentX 与固定序列场景回答不同的容量问题，应分别比较。AgentX 采用闭环会话回放，同一会话中的后续请求会受前一轮完成时间影响。',
  },
  agentx: {
    term: 'AgentX',
    aliases: ['AgentX 基准测试', 'AgentX 场景'],
    plainEnglish: 'AgentX 是 InferenceX 用来测试完整长上下文、多轮编码智能体会话的工作负载。',
    definition:
      'AgentX 是 InferenceX 的智能体推理基准测试场景，其工作负载形状来自自愿提供的编码智能体轨迹，并在移除原始内容后构建。',
    explanation:
      'AgentX 使用确定性合成 token 重建会话结构。回放会保留请求长度、轮次间隔、共享前缀增长、工具等待以及主 agent 与 subagent 的依赖关系；原始提示词、生成代码和工具 payload 不会进入测试数据。推理栈只接收请求模式。',
    significance:
      '长上下文考验 KV cache 容量，重复前缀考验 cache 复用，分支时序则考验请求调度。这些影响在短小独立请求中较少出现。最终曲线反映推理系统在智能体流量下的整体表现。',
    benchmarkContext:
      '具备对应数据的模型默认显示 Agentic 场景。比较 AgentX 结果时，应使用兼容设置下的其他 AgentX 运行，并同时查看吞吐量、延迟与交互性。固定序列场景适合分析传统请求流。',
  },
  'agentic-coding-workload': {
    term: '智能体编码工作负载',
    aliases: [
      'agentic coding',
      'agentic coding workload',
      '编码智能体工作负载',
      '软件工程智能体工作负载',
    ],
    plainEnglish:
      '编码智能体读取代码仓库、修改代码并运行工具，随后继续请求模型，直到完成任务；这一连串请求就是智能体编码工作负载。',
    definition:
      '智能体编码工作负载由软件 agent 产生，包含多轮模型生成、代码仓库检查、工具调用、代码修改以及委派给 subagent 的子任务。',
    explanation:
      '随着 agent 累积指令、文件、工具结果和历史回答，请求长度会持续增长。许多轮次会复用较大的共享前缀。工具执行造成不均匀的停顿，subagent 则可能生成时间重叠的请求分支，因此其流量形状与固定长度提示词不同。',
    significance:
      '编码智能体可能通过一串相互依赖的调用让推理系统持续工作数分钟甚至数小时。Cache 策略、调度公平性、内存容量和尾延迟都会影响任务进度，仅看峰值 decode 吞吐量无法描述这种体验。',
    benchmarkContext:
      'AgentX 使用从轨迹提取的请求形状与确定性合成内容表示该工作负载。它测量推理系统性能。模型能否完成编码任务需要单独做质量评估，因此质量分数与 AgentX 服务结果应分别解读。',
  },
  'trace-replay': {
    term: '轨迹回放',
    aliases: ['trace replay', '工作负载回放', '会话回放'],
    plainEnglish:
      '轨迹回放重现已记录会话的请求大小、先后关系与时间间隔，让基准测试按照原始工作负载的节奏发送请求。',
    definition:
      '轨迹回放是一种基准测试方法，它把记录下来的请求关系、长度和时间信息转化为可重复运行的系统工作负载。',
    explanation:
      '回放可以保留由主 agent 轮次、并行 subagent 分支和辅助请求组成的有向图。确定性合成 token 会替换私有内容，同时保留 token 数量与前缀关系。轮次间记录的停顿则重现 agent 使用工具或等待依赖项的时间。',
    significance:
      '这种方法能够表达独立提示词列表缺少的流量特征，也能使用相同会话形状重复比较不同软硬件。AgentX 会在公开回放数据前移除源会话内容。',
    benchmarkContext:
      'AgentX 通过 AIPerf 回放由轨迹衍生的会话。固定 seed 决定会话采样、起点和合成内容。对外结果只统计 cache warmup 后的 profiling 窗口，使多次运行聚焦于稳态服务表现。',
  },
  'closed-loop-benchmark': {
    term: '闭环基准测试',
    aliases: ['closed-loop benchmark', '闭环负载测试', '闭环工作负载'],
    plainEnglish:
      '在闭环基准测试中，每个模拟用户会等待当前步骤完成，再按照该会话的依赖关系发送下一步请求。',
    definition:
      '闭环基准测试中的客户端会在前一个依赖请求完成后生成新工作，同时遵循工作负载记录的等待时间和分支结构。',
    explanation:
      '并发量表示活跃客户端或会话的数量，但同时在途的请求数会随时间变化。系统越快，每一轮就完成得越早，因此在同一个 profiling 窗口内会发出更多请求。由于每条采样会话的进度取决于请求完成时间，实际请求组合可能略有不同。',
    significance:
      '这种负载模型符合交互式 agent 的运行方式，因为下一步动作依赖上一步结果。响应更快时，会话也会更快地产生后续工作，所以吞吐量与延迟相互关联。低并发运行的采样波动通常会比大型请求池更明显。',
    benchmarkContext:
      'AgentX 采用闭环并发。这里的并发量指同时运行的 agent 客户端数量；随着会话推进，每个批次中的请求数也会变化。解读结果时，应结合吞吐量、首 token 延迟和交互性。',
  },
  subagent: {
    term: '子智能体',
    aliases: ['subagent', 'child agent', '委派智能体'],
    plainEnglish: '子智能体由主 agent 启动，负责同一任务中的较小部分，并可能与其他工作同时运行。',
    definition:
      '子智能体是一次受委派的 agent 执行，拥有独立会话状态和模型请求，并通过任务关系与依赖关系连接到父会话。',
    explanation:
      '主 agent 可以启动一个或多个 subagent，稍后再使用它们的结果。Subagent 的请求可能与父会话或其他分支重叠，从而形成会话图中的分支。每个分支可以增长独立上下文，同时复用部分初始指令或代码仓库状态。',
    significance:
      'Subagent 会让智能体流量不再完全串行。一个用户任务可能在短时间内产生多条长上下文请求，调度策略会影响各分支的完成速度。系统总吞吐量上升时，单个分支仍可能等待更久。',
    benchmarkContext:
      'AgentX 会保留轨迹衍生工作负载中的 subagent 分支及其依赖关系。委派质量不在测试范围内。基准测试测量推理系统如何处理由此产生的并行请求、共享前缀和完成时序。',
  },
  'inference-engine': {
    term: '推理引擎',
    aliases: ['inference engine', '服务引擎', 'LLM 服务框架'],
    plainEnglish:
      '推理引擎就像 AI 服务背后的交通调度员：它安排请求流转，并让芯片在正确时间执行正确任务。',
    definition: '推理引擎是将模型权重和用户请求转化为加速器上生成结果的软件运行时。',
    explanation:
      '它负责请求调度、连续批处理、KV 缓存分配、分布式执行、kernel 选择与 token 采样。vLLM、SGLang 和 TensorRT-LLM 即使运行同一模型和芯片，也会因调度器、kernel 与分布式策略不同而产生不同曲线。',
    significance:
      '引擎版本和配置有时与芯片选择同样重要。一次调度器更新、融合注意力 kernel 或模型专用路径修复，都可能在硬件不变时带来数倍性能变化。',
    benchmarkContext:
      'InferenceX 将引擎和容器镜像记录为可复现方案的一部分，因此历史视图能够区分软件进步与芯片代际进步。',
  },
  throughput: {
    term: '吞吐量',
    aliases: ['throughput', 'token 吞吐量', '总吞吐量'],
    plainEnglish: '吞吐量就是整个系统每秒一共能完成多少工作。',
    definition:
      '吞吐量是系统处理各请求中 token 的速率。输出吞吐量只计生成的 token；总 token 吞吐量则按基准测试规定的统计口径，计入输入和输出 token。',
    explanation:
      'InferenceX 通常使用每芯片每秒 token 数进行归一化，便于比较不同规模的系统。提高批大小或并发往往能摊薄权重读取和计算成本，从而提高总吞吐量，但单个用户收到 token 的速度可能下降。',
    significance:
      '最大吞吐量不是完整的性能结论。某个点即使拥有最高 tok/s，也可能因为交互性过低而不适合实时产品；有效比较应在符合业务需求的延迟或交互性目标下进行。',
    benchmarkContext:
      'InferenceX 将吞吐量与交互性放在完整并发扫描中共同展示。Rubin AgentX 文章报告的是包含复用输入在内的总 token 吞吐量，不只是新生成的输出。因此，与只统计输出的结果比较前，必须先核对 token 口径。',
    measurement: { label: '常用单位', value: 'tok/s/chip' },
  },
  interactivity: {
    term: '交互性',
    aliases: ['interactivity', '生成速度', '每用户 token 速率'],
    plainEnglish: '交互性表示模型开始回答后，单个用户看到新文字出现得有多快。',
    definition: '交互性是解码阶段单个用户接收生成 token 的速率。',
    explanation:
      '在单位换算一致时，它是每输出 token 时间的倒数。50 tok/s/user 表示首个 token 之后大约每 20 毫秒输出一个新 token；它描述流式响应速度，不包含首 token 到达前的等待。',
    significance:
      '不同产品需要不同运行点。语音和交互式编程要求较高 token 速率，离线摘要则可以牺牲交互性换取更高总吞吐量；在交互性不一致时比较硬件很容易得出误导性结论。',
    benchmarkContext:
      'InferenceX 将 tok/s/user 与吞吐量或成本一起绘制。Rubin AgentX 文章用 P90 全响应 token 间延迟的倒数表示 P90 交互性。匹配这一速度不代表 TTFT 或端到端延迟也相同；端到端归一化交互性是另一项指标，会把开始输出前的等待计入。',
    measurement: { label: '常用单位', value: 'token/秒/用户（tok/s/user）' },
  },
  latency: {
    term: '延迟',
    aliases: ['latency', '响应延迟', '推理延迟'],
    plainEnglish: '延迟就是需要等待多久；流式回答既有开始前的等待，也有后续文字之间的停顿。',
    definition:
      '延迟是请求经历的时间；在流式 LLM 服务中，应区分首 token 等待时间与后续 token 间隔。',
    explanation:
      '首 token 时间包含排队和预填充，每输出 token 时间反映解码节奏。端到端延迟还受输出长度影响，因此一个汇总数字可能掩盖用户真正感知到的环节。',
    significance:
      '降低延迟通常需要更小批次或更多并行资源，这可能降低硬件利用率并提高成本。好的服务设计会先确定延迟服务等级，再在该约束内最大化吞吐量。',
    benchmarkContext:
      'InferenceX 强调解码交互性，并公开工作负载形状与并发量，避免把高吞吐批处理点误读为低延迟服务点。',
  },
  'time-to-first-token': {
    term: '首 token 时间',
    aliases: ['time to first token', '首字延迟'],
    plainEnglish: 'TTFT 就是发送提示词后，到看到答案第一个片段前的“思考中……”时间。',
    definition: '首 token 时间（TTFT）是从提交请求到收到第一个生成 token 的时间。',
    explanation:
      'TTFT 包含排队、提示词处理，以及解码开始前的路由或 KV 缓存传输。更长提示词通常增加预填充工作，系统过载也会在模型计算不变时增加排队时间。',
    significance:
      '用户会把 TTFT 感知为系统开始回答的速度。即使后续 token 流很快，只要排队或预填充等待过长，整体体验仍会显得迟缓。',
    benchmarkContext:
      '应将 TTFT 与输入序列长度、并发量以及是否采用预填充/解码分离一起阅读，这些因素解释了为何解码速度相近的方案仍可能有不同启动时间。',
    measurement: { label: '常用单位', value: '毫秒或秒' },
  },
  'time-per-output-token': {
    term: '每输出 token 时间',
    aliases: ['time per output token', 'token 间延迟', 'ITL'],
    plainEnglish: 'TPOT 是流式回答每个新片段之间的间隔；间隔越短，回答看起来越快越顺畅。',
    definition: '每输出 token 时间（TPOT）是首 token 到达后，相邻生成 token 之间的平均时间。',
    explanation:
      '一种常见的逐请求算法，是把首个输出到最后输出之间的时长除以首个 token 之后的输出 token 数。流式 chunk 可能包含多个 token，因此应核对客户端对首个 chunk 的计数口径。对同一请求、同一口径而言，20 毫秒/token 对应 50 token/s；跨请求求平均与取倒数的顺序不能互换。',
    significance:
      'TPOT 单独刻画回答流是否顺畅。随着更多请求共享系统，TPOT 通常会变差，即便总吞吐量仍在上升。',
    benchmarkContext:
      'InferenceX 多使用其倒数 tok/s/user，便于让更高数值代表更好性能；在比较相同并发下的调度器或 kernel 变化时，方案表也会直接列出 TPOT。',
    measurement: { label: '换算关系', value: '交互性 ≈ 1000 / TPOT（毫秒）' },
  },
  concurrency: {
    term: '并发量',
    aliases: ['concurrency', '并发请求数'],
    plainEnglish: '并发量就是系统同一时间正在服务多少个人或请求。',
    definition: '并发量是基准测试或部署中同时被服务的请求数量。',
    explanation:
      '提高并发能为调度器提供更多可批处理工作，通常提升加速器利用率和总吞吐量；代价是每个请求分到的计算与内存带宽减少，因此交互性往往下降。',
    significance:
      '单个并发值只代表一个运行点。生产流量持续变化，在低并发领先的方案，可能在大批次或通信占主导时被其他方案超越。',
    benchmarkContext:
      'InferenceX 扫描多个并发值以构建吞吐量与交互性曲线。固定序列测试的并发量控制未完成请求数；AgentX 并发量统计智能体客户端，其工具等待和分支会改变同时进行的请求数。两者都不一定等于引擎调度的 batch 大小，也不代表固定的请求到达速率。',
  },
  batching: {
    term: '批处理',
    aliases: ['batching', '连续批处理', '动态批处理'],
    plainEnglish:
      '批处理就像让多名乘客坐同一辆巴士：芯片一次处理多个请求，让每趟计算完成更多有效工作。',
    definition: '批处理将多个请求的工作组合起来，使加速器能够一起处理它们的 token。',
    explanation:
      '大型矩阵运算比大量微小运算更能发挥芯片效率。现代推理引擎采用连续批处理；随着请求到达或完成，序列会动态加入或退出，无需等待固定批次全部处理完。因此，batch 形状会在 prefill 和 decode 过程中不断变化。',
    significance:
      '批处理是吞吐量与延迟之间核心权衡的来源。更大的有效批次能摊薄权重读取和 kernel 启动开销，但通常会增加每位用户的 token 间隔。',
    benchmarkContext:
      '并发量是批处理的输入，并不等同于某个固定的批大小；并行策略、序列长度、请求完成时机和调度策略都会改变芯片实际看到的批形状。',
  },
  'pareto-frontier': {
    term: 'Pareto 前沿',
    aliases: ['Pareto frontier', '性能前沿', 'Pareto 最优曲线'],
    plainEnglish:
      'Pareto 前沿是一条“最佳权衡线”：线上的每个点都值得考虑，因为改善一项指标就必须牺牲另一项。',
    definition: 'Pareto 前沿由不存在另一个测量点能在两个比较维度上都更好的运行点组成。',
    explanation:
      '在吞吐量与交互性图中，如果另一个点既能处理更多总 token，又能让每个用户更快收到 token，那么这个点就被支配；删除所有被支配点后得到有效边界。',
    significance:
      '前沿能避免噪声点或调优较差的点扭曲比较，并展示真正的权衡。沿曲线仍不存在普适赢家，最佳点取决于用户最低交互性或最高成本目标。',
    benchmarkContext:
      'InferenceX 连接并发与配置扫描中的 Pareto 最优点，等交互性比较也沿这些前沿插值，避免用随意选择的原始点直接比较。每个 SKU 最佳配置视图现在会把允许启用的优化合并成一条曲线，按模型、芯片 SKU 和引擎各一条，因此同一条线上相邻的点可能在投机解码、分离式部署或 KV cache offload 上并不相同；每个点仍会展示产生它的具体配置。',
  },
  'iso-interactivity': {
    term: '等交互性',
    aliases: ['iso-interactivity', '匹配交互性', '相同 token 速率'],
    plainEnglish: '等交互性就是让不同系统以相同速度向用户显示文字，再比较背后的硬件效率。',
    definition: '等交互性是指在相同的每用户生成速度下比较不同系统。',
    explanation:
      '不同方案的并发点很少正好落在相同 tok/s/user。等交互性比较会在各自 Pareto 前沿上对共同目标插值，再比较该点的吞吐量、成本或效率。',
    significance:
      '匹配流式输出速度，可以避免仅因系统以更慢的 token 速率服务更多请求，就把它称为更快。但这并未固定完整的用户体验：首 token 前的等待和整段响应耗时仍需单独比较。',
    benchmarkContext:
      'InferenceX 文章使用等交互性表格比较硬件、精度和软件；超出实测前沿的值会标记为不可达，而不会向观测区间之外外推。前沿始终建立在吞吐量与交互性之上，每百万 token 成本和每 token 焦耳则由插值得到的吞吐量推导，而不是各自单独做样条：它们都是每芯片常数除以吞吐量，单独插值会破坏两个插值节点之间的这一恒等关系。',
  },
  'input-output-sequence-length': {
    term: '输入与输出序列长度',
    aliases: ['input/output sequence length', '提示词长度', '生成长度', '8K/1K'],
    plainEnglish:
      '输入长度是模型要读多少内容，输出长度是模型要写多少内容；8K/1K 表示长提示词配较短回答。',
    definition:
      '输入序列长度（ISL）是提示词 token 数，输出序列长度（OSL）是响应中生成的 token 数。',
    explanation:
      '两者共同定义工作负载形状。8K/1K 表示约 8,192 个输入 token 和 1,024 个输出 token；长输入增加预填充与 KV 缓存压力，长输出则在自回归解码循环中停留更久。',
    significance:
      '不同序列长度的结果不能直接互换。短聊天提示词上的最佳配置，在长上下文摘要或推理中可能排名不同，因为计算、容量与带宽压力都会变化。',
    benchmarkContext:
      'InferenceX 在图表标签与方案描述中列出 ISL/OSL。只有先匹配工作负载形状，才能把差异归因于硬件或软件。agentic 运行没有单一的 ISL/OSL 组合可供引用：长度近似服从对数正态分布，因此点详情视图会绘制拟合分布并给出分位数，p90 或 p99 输入长度可能是中位数的数倍。',
  },
  'cost-per-million-tokens': {
    term: '每百万 token 成本',
    aliases: ['cost per million tokens', '$/M tokens', 'token 成本'],
    plainEnglish: '它估算 AI 读取和生成一百万个 token 需要支付多少基础设施成本。',
    definition: '每百万 token 成本估算系统在某个实测运行点生成一百万 token 所需的基础设施成本。',
    explanation:
      'InferenceX 根据每小时总体拥有成本和实测 token 吞吐量计算该指标。它可能按总 token 报告，也可能区分输入和输出 token，因此比较前必须确认分母。',
    significance:
      '工作负载形状、交互性、利用率、缓存行为和成本假设，共同决定两个数值能否直接比较。低吞吐量的离线运行点与曲线高交互性一端的运行点属于不同运行区间，不能直接比较。',
    benchmarkContext:
      '成本曲线使用与吞吐曲线相同的并发扫描。在等交互性下，更低的 $/M 表示以更少建模成本提供相同流式体验。',
    measurement: {
      label: 'InferenceX 计算式',
      value: '$/M = TCO（$/chip-hour）× 1,000,000 /（3600 × tok/s/chip）',
    },
  },
  'performance-per-dollar': {
    term: '每美元性能',
    aliases: ['performance per dollar', 'perf/$', '成本效率'],
    plainEnglish: '每美元性能表示每投入一美元运行系统，能够获得多少有效 AI 输出。',
    definition: '每美元性能表示系统每单位建模成本能够交付多少实测推理工作。',
    explanation:
      '在固定工作负载和交互性目标下，它是每 token 成本的倒数。2 倍 perf/$ 意味着在相同基础设施支出下，可生成约两倍可比 token。',
    significance:
      '芯片峰值 FLOPS 不能单独决定服务经济性；内存、网络、软件成熟度、数值精度和实际利用率都会影响最终比值。',
    benchmarkContext:
      'InferenceX 在匹配交互性时比较基础设施 perf/$，并注明 TCO 假设。Rubin 文章约 67 倍的结果限定于 170 TPS、自有成本口径及文中指定的 TRTLLM NVFP4 Dense 配置，并非适用于整个硬件世代的倍率。目标速度、对比引擎以及自有或租赁成本口径变化时，比值也会变化。',
  },
  'total-cost-of-ownership': {
    term: '总体拥有成本',
    aliases: ['total cost of ownership', '全生命周期成本'],
    plainEnglish: 'TCO 包含硬件采购，以及后续供电、制冷、网络和运维成本。',
    definition: '总体拥有成本（TCO）是基础设施在使用寿命内采购、部署和运营的综合成本估算。',
    explanation:
      '芯片采购价只是其中一项。TCO 模型还可包含主机、网络、供电、制冷、机房、融资、折旧、维护和预期利用率，并归一化为每芯片小时成本。',
    significance:
      'TCO 比标价更适合跨系统经济性比较，尤其是网络与电力基础设施不同的机架级产品；但它仍是模型，必须连同假设一起阅读。',
    benchmarkContext:
      'InferenceX 将 SemiAnalysis AI Cloud 的 TCO 输入与实测 tok/s/chip 结合。Rubin 文章区分了两种口径：超大规模采购条件下的自有成本，包含硬件、网络、机房、电力和资本成本的摊销；以及客户支付的三年云服务预留价格。两者是二选一的成本口径，不能相加；租赁价格还反映服务商的商业条款。',
  },
  'tokens-per-megawatt': {
    term: '每兆瓦 token 吞吐量',
    aliases: ['tokens per megawatt', 'tokens/MW', '功率归一化吞吐量'],
    plainEnglish: '该指标衡量数据中心在固定电力额度下能产出多少 AI token。',
    definition: '每兆瓦 token 吞吐量衡量推理产出相对于数据中心电力预算的效率。',
    explanation:
      'InferenceX 使用全口径公用事业供电，而不只使用芯片 TDP。这个分母可包含为 IT 负载供电和制冷的开销，更适合设施级容量规划。',
    significance:
      '电力供应往往是新增 AI 部署的硬约束。每兆瓦生成更多 token 的系统，即使单个加速器功耗更高，也能在相同电力配额下服务更多需求。',
    benchmarkContext:
      'Rubin 文章在相同 P90 交互性下比较每兆瓦市电容量对应的总 tok/s，且只在各引擎实测区间内插值。引用倍率时须保留引擎、精度、缓存和并行配置。配置的市电功率分母属于容量模型，与加速器实测功耗或能耗遥测不同。',
    measurement: { label: '常用单位', value: '每单位配置市电兆瓦的 token/秒' },
  },
  prefill: {
    term: '预填充',
    aliases: ['prefill', '提示词处理', '上下文编码'],
    plainEnglish: '预填充就是模型先阅读并理解提示词，然后才开始写答案。',
    definition: '预填充是推理的第一阶段：模型处理输入提示词并填充 KV 缓存，然后才开始生成。',
    explanation:
      '提示词 token 可以并行处理，形成大型矩阵运算，因此通常偏计算密集。预填充成本随输入长度增长，并显著影响首 token 时间。',
    significance:
      '预填充与解码的资源特征不同。两者共享工作节点时，大型提示词任务会打断解码批次，使流式延迟更不稳定。',
    benchmarkContext:
      '分离式方案将预填充放在独立芯片池。阅读结果时应检查预填充 TP、芯片数、输入长度，以及 KV 状态是否需要跨网络传输到解码池。',
  },
  decode: {
    term: '解码',
    aliases: ['decode', '自回归生成', 'token 生成'],
    plainEnglish: '解码就是模型读完提示词后，一个 token 接一个 token 地写出答案。',
    definition: '解码是自回归生成输出 token 的阶段，通常每个模型步为每条序列接受一个 token。',
    explanation:
      '每个新 token 都依赖此前 token，因此时间维度无法完全并行。模型会反复读取权重与该序列的 KV 缓存，使解码对内存带宽、批处理和通信尤其敏感。',
    significance:
      '解码决定流式交互性，也常主导长输出成本。投机解码、MTP、量化和宽专家并行都试图减少每个有效 token 的工作量或耗时。',
    benchmarkContext:
      'InferenceX 用 tok/s/user 与总 tok/s/chip 展示不同并发下的解码性能。公平比较必须匹配输出长度、批形状、精度和并行策略。',
  },
  'kv-cache': {
    term: 'KV 缓存',
    aliases: ['KV cache', 'KVCache', 'KV caching', '键值缓存', '注意力缓存'],
    plainEnglish: 'KV 缓存是模型对当前对话的工作记忆，让它生成新 token 时不必每次从头重读。',
    definition:
      'KV 缓存保存已经处理过的 token 的注意力 key/value 状态，避免每个解码步重新计算它们。',
    explanation:
      '缓存大小随序列长度、批大小、层数以及注意力头数量和宽度增长；解码时会从加速器内存反复读取，因此容量与带宽都很重要。',
    significance:
      'KV 缓存压力限制并发与长上下文服务。缓存量化、分页分配、潜在注意力、前缀复用和分离式传输系统都在降低其容量或移动成本。',
    benchmarkContext:
      '除非方案另有说明，InferenceX 在定长场景的随机数据比较中禁用前缀缓存，避免无关请求因偶然命中而获得不真实优势。AgentX 是有意为之的例外：它回放的会话本身就会复用前缀，因此缓存容量、淘汰策略和 offload 都属于该场景要测量的内容。',
  },
  'prefix-caching': {
    term: '前缀缓存',
    aliases: ['prefix caching', '提示词缓存', '自动前缀缓存'],
    plainEnglish:
      '前缀缓存会记住重复开头的处理结果，例如相同系统提示词，让模型下次可以跳过这部分工作。',
    definition: '多个请求以相同 token 序列开头时，前缀缓存会复用已有 KV 缓存状态。',
    explanation:
      '重复系统提示词、共享文档或共同对话前缀可以复用缓存状态。智能体会话持续增长时，前几轮的输出会成为后续输入，可复用前缀也随之增加。但实际命中仍要求相关状态尚未被淘汰且能够访问；缓存淘汰或子智能体的新上下文都可能带来新的 prefill。',
    significance:
      '具有重复前缀的生产工作负载可能明显快于随机 token 基准；收益取决于命中率、缓存容量、淘汰策略与请求能否路由到持有所需状态的节点。',
    benchmarkContext:
      'InferenceX 在定长场景的随机数据集上禁用前缀缓存，避免把缓存策略混入完整提示词处理的测量，因此那些数字应视为无命中基线。AgentX 则相反：命中率本身就是上报指标，会与该点所在的 offload 层级一并展示，因为复用正是这类工作负载的本质特征。',
  },
  'disaggregated-inference': {
    term: '分离式推理',
    aliases: ['disaggregated inference', 'PD 分离', '分离式预填充', 'disagg'],
    plainEnglish: '分离式推理把“读提示词”和“写答案”交给两组芯片，让每组都能针对自己的任务优化。',
    definition: '分离式推理在不同工作池上运行预填充与解码，并在两者之间传输请求状态。',
    explanation:
      '预填充通常偏计算密集，解码则常受内存带宽和通信限制。分离后，两侧可以采用不同芯片数、并行度、批策略和扩缩容方式。',
    significance:
      '分离可隔离提示词峰值并提升吞吐量或 SLA 稳定性，但也增加路由与 KV 传输开销；网络薄弱或 kernel 不成熟时，它可能反而慢于聚合式服务。',
    benchmarkContext:
      'InferenceX 结果中的 disagg 标签说明服务布局，不代表性能高低。应查看预填充/解码 world size、TP/EP 布局、框架、网络域，以及分离前沿真正领先的交互性区间。',
  },
  'speculative-decoding': {
    term: '投机解码',
    aliases: ['speculative decoding', '草稿与验证解码'],
    plainEnglish:
      '投机解码先让成本较低的辅助模块提前生成多个 token，再交给完整模型一次性验证，从而减少逐个生成的步骤。',
    definition:
      '投机解码先以较低成本生成多个候选 token，再由目标模型批量验证，从而减少成本较高的串行 decode 步骤。',
    explanation:
      'draft model 或内置预测头会生成候选 token，目标模型再通过一次批量验证评估这些候选，并接受其中有效的连续前缀。只要算法实现严格，目标分布就不会改变。',
    significance:
      '加速取决于草稿 token 的接受数量，以及草稿与验证成本。稠密模型和 MoE 的表现可能不同，因为验证多个位置可能激活更多专家权重。',
    benchmarkContext:
      '在固定序列场景中，投机解码属于曲线标识的一部分，因此启用和未启用 MTP 的测试配置会分别绘制。Agentic 曲线则将投机解码作为数据点级元数据，并将这些点合并到同一条曲线中；每个提示框仍会注明具体方式。这是因为 AgentX 按模型、芯片 SKU 和引擎展示可达到的最佳曲线。由于 AgentX 回放使用合成内容，speculator 接受的 draft token 数并不具有代表性，因此运行时会使用从外部 agentic 编码数据集采集的接受长度，并按模型、speculator、draft 长度和思考模式分别配置。Huawei 执行 profile 区分 DSpark drafting、顺序 token 采样和目标模型验证。Draft block 看起来较短，不能单独证明整个步骤的收益；实际 decode 进度取决于接受的 token 数和全部依赖工作。',
  },
  'multi-token-prediction': {
    term: '多 token 预测',
    aliases: ['multi-token prediction', '多 token 预测头'],
    plainEnglish: 'MTP 让模型一次猜测多个后续 token 并一起验证，从而减少缓慢的逐 token 步骤。',
    definition:
      '多 token 预测（MTP）使用与主模型共同训练的辅助预测头，提出多个未来 token 供投机验证。',
    explanation:
      'MTP 不需要单独的 draft model；候选来自目标模型自身的表示，因此通常更贴合目标模型，也更易部署。不过，checkpoint 必须包含兼容的 MTP 模块，推理引擎也必须支持对应的验证路径。',
    significance:
      'MTP 可以利用原本闲置的计算资源，减少受显存带宽限制的 decode 步骤。draft token 接受率较高、且验证能够利用可用算力时，收益最大；batch 较大时，额外计算带来的收益可能下降。',
    benchmarkContext:
      'InferenceX 将 MTP 作为测试配置中的一个维度。评估基准测试中的提升能否在生产环境复现时，需要同时考虑接受率或接受长度、工作负载分布、数值质量检查和匹配交互性。',
  },
  eagle: {
    term: 'EAGLE',
    aliases: ['EAGLE 投机解码', 'EAGLE-3'],
    plainEnglish: 'EAGLE 是一种为主模型起草多个可能后续 token 的方法，可让答案流式输出得更快。',
    definition:
      'EAGLE 是一类投机解码方法：它根据与目标语言模型相关的特征预测 draft 序列，再交由目标模型验证。',
    explanation:
      '推理框架通常提供投机步数、draft token 数和候选宽度等参数来配置 EAGLE。模型 checkpoint、draft 组件和引擎实现必须相互匹配。',
    significance:
      'EAGLE 可以增加目标模型每一步接受的 token 数，但实际效果取决于工作负载。接受情况、draft 开销、模型架构和 batch 大小，共同决定这条额外路径能否提升端到端服务性能。',
    benchmarkContext:
      '部分 InferenceX 曲线将这一功能标记为 MTP，因为模型提供多 token 预测头，而引擎使用的是 EAGLE 风格的投机解码管线。具体实现以测试配置中的 flags 和 checkpoint 详情为准。',
  },
  'tensor-parallelism': {
    term: '张量并行',
    aliases: ['tensor parallelism', 'TP'],
    plainEnglish: '张量并行把一次大型计算拆给多张芯片，让它们共同完成。',
    definition: '张量并行（TP）把单个张量运算和模型权重矩阵切分到多个加速器上。',
    explanation:
      '每一层由多个 rank 协同执行，部分结果需要通过集体通信合并，常见方式是在并行矩阵乘之后执行 all-reduce。',
    significance:
      'TP 能让模型跨设备容纳，并在小批次下汇聚算力与内存带宽以提高交互性；但通信发生频繁，扩展最终受互连带宽和延迟限制。',
    benchmarkContext:
      'InferenceX 方案中的 TP=4 或 TP=8 表示张量并行组的 rank 数。应与 EP、DP、节点数和网络域一起比较。',
  },
  'expert-parallelism': {
    term: '专家并行',
    aliases: ['expert parallelism', 'EP'],
    plainEnglish: '专家并行把模型中的不同“专家”分配给不同芯片，再把每个 token 送到需要的专家。',
    definition:
      '专家并行（EP）把 MoE 模型的专家分布到不同加速器，并将 token 路由到持有所选专家的 rank。',
    explanation:
      'MoE 层对每个 token 只激活部分专家。EP 利用这种稀疏性，避免每张芯片存储和计算全部专家，但每个 MoE 层前后都要执行 dispatch 与 combine all-to-all。',
    significance:
      '更宽 EP 能减少每芯片专家权重占用，并改善解码批处理与容量；收益取决于路由均衡和互连能否足够快地移动 token。',
    benchmarkContext:
      'InferenceX 将 EP 宽度列为分布式方案的一部分。NVL72 可让远宽于传统八卡节点的专家组保持在 NVLink scale-up 域内。',
  },
  'data-parallelism': {
    term: '数据并行',
    aliases: ['data parallelism', 'DP'],
    plainEnglish: '数据并行复制多份相同模型并分摊请求，就像多开几条相同的收银通道。',
    definition:
      '数据并行（DP）在多个 rank 上运行复制的模型或层组，并把请求或 token 分配给这些副本。',
    explanation:
      '传统 DP 复制完整模型；LLM 服务也会使用 DP attention 等混合形式，让注意力复制而专家权重采用另一种分片。每个副本处理独立工作，逐层同步少于 TP。',
    significance:
      '权重能放入内存时，DP 可直接扩展总容量，但复制会消耗内存并重复权重读取；负载均衡与缓存局部性决定副本利用是否均匀。',
    benchmarkContext:
      'InferenceX 中的 DP 数必须结合 TP 和 EP 解读，因为现代 MoE 部署通常同时组合三种维度。',
  },
  'wide-expert-parallelism': {
    term: '宽专家并行',
    aliases: ['wide expert parallelism', 'Wide EP'],
    plainEnglish: '宽专家并行把模型专家铺到大量芯片上，让每张芯片需要保存和移动的专家数据更少。',
    definition: '宽专家并行使用大量加速器 rank 构成 MoE 模型的专家并行组。',
    explanation:
      '把数百个专家分散到更多 rank，可减少每张芯片需要存储和流式读取的专家权重；更大的 rank 组也可形成更高效的专家批次，但 dispatch/combine 流量会扩展。',
    significance:
      'Wide EP 在高带宽 scale-up 网络中最有效。若流量跨越较慢的 scale-out 网络，同样的 all-to-all 可能成为瓶颈并抵消内存侧收益。',
    benchmarkContext:
      'InferenceX 在机架级分离式方案中使用 Wide EP。比较时必须同时查看 EP 宽度、解码池大小与网络，而不能只看图例中的芯片型号。',
  },
  'all-reduce': {
    term: 'All-reduce',
    aliases: ['全归约'],
    plainEnglish: 'All-reduce 让每张芯片完成一部分计算，再合并结果并把合并结果发回所有芯片。',
    definition:
      'All-reduce 是一种集体通信操作：合并所有参与 rank 的值，并把归约结果返回给每个 rank。',
    explanation:
      '张量并行层使用 all-reduce 组合部分矩阵运算结果。集体操作可通过针对环、树或特定网络优化的算法完成求和等归约。',
    significance:
      'TP 可能在许多层、每个生成 token 上执行通信，因此 all-reduce 延迟和带宽会形成硬扩展上限；小解码批次对固定通信延迟尤其敏感。',
    benchmarkContext:
      '更高 TP 宽度增加计算与内存带宽，也扩大通信组。实测结果必须证明互连没有让更大的组得不偿失。',
  },
  'all-to-all': {
    term: 'All-to-all',
    aliases: ['全交换'],
    plainEnglish: 'All-to-all 是一次有组织的交换：每张芯片都向其他每张芯片发送不同的数据包。',
    definition: 'All-to-all 是每个参与 rank 向所有其他 rank 发送不同数据的集体通信模式。',
    explanation:
      '专家并行 MoE 层先用 all-to-all dispatch 把 token 发往所选专家，再用 combine 把专家输出送回；流量与不均衡程度取决于 token 路由。',
    significance:
      'All-to-all 比简单点对点传输更苛刻，EP 扩大后容易受网络限制。专用 kernel 会重叠通信与计算并优化 token 打包。',
    benchmarkContext:
      '机架级 NVLink 可让 Wide EP 的 all-to-all 留在 scale-up 域内；跨节点 InfiniBand 或 RoCE 方案需要面对远低得多的每芯片 scale-out 带宽。',
  },
  'scale-up-vs-scale-out': {
    term: 'Scale-up 与 scale-out 网络',
    aliases: ['纵向扩展域', '横向扩展网络'],
    plainEnglish: 'Scale-up 是同一套芯片系统内部的超高速网络，scale-out 则连接不同服务器或机架。',
    definition:
      'Scale-up 网络连接同一紧耦合系统内的加速器，scale-out 网络则把多个系统或机架连接成更大集群。',
    explanation:
      'NVLink 等 scale-up 网络为细粒度集体通信提供极高每芯片带宽和低延迟；InfiniBand 或 RoCE 等 scale-out 网络覆盖更多机器，但每加速器带宽通常更低。',
    significance:
      '分布式推理会跨越两个域。高频 TP/EP 集体通信尤其适合留在 scale-up 内，较粗粒度请求路由和部分预填充/解码传输则更能容忍 scale-out。',
    benchmarkContext:
      '系统拓扑决定通信域。八卡节点中的 B200 与 GB200 NVL72 使用相关芯片，却拥有完全不同的 scale-up 组规模。',
  },
  'high-bandwidth-memory': {
    term: '高带宽内存',
    aliases: ['high-bandwidth memory', 'HBM'],
    plainEnglish: 'HBM 是紧挨芯片的一小池超高速内存，推理时模型权重和工作数据都要放在这里。',
    definition: '高带宽内存（HBM）是靠近加速器堆叠的内存，其带宽远高于传统服务器内存。',
    explanation:
      'HBM 存储模型权重、激活、工作区与 KV 缓存。容量决定哪些模型、批大小和并行布局能放入；带宽决定内存受限 kernel 能多快读取这些状态。',
    significance:
      'LLM 解码中，每个 token 往往读取的数据远多于计算量，因此 HBM 带宽是主要性能上限；额外容量即使在峰值算力相近时也能支持更高效的方案。',
    benchmarkContext:
      'InferenceX 硬件比较会区分 HBM 容量与带宽。例如 GB300 的容量更大，即使每芯片带宽相近，也能容纳 GB200 无法放入的更宽预填充/解码布局。',
  },
  'memory-bandwidth': {
    term: '内存带宽',
    aliases: ['memory bandwidth', 'HBM 带宽'],
    plainEnglish: '内存带宽就像向芯片计算单元供给数据的管道宽度；管道越宽，计算单元越不容易空等。',
    definition: '内存带宽是数据在加速器内存与计算单元之间传输的速率。',
    explanation:
      '当移动所需字节比执行算术更耗时，kernel 就是内存带宽受限。LLM 解码经常处于该状态，因为每一步都要为较少的新 token 计算流式读取模型/专家权重和 KV 缓存。',
    significance:
      '已经在等待内存的 kernel 不会因更多 tensor-core FLOPS 自动加速。量化、批处理、缓存压缩和专家分片可通过减少字节或摊薄权重读取改善性能。',
    benchmarkContext:
      '可谨慎结合并发曲线判断性能区间：小批次可能受启动或带宽限制，大批次则提高算术强度并接近计算饱和。应注明测量路径和字节统计口径。Blackwell 文章区分 DRAM 带宽、SMEM 填充吞吐量和 L2 流量；multicast 可将同一输入交付给多个目标，不必为每个交付字节都重新读取 HBM。',
  },
  nvlink: {
    term: 'NVLink',
    aliases: ['NVIDIA NVLink', '芯片高速互连'],
    plainEnglish: 'NVLink 是 NVIDIA 芯片之间的高速公路，让多张芯片的协作远快于普通服务器网络。',
    definition: 'NVLink 是 NVIDIA 用于 scale-up 域内芯片直接数据传输的高带宽加速器互连。',
    explanation:
      'NVSwitch 连接多个 NVLink 端点，使集合通信可以覆盖单节点或包含 72 颗芯片的机架级域。互连代际取决于平台：Blackwell NVL72 使用 NVLink 5，Rubin 文章则将 NVLink 6 Switch 列为 Vera Rubin 的组成部分。这种 scale-up 互连与系统之间的网络不同。',
    significance:
      '大型 TP，尤其是 Wide EP，会在每个生成 token 上交换数据。把通信留在 NVLink 上，可让机架级方案显著快于通过 scale-out 连接的相似芯片数量。',
    benchmarkContext:
      'InferenceX 同时比较节点级芯片与 NVL72。归因于单芯片算力前，应先理解系统拓扑与并行组宽度。',
  },
  quantization: {
    term: '量化',
    aliases: ['quantization', '低精度推理', '权重量化'],
    plainEnglish:
      '量化用更少 bit 保存模型数字，让模型更小、更容易搬运，通常会带来经过控制的精度损失。',
    definition: '量化使用比高精度基线更少的 bit 表示模型权重、激活或缓存值。',
    explanation:
      '更低精度减少内存占用与传输字节，并可使用更快的低精度 tensor-core 路径。完整方案必须说明量化对象、格式、缩放方式、kernel 支持和为稳定性保留的高精度运算。',
    significance:
      '标称格式不保证加速或质量不变；转换质量、校准、异常值、kernel 成熟度与硬件支持共同决定实际结果。',
    benchmarkContext:
      'InferenceX 把精度作为一级方案维度，并为代表性配置配套准确性检查。只有模型、工作负载、引擎和质量标准兼容时，FP8、FP4、NVFP4、MXFP4 与 INT4 才能公平比较。',
  },
  fp8: {
    term: 'FP8',
    aliases: ['8 位浮点'],
    plainEnglish: 'FP8 用紧凑的 8 位格式保存和计算模型数字，可减少内存占用并经常加快推理。',
    definition: 'FP8 是一组八位浮点格式，用于相对 FP16/BF16 降低模型存储、内存流量和计算成本。',
    explanation:
      '常见 FP8 编码在指数范围与尾数精度之间取舍。服务方案可能将 FP8 用于权重、激活、KV 缓存或部分 kernel，并配合缩放元数据和更高精度累加。',
    significance:
      'FP8 在新一代 NVIDIA 与 AMD 加速器上支持广泛，常作为稳定低精度基线；真实性能取决于端到端 kernel 覆盖，回退操作会抹平理论收益。',
    benchmarkContext:
      'InferenceX 的 FP8 标签覆盖完整方案，检查点文件名只是其中一项。引擎、注意力后端、KV 缓存格式、芯片代际和 MTP 设置都可能改变曲线。',
  },
  fp4: {
    term: 'FP4',
    aliases: ['4 位浮点'],
    plainEnglish: 'FP4 只用 4 bit 表示模型数字，能让推理更小更快，但可保留的数值细节也更少。',
    definition: 'FP4 指用于超低精度模型表示与矩阵运算加速的四位浮点格式。',
    explanation:
      '四位格式相对 FP8 再把权重存储与流量减半左右，但极小数值空间需要精心选择缩放和硬件专用 kernel；“FP4”可能指不同具体格式，而非统一编码。',
    significance:
      '对内存受限 LLM 推理，减少权重字节可带来巨大吞吐与容量收益；同时必须检查模型质量与不支持操作，避免精度损失或回退开销。',
    benchmarkContext:
      'InferenceX 尽可能标明 NVFP4、MXFP4 等具体格式，并验证代表性方案。不能把所有 FP4 曲线视为数值和运行方式完全相同。',
  },
  nvfp4: {
    term: 'NVFP4',
    expansion: 'NVIDIA 4 位浮点格式',
    aliases: ['NVIDIA FP4'],
    plainEnglish:
      'NVFP4 是针对 NVIDIA Blackwell 优化的 4 位模型数值格式，目标是少搬数据并利用最快的低精度硬件。',
    definition: 'NVFP4 是 NVIDIA 为 Blackwell tensor core 推理设计的块缩放四位浮点量化格式。',
    explanation:
      '权重和激活使用紧凑 FP4 值，并为小块附加缩放信息。具体检查点、缩放方案和 kernel 路径共同决定模型质量与吞吐量。',
    significance:
      'NVFP4 可减少权重带宽并启用 Blackwell FP4 计算路径，对大型 MoE 解码尤其有价值；只有引擎端到端支持模型注意力、路由和专家 kernel 时才能兑现收益。',
    benchmarkContext:
      'InferenceX 文章在匹配交互性时比较 NVFP4 与 FP8/INT4，并明确模型、工作负载和成本假设，因为单一精度标签并不是公平基准。',
  },
  mxfp4: {
    term: 'MXFP4',
    aliases: ['微缩放 FP4', 'OCP MX FP4'],
    plainEnglish: 'MXFP4 让每小组 4 位数字拥有自己的缩放值，使极紧凑的数字仍保留足够可用范围。',
    definition: 'MXFP4 是一种微缩放四位浮点格式，由小块数值共享缩放因子。',
    explanation:
      '块级缩放让四位值在局部保有可用动态范围，同时维持紧凑存储与传输；硬件和软件必须就块布局、缩放表示与矩阵 kernel 达成一致。',
    significance:
      'MXFP4 用于 AMD 及跨厂商低精度路径。实际结果由检查点制备与 kernel 覆盖决定，标称 bit 数无法完整描述。',
    benchmarkContext:
      'InferenceX 把 MXFP4 记录为完整引擎和硬件方案的一部分。与 NVFP4 或 FP8 比较时，应匹配模型、序列长度、质量要求和交互性目标。',
  },
  'mixture-of-experts': {
    term: '混合专家模型',
    aliases: ['mixture of experts', 'MoE', '稀疏 MoE'],
    plainEnglish:
      '混合专家模型像一支大型专家团队：每个 token 只调用最合适的少数专家，无需每次动用全员。',
    definition: '混合专家模型包含大量前馈专家网络，但每个 token 只会被路由到其中一小部分。',
    explanation:
      '路由器为每个 token 计算专家分数，top-k 路由激活所选专家及共享专家。这让模型总参数可远大于每个 token 实际使用的计算量。',
    significance:
      'MoE 用算术稀疏性换取系统复杂度：专家权重仍占内存，路由可能不均衡，分布式部署还需要 all-to-all 完成 dispatch 与 combine。',
    benchmarkContext:
      'InferenceX 覆盖拥有数百专家的模型，并在相关位置同时报告总参数与激活参数。TP、EP、DP、精度和网络拓扑决定 MoE 稀疏性是否真正转化为服务优势。',
  },
  'multi-head-latent-attention': {
    term: '多头潜在注意力',
    aliases: ['multi-head latent attention', 'MLA'],
    plainEnglish: 'MLA 会压缩模型对历史 token 的“笔记”，让长对话占用更少内存、继续生成的成本更低。',
    definition:
      '多头潜在注意力把 attention key/value 状态压缩到更低维潜在表示，以减少 KV 缓存大小与内存流量。',
    explanation:
      'MLA 不为每个历史 token 存储完整的逐头 key/value，而是保存压缩状态，并通过模型专用投影重建或消费所需表示；实现需要专用注意力 kernel。',
    significance:
      '减少 KV 缓存字节可提高可用上下文长度和并发，并缓解解码带宽压力；kernel 形状支持与张量并行布局仍会造成巨大性能差异。',
    benchmarkContext:
      'InferenceX 中多个 DeepSeek 衍生模型使用 MLA。文章会追踪某注意力后端在一种 heads-per-rank 形状高效、另一种形状失败或回退的修复。',
  },
  'sparse-attention': {
    term: '稀疏注意力',
    aliases: ['sparse attention', 'DeepSeek Sparse Attention', 'DSA'],
    plainEnglish: '稀疏注意力只回看长上下文中最有用的部分，无需重新检查每个历史 token。',
    definition: '稀疏注意力限制每个 query 可关注的历史 token，避免对全部上下文执行完整注意力。',
    explanation:
      '稀疏模式可选择局部、压缩、索引或学习得到的上下文子集，降低长序列计算与内存移动；模型架构与运行时必须有匹配的索引器和注意力 kernel。',
    significance:
      '稀疏注意力可让超长上下文变得可行，但理论稀疏不保证快速推理；索引构建、不规则访问、kernel 融合和精度支持决定实际收益。',
    benchmarkContext:
      'InferenceX 跟踪 GLM-5 与 DeepSeek-V4 等模型专用稀疏注意力栈。支持快速变化，因此引擎版本与后端选择是结果的一部分。在 Ascend 上，被选中的 KV 数据仍须按适合硬件的布局读取。若对齐、传输粒度和索引处理带来额外工作，减少参与注意力的 token 数并不自动等于最小化实际传输量。',
  },
  cuda: {
    term: 'CUDA',
    aliases: ['NVIDIA CUDA'],
    plainEnglish: 'CUDA 是让程序在 NVIDIA 芯片上运行的软件工具箱。',
    definition: 'CUDA 是 NVIDIA 的芯片计算平台、编程模型、编译工具链与软件库生态。',
    explanation:
      'LLM 引擎使用 CUDA kernel 和库执行矩阵乘、注意力、集体通信、图捕获、内存管理与融合操作；容器、驱动、CUDA 和芯片架构版本必须兼容。',
    significance:
      '服务性能取决于芯片之上的软件。新 kernel、CUDA Graph、编译器专用化和库版本都能在芯片不变时移动基准曲线。',
    benchmarkContext:
      'InferenceX 固定容器镜像，从而固定具体 CUDA 栈。历史比较可隔离仅更新引擎镜像对相同硬件与配置的影响。',
  },
  rocm: {
    term: 'ROCm',
    aliases: ['AMD ROCm'],
    plainEnglish: 'ROCm 是让 AI 和高性能程序在 AMD 芯片上运行的软件工具箱。',
    definition:
      'ROCm 是 AMD 的开放芯片计算软件平台，包含运行时、编译器、通信库及优化数学和 AI kernel。',
    explanation:
      'vLLM 与 SGLang 通过 ROCm、AMD 专用库和 kernel 项目在 Instinct 加速器上运行。模型支持取决于兼容的注意力、MoE、量化、集体通信与图执行路径。',
    significance:
      '软件成熟度可主导跨厂商推理结果。快速 kernel 与引擎开发已在相同 MI355X 硬件上带来数倍提升，而缺失路径会让理论性能强劲的硬件无法发挥。',
    benchmarkContext:
      'InferenceX 保存引擎版本与运行日期，因此能测量 ROCm 随时间的改进；某个时间点的比较不能直接推广到后续软件版本。',
  },
  vllm: {
    term: 'vLLM',
    aliases: ['开源 LLM 推理引擎'],
    plainEnglish: 'vLLM 是开源软件，通过组织请求和芯片内存，让语言模型高效服务大量用户。',
    definition:
      'vLLM 是开源 LLM 推理与服务引擎，重点提供高吞吐调度、高效 KV 缓存管理和广泛模型/硬件支持。',
    explanation:
      '其运行时协调连续批处理、分布式 worker、注意力后端、量化 kernel 和 OpenAI 兼容服务；生产方案也可把 vLLM worker 运行在 NVIDIA Dynamo 等编排层之下。',
    significance:
      'vLLM 版本与后端变化可显著改变性能。模型专用 MoE kernel、注意力 dispatch、Wide EP 通信与调度路径都会影响最终曲线。',
    benchmarkContext:
      'InferenceX 把 vLLM 作为一种引擎选择，并固定每个方案的具体镜像。应在模型、精度、工作负载与拓扑一致时比较，而不能把引擎名称当作固定性能等级。',
  },
  sglang: {
    term: 'SGLang',
    aliases: ['开源 LLM 服务引擎'],
    plainEnglish:
      'SGLang 是用于快速服务语言模型的开源软件，提供面向复杂 AI 工作负载的调度和优化功能。',
    definition: 'SGLang 是面向高性能 LLM 与多模态推理的开源服务引擎和语言模型编程系统。',
    explanation:
      '服务运行时包含连续批处理、前缀感知调度、分布式并行、投机解码，以及面向 NVIDIA/AMD 芯片的多种注意力和 MoE kernel 后端。',
    significance:
      'SGLang 快速迭代的版本和模型专用 kernel 可在硬件不变时显著改变吞吐量；低并发受调度开销影响，其他区间则由注意力、MoE 与通信 kernel 主导。',
    benchmarkContext:
      'InferenceX 会持续重跑固定版本的 SGLang 测试配置。对比不同版本的曲线，可以看出改动对整个运行区间的影响，也能发现单看峰值时容易被掩盖的回归或提升。',
  },
  'tensorrt-llm': {
    term: 'TensorRT-LLM',
    aliases: ['TRT-LLM', 'TRTLLM'],
    plainEnglish: 'TensorRT-LLM 是 NVIDIA 为自家芯片优化的 LLM 推理软件栈。',
    definition:
      'TensorRT-LLM 是 NVIDIA 用于在 NVIDIA 芯片上编译、优化和服务大语言模型的推理软件栈。',
    explanation:
      '它提供 NVIDIA 优化 kernel、量化路径、分布式执行和模型专用优化；既可作为服务后端，也可通过集成让其他引擎使用其衍生 kernel。',
    significance:
      '紧密硬件集成可快速支持 Blackwell 与 NVL72 功能，但模型支持和引擎兼容仍与版本相关，因此 TensorRT-LLM 标签必须对应具体容器与方案。',
    benchmarkContext:
      'InferenceX 同时包含直接 TensorRT-LLM、Dynamo TensorRT-LLM，以及 SGLang/vLLM 使用 TRT-LLM 衍生 kernel 后端的配置。',
  },
  'nvidia-dynamo': {
    term: 'NVIDIA Dynamo',
    aliases: ['Dynamo', '分布式推理框架'],
    plainEnglish:
      'NVIDIA Dynamo 协调大量芯片 worker，负责路由请求、搬运模型内存中的数据，并把读提示词和写答案分配给合适的资源池。',
    definition:
      'NVIDIA Dynamo 是用于编排请求路由、worker 池、KV 缓存移动和分离式服务的分布式推理框架。',
    explanation:
      'Dynamo 可把预填充与解码放在独立扩展的池中，并使用 vLLM 或 TensorRT-LLM 作为 worker 运行时。kernel 仍由这些引擎执行，Dynamo 负责外围数据与控制路径。',
    significance:
      '机架级性能由单芯片运行时、路由、缓存传输、拓扑感知与池大小共同决定。这些因素决定 Wide EP 和分离式推理能否提升端到端性能。',
    benchmarkContext:
      'Dynamo vLLM、Dynamo TRT-LLM 标签同时标识编排层与执行引擎。InferenceX 文章还会明确预填充/解码拓扑，因为两种 Dynamo 配置可能表现完全不同。',
  },
  'e2e-normalized-interactivity': {
    term: '端到端归一化交互性',
    aliases: ['E2E Normalized Interactivity', '归一化交互性', 'OSL/E2EL'],
    plainEnglish:
      '这个指标衡量一整条回答到达得有多快，既算首 token 之前的等待，也算之后的流式速度。',
    definition:
      '端到端归一化交互性是整条请求上的有效每用户 token 速率，即输出 token 数除以端到端延迟。',
    explanation:
      '把端到端延迟展开为 TTFT 加上输出长度乘以每输出 token 时间，该指标约等于 1 除以（token 间延迟加上 TTFT 除以输出 token 数），也就是常规交互性再加一项与首 token 等待成正比的惩罚。这里的“归一化”指按输出长度归一，既不是 0 到 1 的评分，也不是与其他系统对比后的相对值。',
    significance:
      '只看交互性，会奖励那些让用户先等很久、之后再快速输出的方案；只看 TTFT，则会奖励开头很快、随后拖沓的方案。把两者合成一个数字，可以暴露只在单一维度上好看的运行点。输出越短，TTFT 惩罚越明显，因为可供摊薄等待时间的 token 更少。',
    benchmarkContext:
      'InferenceX 把它作为 agentic 运行的实验性 X 轴模式，因此需要持久化的逐请求 trace，非官方运行 overlay 无法使用该视图。它是有意保留缺陷的：对高 TTFT 惩罚很重，也无法体现 prefill 与 decode 分离等优化的全部细节，所以 AgentX 提交仍会分别针对交互性和 TTFT 做优化。',
    measurement: { label: '常用单位', value: 'token/秒/用户（tok/s/user）' },
  },
  'tokens-per-dollar': {
    term: '每美元 token 数',
    aliases: ['tokens per dollar', 'tok/$', '每 1 美元 TCO 对应的 token 数'],
    plainEnglish:
      '每美元 token 数表示按图表注明的成本口径，每投入 1 美元基础设施开支可以产出多少 token。',
    definition:
      '每美元总 token 数用每芯片小时产出的总 token 数除以建模得出的每芯片小时全包基础设施成本。',
    explanation:
      '超大规模云厂商批量采购的自有硬件和 3 年承诺租赁两个版本分别采用对应的 TCO 每小时成本。Historical Trends 会插值对应的总吞吐量、输入吞吐量或输出吞吐量，再应用每小时成本系数。',
    significance:
      '该指标衡量硬件和软件的成本效率，因此比较时必须采用相同的模型、工作负载、交互性目标、token 类型和基础设施成本口径。',
    benchmarkContext:
      'InferenceX 分别提供按两种成本口径计算的每美元总 token 数轴：超大规模云厂商批量采购的自有硬件，以及 3 年承诺租赁；前者是仪表板的默认 Y 轴。每 GPU 小时 token 收入是另一个独立指标，只有它采用标准化 token 售价或 OpenRouter 价格。',
    measurement: { label: '常用单位', value: '每 1 美元 TCO 对应的 token 数（tok/$）' },
  },
  'energy-per-token': {
    term: '每 token 能耗',
    aliases: ['energy per token', 'J/token', '每请求能耗'],
    plainEnglish:
      '每 token 能耗表示系统产出一个 token 要花多少电，是每 token 成本在电力侧的对应指标。',
    definition:
      '每 token 能耗是产出单位 token 所消耗的电能，可以按全量供电口径统计，也可以取加速器实测遥测值。',
    explanation:
      '两种口径回答的是不同问题，不能混用。全量供电口径把包含供电与制冷开销在内的设施功耗预算除以实测 token 速率；实测口径来自运行期间的加速器遥测，只覆盖芯片本身。InferenceX 还会给出每次成功请求的实测能耗，以及平均功耗占 TDP 的百分比。',
    significance:
      '新建部署的约束往往是电力而不是资本开支，每焦耳产出更多 token 的系统能在同样的用电额度下服务更多需求。TDP 占比则单独反映一套方案究竟把加速器压到了什么程度，这是仅看按 token 归一的数值看不出来的。',
    benchmarkContext:
      '比较前请先看清标签：全量供电口径与实测口径之间相差整个设施开销。当底层遥测无效或统计范围不明确时，InferenceX 会屏蔽实测能耗，因此数值缺失意味着该测量不可信，而不是这次运行不耗电。',
    measurement: { label: '常用单位', value: '焦耳/token（J/tok）' },
  },
  'context-parallelism': {
    term: '上下文并行',
    aliases: ['context parallelism', 'PCP', 'DCP', '序列并行'],
    plainEnglish:
      '上下文并行把一条长提示词拆到多颗芯片上，让它们分担读取提示词和扫描注意力状态的工作。',
    definition:
      '上下文并行沿序列维度将注意力计算或 KV 状态分布到多个加速器，包括 prefill 上下文并行（PCP）和 decode 上下文并行（DCP）。',
    explanation:
      'PCP 划分新增 query-token 的计算，并通过 gather 或环形传递交换所需的 key 和 value，具体方式由实现决定。DCP 按 token 位置切分 KV 状态，再合并各 rank 的局部注意力结果和归一化统计量。Prefill 也可以使用 DCP 分片缓存；这些名称描述常见优化目标，并不对应互斥的执行阶段。',
    significance:
      '架构有足够多独立 KV head 时，张量并行可以切分这些 head。当 TP 并行度超过 head 数，或模型让多个 head 共享 latent cache 时，重复存储才成为问题。上下文并行可减少这种重复或分摊长 prompt 的计算，其通信与内存取舍取决于具体配置。',
    benchmarkContext:
      'InferenceX 将 DCP、PCP 并行度与 TP、EP、DP 一起展示。2026 年 11 月的 TPU AgentX 文章介绍了 GLM 的 DCP，以及 Kimi K3 在 prefill 阶段使用 DCP 的配置。应核对所选引擎、模型和版本的实际支持，不能从旧的厂商支持矩阵推断。',
  },
  'kv-cache-offload': {
    term: 'KV cache offloading',
    aliases: ['KV cache offload', 'KV offloading', 'KV 卸载', 'KV cache 分层'],
    plainEnglish:
      '把芯片放不下的注意力状态暂存到主机内存，长会话下一轮就能直接恢复，而不必整段重算。',
    definition:
      'KV cache offloading 把 KV block 从加速器显存移到更慢的存储层，先是主机 DRAM，其下还有 NVMe，并在后续请求复用该前缀时再读回来。',
    explanation:
      'offload 通常实现为写穿缓存：写入 HBM 缓存的前缀会同时写入较慢的一层，因此当 offload 池容量大致是 HBM 的 1.5 到 3 倍时效果最好。在 agentic 的上下文长度下，重新载入长前缀远比重算划算；但对短提示词结论相反，传输开销会超过它省下的 prefill。',
    significance:
      '长 agentic 会话超出 HBM 中 KV 容量的时间，远早于超出合理的 DRAM 预算，因此 offload 决定了有多少并发对话仍可恢复。它也会转移瓶颈：前缀能够留存之后，store 与 load 路径、传输批量化和索引记账才是值得优化的开销。',
    benchmarkContext:
      'InferenceX 会给每个使用了 KV offload 的数据点加上虚线光环，无论它是否位于 Pareto 前沿；点详情视图还会给出 offload 类型、引擎，以及芯片与 CPU 两侧的缓存命中率。Engram 参数 offload 搬运的是已学习的 embedding 行，而非请求相关注意力状态；表位于 HBM 之外本身并不能证明该运行使用了 KV offload。',
  },
  'cpu-offloading': {
    term: 'CPU offloading',
    aliases: ['CPU offload', 'DRAM offloading', '主机内存卸载'],
    plainEnglish:
      'CPU offloading 把模型数据或可复用注意力状态放到主机 DRAM，释放显存，但增加主机访存成本。',
    definition:
      'CPU offloading 将模型参数或 KV cache 放在主机 CPU DRAM，而非加速器 HBM。由服务实现决定采用显式复制，还是让 GPU 直接访问。',
    explanation:
      'KV cache offloading 通过 LMCache、SGLang HiCache、Mooncake Store、Dynamo KVBM 等系统保存请求相关注意力状态；参数 offload 则把已学习的模型数据放到 DRAM。Engram 文章中的 GPU kernel 通过 UVA 直接从固定页主机内存选择并反量化稀疏 embedding 行，同时保留完整 decode graph。两类路径的访问模式不同，应分别说明。',
    significance:
      '当并发会话的 KV 工作集总量超过 HBM 时，DRAM offloading 决定了有多少智能体会话仍可恢复。它并非免费容量：在高并发下过度依赖 DRAM 层会增加重载流量，可能把交互性拖到可接受水平之下，所以真正值得回答的问题是这一层什么时候有用，而不是它是否存在。',
    benchmarkContext:
      'AgentX 把 CPU KV offloading 视为允许但可选的优化。KV offload 标记与缓存命中率描述这条路径，不表示 Engram 参数放置。文章报告 B300 配置利用 DRAM offload 从 TP4 改为 TP2，Pareto 曲线最多改善 1.6x；这是特定配置的实测结果，并非 DRAM 的通用加速比。',
  },
  'nvme-offloading': {
    term: 'NVMe offloading',
    aliases: ['NVMe offload', 'SSD offloading', '闪存 KV cache 卸载'],
    plainEnglish:
      'NVMe offloading 将模型数据或注意力状态放到 SSD，以更昂贵的访问路径换取更便宜的容量。',
    definition:
      'NVMe offloading 把模型参数或可复用 KV cache 放到加速器和主机内存之下的 NVMe SSD 层。参数查表与 KV 前缀恢复是同一存储层级的两种不同用途。',
    explanation:
      'KV offloading 可以在 DRAM 淘汰后继续保存前缀，Engram offload 则检索已学习的 embedding 行。文章测试了 SSD 支持的内存映射表，其页面可能仍驻留文件系统缓存。未经优化的路径先把行 ID 复制到 CPU，去重并收集行，再传到 GPU。处于 warm 状态的页缓存消除了存储读取，但不能消除这些协调与复制。',
    significance:
      'NVMe offloading 实际上延长了长生命周期智能体会话的缓存存活时间，当 agent 需要等待工具、人类或 CI 数分钟时这一点尤为重要。它高度依赖工作负载：如果高并发部署下 DRAM offloading 已经在拖累延迟，更慢的一层也救不回来，因为瓶颈在重载带宽而不是容量。',
    benchmarkContext:
      '文章的 B200 配置在约 125 tokens/s/user 时，DRAM 每美元约提供 1.21 亿总 token，SSD 约为 5200 万。实验未启用 GDS，测量的是完整服务路径而非孤立的 SSD 延迟。该参数 offload 实验不能证明 AgentX 已支持 NVMe KV offloading。',
  },
  'kv-cache-manager': {
    term: 'KV cache 管理器',
    aliases: ['KV cache manager', 'Mooncake', 'LMCache', 'HiCache'],
    plainEnglish:
      'KV cache 管理器负责把注意力状态存放在芯片之外，并决定哪些保留、哪些淘汰、什么时候取回。',
    definition:
      'KV cache 管理器是位于推理引擎之下的可插拔层，负责跨存储层级保存可复用的 KV block，并管理其放置、淘汰与传输。',
    explanation:
      '引擎对外提供 connector 接口，因此 Mooncake Store、LMCache、SGLang HiCache 等管理器可以服务不同运行时。管理器按前缀哈希为 block 建立索引，把它们放在主机 DRAM、本地 NVMe 或远端后端；实际的字节搬运由 Mooncake Transfer Engine、NIXL 等传输引擎完成。同一个引擎内部可以并存多条路径。',
    significance:
      '一旦工作负载大量复用前缀，这一层的正确性和记账就和 kernel 速度同等重要。混合注意力模型更难处理：一个模型同时携带形状和生命周期都不同的多个 cache group，而假设单一 block 几何结构的 connector 无法描述它们。',
    benchmarkContext:
      'InferenceX 把 KV offload 引擎记录为运行元数据，并在 AgentX 点详情视图中展示。框架标签给出的是组合而不是单个引擎，因此一套方案会显示为 Mooncake ATOMesh 或 MoRI SGLang，而不只是引擎名。',
  },
  'kv-aware-routing': {
    term: 'KV 感知路由',
    aliases: ['KV-aware routing', '缓存感知路由', '会话亲和性'],
    plainEnglish: 'KV 感知路由把请求发给已经持有该会话状态的 worker，而不是发给当前最空闲的那个。',
    definition: 'KV 感知路由依据已缓存前缀状态所在的位置来选择 worker，而不是只看队列深度或负载。',
    explanation:
      '不带可复用历史的请求发给谁都行，此时只需考虑负载均衡；但带着数 MB 已缓存前缀的请求不同，把它发给没有该前缀的空闲 worker，就要为整条提示词再付一次代价。因此 router 会跟踪 cache 事件、按会话哈希到固定 worker，并让数据并行 rank 对其持有状态的会话保持粘性。',
    significance:
      '在数据并行注意力下，每个 rank 只拥有缓存池的一部分，长会话一旦落到错误的 rank 上就要全部重算，实测命中率会远低于理论上限。仅有亲和性也不够：不加约束的粘性会把负载集中到单个热点 worker，因此缓存均衡也必须进入路由打分。',
    benchmarkContext:
      '路由位于引擎之外，因此 InferenceX 把它视为方案的一部分：Dynamo vLLM、llm-d vLLM、Mooncake ATOMesh 这类标签同时标明编排层和运行时。它的开销正比于在线前缀的数量和长度，而不是生成的 token 数，所以在 kernel 变快之后，它可能成为 agentic 流量下的瓶颈。',
  },
  tilert: {
    term: 'TileRT',
    aliases: ['TileRT engine', 'TileRT 引擎'],
    plainEnglish:
      'TileRT 是面向极低延迟单用户生成的推理运行时，它把模型编译成一个常驻程序，而不是许多次 kernel 启动。',
    definition:
      'TileRT 是一款推理引擎，通过取消以单个 kernel 作为执行单元的范式，来实现超低延迟服务。',
    explanation:
      '常规运行时每个 decode 步骤都要依次派发一串 kernel，而在极小 batch 下，kernel 之间的启动与调度开销会盖过实际算术运算。常驻的 engine kernel 把工作保留在加速器上，这正是交互性坐标轴最右端得以企及的原因。',
    significance:
      '前沿曲线的高交互性一端与高吞吐一端是不同的工程问题，为其中一端调优的引擎很少能同时拿下另一端。对延迟敏感的产品来说，能达到每用户每秒数百 token 的方案很有价值，即便它的单芯片总吞吐量并不突出。',
    benchmarkContext:
      'InferenceX 将 TileRT 作为独立的框架标签，并在每个 SKU 最佳配置视图中特意保留它；否则只按吞吐量取胜的曲线会丢掉 TileRT 真正服务的那些运行点。比较时请在匹配交互性下进行，而不要只看峰值吞吐量。',
  },
  recipe: {
    term: '测试配置',
    aliases: ['recipe', '配置方案', '服务配置'],
    plainEnglish:
      '一套测试配置就是产生某条曲线的全部选择：模型、引擎、镜像、精度、并行策略和工作负载。',
    definition:
      '测试配置是指产生一条实测曲线所需的完整组合：模型、推理引擎与容器镜像、数值精度、并行策略、芯片系统和工作负载。',
    explanation:
      'InferenceX 上的每个数据点都属于某套测试配置，对同一套配置做并发扫描就画出它的曲线。改动其中任何一项都会得到另一套配置，而不是同一套配置的变体，因此升级引擎镜像会作为独立结果上报，而不会并入既有曲线。',
    significance:
      '芯片峰值规格无法描述服务性能，同一颗芯片在不同配置下可以相差数倍。把整套组合写清楚，结论才可核查：脱离配置的单个数字既无法复现，也无法与其他厂商公平比较。',
    benchmarkContext:
      'InferenceX 的测试配置主要跟随 vLLM 与 SGLang 官方 cookbook，并使用上游镜像，因此结果反映用户实际能部署的性能，而不是为基准测试特调过的镜像。数据点的提示框会展示背后的配置，并给出运行溯源链接。',
  },
  'tail-latency': {
    term: '尾部延迟',
    aliases: ['tail latency', 'p90', 'p99', '分位数延迟'],
    plainEnglish:
      '尾部延迟描述的是最慢的那部分请求，而不是典型请求，因为用户真正会注意到的正是这些。',
    definition: '尾部延迟是请求分布高分位处的延迟，例如 p90 或 p99，而不是均值或中位数。',
    explanation:
      '分位数回答的问题与平均值不同。p90 为 5 秒意味着每 10 条请求中至少有 1 条等了这么久，而这条请求可能正是卡住某个 agent 继续执行的那一条。真实服务中的延迟分布高度偏斜，均值可能远低于尾部，从而把问题完全掩盖。',
    significance:
      '容量规划通常按分位数而不是平均值来定，因为一个平均很快、尾部很慢的服务，对用户来说依然是不合格的。某些优化还会在改善均值的同时恶化尾部，而单一汇总数字只会把它记成一次明确的胜利。',
    benchmarkContext:
      'InferenceX 上报的指标都带分位数限定，并在坐标轴上标明，因此 p90 TTFT 与平均 TTFT 不会混在同一次比较里。agentic 运行的分布尤其偏斜，因为端到端延迟随输出长度增长，最长的生成会主导尾部。',
  },
  'service-level-objective': {
    term: '服务级目标',
    aliases: ['service level objective', 'SLO', '延迟目标'],
    plainEnglish: 'SLO 是一套部署必须兑现的性能承诺，例如十条请求中有九条要在一秒内返回首 token。',
    definition: '服务级目标是对某个服务指标设定的目标值，通常表示为对延迟或交互性的分位数约束。',
    explanation:
      '一条有用的 SLO 会同时给出指标、分位数和阈值。此时服务容量就是系统在不违反该约束的前提下能维持的吞吐量，它小于峰值吞吐量，也是运营方唯一可以据以规划容量的数字。',
    significance:
      '吞吐量曲线上的每个点都是可达的，但只有一部分满足既定承诺。两套系统的峰值吞吐量可能很接近，而在交互性或首 token 约束下能保留多少吞吐量却相差悬殊。',
    benchmarkContext:
      'InferenceX 不强加统一的行业 SLO，因为可接受的目标因产品而异：交互式编程需要较高的 token 速率，批处理则可以容忍数秒的首 token 延迟。请按自己的阈值读取前沿曲线，而不要直接比较峰值。',
  },
  'acceptance-length': {
    term: '接受长度',
    aliases: ['acceptance length', 'AL', '每次验证接受 token 数'],
    plainEnglish:
      '接受长度统计每次验证接受多少 token；引用数值时，需要确认是否包含目标模型额外生成的 token。',
    definition:
      '接受长度表示每次验证平均接受的 token 数。部分引擎只统计被接受的草稿 token，另一些会将目标模型额外生成的 token 计入长度。',
    explanation:
      '更多 token 通过验证，可以把目标模型验证成本分摊到多个输出上，但加速比仍取决于草稿生成和验证成本。只计草稿与计入额外 token 的口径下，接近 1 的数值含义不同。接受长度是 token 数，接受率是比例；比较时必须统一计数口径和草稿长度。',
    significance:
      '正因为接受率取决于内容，基准测试有可能在无意中左右结论。合成或匿名化文本对于在真实语料上训练的 speculator 而言属于分布外数据，实测接受率会朝任一方向偏离生产环境的真实值。',
    benchmarkContext:
      'AgentX 回放的是填充了合成 token 的匿名化 trace，因此不让接受率由这些内容自行决定。运行时改为套用一组固定接受长度，按模型、speculator、草稿长度和思考模式在外部 agentic 编码数据集上采集，从而保持厂商中立。',
  },
  'unofficial-run': {
    term: '非官方运行',
    aliases: ['unofficial run', '非官方 overlay', '社区运行'],
    plainEnglish: '非官方运行是尚未入库到已发布数据集的基准运行，但仍可通过 URL 叠加绘制在图表上。',
    definition:
      '非官方运行是指通过运行 ID 以 overlay 形式加载进仪表板的 CI 基准运行，其数据不来自已发布的数据库。',
    explanation:
      '在页面 URL 中加上运行 ID，就会拉取该次运行，并用专门的 overlay 配色把它的数据点、roofline 和表格行画在官方数据旁边。overlay 走的是独立的渲染路径，因此可以按硬件类型开关，也可以按运行逐个关闭，而不影响下方的官方数据选择。',
    significance:
      '结果发布通常滞后于产出，而正在调优某套配置的贡献者，需要在决定是否入库之前先看到新曲线与当前前沿的对比。overlay 让尚未定稿的运行可被审阅，同时不赋予它已发布测量结果的地位。',
    benchmarkContext:
      'overlay 的配色来自按运行序号分配的调色板，而不是硬件配色，因此不会被误认为官方数据。部分视图依赖只在入库运行中持久化的数据，这些视图会明确说明 overlay 不可用，而不是默默略过。',
  },
  'chunked-prefill': {
    term: '分块 prefill',
    aliases: ['chunked prefill', '分块预填充'],
    plainEnglish:
      '分块 prefill 把长提示词分片读取，而不是一次性读完，这样其他用户在此期间仍能持续收到 token。',
    definition:
      '分块 prefill 把提示词处理切分为固定大小的 token 分块，由调度器与正在进行的 decode 工作交错执行。',
    explanation:
      '不切分的 prefill 会占用加速器直到整条提示词处理完，所有正在流式输出的用户都得排在后面。切分之后调度器可以交替执行，让 decode 在分块之间继续推进。分块大小是一个可调参数：分块越大 prefill 效率越高，分块越小对 decode 的打断越少。',
    significance:
      '这项技术把某一个用户的首 token 问题，转换成对所有人来说小而平稳的开销，通常是更划算的取舍。提示词越长它越重要：单条不切分的十万 token prefill 足以让整套部署卡住。',
    benchmarkContext:
      '分块大小属于测试配置的一部分，同一条曲线上不同点的取值也可能不同，因此吞吐量的跳变有可能来自重新调参而不是新硬件。长的 agentic 提示词让这个参数变得关键，而定长短提示词场景根本暴露不出这一点。',
  },
  roofline: {
    term: 'Roofline 曲线',
    aliases: ['roofline', '前沿包络', 'roofline 曲线'],
    plainEnglish:
      '在 InferenceX 上，roofline 是按硬件配置在其最优点上画出的外包络线，用来展示它达到过的边界。',
    definition:
      'InferenceX 上的 roofline 是按硬件配置绘制的 Pareto 包络曲线，穿过该配置在当前所选坐标轴下未被支配的数据点。',
    explanation:
      '哪个角算“最好”取决于所选指标：吞吐量对交互性取右上角，而成本类指标数值越低越好，因此包络会锚定在所选指标组合定义的那个角上。x 值退化的点不具备入选资格，但在显示全部数据点的视图中仍会绘制。',
    significance:
      '直接看一团原始数据点容易挑选有利结果，因为调优不佳的配置也会贡献一些运营方绝不会选择的点。包络线展示的是每套系统可达的边界，而容量决策正是依据这个形状做出的。',
    benchmarkContext:
      '这与 HPC 中经典的 roofline 模型不同：后者把可达 FLOPS 与算术强度放在一起，用于判断计算受限还是访存受限，仪表板只借用了“上界”这一图形表达。roofline 方向按指标配置，因此同一批数据点在不同坐标轴下会得到不同的包络。Blackwell 微基准测试文章使用的是经典硬件 roofline，其中包含 shared memory 带宽斜率。这种指令级上限不同于仪表板根据实测点绘制的 Pareto 包络。',
  },
  'arithmetic-intensity': {
    term: '算术强度',
    aliases: ['arithmetic intensity', '运算强度', '计算访存比'],
    plainEnglish: '算术强度表示每搬运一个字节能做多少次运算，它决定瓶颈落在计算单元还是显存上。',
    definition: '算术强度是一次计算所执行的算术运算次数与其在显存和计算单元之间搬运的字节数之比。',
    explanation:
      'prefill 会用同一份权重处理大量 token，每个载入的字节都被反复复用，因此通常是计算受限的。decode 每一步每条序列只产出一个 token，却仍要读取权重和 KV cache，搬运了大量数据却只做很少运算，因此通常受显存带宽限制。',
    significance:
      '两个阶段受限于芯片的不同部分，这解释了为什么峰值 FLOPS 亮眼的规格书在 decode 上可能令人失望，也解释了 batching 为何有效：把多条序列合并会提高算术强度，因为每次权重读取被更多 token 复用。',
    benchmarkContext:
      '这一区别解释了数据中反复出现的形态。低交互性的点跑大 batch、算术强度高，接近计算上限；高交互性一端跑小 batch，跟随显存带宽，因此带宽更充裕的硬件常常在这里胜出，尽管其峰值吞吐量更低。引用每字节 FLOPs 时应注明存储边界：HBM、L2 和 SMEM 流量对应不同运算强度。即使按 HBM 计算显示复用充分，Blackwell 某些 MMA 形状仍可能受 SMEM 限制。',
  },
  'prefix-cache-hit-rate': {
    term: '前缀缓存命中率',
    aliases: ['prefix cache hit rate', '缓存命中率', 'KV 复用率'],
    plainEnglish:
      '命中率是指提示词中有多少 token 直接来自缓存而无需重算，在长会话中这通常是绝大部分。',
    definition:
      '前缀缓存命中率是 prefill 阶段由已缓存 KV 状态满足、而非重新计算的输入 token 占比。',
    explanation:
      '命中率必须与产生它的缓存层级一起看才有意义，因为从加速器显存读取的 token 与从主机内存取回的 token，代价完全不同。它也不只取决于容量：淘汰策略可能丢掉仍会被用到的前缀，路由也可能把请求发到从未持有该前缀的 worker。',
    significance:
      '在多轮流量下，命中率基本决定了 prefill 的开销，因为每一轮都会把整段对话再加一点新内容重新发过来。一旦复用率很高，剩余的 prefill 工作就主要是真正的新 token，瓶颈也从计算转向缓存管理。',
    benchmarkContext:
      'AgentX 点详情视图会按缓存层级分别展示命中率随时间的变化，并给出 prompt token 来源拆分。如果一个数据点在低命中率下报出很高的总吞吐量，说明它做的 prefill 工作远多于缓存良好的部署。',
  },
  warmup: {
    term: 'Warmup',
    aliases: ['warmup', 'warmup 阶段', '缓存预热'],
    plainEnglish: '性能采集开始前先做一轮预热，让系统进入稳态，而不是在缓存为空的状态下被打分。',
    definition:
      'warmup 是性能采集窗口之前的阶段，基准测试在此期间预热缓存并进入稳态，该阶段的请求不计入上报结果。',
    explanation:
      '冷启动系统在两方面都不像生产环境：缓存是空的，而且所有会话都从第 0 轮开始会造成同步的突发流量，这在真实部署中并不存在。因此 AgentX 会让每个对话从其历史中一个按 seed 选定的位置开始，先回放重建该状态所需的请求，再让每条回放通道继续前进若干请求，然后才开始测量。',
    significance:
      '测量窗口从哪里开始会改变结果。把预热过程算进去，前缀复用会显得比生产环境更差；完全不做预热，依赖缓存的方案则会在一个它们在生产中根本不会遇到的状态下被打分。',
    benchmarkContext:
      'AgentX 点详情视图会把两个阶段分开，便于分别查看遥测数据。warmup 请求的输出被限制为单个 token，因此它们的输出长度约为 1，交互性和 decode 曲线为空：单个 token 没有 token 间延迟。',
  },
  aiperf: {
    term: 'AIPerf',
    aliases: ['AIPerf', '回放框架', '负载生成器'],
    plainEnglish:
      'AIPerf 是发送基准流量的厂商中立客户端，负责重建录制的 agent 会话并记录每条请求的时序。',
    definition: 'AIPerf 是驱动 AgentX 运行、面向服务端点的开源 HTTP 负载生成与回放框架。',
    explanation:
      '它把每个会话重建为有向无环图：节点是请求，边携带依赖请求发出前需要等待的延迟。这一结构可以复现主智能体轮次、并行且稍后汇合的子智能体分支、一次性的辅助请求，以及轮次之间的工具调用停顿，而这些都是扁平的提示词列表无法表达的。',
    significance:
      '客户端本身就是测量的一部分。无法表达依赖关系的框架，会把 agentic 工作负载当成互相独立的请求发出，从而抹掉这个场景本要考察的突发性与复用特征。保持厂商中立同样重要，可以避免负载生成器偏向某一套服务栈。',
    benchmarkContext:
      'seed 固定了采样哪些对话、每个对话从哪里开始，以及用于填充匿名化 block 的合成内容，因此同一套配置重跑会回放同样的工作负载。同一模型的所有提交都运行相同的框架次版本，以保证结果可比。',
  },
  'pipeline-parallelism': {
    term: '流水线并行',
    aliases: ['pipeline parallelism', 'PP', '层间并行'],
    plainEnglish: '流水线并行让每颗芯片负责一部分层，沿链条传递激活值，而不是把每一层都切开。',
    definition:
      '流水线并行按层切分模型并分配到多个加速器上，每个阶段执行自己的层，并把激活值传给下一个阶段。',
    explanation:
      '通信是阶段边界处激活值的点对点交接，比张量并行所需的逐层集合通信便宜得多。代价是空闲：只有一条请求在途时，除当前阶段外其余阶段都在等待，只有持续的并发流量才能把流水线填满。',
    significance:
      '对最大的那批模型来说，这首先是容量手段，其次才是提速手段。有些前沿模型根本装不进单个节点，流水线并行才让它们可服务；当某项竞争性优化拒绝与任何方案组合时，它甚至是唯一选项。',
    benchmarkContext:
      'InferenceX 在数据点提示框和并行标签中与 TP、EP、DP 一起展示流水线并行度，且仅在大于 1 时显示。可组合性与并行度同样重要：一种会导致投机解码无法启用的阶段切分，代价可能超过它节省的显存。',
  },
  'dp-attention': {
    term: '数据并行注意力',
    aliases: ['DP attention', 'DPA', '注意力数据并行'],
    plainEnglish:
      'DP attention 让每个 rank 处理各自的一批序列并持有自己的缓存，而不是每个 rank 都存同一份副本。',
    definition:
      '数据并行注意力让每个 rank 在互不重叠的序列集合上各自计算注意力，因此每个 rank 拥有 KV cache 的私有份额，而专家层仍然共享。',
    explanation:
      '张量并行的注意力按 head 切分，在 head 数较少时会在各 rank 之间复制 KV 状态，浪费容量。DP attention 改为把整条序列分配给某个 rank，从而避免这种重复。各 rank 仍共同参与 MoE 集合通信，因此注意力是本地的，而专家分发仍是全局的。',
    significance:
      '由于每个 rank 只拥有缓存池的私有一份，请求落在哪里就成了影响性能的关键：长会话一旦被路由到不持有其前缀的 rank，就要全部重算。此时实测命中率会远低于理论上限，而原因与缓存大小毫无关系。',
    benchmarkContext:
      'InferenceX 会在数据点提示框的并行策略部分展示 DP attention。它是否有利取决于模型；当缓存局部性变成路由约束时，不启用它的配置有时反而占据前沿曲线。',
  },
  int4: {
    term: 'INT4',
    aliases: ['INT4', '4 位整数', 'W4A16'],
    plainEnglish:
      'INT4 用 4 位整数存放权重，把模型压小，让缺少原生 4 位浮点支持的硬件每个 token 少搬很多数据。',
    definition:
      'INT4 是主要用于权重量化的 4 位整数格式，通常为每一组数值配一个更高精度的缩放因子。',
    explanation:
      '整数格式的取值是均匀分布的，不像浮点那样疏密不一，因此 INT4 依赖分组缩放因子来跟踪每一块权重的局部数值范围。激活值通常保持更高精度，矩阵乘法在计算时实时反量化，这使得该技术更多是访存优化而不是算力优化。',
    significance:
      '它在缺少 4 位浮点硬件支持的平台上最有价值。在这类硬件上，INT4 是落地 4 位权重的现实路径，但通常比原生格式更依赖细致的校准，其精度必须实测验证而不能想当然。',
    benchmarkContext:
      'InferenceX 把 INT4 与 FP4、FP8、BF16 并列为独立的精度键，精度属于测试配置而不是显示选项。把 INT4 与原生 FP4 方案对比时，务必同时查看精度评估结果，因为两种格式并不等价。',
  },
  bf16: {
    term: 'BF16',
    aliases: ['BF16', 'bfloat16', 'brain float 16'],
    plainEnglish: 'BF16 是多数模型训练所用的 16 位格式，用它做推理也是量化方案精度对照的基准。',
    definition:
      'BF16 是一种 16 位浮点格式，指数范围与 FP32 相同而尾数更短，广泛用于训练，也常作为未量化的推理基线。',
    explanation:
      '保留 FP32 的指数范围，使 BF16 能很好地容纳 transformer 激活值的数值分布，格式转换很少需要窄格式所依赖的缩放机制。它牺牲的是精度而不是范围，体积是 FP8 的两倍、4 位格式的四倍。',
    significance:
      '在基准测试中它通常扮演参照系。decode 阶段以权重读取为主，因此 BF16 方案每个 token 搬运的数据远多于量化方案，往往位于吞吐量曲线更低的位置，同时定义了其他方案所对照的精度水平。',
    benchmarkContext:
      'InferenceX 把 BF16 作为精度键，并在规格页给出每个加速器的 BF16 稠密峰值算力。量化方案会通过精度评估验证，而不是默认无损，这正是 BF16 对照有意义的前提。',
  },
  'kv-cache-quantization': {
    term: 'KV cache 量化',
    aliases: ['KV cache quantization', 'FP8 KV cache', '量化 KV'],
    plainEnglish: '把对话缓存用更小的格式存放，让芯片装下更多上下文，并在生成时更快地把它读回来。',
    definition:
      'KV cache 量化用降精度格式存放注意力的 key 与 value 状态，与模型权重所用精度相互独立。',
    explanation:
      '权重精度与缓存精度是两个独立选择，一套方案可以用 FP8 权重搭配 BF16 缓存，反过来也可以。缓存位宽减半，加速器显存能容纳的 token 数大致翻倍，每个 decode 步骤要读取的字节数也减半，而这正是 decode 大部分时间在做的事。',
    significance:
      '在长上下文服务中，这往往比压缩权重更划算，因为高并发下最先耗尽显存的是缓存而不是权重。不同模型对精度的敏感度不同，量化 key 还是 value 也有差别，因此需要实测评估而不能一概而论。',
    benchmarkContext:
      '缓存精度属于测试配置的一部分，实践中还存在混合布局：有些模型会保留两份位宽不同的缓存缓冲区，分离式传输路径必须把它们成对搬运。阅读显存容量相关的结论时，请连同其背后的缓存格式一起看。Huawei profile 展示了 vector 相关路径上的量化工作，以及融合生产者与消费者边界的机会。评估缓存字节数减少的收益时，还须考虑转换成本、布局要求和经过验证的数值质量。',
  },
  'sliding-window-attention': {
    term: '滑动窗口注意力',
    aliases: ['sliding window attention', 'SWA', '局部注意力'],
    plainEnglish:
      '滑动窗口注意力让某些层只看最近一段 token，因此窗口填满之后它的缓存就不再继续增长。',
    definition:
      '滑动窗口注意力把每个 query 限制在固定长度的前文范围内，从而限定该层需要保留的 KV 状态。',
    explanation:
      '由于窗口长度固定，这类层的缓存会达到上限而不会随对话增长，较早的条目会随窗口推进被移出。模型通常把这类层与全注意力层交错排列，这样远距离信息在网络中仍有通路，而大多数层保持低成本。',
    significance:
      '有界的开销带来了分配器层面的问题。窗口页不断翻转，而持久的前缀页静止不动；当两者取自同一个池子时，短暂分配往往会把有价值的那份挤出去，于是长会话可能因为短命的窗口状态而丢失昂贵的全注意力历史。',
    benchmarkContext:
      '这些效应只在多轮流量中出现。单条短提示词既不会超出窗口长度，也不会争用缓存池，因此窗口感知的淘汰、offload 和分叉处理都表现为由 AgentX 推动的引擎工作，而不是定长场景的测试结果。',
  },
  'hybrid-attention': {
    term: '混合注意力',
    aliases: ['hybrid attention', '混合缓存模型'],
    plainEnglish:
      '混合模型在不同层使用不同的注意力类型，因此它的缓存是几种不同状态，而不是一块统一的数据。',
    definition:
      '混合注意力模型交错使用不同类型的注意力层，从而产生形状和生命周期各不相同的多个 KV cache group。',
    explanation:
      '统一模型每个 token 只有一种缓存布局，用单一 block 几何结构就能描述所有需要保存的内容；混合模型则不然：全注意力层、窗口层，以及循环或压缩状态同时存在，各有各的占用、各有各的丢弃时机，能否重建也不一样。',
    significance:
      '在状态需要离开加速器之前，这一区别是看不出来的。假设单一布局的 connector 无法说明某个 block 属于哪一组，因此会话最长的那些模型一度反而完全用不了 offload。循环状态最棘手，因为它累积了此前的全部内容，无法从相邻 token 重算。',
    benchmarkContext:
      'InferenceX 测试矩阵中的前沿开放权重模型越来越多采用混合结构，因此引擎对混合 cache group 的支持本身就是测试内容的一部分。offload、分离式传输和前缀复用都必须逐组扩展，而不能从统一结构的情形直接继承。',
  },
  'linear-attention': {
    term: '线性注意力',
    aliases: ['linear attention', 'GatedDeltaNet', '常数状态注意力'],
    plainEnglish:
      '线性注意力保存一份固定大小的运行摘要，而不是全部历史 token，因此内存不会随对话增长。',
    definition:
      '线性注意力用一个大小恒定、随 token 到达而更新的循环状态，替代不断增长的 key 与 value 缓存。',
    explanation:
      '标准注意力保存的状态与序列长度成正比，且每一步都要重新读取。线性或门控循环层改为携带固定大小的状态，用对每个位置的精确回忆换取有界的内存占用。GatedDeltaNet 这类结构只在部分层这样做，其余层保留全注意力，以维持精确的远距离查找能力。',
    significance:
      '在长上下文下，节省的存储相当可观，但这种状态改变了缓存的含义：它无法像窗口尾部那样由周围 token 重建，一旦丢弃就只能重放整个序列，因此复用需要显式的检查点机制，而不是普通的 block 复用。',
    benchmarkContext:
      'InferenceX 服务的模型中已有采用这类层的，引擎对循环状态的检查点与传输支持属于测试配置的一部分。一个模型可能在 day-zero 就能提供推理服务，却仍不支持这类状态的复用，表现为重复轮次上出乎意料的高 prefill 开销。',
  },
  nvl72: {
    term: 'NVL72',
    aliases: ['NVL72', 'GB200 NVL72', 'GB300 NVL72', 'Vera Rubin NVL72', '机架级系统'],
    plainEnglish:
      'NVL72 是一个机架，其中 72 个加速器共享同一张高速网络，因而更像一台大机器而不是一个集群。',
    definition:
      'NVL72 是 NVIDIA 的机架级系统，把 72 个加速器放进同一个 NVLink scale-up 域，而不是分散在多个八芯片节点中。',
    explanation:
      'NVL72 描述的是 NVLink 域的规模，并不限定某一代芯片或固定带宽。GB200 和 GB300 使用 Blackwell 世代硬件及 NVLink 5；Vera Rubin 则组合 Rubin GPU、Vera CPU 和 NVLink 6 Switch。比较时应查看具体平台，不能把 Blackwell 规格套用到所有 NVL72 机架。',
    significance:
      '开销以集合通信为主的技术，在大规模 scale-up 域中经济性会发生变化。宽专家并行把专家分散到许多芯片上，每个 token 都要付出 all-to-all 流量；在 scale-up 带宽下这可以承受，在 scale-out 网络上往往不行。',
    benchmarkContext:
      '机架级优势并非自动成立。更高的单芯片成本必须被赚回来，而在 agentic 流量下，编排层可能比网络更早成为瓶颈；因此对于不怎么用到宽并行的模型，NVL72 配置在按 TCO 归一化的吞吐量上有时会落后于八芯片节点。',
  },
  atom: {
    term: 'ATOM',
    aliases: ['ATOM', 'AMD ATOM', 'ATOMesh'],
    plainEnglish:
      'ATOM 是 AMD 自研的推理引擎，是它在厂商专用运行时这条路线上的答案，而非上游开源引擎。',
    definition:
      'ATOM 是 AMD 面向 Instinct 加速器的推理引擎，与 ROCm 上的上游 vLLM、SGLang 并列，定位为厂商自有运行时。',
    explanation:
      '它对 AMD 的意义，与厂商运行时对 NVIDIA 的意义相同：针对自家硬件调优，且可以跑在上游引擎前面。它的 router 名为 ATOMesh，最初是 SGLang router 的一个分支。该引擎最初面向单轮服务设计，因此支持长上下文多轮场景需要对其缓存管理器和 kernel 做大量改造。',
    significance:
      '厂商引擎可以在开源栈跟上之前展示硬件的能力上限，这既是有价值的证据，也是不便直接照搬的建议。多数实验室部署的是上游引擎，因此只在厂商运行时下成立的结果，并不能代表这些用户实际拿到的性能。',
    benchmarkContext:
      'InferenceX 把 ATOM 作为独立的框架标签，避免与同一加速器上的 vLLM 或 SGLang 结果混为一谈。想知道硬件能做到什么，就拿它与其他厂商运行时比较；想知道客户今天能部署什么，就拿它与上游引擎比较。',
  },
  aiter: {
    term: 'AITER',
    aliases: ['AITER', 'AMD AITER', 'ROCm kernel 库'],
    plainEnglish:
      'AITER 是 AMD 调优过的 kernel 库，决定注意力和矩阵运算在 Instinct 芯片上究竟能跑多快。',
    definition:
      'AITER 是 AMD 面向 Instinct 加速器的优化 kernel 库，供运行在 ROCm 上的推理引擎调用。',
    explanation:
      '引擎负责表达策略，kernel 决定它是否够快。AITER 提供调优过的注意力、矩阵和融合算子，引擎会用它替代通用路径。这个分发决策本身也可调优，而且在某种 shape 上取胜的 kernel 在另一种 shape 上可能落败，因此选择可能取决于上下文长度，而不是固定不变。',
    significance:
      '并行策略只有在 kernel 能表达时才算数，这正是 AMD 上的上下文并行和长上下文稀疏注意力以 kernel 工作而非引擎工作形式出现的原因。超大缓存还会暴露短请求根本触及不到的问题，例如缓存池跨过某个容量边界后地址运算溢出，从而静默访问错误的行。',
    benchmarkContext:
      '该库位于测试配置所固定的容器镜像内部，因此 AITER 的改进可以在引擎版本和硬件都不变的情况下推动曲线上移。在统一 shape 上实测到的 kernel 级收益，未必能在 agentic trace 上留存，缓存与调度带来的波动可能将其淹没。',
  },
  flashinfer: {
    term: 'FlashInfer',
    aliases: ['FlashInfer', '注意力 kernel 库'],
    plainEnglish: 'FlashInfer 是一个注意力 kernel 库，服务引擎直接调用它，而不必自己实现注意力。',
    definition:
      'FlashInfer 是开源的注意力 kernel 与后端库，供推理引擎在 prefill、decode 和投机验证中使用。',
    explanation:
      '推理特有的复杂性大多集中在注意力上：分页缓存、变长序列、分组 query head、稀疏模式，以及对草稿 token 的验证，都会改变 kernel 的形态。共享库让多个引擎复用同一份调优实现，引擎则按 shape 和硬件目标选择后端。',
    significance:
      '由于后端是被选择而不是固定的，kernel 的可用性就变成了可移植性问题。只为某一家厂商后端实现的功能，会让另一方退回通用路径；而在长上下文下，这不是小小的妥协，而是选错了 kernel。',
    benchmarkContext:
      '所使用的后端属于测试配置的一部分，改动它可以在硬件和引擎版本都不变的情况下推动曲线变化。正是这些 kernel 支持了循环状态的检查点，混合模型才得以参与前缀复用。Blackwell 文章参考 FlashInfer 注意力 kernel 选择 copy 测试配置，并区分 TMA 与 LDGSTS 路径。部分实现分析明确来自二进制推测，并非公开 kernel 源码已证实的事实。',
  },
  'cuda-graphs': {
    term: 'CUDA graph',
    aliases: ['CUDA graphs', 'graph capture', 'full-graph 模式'],
    plainEnglish: 'CUDA graph 把一整串芯片操作录制一次并整体回放，从而免去逐个启动它们的开销。',
    definition:
      'CUDA graph capture 把一串 kernel 启动及其依赖关系录制成可回放的图，从而一次性提交整段序列，而不是逐个算子启动。',
    explanation:
      '一个 decode 步骤会发出许多小 kernel，在小 batch 下它们之间的启动与调度开销可以与实际运算相当。把整步录制下来即可消除这部分逐次启动的开销。代价是图是固定的：shape 必须稳定，因此引擎会按分桶分别录制，并把真正动态的部分留在图之外。',
    significance:
      '这更多是延迟优化而不是吞吐量优化，恰恰在 batch 很小、交互性很高的场景最有价值。它也会与一切改变 shape 的因素相互作用，因此变长的 agentic 流量可能击垮过度特化的运行时，使其几乎为每个请求重新编译。',
    benchmarkContext:
      'graph 的使用方式取决于测试配置所固定的引擎镜像，因此它可以在硬件不变的情况下推动曲线变化。有些方案会录制稳定的算子，同时让依赖请求的注意力保持 eager 执行，这是在录制覆盖率与 shape 灵活性之间的有意折中。',
  },
  goodput: {
    term: 'Goodput',
    aliases: ['goodput', '有效吞吐量', 'SLO 约束吞吐量'],
    plainEnglish:
      'Goodput 只统计满足延迟目标的那部分工作量，看起来很快但赶不上截止时间的系统拿不到任何分数。',
    definition:
      'Goodput 指满足既定服务等级目标（SLO）的那部分吞吐量，例如首 token 时间上限或每用户每秒最低 token 数。',
    explanation:
      '原始吞吐量只关心服务器完成了多少请求，不管每个用户被服务得多慢。Goodput 先做一层过滤：只有满足运营方承诺的延迟或交互性约束的请求才被计入。两套吞吐量完全相同的系统，加上截止时间后 goodput 可能相差很大，因为一套在高负载下仍能压住延迟，另一套则让排队把所有请求都拖过界。',
    significance:
      '忽略 goodput 的容量规划要么多买要么超卖。若运营方按峰值吞吐量报价，但只有一半流量能在 SLO 内完成，实际需要的集群规模就是模型估算的两倍。goodput 是把基准测试曲线换算成部署真实承载用户数的那个数字。',
    benchmarkContext:
      'InferenceX 发布完整的吞吐量对交互性 Pareto 前沿，而不是单一 goodput 数字，读者可以套用自己的 SLO。像 TCO 计算器那样在固定交互性档位上读取前沿，本质上就是在该档位测量 goodput。',
  },
  'model-flops-utilization': {
    term: '模型算力利用率',
    aliases: ['MFU', 'model FLOPs utilization', 'MBU'],
    plainEnglish: 'MFU 把模型实际完成的有效运算与芯片理论峰值运算量相除，得到一个效率百分比。',
    definition:
      '模型算力利用率（MFU）是模型逻辑上需要的浮点运算量与硬件在相同墙钟时间内理论峰值运算量之比。',
    explanation:
      '峰值 TFLOP/s 假设每个 tensor core 每个周期都在满负荷工作，这在实际推理服务中从不成立。kernel 启动间隙、访存停顿、通信等待和不完美的批处理都会让算力闲置，MFU 把这些损耗折算进一个数字。decode 通常是访存受限的，因此 decode 阶段的 MFU 天然偏低，此时带宽版本的 MBU 往往是更真实的效率指标。',
    significance:
      'MFU 把硬件能力与软件成熟度区分开：峰值算力巨大但 kernel 不行的芯片，可能输给算力较低但喂得饱运算单元的芯片。硬件不变而 MFU 上升，正是软件进步的特征，而推理性能的大部分收益正来自软件。',
    benchmarkContext:
      'InferenceX 跟踪的是每颗芯片随时间交付的 token 数而非直接报告 MFU。硬件不变而性能大幅提升的反复出现的模式，例如模型发布数周内的数量级改进，本质上就是软件把利用率找回来的过程。',
  },
  'memory-bound-vs-compute-bound': {
    term: '访存受限与计算受限',
    aliases: ['memory bound', 'compute bound', '带宽受限'],
    plainEnglish: '当运算单元是瓶颈时工作负载是计算受限，当等待数据搬运是瓶颈时则是访存受限。',
    definition:
      '当 kernel 的运行时间由算术吞吐能力决定时称为计算受限，由操作数在内存与运算单元之间的搬运速度决定时称为访存受限。',
    explanation:
      '每个 kernel 都有算术强度，即运算次数与访问字节数之比。如果这个比值低于硬件的平衡点，内存系统会先于运算单元饱和。LLM 的 prefill 执行算术强度很高的大矩阵乘法，通常是计算受限；而 decode 为每个请求读取全部权重和 KV cache 只产出一个 token，通常是访存受限。',
    significance:
      '瓶颈资源决定了哪个硬件规格才重要。decode 的访存受限特性解释了为什么每次加速器发布都把 HBM 容量和带宽放在标题上，为什么量化通过减少搬运字节数来加速 decode，以及为什么算力一般但内存很快的芯片能在交互式服务中获胜。',
    benchmarkContext:
      'InferenceX 对并发做扫描，让系统在两种状态之间移动：低并发 decode 受带宽限制，高并发批处理则推向计算极限。每条吞吐量对交互性曲线的形状，反映了该配置发生状态切换的位置。内存瓶颈可能位于 SM 内，而不是 HBM。Blackwell 的 SS 与 TS MMA 对比改变了操作数位置，因此分析不同吞吐上限时必须区分存储层级，不能只对比 HBM 峰值带宽与峰值 FLOPs。',
  },
  'gpu-utilization': {
    term: 'GPU 利用率',
    aliases: ['GPU utilization', '芯片利用率', '加速器利用率'],
    plainEnglish:
      'GPU 利用率衡量加速器有多忙，但监控工具里常见的百分比可能很高，而真实效率仍然很低。',
    definition:
      'GPU 利用率指加速器用于有效工作的时间或能力占比，口径从粗糙的繁忙百分比到严格的模型算力利用率不等。',
    explanation:
      '基础监控工具里的利用率只说明有 kernel 驻留，不代表芯片被用得好，一个只占用单个计算单元的 kernel 也会显示为繁忙。更严格的度量把实际交付的运算量或带宽与硬件峰值对比。在推理服务中利用率还受流量影响：请求之间的空闲、低并发以及 agent 会话中的工具调用停顿，都会让花钱买来的芯片闲着。',
    significance:
      '集群经济性取决于利用率。批处理和调度做得好的部署与朴素部署之间，同样硬件上每 token 成本常常相差数倍，这正是推理软件和请求路由与芯片本身同样受重视的原因。',
    benchmarkContext:
      'InferenceX 报告每个交互性水平下每颗芯片的实际交付吞吐量而非利用率百分比，因此引擎、精度和并行方案之间的利用率差异，会直接表现为同一硬件上曲线之间的间距。Huawei profile 分别报告 stream 占用时间和任务耗时之和。Stream 重叠及混合任务类型，使这些耗时不能被解读为物理 Cube 或 vector 的独占利用率。Warp 占用率又是另一种指标。',
  },
  'continuous-batching': {
    term: '连续批处理',
    aliases: ['continuous batching', 'in-flight batching', '动态批处理'],
    plainEnglish:
      '连续批处理让新请求在旧请求完成的瞬间就加入正在运行的批次，而不是等整个批次全部结束。',
    definition:
      '连续批处理是一种在每个生成步都能接纳和退出请求的调度技术，当各序列在不同时刻完成时始终保持批次饱满。',
    explanation:
      '静态批处理先凑齐一组请求、一起运行、一起返回，因此一个批次要等最慢的成员结束。LLM 输出长度差异巨大，这种方式浪费大量算力。连续批处理在每次迭代重组批次：产出最后一个 token 的序列立即离开，排队中的请求在下一步顶上空位，加速器始终保持饱和。',
    significance:
      '这是现代 LLM 服务的奠基性优化之一，也是开源引擎取代朴素部署方式的重要原因。它在给定延迟下成倍提高吞吐量，并与分页式 KV cache 内存天然配合，使得槽位复用非常廉价。',
    benchmarkContext:
      'InferenceX 测试的每个引擎，包括 vLLM、SGLang 和 TensorRT-LLM，都使用连续批处理。并发扫描测量的正是各调度器在批次填满过程中维持交互性的能力，引擎实现之间的差异在这里显形。',
  },
  'paged-attention': {
    term: 'PagedAttention',
    aliases: ['paged attention', '分页 KV cache', 'KV cache 分页'],
    plainEnglish:
      'PagedAttention 像虚拟内存分页一样，把 KV cache 存进固定大小的小块，避免缓存内存浪费在用不到的空间上。',
    definition:
      'PagedAttention 是一种 KV cache 管理技术，通过映射表寻址的固定大小块来分配缓存，而不是为每个请求预留一整块连续区域。',
    explanation:
      '按请求连续分配必须为最长可能输出预留空间，而其中大部分永远用不上。分页借用了操作系统的做法：缓存块随序列增长按需分配，序列结束立即释放，共享相同前缀的序列还能通过写时复制共用缓存块。碎片率降到接近零，同样的 HBM 里能容纳多得多的序列。',
    significance:
      '这个由 vLLM 提出的思想解锁了让连续批处理真正获益的批次规模，并成为各推理引擎的标准做法。约束长上下文和智能体工作负载并发能力的，是有效 KV 容量而不是裸内存大小。',
    benchmarkContext:
      'InferenceX 配置中的所有引擎都以分页或分块形式管理 KV 内存。AgentX 这类长上下文场景的高并发数据点之所以可达，正是因为分页让数百个会话增长收缩时缓存浪费保持很小。',
  },
  'radix-attention': {
    term: 'RadixAttention',
    aliases: ['radix attention', 'radix tree 缓存', '基数树前缀缓存'],
    plainEnglish:
      'RadixAttention 把完成请求的 KV cache 按 token 内容存进基数树，任何新请求都能复用最长匹配前缀。',
    definition:
      'RadixAttention 是 SGLang 的前缀缓存设计，请求结束后把 KV cache 条目保留在基数树中，让共享 token 前缀的请求之间自动复用。',
    explanation:
      '基数树按 token 内容索引缓存片段，一次查找就能定位新请求已被计算过的最长前缀。复用是自动且跨请求的：多轮对话、许多用户共享的系统提示词、从共同历史分叉出的 agent 分支都会命中相同的缓存节点。近期最少使用等淘汰策略约束树占用的内存上限。',
    significance:
      '前缀复用把重复的 prefill 计算变成缓存命中。在每一轮都重发不断增长历史的 agent 流量里，这部分节省可以主导端到端成本。把复用做成结构性能力而不是可选项，是 SGLang 在此类工作负载上表现出色的重要原因。',
    benchmarkContext:
      'InferenceX 的 AgentX 轨迹保留了轮次之间和子智能体分支之间真实的共享前缀结构，因此具备强 radix 式复用能力的引擎在智能体场景中的首 token 时间和吞吐量，会明显好于固定序列场景的预测。',
  },
  'draft-model': {
    term: '草稿模型',
    aliases: ['draft model', 'speculator', '投机草稿模型'],
    plainEnglish:
      '草稿模型是投机解码中那个又小又快的模型，先猜出若干后续 token，交给大模型一次性验证。',
    definition:
      '草稿模型是投机解码中的轻量提议组件，生成候选 token 序列，由目标模型在单次批量前向中完成验证。',
    explanation:
      '草稿有多种形式：同家族的独立小模型、像 EAGLE 那样训练到目标模型上的额外预测头，或某些模型自带的多 token 预测头。草稿廉价地抢先生成几个 token，目标模型一次性检查全部候选，接受的 token 一起输出。被拒绝时回退到目标模型的输出，因此结果与目标分布一致。',
    significance:
      '草稿质量决定接受长度，接受长度决定加速比。匹配良好的草稿能在小批次下把 decode 速度提高数倍，而不匹配或过于激进的草稿会浪费验证算力，高负载下甚至拖慢服务。',
    benchmarkContext:
      'InferenceX 记录每个结果背后的投机方法和接受长度，并发布用于复现的基准接受长度分布，因为不切实际的接受率是基准测试数字脱离生产行为的经典方式。',
  },
  'offline-inference': {
    term: '离线推理',
    aliases: ['offline inference', 'batch inference', '批量推理'],
    plainEnglish: '离线推理处理一大堆没有用户在等的请求，唯一目标是每美元最多 token，而不是延迟。',
    definition:
      '离线推理是没有交互截止时间的模型服务，请求成批处理，目标是总吞吐量和成本而不是单用户延迟。',
    explanation:
      '合成数据生成、文档处理、embedding 回填和评估扫描都不在乎单个请求何时返回。调度器因此可以放开手脚：跑内存允许的最大批次、按前缀复用最大化的方式排序请求、把加速器压在吞吐量极限上。在线服务处于同一权衡的另一端，用吞吐量换取每个用户不低于某个交互性下限。',
    significance:
      '同一套硬件在离线模式与低延迟模式之间，每美元 token 数可以相差数倍，所以不说明工作点就报每百万 token 价格几乎没有意义。集群常常因此划分成不同的延迟档位。',
    benchmarkContext:
      'InferenceX 吞吐量对交互性曲线的最右端，即批次最大、单用户速度最低处，近似离线运行。在一条曲线的两端各读一次，就能看到该配置从在线到离线的完整成本区间。',
  },
  'long-context': {
    term: '长上下文',
    aliases: ['long context', '长上下文推理', '长上下文服务'],
    plainEnglish:
      '长上下文指模型一次要处理非常大量的对话、代码或文档，此时压力主要落在内存上，而不是原始算力上。',
    definition:
      '长上下文指提示词和累积的对话历史达到数万甚至数十万 token 的推理场景，此时 KV cache 容量、内存带宽和缓存复用主导服务行为。',
    explanation:
      'KV cache 随上下文中的每个 token 增长，prefill 开销增长得更快，因此长上下文流量会在算力耗尽之前先耗尽 HBM。编码智能体是最典型的来源：每一轮都把文件、工具输出和历史回答追加到可能持续数小时的会话中。模型架构用滑动窗口、潜在注意力、线性注意力和稀疏注意力应对，服务栈则用前缀缓存、向 DRAM 和 NVMe 的 KV cache offloading 以及上下文并行应对。',
    significance:
      '在短固定序列上测出的硬件与引擎排名无法直接迁移到长上下文流量，因为约束条件从算术吞吐量转移到了 KV 容量和数据搬运。并发上限表现为容量悬崖，而应对这些悬崖的系统能力，决定了智能体、检索流水线和文档分析是否具备可服务的经济性。',
    benchmarkContext:
      'InferenceX 从两个方向覆盖长上下文：固定序列场景钉住输入输出长度，例如 8K 输入 1K 输出；AgentX 则回放上下文逐轮增长、逼近真实 agent 工作集的多轮编码会话，并让并发扫描跨越 HBM 容量悬崖。',
  },
  'context-window': {
    term: '上下文窗口',
    aliases: ['context window', '上下文长度', '最大序列长度'],
    plainEnglish: '上下文窗口是模型一次能处理的最大 token 数，涵盖输入和到目前为止生成的全部内容。',
    definition:
      '上下文窗口是模型支持的最大序列长度，约束提示词、对话历史、检索材料与生成输出的 token 总数。',
    explanation:
      '注意力让每个 token 都能引用之前的 token，KV cache 为它们全部保存状态，所以更长的窗口意味着随长度增长的内存和计算开销。位置编码方案和训练长度决定可用窗口，服务栈则必须为其预算 KV 容量。现代前沿模型宣称几十万 token 的窗口，但序列接近上限时吞吐量和交互性都会下降。',
    significance:
      '长上下文让代码 agent、重检索流水线和文档分析成为可能，也让它们的服务成本变高。滑动窗口层、潜在注意力和线性注意力等架构响应，主要就是为了压弯窗口的成本曲线。',
    benchmarkContext:
      'InferenceX 从两个方向覆盖窗口：固定序列场景钉住输入输出长度，例如 8K 输入 1K 输出；AgentX 则回放上下文逐轮增长、逼近真实 agent 工作集的会话。',
  },
  'grouped-query-attention': {
    term: '分组查询注意力',
    aliases: ['GQA', 'grouped-query attention', 'multi-query attention', 'MQA'],
    plainEnglish:
      '分组查询注意力让多个查询头共享一组键值头，在几乎不损失质量的情况下缩小 KV cache。',
    definition:
      '分组查询注意力（GQA）是一种注意力变体，把查询头划分成若干组，每组共享一个键值头，从而降低每 token 的 KV cache 大小和带宽。',
    explanation:
      '标准多头注意力为每个头都保存键和值，缓存大小随头数增长。多查询注意力（MQA）把所有头折叠到一对键值上，最省内存但可能伤害质量。GQA 处于两者之间：一个模型可以用 8 个 KV 头服务 64 个查询头，把缓存缩小八倍。由于 decode 的主要开销就是读取 KV cache，这一节省直接转化为更快的 token 生成。',
    significance:
      'GQA 成为稠密开源模型的默认注意力布局，因为它正面攻击了 decode 真正受限的内存侧。它也为多头潜在注意力等更激进的 KV 压缩方案铺平了道路。',
    benchmarkContext:
      '注意力布局由各模型架构固定，因此 GQA 在 InferenceX 中表现为模型层面每 token KV 字节数的差异，进而塑造相同硬件和引擎版本下可达的并发与交互性。',
  },
  'active-parameters': {
    term: '激活参数',
    aliases: ['active parameters', 'activated parameters', '激活参数量'],
    plainEnglish:
      '激活参数是混合专家模型处理每个 token 时实际用到的权重，只占其庞大总规模的一小部分。',
    definition:
      '激活参数是稀疏模型中参与计算单个 token 的那部分权重，包括共享层加上路由器选中的专家。',
    explanation:
      '一个混合专家模型可能拥有上万亿总参数，但每个 token 只经过几百亿。每 token 计算量随激活参数量增长，这是稀疏前沿模型运行成本可以接受的原因。内存则是另一回事：每个专家都必须驻留在 HBM 里随时待命，所以容量需求和并行方案跟随总参数量，尽管算术量跟随激活参数量。',
    significance:
      '总参数与激活参数之分解释了现代推理服务的大部分经济性：万亿参数模型因此可以部署，专家并行因此要跨多颗芯片，按总参数量比较模型也因此说明不了服务成本。',
    benchmarkContext:
      'InferenceX 测试的 MoE 模型，包括 DeepSeek、Kimi、Qwen 和 MiniMax 家族，激活比都很低，其配置把专家分布到多个节点，正是因为总参数量决定了内存账单。',
  },
  'dense-model': {
    term: '稠密模型',
    aliases: ['dense model', '稠密 Transformer'],
    plainEnglish:
      '稠密模型对处理的每个 token 都动用全部参数，不像稀疏模型那样把 token 路由给少数专家。',
    definition: '稠密模型是所有权重都参与每次前向计算的神经网络，每 token 计算量与总参数量成正比。',
    explanation:
      '稠密 Transformer 是更简单的设计：每一层用全部权重处理每个 token。这让行为可预测、并行策略直接、单位参数的质量表现强，但服务成本随规模线性增长。混合专家模型打破了这一关联，每个 token 只激活一小部分权重，因此最大的前沿模型是稀疏的，而中小模型往往保持稠密。',
    significance:
      '稠密与稀疏之选驱动服务策略。稠密模型占用更少芯片、避开专家路由的复杂性；稀疏模型用大得多的内存占用和更重的跨芯片通信，换取单位算力更高的质量。',
    benchmarkContext:
      'InferenceX 的覆盖以运营方实际部署的大型稀疏前沿模型为中心，Llama 级别的稠密基线则提供对照，展示没有专家路由时张量并行和内存压力的表现。',
  },
  'reasoning-model': {
    term: 'Reasoning 模型',
    aliases: ['reasoning model', '深度思考模型', '思维链模型'],
    plainEnglish:
      'Reasoning 模型在回答前生成很长的隐藏思维链，用额外的输出 token 换取困难问题上更好的结果。',
    definition:
      'Reasoning 模型是被训练成额外花费生成 token 来推演问题的 LLM，在给出最终答案之前或同时产出大量中间推理。',
    explanation:
      '除了扩展训练算力，reasoning 模型还扩展测试时算力：它们用 token 来思考。一个数学或编程问题可能触发数千 token 的内部推演，输出长度相对聊天模型爆炸式增长。对服务而言，负载大幅偏向 decode，每请求的 KV cache 驻留量膨胀，每用户每秒 token 数成为决定难题几秒还是几分钟出答案的指标。',
    significance:
      'Reasoning 把推理变成了扩展前沿：能力现在通过在服务时花更多算力来提升，成倍放大对 decode 吞吐量的需求。它重塑了硬件优先级，转向内存带宽和互连，也是智能体工作负载主导当前基准设计的核心原因。',
    benchmarkContext:
      'InferenceX 测试的前沿模型都具备 reasoning 能力，其场景反映了这类流量：固定序列测试中的长生成，以及 AgentX 中推演与工具调用在多轮之间交织的完整 agent 会话。',
  },
  tokenization: {
    term: 'Tokenization',
    aliases: ['分词', 'tokenizer', 'token', 'BPE'],
    plainEnglish: 'Tokenization 把文本切分成模型实际读写的子词单元，所有性能和价格数字都以它计价。',
    definition:
      'Tokenization 是文本与模型处理的离散 token ID 之间的转换，使用通过字节对编码（BPE）等方法学得的固定词表。',
    explanation:
      'tokenizer 把常见词映射为单个 token，把较罕见的字符串拆成多个，英文平均大约四个字符一个 token。不同模型家族词表不同，同一段文本在不同模型下的 token 数可能差异明显。下游一切都以 token 计价：上下文窗口、KV cache 大小、吞吐量、每 token 延迟和每百万 token 价格，数的都是这个单位而不是字符或单词。',
    significance:
      'token 效率是一个隐藏的价格杠杆：同样内容用更少 token 表达的模型，在相同单价下更便宜。比较供应商或基准测试时不对 tokenizer 差异做归一化，会悄悄扭曲成本和速度结论。',
    benchmarkContext:
      'InferenceX 的指标以 token 计价，其 AgentX 轨迹用确定性合成 token 替换原始文本，同时保留每轮 token 数，因此回放的会话以与源工作负载相同的 token 算术压测服务系统。',
  },
  'sequence-parallelism': {
    term: '序列并行',
    aliases: ['sequence parallelism', 'SP', 'sequence parallel'],
    plainEnglish: '序列并行把一条长序列切分到多颗芯片上，让一个请求的 token 由多个加速器同时处理。',
    definition:
      '序列并行是沿序列的 token 维度在设备间做切分的策略，为超长输入分摊激活内存和注意力计算。',
    explanation:
      '张量并行切分的是权重，序列并行切分的是序列本身：每颗芯片持有一段 token 及对应的激活和 KV 状态。注意力因此需要通信，一颗芯片上的查询必须与其他芯片上的键值相遇，ring 式注意力算法把这些通信与计算重叠。在推理中，密切相关的上下文并行正是几十万 token 上下文的 prefill 变得可行的原因。',
    significance:
      '当单个请求而非批次过大时，序列式切分就是答案：一次百万 token 的 prefill 可能超出任何单芯片的内存和时间预算。它把上下文长度从一堵硬墙变成一个可扩展维度，代价是互连流量。',
    benchmarkContext:
      'InferenceX 记录每个配置的完整并行方案。长上下文智能体场景正是序列和上下文切分选择连同互连质量，把单芯片规格相近的系统明显区分开的地方。',
  },
  'all-gather': {
    term: 'All-gather',
    aliases: ['allgather', '全收集'],
    plainEnglish:
      'All-gather 是一种集合通信操作，结束时每颗芯片都拿到最初分散在所有芯片上的完整数据。',
    definition:
      'All-gather 是一种集合通信操作，每个参与设备贡献自己的分片，所有设备都收到全部分片拼接后的结果。',
    explanation:
      '分片执行经常需要重组完整张量：某些张量并行布局中矩阵乘法前的权重分片，或需要完整隐藏状态的操作之前各设备的激活。All-gather 把每个分片送到每个 rank，通常按 ring 或 tree 调度执行，开销随张量大小和参与者数量增长。它是 reduce-scatter 的对偶操作，两者组合起来就是一次 all-reduce。',
    significance:
      '与 all-reduce、all-to-all 一起，all-gather 是决定并行方案能否扩展的少数几个集合操作之一。它的延迟处在每一使用它的层的关键路径上，这也是芯片间 scale-up 带宽被大力宣传的原因。',
    benchmarkContext:
      'InferenceX 测试的每个多芯片配置都通过其并行方案频繁调用集合操作，而 CollectiveX 工作流直接在多家厂商硬件上测量这类操作，让通信行为可以在完整模型运行之外被比较。',
  },
  'reduce-scatter': {
    term: 'Reduce-scatter',
    aliases: ['reduce scatter', '归约散播'],
    plainEnglish:
      'Reduce-scatter 把每颗芯片上对应位置的数据求和，然后让每颗芯片只保留合并结果中属于自己的那一片。',
    definition:
      'Reduce-scatter 是一种集合操作，对所有设备贡献的张量做逐元素归约，并把归约结果按分片分发，每个设备一片。',
    explanation:
      '当每个 rank 都为同一张量计算出部分结果时，这些部分结果必须相加。Reduce-scatter 完成求和后只把下一步需要的那一片交给每个 rank，避免把完整归约张量发给所有人的浪费。一次 all-reduce 恰好等于 reduce-scatter 加 all-gather，调度器会根据下一个操作实际消费什么来选择融合形式还是拆分形式。',
    significance:
      '当下游只需要分片时，用 reduce-scatter 代替完整 all-reduce 能把每个 rank 的接收数据量减半。在 NVL72 这种规模下，集合通信流量与模型本身争夺互连带宽，这一点尤为重要。把这些集合操作与计算重叠，是成熟推理栈的标志性能力。',
    benchmarkContext:
      'InferenceX 中带张量并行分片的配置在每一层 Transformer 都会触发归约类集合操作，而 CollectiveX 存在的意义正是在推理实际使用的消息尺寸上，跨厂商发布这些原语的测量结果。',
  },
  infiniband: {
    term: 'InfiniBand',
    aliases: ['IB', 'InfiniBand 网络', 'NDR InfiniBand'],
    plainEnglish:
      'InfiniBand 是连接 AI 集群中各台服务器的高速低延迟网络，承担 NVLink 够不到的跨节点流量。',
    definition:
      'InfiniBand 是原生支持 RDMA 的交换式网络，是大多数大型 NVIDIA 集群中节点之间的 scale-out 互连。',
    explanation:
      '节点或机柜内部，芯片通过 NVLink 这类 scale-up 链路通信；越过这个边界，流量就进入 scale-out 网络，InfiniBand 在这里与支持 RDMA 的 Ethernet 竞争。InfiniBand 提供微秒级延迟、当前世代每链路数百 Gb/s 的带宽，以及 SHARP 这类在网归约能力。多节点推理、prefill 与 decode 分离、宽专家并行都把跨节点集合通信和 KV 传输放在这张网络上。',
    significance:
      '一旦模型跨节点，网络就与算力一样成为一级性能要素。网络选型塑造集群成本和厂商绑定，InfiniBand 与 Ethernet 之争是 AI 基础设施领域最核心的竞争战场之一。',
    benchmarkContext:
      'InferenceX 的多节点配置，包括分离式和机柜级结果，都跑在所在集群的 scale-out 网络上，配置元数据会记录互连类型，因为它对跨节点数字的可复现性影响重大。',
  },
  rdma: {
    term: '远程直接内存访问',
    aliases: ['RDMA', 'RoCE', 'GPUDirect RDMA'],
    plainEnglish:
      'RDMA 让一台机器直接通过网络读写另一台机器的内存，两边的 CPU 都不用参与数据拷贝。',
    definition:
      '远程直接内存访问（RDMA）是一种网络能力，由网卡在两台机器的内存之间直接搬运数据，绕过操作系统和 CPU 的拷贝开销。',
    explanation:
      '常规网络栈在两端都要经过内核缓冲区拷贝数据，消耗 CPU 周期和延迟。RDMA 网卡在已注册的内存区域之间直接传输，GPUDirect 进一步让网卡直接写入加速器的 HBM。InfiniBand 原生内置 RDMA，RoCE 则把同一套语义跑在 Ethernet 上。NCCL、RCCL 等集合通信库，以及分离式服务中的 KV cache 传输路径，都建在这些原语之上。',
    significance:
      'RDMA 是整个分布式 AI 栈的底座：没有它，跨节点集合通信和缓存传输早在链路跑满之前就会卡在 CPU 上。RoCE 变体让基于 Ethernet 的集群能以更低成本与 InfiniBand 竞争。',
    benchmarkContext:
      'InferenceX 的每个多节点结果在集合通信之下都依赖 RDMA 传输，分离式配置还依赖它完成 prefill 到 decode 的 KV 搬运，因此传输层成熟度是区分相似集群结果的因素之一。',
  },
  ualink: {
    term: 'UALink',
    aliases: ['Ultra Accelerator Link', 'UALoE'],
    plainEnglish:
      'UALink 是机柜内加速器之间高速 scale-up 链路的开放行业标准，是生态对 NVLink 的回应。',
    definition:
      'UALink 是面向加速器之间 scale-up 通信的开放互连规范，让机柜内的大量芯片以交换级速度共享内存流量。',
    explanation:
      'NVLink 证明了用低延迟内存语义网络连接的一机柜芯片可以表现得像一颗巨型加速器，但它是私有的。UALink 联盟定义了开放的等价方案，让 NVIDIA 之外的厂商也能构建机柜级域。UALink over Ethernet（简称 UALoE）把协议跑在 Ethernet 交换上，AMD Helios 世代的机柜采用这条路线，组成结构上对标 NVL72 的 72 芯片 scale-up 域。',
    significance:
      'scale-up 域的大小日益决定服务架构，宽专家并行和分离式部署都希望几十颗芯片处在同一张快速网络内。开放标准决定机柜级推理是继续作为单厂商优势，还是成为整个生态的能力。',
    benchmarkContext:
      'InferenceX 在硬件覆盖中把 AMD MI455X 机柜这类 UALoE72 级系统与 NVL72 系统并列，机柜级网络上市后即可在相同模型工作负载上正面对比。',
  },
  tdp: {
    term: '热设计功耗',
    aliases: ['TDP', '热设计功率包络'],
    plainEnglish:
      'TDP 是芯片设计上可持续消耗并以热量形式散发的功率，是每张加速器规格表上最醒目的瓦数。',
    definition:
      '热设计功耗（TDP）是芯片被设计为可持续运行的最大功率包络，其散热系统必须能够持续把这些热量排出。',
    explanation:
      '现代加速器每颗芯片的功耗在千瓦上下甚至更高，整机柜系统乘上去就是十万瓦量级。只看 TDP 还会低估真实账单：内存、网络、CPU、电源转换损耗和散热开销都叠加在上面，因此每芯片的全口径功耗明显高于芯片 TDP。数据中心容量按兆瓦出售，这些功率包络直接决定一个场地能容纳多少加速器。',
    significance:
      '电力已成为 AI 扩建的硬约束，在许多市场甚至排在资本之前。每芯片 TDP 的持续上升迫使行业转向液冷，也让每瓦性能与每美元性能一样，成为比较芯片世代的主要维度。',
    benchmarkContext:
      'Rubin 文章注明所测量产 SKU 的 TDP 为 2300 W，但设施吞吐量采用全口径市电功率归一化。TDP 既不是推理实测功耗，也不是设施总功耗。文中 DSX MaxLPS 部分讨论按工作负载规划供电，并将更细粒度的 PowerX 测量列为后续工作，没有把现有曲线当作实测功耗结果。',
  },
  pue: {
    term: '电源使用效率',
    aliases: ['PUE', 'power usage effectiveness', '能源使用效率'],
    plainEnglish: 'PUE 衡量数据中心每向内部计算设备输送一瓦电，总共要消耗多少瓦。',
    definition:
      '电源使用效率（PUE）是数据中心总功耗与 IT 设备功耗之比，1.0 意味着每一瓦都用于计算。',
    explanation:
      '制冷、电源转换和场地系统在服务器之外额外耗能。PUE 为 1.5 意味着每一瓦 IT 负载还要搭上半瓦开销，而现代超大规模 AI 设施借助液冷和高效配电把 PUE 压向 1.1 以下。AI 园区以数百兆瓦计，PUE 的微小差异就会摊出巨大的绝对能耗和成本。',
    significance:
      'PUE 把芯片级效率与场地经济性连接起来：芯片消耗的每一瓦在电表上都要乘以 PUE。当电力供给卡住 AI 扩建时，场地效率与芯片和软件一样进入竞争计算。',
    benchmarkContext:
      'InferenceX 每 token 能耗和每兆瓦 token 数背后的全口径功耗，已按现代 AI 数据中心的 PUE 水平计入场地开销，因此其成本与能耗比较反映的是落地的场地经济性而不是裸芯片瓦数。',
  },
  int8: {
    term: 'INT8',
    aliases: ['8 位整数量化', 'W8A8'],
    plainEnglish:
      'INT8 用 8 位整数加缩放因子存储数值，内存相比 16 位格式减半，支持的硬件上算力翻倍。',
    definition:
      'INT8 是一种 8 位整数数值格式，搭配每张量或每通道的缩放因子，用于量化推理中的模型权重和激活。',
    explanation:
      '整数量化通过缩放因子（有时还有零点）把浮点值映射到 256 个均匀间隔的等级上。均匀间隔对离群值处理得很差，因此 SmoothQuant 等技术先把激活中的离群值迁移到权重里，再按 W8A8 模式对两侧一起量化。在较早的加速器世代，INT8 是 16 位以下的主要快速路径，而新芯片增加了 FP8，同样位宽下指数位带来更宽的动态范围。',
    significance:
      'INT8 定义了 LLM 量化的第一波主流实践，在没有 8 位浮点支持的硬件上仍然重要。INT8 与 FP8 的对比也恰好展示了量化的核心权衡：均匀精度对动态范围。',
    benchmarkContext:
      'InferenceX 为每个结果标注精度，其精度对比页面存在的原因就是格式切换曾大幅移动曲线。Blackwell 和 MI350 级硬件上的现代配置偏好 FP8 和 FP4 路径，整数格式出现在特定的权重量化配置中。',
  },
  'weight-only-quantization': {
    term: '仅权重量化',
    aliases: ['weight-only quantization', 'W4A16', 'AWQ', 'GPTQ'],
    plainEnglish: '仅权重量化只把存储的模型权重压到低精度，运算本身仍在较高精度格式下进行。',
    definition:
      '仅权重量化把模型权重存为 4 位整数等低位格式，而激活和算术保持高精度，典型模式是 W4A16。',
    explanation:
      '权重是静态的，可以用 GPTQ、AWQ 等方法在离线阶段精心量化，选择能最小化质量损失的缩放和顺序。激活是动态的、更难压缩，保持 16 位可以绕开它们的离群值问题。服务时 kernel 在计算中即时反量化权重，因此访存流量减小，而乘加运算本身并没有变快。',
    significance:
      '由于 decode 是访存受限的，削减权重字节数直接加快 token 生成，也让更大的模型装进更少的芯片。仅权重方法让大型开源模型能在普通硬件上运行，在激活量化代价过高时仍是标准方案。',
    benchmarkContext:
      'InferenceX 在精度标签中区分仅权重配置与全低精度路径，因为 W4A16 配置和 NVFP4 配置所体现的硬件单元与带宽预算很不一样。',
  },
  'block-scaling': {
    term: '块缩放',
    aliases: ['block scaling', 'microscaling', 'MX 格式', '块浮点'],
    plainEnglish: '块缩放给每一小组低精度数值配一个共享缩放因子，找回超小格式自身缺失的动态范围。',
    definition:
      '块缩放是一种量化结构，数值以极低位宽格式存储，每个固定大小的块共享一个较高精度的缩放因子。',
    explanation:
      '一个 4 位数只能表示少数几个不同的幅值，远不足以覆盖模型张量的动态范围。把数值分成 16 或 32 个元素左右的块并附上共享缩放，每个块就能让格式对准自己的幅值范围。MX 标准格式如 MXFP4、MXFP8 使用 2 的幂缩放，NVFP4 则在 16 元素块上使用 FP8 缩放，粒度更细。',
    significance:
      '块缩放是 FP4 推理世代背后的关键思想：没有每块缩放，4 位浮点对前沿模型根本不可用。缩放格式和块大小的选择，如今是硬件厂商与量化方案之间真正的差异化点。',
    benchmarkContext:
      'InferenceX 在 Blackwell 和 MI355X 覆盖中的 NVFP4 与 MXFP4 结果都是块缩放格式，精度对比页面很大程度上就是为了展示这些配置相对同硬件 FP8 基线的得失。Blackwell 文章在匹配形状下比较 micro-scaling 与其他指令格式。饱和吞吐量接近，不代表单条指令延迟相同；指令级结果也不能验证模型量化后的准确性。',
  },
  'flash-attention': {
    term: 'FlashAttention',
    aliases: ['flash attention', '融合注意力 kernel'],
    plainEnglish:
      'FlashAttention 在高速片上内存中分块计算精确注意力，避免生成那个让注意力又慢又耗内存的巨大中间矩阵。',
    definition:
      'FlashAttention 是一种注意力算法，把计算分块安排在片上 SRAM 中并增量式重缩放结果，不在 HBM 中实体化完整分数矩阵就得到精确注意力。',
    explanation:
      '朴素注意力要把随序列长度平方增长的分数矩阵写入主存再读回，速度由带宽而非算术决定。FlashAttention 把整个计算融合进一个 kernel，让键值块流过片上内存，用在线 softmax 保持结果精确。后续版本和各厂商实现把这一思想扩展到新硬件世代、新头布局和面向推理的 decode 路径。',
    significance:
      '这个 kernel 家族让长上下文真正可行，把注意力从长序列的主导成本变成可控的一环。它也是最经典的例子之一，说明单个精心设计的 kernel 就能左右整个行业的性能。',
    benchmarkContext:
      'InferenceX 测试的所有引擎都依赖这一脉络的融合注意力 kernel，NVIDIA 硬件上经由 FlashInfer，AMD 上经由 AITER，那里的 kernel 改进经常在硬件不变的情况下移动已发布的曲线。',
  },
  triton: {
    term: 'Triton',
    aliases: ['OpenAI Triton', 'Triton kernel 语言'],
    plainEnglish:
      'Triton 是基于 Python 的加速器 kernel 编写语言，让 ML 工程师不写底层代码也能接近手工调优的速度。',
    definition:
      'Triton 是开源的 kernel 编程语言和编译器，开发者用类 Python 代码编写高性能加速器 kernel，在维护后端的厂商之间可移植。',
    explanation:
      '传统上写出峰值性能的 kernel 需要 CUDA 或汇编级调优的厂商专家知识。Triton 抬高了抽象层级：开发者编写块级程序，编译器处理访存合并、分块和调度。NVIDIA、AMD 等厂商维护后端，同一份 kernel 源码可以面向多种架构。推理引擎用它实现融合算子、量化路径和没有厂商库可用的 MoE kernel。这个名字与 NVIDIA Triton Inference Server 重名，后者是另一个独立的模型服务产品。',
    significance:
      'Triton 降低了模型研究者与硬件性能之间的门槛，其跨厂商后端具有战略意义，因为用它写的 kernel 不会锁定在单一芯片家族上。厂商把 Triton 生态运营得好不好，已经成为其软件叙事的一部分。',
    benchmarkContext:
      'InferenceX 配置中的引擎在 CUDA、CUTLASS 和 AITER 代码之外还携带大量 Triton kernel，因此编译器与后端成熟度是 NVIDIA 和 AMD 系统上引擎版本之间曲线移动的隐形推力之一。',
  },
  cutlass: {
    term: 'CUTLASS',
    aliases: ['CuTe', 'CUDA 线性代数模板库'],
    plainEnglish:
      'CUTLASS 是 NVIDIA 的模板库，提供搭建接近硬件峰值速度的矩阵乘法 kernel 所需的积木。',
    definition:
      'CUTLASS 是 NVIDIA 开源的可组合 C++ 模板库，用于构建面向各代 GPU tensor core 的 GEMM 及相关 kernel。',
    explanation:
      '峰值矩阵乘法性能要求对 tensor core 指令、共享内存搬运和异步流水线的精确编排，而且每代架构都不同。CUTLASS 把这套编排封装成可组合的部件，其 CuTe 层描述数据布局，kernel 作者可以拼装出接近峰值的 GEMM，并在尾部融合偏置、激活或量化缩放，而不必从零开始。推理引擎中大量高性能 kernel 直接建在它之上。',
    significance:
      'CUTLASS 是 NVIDIA 教生态使用每一代新 tensor core 的地方，包括 Blackwell 上的 FP4 和 FP8 路径。其模式向引擎扩散的速度，是新芯片多快达到宣称性能的真实变量。',
    benchmarkContext:
      'InferenceX 在 NVIDIA 硬件上的结果背后，GEMM 和注意力 kernel 大量源于 CUTLASS 衍生代码，引擎镜像里这些库的版本升级是平台追踪到的曲线逐日变化的常见来源。Blackwell 文章通过 CuTe MMA traits 和首选、回退 cluster 示例解释执行作用域与 launch 放置。公开部分在订阅者专享的 CUTLASS 实践讨论前结束，术语链接不会转载后续付费内容。',
  },
  nccl: {
    term: 'NCCL',
    expansion: 'NVIDIA 集合通信库',
    aliases: ['RCCL', 'NVIDIA 集合通信库'],
    plainEnglish:
      'NCCL 是 NVIDIA 的集合通信库，在集合操作中负责芯片之间的数据搬运，RCCL 是 AMD 的对应实现。',
    definition:
      'NCCL 是 NVIDIA 的集合通信库，在节点内经 NVLink、节点间经 RDMA 网络实现 all-reduce、all-gather、all-to-all 等跨 GPU 操作。',
    explanation:
      '框架不直接操作互连，而是调用一个集合通信库，由它发现拓扑并为每种消息尺寸选择算法和信道调度。NVIDIA 系统由 NCCL 负责，AMD 维护接口对齐的 RCCL 服务 ROCm 平台。调优是针对具体网络的：ring 与 tree 算法、协议阈值、信道数都随拓扑变化，同一模型在两个集群上的通信行为可能大不相同。',
    significance:
      '每个多芯片推理和训练任务都站在这一层之上，集合通信的回退会悄无声息地向整个集群征税。NCCL 与 RCCL 的接口兼容性同样至关重要，引擎可以面向同一套集合通信 API 覆盖多家厂商。',
    benchmarkContext:
      'InferenceX 的多芯片配置在每个张量并行和专家并行层都在调用这些库，而 CollectiveX 在推理相关的消息尺寸上跨厂商直接测量底层集合通信性能，把网络行为与模型行为分离开。',
  },
  gemm: {
    term: 'GEMM',
    expansion: '通用矩阵乘法',
    aliases: ['通用矩阵乘法', 'matrix multiply'],
    plainEnglish: 'GEMM 即通用矩阵乘法，是训练和推理神经网络时占据绝大部分算术量的那一种计算。',
    definition:
      'GEMM 是通用的矩阵乘矩阵例程，神经网络中的线性层、注意力投影和专家计算最终都归结为它。',
    explanation:
      'Transformer 主要由线性变换堆叠而成，服务一个模型就是执行海量矩阵乘法。tensor core 专为加速它们而存在，峰值 TFLOP/s 规格也是针对这类稠密运算给出的。形状决定效率：prefill 产生接近方形的大矩阵乘法能喂饱算力，decode 产生的细长矩阵则受带宽限制。MoE 还带来分组 GEMM，把许多小型专家乘法合并成一次高效启动。',
    significance:
      'GEMM 效率是行业里一切性能主张的地基。在真实服务形状下，尤其是 decode 的细长矩阵上，实际交付与峰值 GEMM 吞吐量的差距，解释了规格表比例为何预测不了基准测试排名。',
    benchmarkContext:
      'InferenceX 每条曲线背后都是来自 CUTLASS、hipBLASLt 和 Triton 生成代码的 GEMM kernel 堆栈，量化配置最终也站在各厂商在其调度器产生的形状上执行低精度 GEMM 的能力之上。Blackwell 指令测试表明，tile 形状、操作数位置和在途 MMA 数量会改变可达吞吐量。饱和指令流没有包含完整 GEMM kernel 的部分 load、同步和 epilogue 成本。',
  },
  'kernel-fusion': {
    term: 'Kernel 融合',
    aliases: ['kernel fusion', '算子融合'],
    plainEnglish:
      'Kernel 融合把多个小的芯片操作合并成一个，中间数据留在快速内存里而不是反复经过 HBM。',
    definition:
      'Kernel 融合把多个连续操作合并为单次 kernel 启动，中间结果保留在寄存器或片上内存中，而不是在步骤之间写回主存。',
    explanation:
      '未融合的矩阵乘法、偏置加法、激活函数序列，每一步都把中间张量写入 HBM 再读回。融合成一个 kernel 就消除了这些往返和中间的启动开销。融合可以在库里手工实现，可以通过 CUTLASS 式的模板尾部实现，也可以由 torch.compile 和基于 Triton 的栈自动完成。FlashAttention 是这一思想最著名的单个例子。',
    significance:
      '在访存受限的推理中，消除中间流量比提升原始算术能力更值钱，因此融合是引擎手中最可靠的杠杆之一。引擎版本间的提速，很大一部分可以归结为更激进或更精准的融合。',
    benchmarkContext:
      'InferenceX 配置钉住的引擎镜像在不同版本和硬件后端上的融合 kernel 构成不同，这是逐日追踪中硬件不变而曲线移动的常见原因：面向新模型和新精度的融合 kernel 落地了。Huawei profile 将反复出现的量化边界视为融合机会。移除边界可能减少流量或 launch，但新增存储压力与依赖也可能降低重叠程度，因此被消除任务的耗时之和不等于有保证的步骤耗时节省。',
  },
  tpu: {
    term: 'TPU（张量处理单元）',
    aliases: ['TPU', 'Tensor Processing Unit', 'Google TPU', 'Cloud TPU'],
    plainEnglish:
      'TPU 是 Google 为自家 AI 负载设计的加速器，现在也开始对外出售或出租，用于其他公司的推理服务。',
    definition:
      'TPU（Tensor Processing Unit）是 Google 自研的加速器，核心由大尺寸 systolic 矩阵单元、片上向量存储（VMEM）、处理不规则计算的 SparseCore，以及名为 ICI 的芯片间互连组成。',
    explanation:
      'Google 内部的搜索、广告、YouTube 和每一代 Gemini 都运行在 TPU 上。每颗芯片包含负责矩阵乘法的 TensorCore（内部是 MXU systolic 阵列）和负责 embedding 查表与数据搬运的 SparseCore。XLA 编译器在这些单元之间调度计算，编译器切分不好的算子则由 Pallas kernel 补齐。芯片之间通过 ICI 直接互连，组成数千颗芯片的 pod，数据不经过主机 CPU。Ironwood（TPUv7）是 Google 第一代面向外部推理客户的产品，TPUv8 则拆分为训练用的 8t 和推理用的 8i。',
    significance:
      '这种设计用单芯片峰值换取系统级成本优势。宽矩阵单元、低延迟 torus 网络和编译器驱动的调度，让 Google 的每 token 成本低于规格表的推算；但 tile 几何会惩罚填不满阵列的模型形状。TPU 能否被外部广泛采用，取决于 PyTorch 原生的 TorchTPU 栈能否在 vLLM 和 SGLang 中追平 CUDA 生态。',
    benchmarkContext:
      '2026 年 9 月的 Official Preview 对比了 FP8 聚合服务下的 TPUv7 与 B200、B300。11 月的后续文章新增 Muse Spark Open、GLM、Qwen3.5 和 Kimi K3 的 TPUv7 AgentX 结果，包括 llm-d 分离式服务。比较两篇文章时，必须区分负载、精度、成本口径和延迟坐标轴。',
  },
  'tpuv7-ironwood': {
    term: 'TPUv7 Ironwood',
    aliases: ['Ironwood', 'TPU v7', 'TPUv7', 'v7x'],
    plainEnglish:
      'Ironwood 是第七代 TPU，也是 Google 第一款卖给其他公司、让它们跑自己推理业务的 TPU。',
    definition:
      'TPUv7 Ironwood 是 Google 的加速器，每颗芯片有两个独立计算 die、原生 FP8 硬件、256x256 的 MXU、约为 Trillium 六倍的 HBM 容量，以及 3D torus 结构的 ICI 网络。',
    explanation:
      'Ironwood 放弃了 TPU v4 和 v5p 的 MegaCore 设计，后者把两个核心融合为共享同一内存空间的单个逻辑设备。Ironwood 的两个 die 各自作为独立逻辑设备运行，通过 die-to-die 链路相连，因此框架看到的是每颗芯片两个设备。每颗芯片有 2 个 TensorCore 和 4 个第三代 SparseCore。pod 的基本单元是 4x4x4 共 64 颗芯片的立方体，再通过光电路交换机拼接成 9,216 颗芯片的 superpod。Ironwood 没有原生 FP4 矩阵运算，但服务配置仍可存储量化后的 FP4 权重，并在计算时转换。权重格式与硬件运算支持是不同属性。',
    significance:
      '这是 Google 第一次用可直接购买或租用的芯片，去争夺外部推理负载。仅 Anthropic 就承诺采购超过一百万颗 TPU。在 TPUv8i 加入原生 FP4 之前，只有 FP8 的计算路径限制了它与 Blackwell 的对比范围。',
    benchmarkContext:
      '在 InferenceX Official Preview 中，Ironwood 以 FP8 服务 Qwen3.5 397B，在每用户 100 tok/s 的交互性下每百万 token 成本约 0.181 美元，B200 为 0.222 美元，B300 为 0.276 美元。在每用户 20 tok/s 下，按外部 TCO 计算，它的每美元 token 数比 B200 高 50.4%，比 B300 高 96.0%。',
    measurement: {
      label: '每用户 100 tok/s、FP8 8k1k 下的成本',
      value: '每百万 token 0.181 美元，B200 为 0.222 美元，B300 为 0.276 美元',
    },
    figure: {
      images: [
        {
          src: '/images/glossary/tpuv7-ironwood-package-photo.webp',
          width: 780,
          height: 835,
          alt: '放在展示台上的 TPUv7 Ironwood 封装照片，下方刻有 Ironwood 字样。',
        },
        {
          src: '/images/glossary/tpuv7-ironwood-package.webp',
          width: 2000,
          height: 1279,
          alt: '同一张照片的标注版：两个计算 die 之间是 die-to-die 边界，两侧各有四个 HBM3E 堆栈，die 上方是 ICI SerDes chiplet，顶部两角各有一个 dummy die。',
        },
      ],
      caption: '来源：SemiAnalysis，[Google](https://docs.cloud.google.com/tpu/docs/tpu7x)',
    },
  },
  mxu: {
    term: 'MXU（矩阵乘法单元）',
    aliases: ['MXU', 'Matrix Multiply Unit', 'systolic array', '脉动阵列'],
    plainEnglish: 'MXU 是 TPU 内部做矩阵运算的乘加单元网格，只有每个单元都有真实计算时才能跑满。',
    definition:
      'MXU（Matrix Multiply Unit）是 TPU TensorCore 核心的 systolic 阵列，一个二维乘加单元网格，权重固定在阵列中，激活值从边缘流入。',
    explanation:
      '权重加载进阵列后保持不动，激活值从一侧进入，部分和逐格向前传递并累加，最终结果从另一侧流出，中途不经过内存。TPU v5 及之前使用 128x128 阵列，每周期 16,384 次 MAC；从 v6e 开始直到 Ironwood，阵列扩大到 256x256，每周期 65,536 次 MAC。XLA 编译器会把小于阵列边长的矩阵维度补齐到整块 tile，而每个补齐的单元在那个周期同样占用一个 MAC。',
    significance:
      '更宽的阵列只有填满时才没有代价。在 256 宽的 MXU 上，head dim 为 128 会让注意力矩阵乘法的利用率上限只有 50%，head dim 为 64 则在写任何 kernel 代码之前就被限制在 25%。GPU 矩阵核心消费的是小 tile，同样的形状在 H100 或 B200 上几乎没有损耗。在 GPU 上随意选择的模型超参数，在 TPU 上会直接变成吞吐量损失。',
    benchmarkContext:
      'TPU 上的模型 bring-up 成本取决于模型与 MXU 的匹配程度，而不是模型的流行程度。Qwen3.5 被选为 TorchTPU 的第一个 bring-up 模型，部分原因就是它的形状匹配得比较干净；InferenceX Official Preview 描述的 Pallas kernel 工作，核心目标也是让阵列保持满载。',
  },
  sparsecore: {
    term: 'SparseCore',
    aliases: ['SparseCore', 'SparseCores', 'TPU SparseCore', 'SC'],
    plainEnglish:
      'SparseCore 是 TPU 芯片上的辅助核心，负责 gather、数据搬运等不规则任务，让矩阵单元专心做乘法。',
    definition:
      'SparseCore 是 TPU 上专门处理稀疏和不规则操作的核心，负责 embedding 查表、gather、permute 和数据搬运，与同一芯片上的稠密 TensorCore 并行运行。',
    explanation:
      'Ironwood 每颗芯片有 4 个第三代 SparseCore 和 2 个 TensorCore。稠密矩阵引擎处理不规则访问模式时效率很低，因此 TPU 团队把这类工作交给 SparseCore。在外部推理栈中，把每个专家的 token 收集成连续分组的 MoE permute、ragged gather-reduce 路径中的 top-k 权重 gather，以及 ReduceScatter 集合通信都在 SparseCore 上运行。TensorCore 继续执行专家矩阵乘法，SparseCore 同时重排数据并搬运部分和，双缓冲让两者重叠。',
    significance:
      'offload 并非没有代价。能装进 VMEM 的小集合通信放到 SparseCore 上可能因为启动开销而更慢，所以 Qwen3.5 用一个由 VMEM 容量推导出的阈值来决定哪些 all-reduce 和 all-gather 需要迁移。这个分工的调优是逐层延迟收益的常见来源。',
    benchmarkContext:
      'SparseCore MoE permute 重写在 Ironwood 上使 8k1k 服务吞吐量提高 12%，同时降低了 TTFT 和 TPOT。把 top-k 权重 gather 迁移过去后，DeepSeek-V3 微基准中 TensorCore 开销从 29 微秒降到 14 微秒；集合通信阈值在并发 64 和 128 下分别带来 2.7% 和 5.7% 的收益。',
  },
  vmem: {
    term: 'VMEM（向量存储）',
    aliases: ['VMEM', 'vector memory', 'TPU 片上存储'],
    plainEnglish:
      'VMEM 是 TPU kernel 直接读写的片上高速暂存区，kernel 占用多少 VMEM 决定了它能提前预取多远。',
    definition:
      'VMEM 是 TPU TensorCore 上由软件管理的片上向量存储，Pallas kernel 从 HBM 往这里加载数据并在此计算，作用类似 GPU 的 shared memory。',
    explanation:
      'Pallas kernel 通过双缓冲隐藏 HBM 延迟：在当前块计算时把下一块预取进 VMEM，所以两个块必须同时放得下，计算块的大小决定了预取深度。向量单元按最后一维为 128 lane 的 tile 读取 VMEM，末维更小的数组会被补齐。Gated DeltaNet 层的循环状态在 HBM 中以 BF16 存储，但在 VMEM 内仍以 FP32 计算，这使 HBM 占用减半而算术精度不变。',
    significance:
      'VMEM 压力会在意想不到的地方表现为性能回退。为异步 GDN 状态传输增加第二组缓冲区时，一度导致数据并行注意力回退，直到复用了 scratch buffer 才恢复。集合通信是否 offload 到 SparseCore 也以消息能否装进 VMEM 为门槛。TPU kernel 作者预算 VMEM 的方式，与 GPU kernel 作者预算 shared memory 和寄存器一样。',
    benchmarkContext:
      'ragged paged attention v3 的修复把 KV 计算块与预取块分开，预取块保持 16k token，计算块缩到 4k，为预取缓冲释放出 VMEM，使 Qwen3-0.6B 的 decode 吞吐量从每秒 64.9k token 提高到 96.3k。VMEM 容量恢复后，异步 GDN 状态传输在并发 512 下带来 11.3% 的收益。',
  },
  ici: {
    term: 'ICI（芯片间互连）',
    aliases: ['ICI', 'TPU 互连', 'ICI fabric'],
    plainEnglish: 'ICI 是 TPU 专用的网络，让整个 pod 内的芯片直接交换数据，不需要经过主机 CPU。',
    definition:
      'ICI 是 Google 为 TPU 设计的芯片间互连，一种点对点网络，直接在芯片之间传输激活值、梯度和 KV cache，不经过 PCIe 或通用网卡。',
    explanation:
      '每颗 TPU 通过 ICI 链路连接 torus 中的邻居：v2 和 v3 的 2D torus 有 4 个邻居，v4 起的 3D torus 有 6 个。光电路交换机把 64 芯片立方体拼接成数千颗芯片的 pod，同时保留 wraparound 链路。结果是整个 pod 范围内都有 NVLink 级别的带宽，而不是局限在 8 个或 72 个设备之间。TPU 8i 把 ICI 带宽翻倍到每芯片 19.2 Tb/s，并从 torus 改为 Boardfly 拓扑。',
    significance:
      'pod 级带宽改变了哪些并行策略可行。DeepSeek-V3 规模的模型可以用张量并行、专家并行和数据并行切分到整个 pod 上，不需要流水线阶段；超过 1,000 颗芯片的 Ironwood pod 还能运行 NVL72 域做不到的分离式服务和超宽专家并行。torus 的跳数比单跳 NVSwitch 多，延迟取决于消息大小和拓扑。',
    benchmarkContext:
      'InferenceX Official Preview 提到，即将发布的 CollectiveX 和 NetworkingX 结果显示，对于 MoE decode 产生的小尺寸专家并行消息，TPU torus 的延迟常常低于单跳 NVSwitch。SparseCore 上的 ReduceScatter 也是在 ICI 网络上重叠 die-to-die 与芯片间传输。',
  },
  'torus-topology': {
    term: 'Torus 拓扑',
    aliases: ['torus topology', '3D torus', 'twisted torus', '环面拓扑'],
    plainEnglish: 'torus 是一种边缘首尾相连的网格网络，最远的芯片也不会超过网格的一半距离。',
    definition:
      'torus 拓扑让每颗芯片沿每个轴连接最近邻居，并在每行两端增加 wraparound 链路形成环，把普通 mesh 的最坏跳数减半。',
    explanation:
      'TPU v2 和 v3 使用每芯片 4 个邻居的 2D torus。从 v4 起，Google 改用沿 X、Y、Z 正负方向各有邻居、共 6 个邻居的 3D torus，Ironwood 沿用这一布局。基本单元是按一个机柜设计的 4x4x4 共 64 颗芯片立方体。twisted torus 通过偏移 wraparound 进一步降低平均跳数。光电路交换机在连接立方体时保留 wraparound 特性，让 Google 能在几秒内绕过故障芯片或链路。跨越多跳的流量在每一跳都付出延迟，因此集合通信会尽量安排在本地。',
    significance:
      '在 NVL72 机柜出现之前，放不进 8 卡节点的模型必须使用流水线并行，因为节点间 InfiniBand 太慢。TPU torus 早了好几年就在整个 pod 内提供了 NVLink 级别带宽。代价是跳数：1,024 颗芯片的 torus 直径约 16 跳，这也是 TPU 8i 为推理改用更扁平的 Boardfly 网络的原因。',
    benchmarkContext:
      'CollectiveX 和 NetworkingX 直接测量集合通信延迟。InferenceX Official Preview 报告，尽管跳数更多，TPU torus 在 MoE decode 主要产生的小尺寸专家并行消息上，延迟常常优于单跳 NVSwitch。',
  },
  'optical-circuit-switch': {
    term: '光电路交换机',
    aliases: ['OCS', 'optical circuit switch', '光交换', 'MEMS 光交换机'],
    plainEnglish:
      '光电路交换机用微小的反射镜在光纤之间改变光路，让 Google 不碰一根线缆就能重新布线 TPU pod。',
    definition:
      '光电路交换机（OCS）用可动反射镜在光纤端口之间转向光信号，建立可重新配置的点对点链路，不做光电转换，也不检查数据包。',
    explanation:
      'Google 用 OCS 把 4x4x4 的 TPU 立方体拼接成更大的 pod，并在整个拓扑中保留 torus 的 wraparound 链路。由于交换机只是改变光路而不路由数据包，它几乎不增加延迟，没有逐包处理开销，且可以通过软件重新配置。Ironwood pod 以此方式扩展到 9,216 颗芯片的 superpod，聚合算力达到 42.5 FP8 exaflops。同一机制还允许运营方把 pod 切成任意形状的小片给不同任务使用。',
    significance:
      '运维上的收益是容错。芯片或链路故障时，移动反射镜几秒内就能绕开，不需要派技术人员到运行中的数据中心重新熔接铜缆。可重配置也意味着物理 pod 不决定逻辑拓扑，任务可以申请自己想要的 torus 维度。',
    benchmarkContext:
      'OCS 是 InferenceX 按 pod 内每芯片而非固定机柜单元报告 TPU 结果的原因。Official Preview 比较的是 TPUv7 聚合服务与 B200、B300 节点，pod 级分离式服务与 NVL72 的对比留待后续文章。',
  },
  boardfly: {
    term: 'Boardfly',
    aliases: ['Boardfly', 'Boardfly topology', 'TPU 8i 网络', 'TPUv8i Boardfly'],
    plainEnglish:
      'Boardfly 是 Google 推理专用 TPU 8i 的新型扁平网络，芯片间跳数比 torus 大约减半。',
    definition:
      'Boardfly 是 TPU 8i 的高基数分层互连拓扑，取代最近邻的 3D torus，名字来源于超算领域的 dragonfly 网络家族。',
    explanation:
      '训练芯片 TPU 8t 保留 3D torus，推理芯片 TPU 8i 改用 Boardfly，由高基数交换机组成，而不是邻居直连的 mesh。在 1,024 到 1,152 芯片的可比规模下，网络直径从约 16 跳降到约 7 跳。TPU 8i 同时配备 19.2 Tb/s 的 ICI 带宽（上一代的两倍）和 384 MB 片上 SRAM（上一代的三倍），专门用来把推理和智能体模型的 KV cache 放在片上。它还带来了 Ironwood 缺少的原生 FP4 计算。',
    significance:
      '更少的跳数意味着集合通信的尾延迟更低，这在 token 跨 MoE 层路由、或多轮智能体会话把每一跳累积成用户可感知延迟时尤其重要。Boardfly 也改变了每芯片的网络连接 capex。这是 Google 第一次把训练和推理拆成不同的架构。',
    benchmarkContext:
      'SemiAnalysis 预期 TPUv8i Boardfly 能与 Rubin NVL72 竞争。TPUv8i 登陆 InferenceX 和 AgentX 后，与 NVIDIA 的对比将从 FP8 对 FP8 变为 FP4 对 FP4，消除当前 Ironwood 结果中的精度不对称。',
  },
  'tile-padding': {
    term: 'Tile 补齐',
    aliases: ['tile padding', 'shape padding', 'MXU padding', 'lane padding'],
    plainEnglish: 'tile 补齐指矩阵维度小于硬件 tile 时用零填满所浪费的计算。',
    definition:
      'tile 补齐是把张量维度向上取整到计算单元或向量单元原生 tile 尺寸的过程，被补齐的单元占用硬件周期却不贡献结果。',
    explanation:
      'TPU 的 MXU 边长在旧代为 128，在 v6e 和 v7 为 256，向量单元处理的 tile 末维为 128 lane。XLA 会把更小的轴补齐到整个 tile。Llama 3 8B 的 head dim 为 128，正好是 256 宽 MXU 的一半，两个注意力矩阵乘法的利用率上限因此只有 50%。gpt-oss 的 head dim 为 64，上限降到 25%。DeepSeek MLA 把 query-key 维度拆成 128 加 64 共 192，在任何 2 的幂阵列上都不合适。在 batched attention kernel 中，每设备单个 FP8 KV head 曾让每个 tile 一半是填充，直到 sequence-on-lane 布局把 token 放到 128 lane 轴上。',
    significance:
      'GPU 矩阵核心消费小 tile，因此 head dim 64 或 128 以及切分后奇怪的 KV head 数在 H100 或 B200 上都接近峰值。在 TPU 上，同样的选择在写任何 kernel 之前就是直接的吞吐量损失。因此 bring-up 成本取决于模型与 tile 几何的匹配度，而不是模型的流行度。',
    benchmarkContext:
      'sequence-on-lane KV 布局在报告的 Ironwood 配置中把可用 KV page 从 5,141 翻倍到 10,283，并发 128 下 8k1k 吞吐量提高 16.5%，中位 TTFT 下降 95%。ragged paged attention 中显式的 packing 维度就是为了绕开 XLA 的默认切分。',
  },
  torchtpu: {
    term: 'TorchTPU',
    aliases: ['TorchTPU', 'TorchTPU backend', 'PyTorch 原生 TPU', 'torch device tpu'],
    plainEnglish:
      'TorchTPU 让 TPU 表现为一个普通的 PyTorch 设备，vLLM 和 SGLang 可以直接在 Google 芯片上运行现有 PyTorch 代码。',
    definition:
      'TorchTPU 是 Google 基于 PrivateUse1 扩展点构建的 PyTorch 原生 TPU 后端，在 device tpu 上暴露真正的 torch.Tensor，并通过 StableHLO 和 XLA 下沉编译图。',
    explanation:
      'PyTorch dispatcher 把 ATen 操作直接路由到 TPU 后端，而不是翻译成 JAX。开发者可以 eager 执行用于 bring-up 和调试，也可以调用 torch.compile：TorchDynamo 和 AOTAutograd 生成 FX 图，TorchTPU 下沉为 StableHLO，XLA 生成 TPU 可执行文件，不使用 Inductor 和 Triton。原生范围覆盖张量、dispatch、eager 执行、编译入口和分布式 API，包括 DDP、FSDP2、DTensor 以及 SPMD 和 MPMD。kernel 层仍然是 TPU 专用的：TorchTPU 可以调用 Pallas 和 JAX 自定义 kernel，因此为 TorchAX 栈编写的 kernel 可以迁移而不必重写。',
    significance:
      'vLLM 和 SGLang 可以复用上游的模型代码、调度器、continuous batching 和功能逻辑，不必跨 PyTorch 到 JAX 的边界重建。这降低了新模型 bring-up 的成本，让 TPU 朝着与 NVIDIA 同步的 day-0 支持靠近。TorchTPU 将取代即将弃用的 TorchAX。',
    benchmarkContext:
      '2026 年 9 月的预览使用 TorchTPU vLLM 运行 Qwen3.5 FP8，当时服务栈仍处于私有测试阶段。11 月的后续文章已报告 SGLang-TorchTPU 和 vLLM-TorchTPU 的 AgentX 提交，并链接到 Inferact 开源的 Kimi K3 megakernel 复现指南。可用性和模型支持应以带日期的发布及配置为准，而不是沿用此前的 beta 阶段预测。',
  },
  torchax: {
    term: 'TorchAX',
    aliases: ['TorchAX', 'torchax', 'tpu-inference 后端', 'PyTorch 到 JAX 翻译层'],
    plainEnglish:
      'TorchAX 通过把每个操作悄悄翻译成 JAX，让 PyTorch 模型代码能在 TPU 上运行，这种方式正被 TorchTPU 取代。',
    definition:
      'TorchAX 是一个翻译层，通过 __torch_dispatch__ 钩子拦截 PyTorch 的 ATen 操作并以 JAX 操作执行，每个 torchax.tensor.Tensor 背后都是一个 jax.Array。',
    explanation:
      'vLLM 的 TPU 支持经历了三个阶段。最初的原型使用 PyTorch/XLA 的惰性执行，把操作收集成图交给 XLA。当前公开的 tpu-inference 后端在有 TPU 优化的 JAX 模型时直接使用，否则通过 TorchAX 运行 PyTorch 模型。权重和 KV cache 等状态通过 functionalization 显式暴露给 JAX，让 jax.jit 能捕获每一步，vLLM 因此绕过了自己常规的 torch.compile 路径，因为 JAX 流水线已经负责图捕获。SGLang-JAX 是一个独立的 JAX 原生引擎，做了类似取舍。Google 当时选择 JAX，是因为它有更成熟的 TPU 原语和并行支持。',
    significance:
      '跨两个框架翻译在底层优化、paged attention 以及让 vLLM 的 worker 模型适配 TPU 执行方面反复出问题，还迫使引擎功能在 JAX 侧重新实现。这些代价促使 Google、PyTorch、vLLM 和 SGLang 转而构建 TorchTPU。',
    benchmarkContext:
      '在 TorchAX 下开发的 Pallas kernel，包括 InferenceX Official Preview 中描述的 MoE、GDN 和 paged attention 工作，都可以延续到 TorchTPU，因为两套栈都能调用 Pallas 和 JAX kernel。TorchTPU 发布后，TorchAX 本身将被弃用。',
  },
  pallas: {
    term: 'Pallas',
    aliases: ['Pallas', 'Pallas kernel', 'JAX Pallas', 'TPU 自定义 kernel'],
    plainEnglish: 'Pallas 是工程师在编译器调度不够好时，为 TPU 手写调优 kernel 的方式。',
    definition:
      'Pallas 是 JAX 的扩展，用于编写 TPU 和 GPU 的自定义 kernel，可以显式控制切分、HBM 与 VMEM 之间的数据搬运，以及 MXU 和向量单元的工作调度。',
    explanation:
      'XLA 处理模型的大部分，但 ragged paged attention、分组 MoE 矩阵乘法和 Gated DeltaNet 循环等性能关键操作需要显式控制块大小、双缓冲和 lane 布局，Pallas 在 Python 中提供这种控制。Official Preview 中的 TPU 推理优化大多是 Pallas kernel：GDN v3 把 Conv1D 和 GDN 融合为一个 kernel，grouped matmul 对专家权重做三缓冲，attention kernel 采用 sequence-on-lane 布局。Helion 的 TPU 后端也生成 Pallas。TorchTPU 可以从原生 PyTorch 调用 Pallas kernel，因此为 TorchAX 写的 kernel 只需调整 wrapper 和布局即可迁移。',
    significance:
      'Pallas 在 TPU 上的角色相当于 NVIDIA 上的 CUDA C++、CUTLASS 和 Triton。原生 PyTorch 支持并不消除对它的需求，张量形状和布局仍然要为 MXU 调优。生态编写新模型 Pallas kernel 的速度，决定了 TPU 外部化的节奏。',
    benchmarkContext:
      'Ironwood 上报告的 Pallas kernel 收益包括：GDN v3 在 kernel 层面 decode 加速 1.41 倍、prefill 1.60 倍、混合 batch 2.14 倍；异步状态传输在并发 512 下吞吐量提高 11.3%；拆分 attention 预取块与计算块使 decode 吞吐量提高 49%。',
  },
  xla: {
    term: 'XLA',
    expansion: '加速线性代数',
    aliases: ['XLA', 'Accelerated Linear Algebra', 'StableHLO', 'XLA 编译器'],
    plainEnglish:
      'XLA 是把模型计算图编译成 TPU 机器码的编译器，决定每个操作如何切分、补齐、融合和调度。',
    definition:
      'XLA 是面向线性代数的领域专用编译器，接收 StableHLO 图并为 TPU 和其他加速器生成可执行代码，负责融合、布局、切分和调度。',
    explanation:
      '每条 TPU 服务路径最终都落到 XLA。在 JAX 路径中，jax.jit 捕获一步计算后交给 XLA；在 TorchTPU 中，TorchDynamo 和 AOTAutograd 生成 FX 图，下沉为标准化中间表示 StableHLO，再由 XLA 编译。两种情况下编译器都是 XLA，不涉及 Inductor 和 Triton。编译器会把小于 MXU tile 的维度补齐、选择默认布局并融合逐元素操作，这对规则形状很高效，对与 tile 几何冲突的形状则代价高昂。Pallas 就是为 XLA 默认行为不够好的场景准备的。',
    significance:
      '编译器与硬件的协同设计是 Google 每 token 成本优势的重要来源：芯片、网络和编译器一起设计，计算和通信可以作为一个系统来优化。同样的紧耦合也意味着模型形状和编译 shape bucket 对性能有超出寻常的影响。',
    benchmarkContext:
      'Official Preview 中的多项优化是在引导 XLA 而不是替代它，例如把专家 ID 和 token 索引打包成一个排序键，让 XLA 执行更简单的排序，排序延迟从 106.6 微秒降到 21.7 微秒，同时启用了 FP8 all-gather。',
  },
  jax: {
    term: 'JAX',
    aliases: ['JAX', 'JAX 框架', 'jax.jit', 'Google JAX'],
    plainEnglish:
      'JAX 是 Google 的 Python 数组计算框架，通过 XLA 编译函数，一直是编程 TPU 的原生方式。',
    definition:
      'JAX 是一个 Python 库，在 NumPy 风格数组上提供 jit、grad、vmap 等可组合的函数变换，经 XLA 编译，是 TPU 的主要第一方框架。',
    explanation:
      'JAX 程序是函数式的：模型权重和 KV cache 等状态显式传入传出，jax.jit 才能把一步计算追踪成图。这种模型与 XLA 契合，让 JAX 成为 TPU 原语和并行支持最成熟的路径。这也是第一个外部 vLLM TPU 后端通过 TorchAX 把 PyTorch 翻译成 JAX、以及 SGLang-JAX 作为独立 JAX 原生引擎得以存在的原因。TorchTPU 改变了这一关系：PyTorch 成为面向用户的框架，但底层仍可调用 JAX 自定义 kernel 和 Pallas，TPU-Sync 也原生支持 JAX 和 TorchTPU。',
    significance:
      '开源推理生态是用 PyTorch 写的。要求引擎跨越 PyTorch 到 JAX 的边界拖慢了 TPU 上的功能对齐和模型 bring-up，因此 Google 把推理栈迁向 PyTorch 原生，同时把 JAX 和 Pallas 保留给 kernel 和内部负载。',
    benchmarkContext:
      'Qwen3.5 最初的 TPU 支持先添加了 causal Conv1D 和 Gated DeltaNet 的纯 JAX 实现，之后才由 Pallas kernel 优化。InferenceX Official Preview 的数据来自 TorchTPU vLLM 栈，而不是经 JAX 翻译的 tpu-inference 后端。',
  },
  'tpu-sync': {
    term: 'TPU-Sync',
    aliases: ['TPU-Sync', 'TPU-raiden', 'tpu-sync', 'TPU KV 传输库'],
    plainEnglish:
      'TPU-Sync 是 Google 用来在 TPU 之间以及向主机内存搬运 KV cache 的库，是分离式服务和 offload 所需的底层管道。',
    definition:
      'TPU-Sync（原名 TPU-raiden）是 Google 开源的 TPU 分离式 KV cache 传输库，通过提取原生 PJRTBuffer 硬件描述符实现零拷贝传输。',
    explanation:
      'prefill-decode 分离需要一条快速通路，把完成 prefill 的 KV cache 从一组芯片搬到另一组；KV cache offload 需要 HBM 与主机 DRAM 之间的往返通路。TPU-Sync 同时提供两者。它原生支持 JAX 和 TorchTPU 栈，并支持原生 TPU KV cache DRAM offload，用于 HBM 放不下所有用户 cache 的大模型和中大 batch 场景。Google 内部为 Gemini 运行分离式服务已有多年，对外开放的工作在 Official Preview 发布前几个月才开始，与 llm-d 的 TPU 支持同步推进。',
    significance:
      '传输路径决定搬运已保留状态是否比重新计算更划算。分离式服务要求不同资源池的缓存布局兼容，offload 则需要足够的主机带宽与容量来保留有用前缀。仅有传输库，不能证明完整服务配置更快。',
    benchmarkContext:
      '2026 年 11 月的 TPU AgentX 文章介绍了 SGLang HiCache 通过 TPU-Sync 进行主机 DRAM offload，以及 Qwen3.5 的 KV 和线性注意力状态 offload。文章也报告了 llm-d 分离式服务结果，不再只是 9 月预览中留待后续测试的计划。',
  },
  'mooncake-store': {
    term: 'Mooncake Store',
    aliases: ['Mooncake Store', 'Mooncake', 'Mooncake KV 存储', 'P2P KV 池化'],
    plainEnglish:
      'Mooncake Store 把多台服务器的主机内存和 NVMe 盘汇聚成一个共享的 KV cache 存储，集群内任何加速器都能读取。',
    definition:
      'Mooncake Store 是 Mooncake 项目的开源分布式 KV cache 存储层，把各服务节点的 DRAM 和 NVMe 聚合成一个支持点对点访问的逻辑池。',
    explanation:
      '通过 P2P 池化，每台主机上的 KV cache 存储被呈现为一个逻辑内存池，任意服务器上的加速器都可以读取其他服务器写入的 cache，而不只是本机的。Mooncake Store 还能跨服务器池化 NVMe，并支持 WEKA、VAST 等分布式文件系统后端。它在 GPU 上已与 vLLM 和 SGLang 配合使用，是业界标准的 offload 存储；Google 正在添加 TPU 支持和 DRAM P2P 池化模式，很可能基于 TPU-Sync 原语实现。',
    significance:
      '智能体和多轮负载会在大量请求和子智能体突发之间复用长前缀。集群级的池把 KV cache 命中率提升到远超单机 DRAM 所能达到的水平，这是 HBM 耗尽后高并发智能体服务仍然经济的原因。',
    benchmarkContext:
      'GPU 上的 AgentX 结果已经依赖 offload 行为。自 2026 年 10 月起发布的 Ironwood AgentX 结果在 offload 到主机 DRAM 时使用 TPU-Sync 或 SGLang HiCache。InferenceX Official Preview 把 Mooncake 支持列为分离式服务之后的下一步外部化工作。',
  },
  'llm-d': {
    term: 'llm-d',
    aliases: ['llm-d', 'llm-d 项目', 'Kubernetes LLM 服务', '分布式推理编排'],
    plainEnglish:
      'llm-d 是一个 Kubernetes 原生框架，在多节点上运行 vLLM，提供智能路由、前缀感知调度和 prefill 与 decode 分离。',
    definition:
      'llm-d 是基于 Kubernetes 和 vLLM 构建的开源分布式推理服务框架，为大模型部署提供 KV 感知路由、prefill-decode 分离和多节点调度。',
    explanation:
      '单个 vLLM 实例只服务一个副本。生产部署需要一层把每个请求路由到最可能缓存了其前缀的副本，把 prefill 和 decode 拆到不同的池，并独立扩缩这些池。llm-d 提供这种编排，由 Red Hat、Google 等贡献者支持。llm-d 的 TPU 支持是 Google 外部化 prefill-decode 分离工作的一部分，与 TPU-Sync 传输库配套，让外部 TPU 客户能运行 Google 内部为 Gemini 使用的同一种分离式拓扑。',
    significance:
      'Prefill 与 decode 分离可以减少长 prefill 对生成的干扰，缓存感知路由则能减少重复计算。路由器的准入策略也会带来排队取舍，应评估完整请求延迟和吞吐量，不能假定 decode 交互速度提高就意味着每个请求都更快。',
    benchmarkContext:
      '2026 年 11 月的 TPU AgentX 文章报告了 Qwen3.5 的 llm-d 分离式服务，每台主机 4 颗 TPUv7，每个结果使用 24 至 32 颗芯片。文章区分 decode 交互速度收益与 TTFT、端到端延迟的取舍，并介绍按 rank 感知缓存的路由及 decode 准入限制。',
  },
  'double-buffering': {
    term: '双缓冲',
    aliases: [
      'double buffering',
      '多重缓冲',
      'multiple buffering',
      'triple buffering',
      '三缓冲',
      '预取流水线',
      'DMA 重叠',
    ],
    plainEnglish: '双缓冲在芯片还在计算当前数据块时就预取下一块，把内存延迟藏在有效计算之后。',
    definition:
      '双缓冲是多重缓冲（multiple buffering）中使用两个缓冲区的形式：DMA 向其中一个片上缓冲区传输数据时，kernel 同时在另一个缓冲区上计算，从而隐藏内存延迟。三缓冲把同样的思路扩展为更深的流水线。',
    explanation:
      '在 TPU 上，Pallas kernel 通过在 MXU 处理当前块时把下一块预取进 VMEM 来隐藏 HBM 延迟。两个块必须同时放进 VMEM，因此计算块大小决定了预取能跑多远。SparseCore 上的 ReduceScatter 用双缓冲在传输一个 chunk 的同时累加另一个，把本地归约和 die-to-die 传输与更慢的芯片间流量重叠。grouped matmul 对专家权重做三缓冲，让下一组的权重在当前组计算时已在途。异步 GDN 状态传输使用同样的模式，起初占用了额外 VMEM，直到复用 scratch buffer 才解决。',
    significance:
      '报告的 TPU kernel 收益中，很大一部分来自重叠而不是更快的算术。缓冲预算不当会表现为暴露的内存延迟，或者 kernel 其他部分的 VMEM 回退。',
    benchmarkContext:
      '把 ragged paged attention 的计算块与预取块分开，为预取流水线留出空间，Qwen3-0.6B 的 decode 吞吐量提高 49%。VMEM 恢复后，异步 GDN 状态传输在 8k1k 并发 512 下带来 11.3% 收益。batched ragged paged attention 采用三缓冲来减少填充并改善流水线。',
  },
  'shape-bucketing': {
    term: 'Shape 分桶',
    aliases: ['shape bucketing', '编译 shape bucket', 'padding bucket', 'token bucket'],
    plainEnglish:
      'shape 分桶把每个 batch 向上取整到少数几个预编译尺寸之一，编译器就不必为每种请求数重新构建程序。',
    definition:
      'shape 分桶是为固定的一组张量形状编译 kernel 或计算图，并把每个实际 batch 补齐到最近的桶，以少量浪费换取避免重新编译。',
    explanation:
      'XLA 等提前编译器针对静态形状特化，推理引擎不可能为每种请求数和序列长度组合编译新程序，因此改用桶。当桶按数百个并发请求调优、而实际只有 4 或 8 个请求在途时，元数据按配置的最大值分配，padding token 触发无效的专家计算，调度开销占据主导。TPU 栈现在按活跃请求数对请求元数据分桶，为并发 4 增加专用 attention 桶，降低最小 token 桶，并把 padding token 路由到 0 号专家以免加载额外的专家权重。',
    significance:
      'InferenceX 的工作点正好落在这些低并发上，因此桶的调优直接改变报告的曲线。GPU 上的对应问题是 CUDA graph 的捕获尺寸，TPU 版本更严格，因为 XLA 按形状编译整个计算图。',
    benchmarkContext:
      '按活跃请求分桶元数据后，8k1k 并发 64 下 GDN 调度开销从 283 微秒降到 97 微秒，吞吐量从每芯片每秒 2,328 token 提高到 2,516。Qwen3.5 的 InferenceX 调优在并发 4 下 8k1k 提高 13.3%、1k1k 提高 15.5%，后续一轮在并发 4 下 1k1k 再提高 22.9%。',
  },
  'gated-deltanet': {
    term: 'Gated DeltaNet',
    aliases: ['Gated DeltaNet', 'GDN', 'Gated Delta Net', 'delta rule 注意力'],
    plainEnglish:
      'Gated DeltaNet 是一种线性注意力层，为每个请求保留固定大小的运行状态，而不是随 token 增长的 KV cache。',
    definition:
      'Gated DeltaNet 是一种循环式线性注意力机制：每一步先用门控衰减运行状态，再用 rank-one 的 delta rule 修正更新，最后与 query 相乘得到输出。',
    explanation:
      'Qwen3.5 把 GDN 层与分组查询注意力层交错排列，是一个有两种状态的混合模型：GQA 层累积不断增长的 KV 历史，GDN 层为每个请求保存固定大小的循环状态。在 TPU 上，循环计算被调度到 MXU、VPU、VMEM 和 HBM 之间。一项优化重排了输出投影的代数，让 MXU 直接计算衰减状态与 query 的乘积，同时 VPU 构建下一步的状态，把状态更新从 MXU 的依赖链上移走；当前 token 的贡献只是每个 head 一个标量点积加一次小的向量加法。其他改动包括在 decode 循环中切片 Q 和 K 以减少寄存器溢出、状态在 HBM 中以 BF16 存储而在计算时用 FP32，以及把 Conv1D 与 GDN 融合成一个 kernel。',
    significance:
      '固定大小的状态让长上下文在内存上很便宜，但让 prefix caching 变复杂，因为缓存前缀末尾的循环状态通常在请求继续时就被覆盖。混合模型的 prefix caching 为 GDN 提供分开的槽位，分别读取 checkpoint 和写入实时状态，并与 KV block 边界对齐。',
    benchmarkContext:
      'Ironwood 上 Qwen3.5 报告的收益包括：代数重排在并发 512 下吞吐量提高 4.48%，异步状态传输提高 11.3%，BF16 状态存储使 1k8k 提高 15%，GDN v3 在 kernel 层面 decode 加速 1.41 倍、prefill 1.60 倍、混合 batch 2.14 倍。',
  },
  'aggregated-serving': {
    term: '聚合服务',
    aliases: ['aggregated serving', 'agg serving', 'prefill 与 decode 同置', '非分离式服务'],
    plainEnglish:
      '聚合服务把 prefill 和 decode 放在同一组芯片上运行，是引擎加入 prefill-decode 分离之前的默认部署形态。',
    definition:
      '聚合服务是每个副本在同一组加速器上同时处理每个请求的 prefill 和 decode 阶段的部署模式，与使用独立 prefill 池和 decode 池的分离式服务相对。',
    explanation:
      '在聚合模式下，调度器在一组设备上交错执行提示词处理和 token 生成，通常配合 chunked prefill 以免长提示词阻塞 decode。它不需要在池之间传输 KV cache，运维更简单，但 prefill 和 decode 争用同一份算力和内存带宽，两个阶段也无法独立扩缩或调优。分离式服务把两者分开，在机柜级系统的高并发下通常更优，代价是需要 NVIDIA 上的 NIXL 或 TPU 上的 TPU-Sync 这样的快速传输通路。外部 TPU 栈目前只支持聚合模式。',
    significance:
      '拿聚合与分离式对比属于 apples to bananas：它把部署模式的差异混进了硬件对比。InferenceX 在每条曲线上标注模式，让读者能把两者分开。',
    benchmarkContext:
      'InferenceX Official Preview 比较 TPUv7 聚合 FP8 服务与 B200、B300 聚合 FP8 服务，Ironwood 的每美元性能最高高出 50%。与 GB300 NVL72 分离式服务相比，TPUv7 聚合在低延迟和高延迟端具有竞争力，但在曲线中段落后约 30%，直到 TPU 的分离式服务优化完成。',
  },
  'ragged-paged-attention': {
    term: 'Ragged paged attention',
    aliases: ['ragged paged attention', 'RPA', 'RPA v3', 'batched ragged paged attention'],
    plainEnglish:
      'ragged paged attention 是 TPU 的注意力 kernel，在一次启动中处理长度各异的一批请求，从分页 KV cache 读取数据。',
    definition:
      'ragged paged attention（RPA）是 TPU 的 Pallas 注意力 kernel，处理通过 block table 寻址的分页 KV cache 中的变长序列，预先计算 page 元数据并在 batch 内流水线化 page 读取。',
    explanation:
      '一批在途的请求长度参差不齐，它们的 KV page 散布在 HBM 各处。kernel 把序列打包在一起，预先计算 page 元数据，并对 page 读取做三缓冲，在减少填充的同时让 MXU 保持满载。布局很关键：原始 kernel 沿 head 维度打包 key 和 value，每设备单个 FP8 KV head 时每个 128 lane tile 有一半浪费。sequence-on-lane 布局把 token 放到 lane 轴、head 维度放到 sublane 轴，可用 page 翻倍，并允许 head dim 为 64。另一项修复把 KV 计算块与预取块分开，让预取流水线有 VMEM 可以跑在 MXU 前面。移除混合模型的 page 尺寸对齐约束后，batched attention 可以使用 256 token 的 page。',
    significance:
      '对分页 cache 的注意力计算是 TPU tile 几何与 VMEM 预算冲突最直接的地方。这一个 kernel 中的布局和块大小决策，在硬件不变的情况下让可用 KV 容量、TTFT 和 decode 吞吐量变动了数十个百分点。',
    benchmarkContext:
      'sequence-on-lane 布局把可用 KV page 从 5,141 提高到 10,283，并发 128 下 8k1k 吞吐量提高 16.5%，中位 TTFT 下降 95%。块大小拆分使 Qwen3-0.6B 的 decode 吞吐量从每秒 64.9k token 提高到 96.3k，256 token page 在并发 512 下为 1k8k 带来约 7% 收益。',
  },
  'grouped-gemm': {
    term: 'Grouped GEMM',
    aliases: ['grouped GEMM', 'grouped matmul', 'GroupedGEMM', '分组矩阵乘法', 'ragged matmul'],
    plainEnglish:
      'grouped GEMM 在一次启动中执行多个小矩阵乘法，每个专家一个，让 MoE 层不必为每个专家单独付出开销。',
    definition:
      'grouped GEMM 是在一次启动中执行一组行数各不相同的独立矩阵乘法的 kernel，用于 MoE 层中每个专家接收一组不规则路由 token 的场景。',
    explanation:
      'MoE 层为每个专家产生不规则的 token 分组，这些 ragged 分组必须重排成矩阵单元能高效消费的形状。TPU 上第二版 grouped matmul 移除了冗余的 tile 计算，按有效行数而非补齐后的最大值确定传输量，对专家权重做三缓冲让下一组在当前组计算时已在途，并把分组元数据的生成融合进 kernel。不规则的 token permute 迁移到了 SparseCore。小 batch 下，专用路径构建 one-hot 矩阵并用普通矩阵乘法完成 token 的 permute 和 unpermute，因为通用 ragged 路径的开销超过了它所整理的计算本身。在 DP attention 与专家并行下，kernel 先 all-gather token 激活值和路由元数据，再用 reduce-scatter 把加权输出送回各自的 attention rank。',
    significance:
      '任何加速器上的 MoE 效率都归结为 grouped GEMM 对不规则分组大小的容忍度，以及能隐藏多少路由工作。TPU 上多出的约束是 MXU tile 几何，因此专家宽度和 token 数也需要填满 256 宽的 tile。',
    benchmarkContext:
      'SparseCore permute 重写在 Ironwood 上使 8k1k 吞吐量提高 12%，小 batch one-hot 路径在并发 64 和 128 下分别提高 7.3% 和 5.1%，合并路由 all-gather 每层节省约 80 微秒，在 DeepSeek-V3 的 58 层上每次前向约节省 4.64 毫秒。',
  },
  'apples-to-apples-comparison': {
    term: 'Apples-to-apples 对比',
    aliases: ['apples-to-apples comparison', 'apples to apples', 'apples to bananas', '同条件对比'],
    plainEnglish:
      'apples-to-apples 对比把精度、服务模式和负载保持一致，结果差异才能归因于硬件本身。',
    definition:
      '在 InferenceX 中，apples-to-apples 对比要求各系统在数值精度、聚合或分离式服务模式、投机解码设置和负载形状上一致，只有硬件及其软件栈不同。',
    explanation:
      '一边 FP8、一边 FP4 不算 apples to apples，因为 FP4 相对 FP8 有质量损失，每个权重读取的字节也只有一半。一边聚合、一边分离式，则把部署模式的优势混进了结果。单 token 预测与 MTP 的对比，在投机解码上也是同样的问题。InferenceX 把这种不匹配的情况称为 apples to bananas，并在标注后照常发布，因为买家确实面临这些选择，但头条结论来自匹配的设置。Ironwood 没有原生 FP4，因此目前公平的对比是 FP8 对 FP8 Blackwell；TPUv8i 将以 FP4 对 FP4 比较。',
    significance:
      '大量厂商性能声明建立在不匹配的设置之上。坚持匹配精度和服务模式，才能让每美元性能的比值成为关于芯片的陈述，而不是关于营销幻灯片所选方案的陈述。',
    benchmarkContext:
      'InferenceX Official Preview 的头条结论，即 TPUv7 每美元性能最高高出 50%，是与 B200、B300 在 FP8 聚合单 token 设置下的 apples-to-apples 对比。GB300 NVL72 分离式对 TPUv7 聚合的图表被明确标注为 apples to bananas，曲线中段 GB300 领先约 30%。',
  },
  'internal-vs-external-tco': {
    term: '内部 TCO 与外部 TCO',
    aliases: [
      'internal vs external TCO',
      'internal TCO',
      'external TCO',
      '内部 TCO',
      '外部 TCO',
      '超大规模厂商 TCO',
    ],
    plainEnglish:
      '内部 TCO 是芯片设计方自己运行它的成本，外部 TCO 是客户购买或租用它付出的成本，两者可能相差很大。',
    definition:
      '内部 TCO 是设计并运营芯片的公司自身的每小时成本，外部 TCO 是第三方购买或租用同一芯片的成本，包含厂商的利润。',
    explanation:
      'Google 既为 Gemini 运行 TPU，也向 Anthropic 等客户出售或出租 TPU。SemiAnalysis TCO 模型估算 Ironwood 的内部 TCO 约为每芯片小时 1.03 美元，外部 TCO 更高，反映超大规模实验室购买 TPU 的实际支出。用哪个数字取决于问题：内部 TCO 描述 Google 自己的服务经济性，外部 TCO 描述客户是否应该选 TPU 而不是 B200 或 B300。NVIDIA GPU 从买家角度只有外部 TCO，因为 NVIDIA 不把它们作为服务来运营。',
    significance:
      '每美元性能的排名随 TCO 基准而变。同时公布两个数字，可以把硬件的成本结构与厂商的定价决策分开，也显示出 Google 在选择降低外部定价时有多大空间。',
    benchmarkContext:
      '按外部 TCO，InferenceX Official Preview 中 Ironwood 在并发 256 下每美元 token 数比 B200 高 50.4%，比 B300 高 96.0%；按内部 TCO，同一数据点变为 76.7% 和 130.2%。文章的头条对比使用外部 TCO，与 GB300 NVL72 分离式服务的 apples-to-bananas 图表则使用内部 TCO。',
    measurement: {
      label: 'Ironwood 内部 TCO',
      value: '每芯片小时 1.03 美元（SemiAnalysis TCO 模型）',
    },
  },
  tensorcore: {
    term: 'TensorCore（TPU）',
    aliases: ['TensorCore', 'TPU TensorCore', 'TC'],
    plainEnglish:
      'TensorCore 是 TPU 芯片里的主计算模块，包含矩阵单元、向量单元和片上存储，负责模型的稠密计算。',
    definition:
      'TPU TensorCore 是 TPU die 上的稠密计算模块，把一个或多个 MXU systolic 阵列、一个向量处理单元（VPU），以及它们读写的 VMEM 暂存区组合在一起。',
    explanation:
      'Ironwood 每颗芯片有 2 个 TensorCore，每个计算 die 一个，另外还有 4 个第三代 SparseCore。TensorCore 内部的 MXU 负责矩阵乘法，VPU 负责逐元素和归约运算，VMEM 把操作数放在两者旁边。Google 的 TPU 文档用 TensorCore 指这一模块，它与 NVIDIA GPU 流式多处理器里的 Tensor Core 无关。当集合通信或 gather 在 TensorCore 上运行时，占用的是 MXU 和 VPU 本可以用于模型计算的周期。',
    significance:
      'Ironwood 的多项优化都在把不规则工作从 TensorCore 挪到 SparseCore 上，让稠密单元持续运转。把 ReduceScatter 移到 SparseCore 释放了 TensorCore 的执行时间；把 ragged gather-reduce 路径中的 top-k 权重 gather 移过去之后，DeepSeek-V3 微基准中的 TensorCore 开销从 29 微秒降到 14 微秒。',
    benchmarkContext:
      'TPU InferenceX 预览把 Qwen3.5 397B 在 8k1k 上的部分收益归因于让 TensorCore 腾出算力专注于矩阵运算：SparseCore 上的专家输入重排把服务吞吐量比原始 kernel 提高了 12%，而一个基于 VMEM 容量推导的阈值会在 SparseCore 卸载反而更慢时，把小集合通信留在 TensorCore 上。',
  },
  vpu: {
    term: 'VPU（向量处理单元）',
    aliases: ['VPU', 'Vector Processing Unit', 'TPU 向量单元', '向量单元'],
    plainEnglish:
      'VPU 是 TPU 中负责逐元素计算的部件，处理激活函数、softmax 和状态更新等，与矩阵单元协同工作。',
    definition:
      'VPU（Vector Processing Unit）是 TPU TensorCore 内的 SIMD 引擎，在末维为 128 lane 的 tile 上执行逐元素、归约和数据重排操作。',
    explanation:
      'MXU 负责矩阵乘法，VPU 负责矩阵乘法周围的一切：激活函数、归一化、softmax、rank-one 状态更新，以及把 kernel 各阶段拼接起来的缩放向量加法。VPU 处理的 tile 末维是 128 lane、8 sublane，末维更小的数组会被补齐。MXU 和 VPU 的工作相互重叠时 kernel 更快，一方等待另一方时更慢；同时存活的值太多时还会导致向量寄存器溢出到 VMEM。',
    significance:
      'Gated DeltaNet 输出投影的改写完全是为了让两个单元重叠。原先 VPU 先执行 rank-one 更新，MXU 再把更新后的状态乘以 query，MXU 只能等待。重排代数式后，MXU 可以直接用衰减后的状态计算 Sq，VPU 同时构建下一个 token 的状态，本次更新对输出的贡献则用每个 head 一个标量乘向量的方式单独加上。',
    benchmarkContext:
      '这一重叠让 Qwen3.5 397B 在 8k1k 上的吞吐量在并发 64 下提高 2.79%，在并发 512 下提高 4.48%。后续改动在 decode 循环内对 Q 和 K 切片以减少向量寄存器溢出，decode-64 kernel 快了约 20%，端到端收益在并发 512 下为 8k1k 0.8%、1k8k 3.8%。',
  },
  'systolic-array': {
    term: 'Systolic 阵列',
    aliases: ['systolic array', 'systolic 阵列', '脉动阵列', 'weight-stationary 阵列'],
    plainEnglish:
      'Systolic 阵列是由大量乘加单元组成的网格，数据像脉搏一样在单元之间逐格传递，矩阵乘法中途不需要访问内存。',
    definition:
      'Systolic 阵列是一个二维乘加单元网格，其中一个操作数固定驻留，另一个操作数流过网格，部分和在每个时钟周期传递给相邻单元。',
    explanation:
      '在 TPU 的 MXU 中，权重加载进阵列后保持不动。激活值从一条边进入，每个单元把输入乘以自己存储的权重，再加上邻居传来的部分和，最终结果从另一边流出，中间值从不写入内存。阵列边长固定：TPU v5 及之前是 128，v6e 起是 256，小于边长的矩阵维度都会被补齐。GPU 的 tensor core 则从寄存器读取小 tile，因此对不规则形状更宽容。',
    significance:
      'Systolic 设计在单位硅面积和功耗下提供极高的每周期 MAC 数，这是 Google 能把 Ironwood 的每 token 价格压到 Blackwell 以下的部分原因。代价是刚性：Ironwood 的 256x256 阵列只有在两个矩阵维度都是 256 的倍数时才能交付 65,536 MAC/周期，head 维度为 128 时注意力矩阵乘法的利用率上限只有 50%。',
    benchmarkContext:
      'TPU InferenceX 预览和 OpenAI Jalapeno 分析都把 systolic 阵列几何视为模型 bring-up 成本差异的主要原因。形状能填满阵列的模型只需要数周调优，与阵列冲突的模型则需要先写新的 Pallas kernel 才能追平。',
  },
  megacore: {
    term: 'MegaCore',
    aliases: ['MegaCore', 'Megacore 模式', '融合 TPU 核心'],
    plainEnglish:
      'MegaCore 是 TPU v4 和 v5p 的设计，把两个物理核心融合成一个共享同一内存空间的逻辑加速器。',
    definition:
      'MegaCore 是 TPU v4 和 v5p 的约定：一颗芯片上的两个物理 TensorCore 以单个逻辑设备的形式呈现给软件，共用一个统一的 HBM 地址空间。',
    explanation:
      '在 MegaCore 下，编译器和框架看到的是每颗芯片一个大设备，两个核心在幕后分摊工作。Ironwood 放弃了这一设计：两个计算 die 各自作为独立逻辑设备运行，拥有各自的内存，通过高带宽 die-to-die 链路相连而不是统一内存结构，因此 JAX 和 TorchTPU 看到的是每颗芯片两个设备。Ironwood 上的 TP8 配置因此跨越 4 颗芯片上的 8 个逻辑设备。',
    significance:
      '这一变化把协调工作从硬件移到了软件。集合通信现在分成经 die-to-die 链路的片内阶段和经 ICI 的片间阶段，kernel 可以让两者重叠。这也意味着基准测试中的每芯片数字聚合了两个设备，在与单 die GPU 比较每芯片每秒 token 数时需要注意。',
    benchmarkContext:
      'Ironwood 在 SparseCore 上实现的 ReduceScatter 先通过 die-to-die 链路合并芯片内的贡献，再在芯片之间交换部分和，这只有在两个 die 是独立设备时才可行。InferenceX 按每芯片报告 Ironwood 吞吐量，因此在每用户 20 tok/s 下的 9,364 tok/s/chip 覆盖了两个 die。',
  },
  'die-to-die-link': {
    term: 'Die-to-die 链路',
    aliases: ['die-to-die link', 'D2D 链路', '片内链路', 'inter-die link'],
    plainEnglish:
      'Die-to-die 链路连接同一封装内的两个计算 die，速度快于芯片之间的网络，但两个 die 不共享内存空间。',
    definition:
      'Die-to-die 链路是 Ironwood 封装内连接两个计算 die 的高带宽互连，让每个 die 作为独立逻辑设备运行，同时以快于芯片间 ICI 网络的速度交换数据。',
    explanation:
      'Ironwood 每个封装内有两个 die，各自带有 TensorCore、HBM 和 SparseCore。Die-to-die 链路在两者之间传输数据，不经过 ICI。因为这条链路比 ICI 快，集合通信被组织成层次结构：先在芯片内归约，再在芯片之间交换部分和。GPU 上也有类似思路，Blackwell 用 NV-HBI 连接两个 die，但 Blackwell 对外呈现为一个设备，Ironwood 呈现为两个。',
    significance:
      '两级集合通信让 kernel 可以把一个 microbatch 的快速片内阶段与另一个 microbatch 的慢速片间阶段重叠。在 Ironwood 的 ReduceScatter kernel 中，microbatch 1 的片内 DMA ScatterReduce 与 microbatch 0 沿 ICI 维度的 ScatterReduce 并发执行，缩短了集合通信的端到端时间。',
    benchmarkContext:
      '使用 die-to-die 链路的 SparseCore ReduceScatter 是 DP attention 加 EP8 服务配置的一部分，该配置产出了 InferenceX Official Preview 中的 Qwen3.5 397B 结果。Google 把每芯片双设备布局作为相对 MegaCore 的设计变化来报告，而不是单独的基准测试项。',
  },
  'twisted-torus': {
    term: 'Twisted torus（扭转环面）',
    aliases: ['twisted torus', '扭转 torus', 'twisted 3D torus', 'Mobius torus'],
    plainEnglish:
      'Twisted torus 是把 wraparound 链路错位连接的 torus 网络，像莫比乌斯带一样，进一步减少芯片之间的平均跳数。',
    definition:
      'Twisted torus 是一种 torus 拓扑，其一个或多个维度上的 wraparound 连接不是把一行直接接回自身，而是错位接到相邻行，从而在同等规模下比普通 torus 拥有更低的平均跳数和最坏跳数。',
    explanation:
      '普通 torus 把每一行的两端连接起来，把直线变成环，最坏距离从 N 减半到 N/2。Twisted torus 把 wraparound 错开，让一行连到另一侧的相邻行，流量分散到更多路径，平均距离再次下降。Google 在 TPU pod 中使用这一变体：pod 由 4x4x4 共 64 颗芯片的立方体组成，再通过光电路交换机拼接，并在整个 pod 范围内保留 wraparound 特性。',
    significance:
      '跳数决定小集合通信消息的延迟，扭转在不增加硬件的情况下换来几个百分点的延迟收益。TPU 8i 的 Boardfly 拓扑走得更远，直接放弃 torus，改用高基数层次化网络，把 1,024 到 1,152 颗芯片规模下的网络直径从约 16 跳降到约 7 跳。',
    benchmarkContext:
      'TPU InferenceX 预览指出，对小尺寸专家并行消息，TPU torus 在很多情况下延迟低于单跳 NVSwitch，详细结果留给 CollectiveX 和 NetworkingX 测试线。',
  },
  superpod: {
    term: 'TPU superpod',
    aliases: ['superpod', 'TPU pod', 'Ironwood superpod', '完整 pod'],
    plainEnglish:
      'Superpod 是接入同一个 ICI 网络的最大 TPU 单元，Ironwood 最多 9,216 颗芯片，可以当作一台机器使用。',
    definition:
      'TPU superpod 是一代 TPU 中通过 ICI 互连的最大域，由 64 芯片立方体经光电路交换机拼接而成；Ironwood 的 superpod 达到 9,216 颗芯片，约 42.5 FP8 exaflops。',
    explanation:
      '每个 4x4x4 共 64 颗芯片的立方体占满一个机柜。光电路交换机在保留 torus wraparound 的前提下连接各立方体，整个 pod 表现为一个大型 twisted torus。由于 ICI 绕过主机 CPU，并在整个 pod 范围内提供 NVLink 级别的带宽，模型可以用张量并行、专家并行和数据并行切分到数千颗芯片上，不需要流水线阶段。客户租用的是 pod 的切片而不是整个 pod，OCS 层还能让 Google 在几秒内绕开故障芯片。',
    significance:
      'Pod 是 TPU 服务策略不同于 GPU 的根本原因。NVL72 域把 scale-up 组限制在 72 颗 GPU，而 Ironwood pod 能把超过 1,000 颗芯片放进一个低延迟域，从而支持机柜级 NVIDIA 系统无法复制的超宽专家并行和大模型分离式服务。',
    benchmarkContext:
      'InferenceX Official Preview 在小切片上运行聚合服务，但文章认为 pod 才是让 TPUv7 分离式服务能与 GB200 和 GB300 NVL72 竞争的关键。自 2026 年 10 月起已发布 TPUv7 的分离式结果，例如 32 颗芯片上的 Kimi K3 和 24 至 32 颗芯片上的 Qwen3.5。',
  },
  stablehlo: {
    term: 'StableHLO',
    aliases: ['StableHLO', 'HLO', 'MHLO'],
    plainEnglish:
      'StableHLO 是一种标准化的中间表示，PyTorch、JAX 等框架把程序输出成这种格式，再由 XLA 编译器转成 TPU 机器码。',
    definition:
      'StableHLO 是基于 MLIR 的可移植、带版本的算子集，在高层张量运算的层面描述机器学习程序，作为框架与 XLA 编译器之间的交接格式。',
    explanation:
      '在 TorchTPU 的编译路径中，TorchDynamo 和 AOTAutograd 捕获 FX 图，TorchTPU 把它降级为 StableHLO，XLA 再把它编译成 TPU 可执行文件。在 JAX 路径中，jax.jit 把程序追踪为同一种表示。由于 StableHLO 跨版本稳定，序列化后的程序可以稍后编译，或由不同版本的框架编译。它位于硬件之上、框架之下，因此不包含 MXU tile 尺寸的信息，padding 和布局决策由 XLA 之后再加。',
    significance:
      '共享的 IR 让 vLLM 和 SGLang 无论模型来自 PyTorch 还是 JAX，都能复用同一套编译器栈。这也意味着绕过 StableHLO 做手工调优的 Pallas kernel 必须以 custom call 的形式显式调用，编译器不会自动发现它们。',
    benchmarkContext:
      'TPU InferenceX 预览中所有 Qwen3.5 397B 结果都经过 StableHLO 到 XLA 的路径。文章把它与 GPU PyTorch 路径对比，后者的 torch.compile 降级到 Inductor 和 Triton。',
  },
  'privateuse1-backend': {
    term: 'PrivateUse1 后端',
    aliases: ['PrivateUse1', 'PyTorch out-of-tree 后端', '自定义设备后端'],
    plainEnglish:
      'PrivateUse1 是 PyTorch 允许厂商接入新设备类型的钩子，让张量可以像放在 CUDA 上一样放在 device="tpu" 上。',
    definition:
      'PrivateUse1 是 PyTorch 中预留的 dispatch key 和设备类型，允许 out-of-tree 后端注册自己的张量、内存分配器和算子实现，使框架把新加速器当作一等设备处理。',
    explanation:
      'TorchTPU 用 PrivateUse1 暴露一个位于 device="tpu" 上的普通 torch.Tensor，而不是由 JAX 数组支撑的包装对象。PyTorch dispatcher 把 ATen 操作路由到 TPU 后端，后端既可以在 bring-up 和调试时 eager 执行，也可以通过 torch.compile 捕获图。DDP、FSDP2 和 DTensor 等分布式 API 通过同一机制工作。此前的 TorchAX 方案则通过 __torch_dispatch__ 拦截每个操作并翻译成 JAX 调用。',
    significance:
      '这个后端钩子让“原生”一词有了具体含义。服务引擎可以复用上游的模型代码、调度器、continuous batching 和功能逻辑，不需要 PyTorch 到 JAX 的翻译层，从而降低每个新模型和引擎功能登陆 TPU 的成本。',
    benchmarkContext:
      'TPU InferenceX 预览的结果来自基于该后端构建的 TorchTPU vLLM 栈。自 2026 年 10 月起发布的 TPUv7 AgentX 结果（vLLM 和 SGLang）同样运行在 TorchTPU 上。',
  },
  'torch-compile': {
    term: 'torch.compile',
    aliases: ['torch.compile', 'TorchDynamo', 'AOTAutograd', 'Inductor'],
    plainEnglish:
      'torch.compile 是 PyTorch 的编译入口，把模型捕获成图交给编译器后端，而不是逐个执行每个操作。',
    definition:
      'torch.compile 是 PyTorch 的 API，用 TorchDynamo 把 Python 层的模型代码捕获为 FX 图，用 AOTAutograd 追踪前向和反向，再由 Inductor 或 XLA 等可插拔后端生成设备代码。',
    explanation:
      '在 NVIDIA GPU 上，vLLM 使用 torch.compile 配合 Inductor，输出 Triton kernel。在 TPU 上，TorchTPU 保留同一入口但更换后端：FX 图被降级为 StableHLO，由 XLA 编译。Google 明确了这一编译器选择，用 XLA 而不是 Inductor 和 Triton。此前的 TorchAX 路径完全绕过 torch.compile，因为 jax.jit 已经负责图捕获和编译。编译后的图按张量形状特化，因此服务引擎需要对请求形状分桶以限制重编译。',
    significance:
      '保留 torch.compile 作为入口，意味着 TPU 专用的编译藏在 vLLM 和 SGLang 已经在调用的 API 后面。针对 PyTorch 编译路径编写的引擎功能可以直接沿用，而 XLA 的形状敏感性意味着分桶和 padding 仍然需要针对 TPU 调优。',
    benchmarkContext:
      'TPU InferenceX 预览中的 Qwen3.5 397B 数据都经过 torch.compile 进入 XLA。低并发调优把请求元数据按活跃请求数而非配置上限分桶，让 GDN 调度开销从 283 微秒降到 97 微秒，8k1k 吞吐量在并发 64 下从每芯片每秒 2,328 token 提高到 2,516。',
  },
  functionalization: {
    term: '函数化（functionalization）',
    aliases: ['functionalization', '函数化', '显式状态传递', 'explicit state'],
    plainEnglish:
      '函数化把原地修改对象的代码改写成以状态为输入、返回新状态的代码，这样编译器才能追踪它。',
    definition:
      '函数化是一种程序变换，把对 Python 对象的原地修改（例如写入 KV cache）转换为纯函数的显式输入和输出，使 jax.jit 这类追踪式编译器能把程序捕获为计算图。',
    explanation:
      'vLLM 管理着每一步都在变化的状态，最重要的是 KV cache。在 TorchAX 路径中，模型包装器把权重和 KV cache 作为显式状态交给 JAX：每个推理步骤接收旧 cache，返回更新后的 cache。jax.jit 因此可以只捕获一次，然后反复执行编译好的图。PyTorch 在 AOTAutograd 内部也有自己的函数化 pass，为 torch.compile 提供同样的作用，这是 TorchTPU 路径能复用编译管线的原因之一。',
    significance:
      '这一变换在正常工作时不可见，出问题时却很棘手。服务引擎在编写时假定 Python 对象可变，它们与函数式编译器之间的不匹配是翻译层问题之一，正是这类问题推动 Google 从 TorchAX 转向原生 TorchTPU 后端。',
    benchmarkContext:
      'TPU InferenceX 预览把函数化描述为此前 tpu-inference 后端把 vLLM 搬到 JAX 上的手段之一。TorchTPU 路径用 PyTorch dispatch 取代了这种手写的状态传递，因此 Qwen3.5 397B 的结果依赖编译器在内部处理它。',
  },
  'sglang-jax': {
    term: 'SGLang-JAX',
    aliases: ['SGLang-JAX', 'sgl-jax', 'SGL-torchtpu'],
    plainEnglish:
      'SGLang-JAX 是 SGLang 服务引擎面向 TPU 的 JAX 原生版本，独立于基于 PyTorch 的 SGLang 运行时。',
    definition:
      'SGLang-JAX 是一个 JAX 原生的服务引擎，把 SGLang 风格的调度和 prefix caching 与 JAX 模型实现及 TPU 专用 kernel 结合，而不是把 PyTorch 版 SGLang 运行时翻译到 TPU 上。',
    explanation:
      'vLLM 通过 TorchAX 翻译登陆 TPU，SGLang 则选择了另一条路，用 JAX 重新实现了引擎。这样可以直接使用成熟的 TPU 原语，代价是维护一套与上游 SGLang 分叉的第二代码库。Google 和 RadixArk 已宣布基于 TorchTPU 的 PyTorch 原生替代方案 SGL-torchtpu，它能让 TPU 上的 SGLang 重新共享上游代码路径。',
    significance:
      '两个引擎采用两种不同的 TPU 策略，说明生态尚未定型。TorchTPU 的目标是让两者收敛：vLLM 和 SGLang 都获得原生 PyTorch 设备，Pallas kernel 工作可以共享，模型的 day-0 支持也能与 NVIDIA、AMD 同步登陆 TPU。',
    benchmarkContext:
      'TPU InferenceX 预览的结果使用 TorchTPU vLLM。自 2026 年 11 月起发布的 TPUv7 SGLang 结果使用 TorchTPU SGLang，而不是 SGLang-JAX。',
  },
  pjrt: {
    term: 'PJRT',
    aliases: ['PJRT', 'PJRT buffer', 'PJRT 插件'],
    plainEnglish:
      'PJRT 是位于 JAX、TorchTPU 等框架与 TPU 硬件之间的运行时接口，负责管理设备内存缓冲区和执行。',
    definition:
      'PJRT 是基于 XLA 的框架用来分配设备缓冲区、启动编译后可执行文件和传输数据的插件式运行时 API，PJRTBuffer 对象封装了张量在设备上的原始硬件内存描述符。',
    explanation:
      'TPU 上的 JAX 数组和 TorchTPU 张量都由 PJRT 缓冲区支撑。能够提取原生 PJRTBuffer 硬件描述符的库可以在设备之间直接搬运数据，不经过框架中转，TPU-Sync 正是这样为分离式服务实现零拷贝 KV cache 传输的。由于 JAX 和 TorchTPU 都使用 PJRT，一个传输库可以同时服务两套栈。',
    significance:
      '运行时层是分离式服务和 offload 管道所在的位置。零拷贝传输省去了每个 KV block 一次额外的 HBM 往返，当 prefill 池以高请求速率向 decode 池发送大量 cache 时尤为重要。同样的描述符很可能也是 TPU 上 Mooncake Store 支持的底层基础。',
    benchmarkContext:
      'TPU InferenceX 预览描述 TPU-Sync（原名 TPU-raiden）通过提取原生 PJRTBuffer 描述符实现零拷贝传输，并支持 DRAM offload。基于它的 TPUv7 分离式服务结果将在后续文章发布。',
  },
  'triple-buffering': {
    term: '三缓冲（triple buffering）',
    aliases: ['triple buffering', '三缓冲', '三级预取', '更深的流水线'],
    plainEnglish:
      '三缓冲同时让三个数据块在途，一个在计算、两个在读取，让计算单元几乎不用等待内存。',
    definition:
      '三缓冲是一种 kernel 流水线技术，分配三个片上缓冲区，在处理当前块的同时从 HBM 预取接下来的两个块，比双缓冲多一级。',
    explanation:
      '双缓冲通过在计算第 N 块时读取第 N+1 块来隐藏 HBM 延迟。三缓冲再加上第 N+2 块，在传输时间波动、或某一块的读取比另一块的计算更长时更有帮助。代价是 VMEM：三个缓冲区必须与 kernel 其他存活数据一起放得下。在 Ironwood 上，grouped matmul 第二版对专家权重做三缓冲，让下一组专家的权重在计算当前组时已经在途；批量 ragged paged attention 也对 page 数据做三缓冲，以减少 padding 并改善流水线。',
    significance:
      '更深的流水线用稀缺的 VMEM 换 MXU 利用率。取舍取决于块大小，这正是 RPA v3 修复把 KV 读取块与 KV 计算块分开的原因：把计算块缩到 4k token、读取块保持 16k，为预取缓冲腾出了空间。',
    benchmarkContext:
      '带三缓冲专家权重的 grouped matmul v2 属于 MoE kernel 工作的一部分，这些工作支撑了 TPU InferenceX 预览中的 Qwen3.5 397B 结果。批量 RPA 的改动在 Qwen3-32B 上测量，其数字与 397B 的对比分开呈现。',
  },
  'sequence-on-lane-layout': {
    term: 'Sequence-on-lane 布局',
    aliases: ['sequence-on-lane', 'lane 优先 KV 布局', 'token-on-lane 布局'],
    plainEnglish:
      'Sequence-on-lane 是一种 KV cache 布局，把一页 token 放在 128 宽的向量 lane 轴上而不是 head 维度上，减少浪费在 padding 上的内存。',
    definition:
      'Sequence-on-lane 布局是一种 TPU KV cache 排布方式，把一个 page 的 token 映射到 128 lane 的末维、把 head 维度映射到 sublane 轴，避免小 head 维度放在 lane 轴上时产生的 padding。',
    explanation:
      'TPU 向量单元处理的 tile 末维是 128 lane，末维更小的数组都会被补齐。批量 attention kernel 原先沿 head 维度打包 key 和 value，FP8 下打包因子为 4。每个设备只有一个 KV head 的模型只有两样东西可打包，因此每个 tile 有一半是 padding。把 token 放到 lane 轴上后，无论 head 数量多少 tile 都能填满，head 维度也只需是 32 的倍数而不是 128，head 维度为 64 的模型也能使用该 kernel。',
    significance:
      '在高并发下，KV 容量就是 decode 吞吐量。这种布局在低并发下每 token 延迟约增加 3%，但在大 batch 时避免了请求排队等待 KV 空间。它还扩大了无需定制工作就能运行在共享 attention kernel 上的模型范围。',
    benchmarkContext:
      '在报告的 Ironwood 配置中，可用 KV page 从 5,141 翻倍到 10,283。在并发 128 的 8k1k 上，额外容量把吞吐量提高 16.5%，中位 TTFT 降低 95%，因为请求不再等待 KV 空间。',
    measurement: {
      label: 'FP8、每设备单 KV head 下的可用 KV page',
      value: '5,141 到 10,283 页；并发 128 的 8k1k 上吞吐量 +16.5%，中位 TTFT -95%',
    },
  },
  'collective-offload': {
    term: 'SparseCore 集合通信卸载',
    aliases: ['collective offload', '集合通信卸载', 'SparseCore 卸载阈值', 'SC collective'],
    plainEnglish:
      '集合通信卸载把 all-reduce 等通信操作放到 TPU 的 SparseCore 上运行而不是 TensorCore，但只在消息足够大、值得这么做时才卸载。',
    definition:
      'SparseCore 集合通信卸载是 Ironwood 的一种技术，在 SparseCore 上执行 all-reduce、all-gather 和 reduce-scatter，让 TensorCore 专注矩阵计算，并用一个尺寸阈值把小于阈值的集合通信留在 TensorCore 上。',
    explanation:
      'SparseCore 为不规则数据搬运而设计，天然适合承载集合通信。Google 在 SparseCore 上实现了 ReduceScatter，采用两级方案：先通过 die-to-die 链路在芯片内归约，再经 ICI 在芯片间交换，并用双缓冲让各阶段重叠。卸载并非免费：在 SparseCore 上启动有开销，对于能放进 VMEM 的小消息，TensorCore 完成得更快。对 Qwen3.5，一个由 VMEM 容量推导的阈值逐个集合通信地决定由哪个单元执行。',
    significance:
      '这个阈值提醒我们，把工作从关键单元上挪走也可能适得其反。某些情况下把集合通信卸载到 SparseCore 会让性能变差，收益来自按消息大小逐个选择，而不是把卸载当成一刀切的策略。它也说明 TPU 服务优化会触及 GPU 栈交给 NCCL 处理的调度决策。',
    benchmarkContext:
      '基于阈值的卸载让 Qwen3.5 397B 在 8k1k 上的吞吐量在并发 64 下提高 2.7%，在并发 128 下提高 5.7%。把专家 ID 和路由权重的两个独立 all-gather 合并为一个，每层节省约 80 微秒，按 DeepSeek-V3 的 58 层计算，每次前向传播约节省 4.64 毫秒。',
  },
  'kv-head-replication': {
    term: 'KV head 复制',
    aliases: ['KV head replication', 'KV head 复制', '复制 KV head', 'KV head 冗余'],
    plainEnglish:
      'KV head 复制在模型的 KV head 数量少于所切分的设备数量时，把相同的 key-value head 复制到多个张量并行 rank 上。',
    definition:
      'KV head 复制是一种张量并行策略：当张量并行度超过 grouped-query attention 层的 KV head 数量时，把 key 和 value head 复制到各个 rank 上，让每个 rank 无需通信就能拿到本地 query head 所需的 KV 数据。',
    explanation:
      'Qwen3.5 有 32 个 query head 和 2 个共享 KV head。TP8 下每个设备分到 4 个 query head，但 2 个 KV head 无法均分到 8 个设备：每个 KV head 被 16 个 query head 共享，因此有 4 个设备需要同一份 KV 数据。在每个 rank 上复制两个 KV head 可以避免对 KV 张量做 all-to-all 交换，代价是每个 rank 都重复保存 KV cache。vLLM 早已支持这一行为，TPU 后端需要一个兼容性修复来启用它。',
    significance:
      '高并发下的替代方案是 DP attention：每个设备处理不同的请求子集，并为这些请求保存两个 KV head，这样 KV 内存不会在 rank 之间重复，而体积更大的专家权重仍通过专家并行切分。Ironwood 服务在低并发下使用 TP8 attention，在高并发下使用 DP8 加 EP8。',
    benchmarkContext:
      '启用复制消除了 Qwen3.5 397B TorchTPU bring-up 中不必要的 All-to-All 通信。切换到 TP8 attention 加专家并行的低并发调优让 1k1k 在并发 4 下提高 22.9%，在并发 8 下提高 18.1%。',
  },
  'recurrent-state': {
    term: '循环状态（recurrent state）',
    aliases: ['recurrent state', '循环状态', 'GDN 状态', '线性注意力状态', 'SSM 状态'],
    plainEnglish:
      '循环状态是线性注意力或 SSM 层为每个请求保存的固定大小内存，不像 KV cache 那样随每个 token 增长。',
    definition:
      '循环状态是 Gated DeltaNet 等线性注意力层在每一步更新的、每个请求固定大小的张量，取代了 softmax 注意力层按 token 存储且不断增长的 key-value 历史。',
    explanation:
      '在 Qwen3.5 这样的混合模型中，GQA 层累积随上下文增长的 KV 历史，GDN 层则为每个请求保存一个固定大小的状态，每个 token 都对它衰减、施加 rank-one 更新并读出。服务引擎必须为这个状态分配 slot、决定其存储精度，并为 prefix caching 处理 checkpoint，因为请求一旦继续，实时状态就会被覆盖。在 Ironwood 上，状态最初按每个层组 num_blocks 个 slot 分配，浪费了 HBM，后来压缩为大约每个活跃请求一个 slot。',
    significance:
      '循环状态改变了内存预算：它不随上下文增长，这正是混合架构的意义所在，但它必须存放在某处，并且每一步都要在 VMEM 和 HBM 之间搬运。以 BF16 存储、以 FP32 计算可以把它的占用减半。混合模型的 prefix caching 需要分开的读写 slot，缓存的 checkpoint 才能保留下来。',
    benchmarkContext:
      '紧凑分配回收了约 76 GiB HBM，把 attention block 池扩大了 71%，让 Qwen3.5 397B 在 1k8k 上的吞吐量在并发 64 下提高 18%。BF16 状态存储在并发 512 的 1k8k 上再带来 15% 的收益。',
    measurement: {
      label: 'Qwen3.5 397B 的紧凑循环状态分配',
      value: '回收约 76 GiB HBM，attention block 池 +71%，并发 64 的 1k8k 吞吐量 +18%',
    },
  },
  'hybrid-prefix-caching': {
    term: '混合模型 prefix caching',
    aliases: [
      'hybrid prefix caching',
      '混合 prefix caching',
      'GDN checkpoint 缓存',
      '对齐 checkpoint 模式',
    ],
    plainEnglish:
      '混合模型 prefix caching 让同时包含注意力层和线性注意力层的模型能复用缓存的 prompt，方法是把循环状态与 KV block 一起保存。',
    definition:
      '混合模型 prefix caching 是一种服务技术，为共享的 prompt 前缀同时保存注意力层的 KV block 和线性注意力层循环状态的 checkpoint，使新请求可以从该前缀继续而无需重新计算。',
    explanation:
      '对纯注意力模型，缓存前缀就是保留它的 KV block。对混合模型，前缀末尾的 GDN 循环状态也必须保留，但实时状态通常会随着请求继续而被覆盖。Ironwood 的实现给 GDN 分开的 slot 用于读取 checkpoint 和写入实时状态，状态地址从已经用于定位 KV block 的 block table 推导，checkpoint 按对齐的缓存粒度保存，使保存的状态总是落在 KV block 边界上。这种模式需要完整的 checkpoint 池而不是紧凑的按请求分配，用 HBM 换取跨请求复用。',
    significance:
      '智能体和多轮负载会复用很长的系统提示词和对话历史，混合模型只有在循环状态也被缓存时才能受益。取舍很明确：混合模型的 prefix caching 会消耗紧凑分配省下的 HBM，因此只有在前缀确实被共享时才划算。',
    benchmarkContext:
      'TPU InferenceX 预览中的 Qwen3.5 397B 数字来自随机输入的 8k1k 运行，请求之间没有任何共享，因此没有经过这条路径。自 2026 年 10 月起发布的 TPUv7 Qwen3.5 AgentX 结果则会用到它，因为其会话在多轮之间复用很长的前缀。',
  },
  'kv-cache-p2p-pooling': {
    term: 'KV cache DRAM P2P 池化',
    aliases: ['P2P pooling', 'P2P 池化', 'DRAM 池化', '共享 KV 池'],
    plainEnglish:
      'P2P 池化把多台服务器的主机内存合并成一个逻辑 KV cache 存储，任何服务器上的加速器都能从其他服务器拉取缓存的上下文。',
    definition:
      'KV cache DRAM P2P 池化是一种 offload 架构，把集群中每个节点贡献的主机 DRAM 聚合为单个逻辑内存池，让任意加速器通过网络读取其他节点写入的 KV cache。',
    explanation:
      '单节点 offload 在 HBM 满时把 KV block 从 HBM 移到本地主机 DRAM。池化更进一步：Mooncake Store 把每台 TPU 主机上的 DRAM 统一为一个共享池，还能把多台服务器的 NVMe 池化，或者接入 WEKA、VAST 这类分布式文件系统后端。被路由到与计算前缀的服务器不同的机器上的请求仍然可以命中缓存。Google 正通过 TPU-Sync 对外开放其原生 TPU offload 栈，并支持 Mooncake Store，后者很可能基于 TPU-Sync 的原语实现。',
    significance:
      '池化提高了智能体负载可达到的 prefix cache 命中率，这类负载的会话会运行数百轮，子智能体还会带着全新上下文突发出现。没有池化，命中率就受限于单节点能容纳多少内容，以及路由器能否把会话固定在一台机器上。',
    benchmarkContext:
      'TPU InferenceX 预览把 TPU-Sync DRAM offload 和 Mooncake Store 池化列为后续步骤。此后发布的 TPUv7 AgentX 结果使用 TPU-Sync 或 SGLang HiCache 进行 DRAM offload。NVIDIA 和 AMD 的 AgentX 文章已经表明，KV 工作集大小和 offload 容量决定智能体负载的每 token 成本。',
  },
  'multi-turn-inference': {
    term: '多轮推理',
    aliases: ['multi-turn inference', '多轮服务', '多轮工作负载'],
    plainEnglish: '多轮会话会连续向模型发送相关请求，把之前的对话和工具结果带入后续提示词。',
    definition: '多轮推理为一系列相关的模型请求提供服务，后续输入包含前几轮留下的状态或对话历史。',
    explanation:
      '智能体会话可能包含数十甚至数百轮。模型输出和工具结果会扩展下一轮提示词，因此大量输入可能已有可复用的缓存状态。工具执行和请求依赖关系还会改变工作到达服务器的时间。',
    significance:
      '相互独立的提示词序列无法重现这些依赖关系，也无法重现不断增长的缓存工作集。缓存淘汰会导致重复 prefill；即使总吞吐量较高，某次响应过慢仍可能推迟下一轮。',
    benchmarkContext:
      'Rubin 文章将多轮结构列为 AgentX 工作负载的主要特征。应在相同智能体场景内比较结果，不能直接套用固定长度、独立请求测试得出的排名。',
  },
  'subagent-bursts': {
    term: '子智能体请求突发',
    aliases: ['subagent bursts', 'sub-agent bursts', '智能体突发流量'],
    plainEnglish:
      '智能体同时启动多个短时运行的子任务，会突然增加请求量和服务器需要保存的新上下文。',
    definition:
      '子智能体请求突发是指主智能体启动多个下级任务，各自发出请求序列，从而在短时间内增加推理需求。',
    explanation:
      '主会话可能已有很长的可复用前缀，新分支却可能从全新上下文开始。这些分支会产生重叠的 prefill 和 decode 工作，并暂时扩大 KV cache 工作集。分支的启动时间和依赖关系与请求数量同样重要。',
    significance:
      '较高的平均缓存命中率可能掩盖某些时段大量新增的 prefill 需求。容量规划还需考虑突发时序、缓存淘汰，以及那些主任务必须等待其完成的分支的延迟。',
    benchmarkContext:
      'Rubin 文章将子智能体突发、多轮会话、长上下文和高前缀复用共同列为工作负载特征。因此，AgentX 比较的是随时间变化的请求模式，而不是由相同提示词组成的恒定批次。',
  },
  'p90-interactivity': {
    term: 'P90 交互性',
    aliases: ['P90 interactivity', 'P90 TPS', 'P90 流式输出速度'],
    plainEnglish: 'P90 交互性把较慢尾部的 token 间隔换算成输出速率，数值越高，流式输出越快。',
    definition:
      '在 Rubin AgentX 分析中，P90 交互性是 P90 全响应 token 间延迟的倒数，单位为每用户每秒 token 数。',
    explanation:
      '计算时先取延迟的 P90，再取倒数并换算单位。P90 全响应 token 间延迟为 10 毫秒时，对应 100 tok/s/user。这并不是 token 速率的第 90 百分位数，因为正数取倒数后，大小顺序会反转。',
    significance:
      '分位数和延迟定义共同决定比较采用的速度约束。该指标不包含开始输出前的等待；相同的 P90 交互性仍可能对应明显不同的首 token 时间和端到端延迟。',
    benchmarkContext:
      'Rubin 文章在相同 P90 交互性下比较各引擎的性能前沿，只在实测区间内插值。引用吞吐量、成本或功率归一化倍率时，必须保留目标速度与对比引擎。',
    measurement: { label: '换算关系', value: 'P90 交互性 = 1000 / P90 全响应 ITL（毫秒）' },
  },
  'end-to-end-latency': {
    term: '端到端延迟',
    aliases: ['E2E latency', 'E2EL', '请求完成时间', 'P90 端到端延迟'],
    plainEnglish: '端到端延迟是从提交模型请求到收完完整答案的时间，包含开始输出前的等待。',
    definition: '请求端到端延迟衡量从提交请求到收到响应最后一个 token 之间的耗时。',
    explanation:
      '它包含首 token 时间及后续流式输出时长。即使 token 速率相同，更长的答案也需要更多时间，因此比较时须采用可比的输出长度分布。P90 端到端延迟是请求完成时间的第 90 百分位数，不能把各阶段单独计算的 P90 延迟相加得到。',
    significance:
      '智能体往往需要等到完整响应到达，才能执行工具或开始下一轮。仅有较快的流式输出无法限定这段等待。单次请求延迟也不同于完整智能体任务时长，后者可能包含多次模型调用和工具执行。',
    benchmarkContext:
      'Rubin 文章分别绘制 P90 端到端延迟和 P90 交互性。两者结合阅读，才能区分流式输出加快与排队、prefill 或整段响应耗时缩短。',
    measurement: { label: '常用单位', value: '每个已完成请求的秒数' },
  },
  'cached-input-tokens': {
    term: '缓存输入 token',
    aliases: ['cached input tokens', '缓存提示词 token', '缓存读取 token'],
    plainEnglish:
      '缓存输入 token 是提示词中可以复用先前处理结果的部分，能减少再次读取同一内容的工作。',
    definition:
      '缓存输入 token 是通过复用已有模型状态处理的输入 token，无需为其重新执行完整 prefill。',
    explanation:
      '前几轮对话经常再次出现在后续提示词中。是否命中缓存取决于状态是否保留、请求路由和可用存储。服务商可能对缓存输入、未缓存输入和生成输出分别定价，收入计算也必须区分这三类 token。',
    significance:
      '缓存 token 仍属于已服务的工作负载，但它不代表与输出 token 相同的新增计算量或销售价值。潜在前缀复用比例、实测缓存命中率和缓存命中的售价，是不同的量。',
    benchmarkContext:
      'Rubin 文章在多项比较中使用总 token 吞吐量，并在经济性讨论中区分缓存输入、未缓存输入和输出价格。不能直接将总 token 倍率套用到仅针对输出的价格上估算收入。',
  },
  'billable-utilization': {
    term: '可计费利用率',
    aliases: ['billable utilization', '可计费容量利用率'],
    plainEnglish: '可计费利用率表示在估算期间，有多少建模服务容量实际用于付费流量。',
    definition: '可计费利用率是经济模型中假定用于产生收入的流量占可用服务容量的比例。',
    explanation:
      '基准测试确定某一运行点的 token 速率；换算成年收入时，还需假设这些容量长期能售出多少。容量闲置或需求不足会降低可计费产出，即使服务栈在有负载时能达到实测速率。',
    significance:
      '这一假设不同于 GPU 利用率遥测或模型 FLOPS 利用率。加速器繁忙并不能证明其工作能够计费，峰值吞吐量测量也不能证明全年都有足够的客户需求。',
    benchmarkContext:
      'Rubin 文章的年收入和建模利润示例采用 75 TPS、60% 利用率。引用结果时须同时保留这些假设，不能将其表述为实际收入或纯硬件性能测量。',
    measurement: { label: '经济模型假设', value: '估算期间售出的服务容量比例（%）' },
  },
  'annual-revenue-per-gigawatt': {
    term: '每吉瓦年收入',
    aliases: ['annual revenue per gigawatt', '每 GW 收入', '每吉瓦市电容量年 token 收入'],
    plainEnglish: '这项估算计算在固定一吉瓦数据中心市电容量下，一年的 token 销售可能带来多少收入。',
    definition: '每吉瓦年收入是将一年的建模 token 销售收入归一化到一吉瓦全口径市电容量后的指标。',
    explanation:
      '先在指定交互性目标下，用利用率假设把功率归一化吞吐量换算为全年可计费 token 数；再分别对缓存输入、未缓存输入和输出应用各自价格，最后合计收入。吉瓦表示功率额度，年度则提供时间维度。',
    significance:
      '该指标把服务效率与电力受限的商业模型联系起来。它不仅取决于实测吞吐量，还取决于需求、价格、token 构成和利用率；扣除成本及适用的许可费后，才能讨论利润。',
    benchmarkContext:
      'Rubin 文章在 75 TPS、60% 利用率下展示年收入。每 GW 数值属于归一化估算，不能证明测试实际部署了一吉瓦设备，也不能证明预计 token 数已经售出。',
    measurement: { label: '常用单位', value: '美元/市电吉瓦/年' },
  },
  'modeled-profit-per-gigawatt': {
    term: '每吉瓦建模利润',
    aliases: ['modeled profit per gigawatt', '每 GW 利润', '每吉瓦市电容量年建模利润'],
    plainEnglish:
      '该估算从一吉瓦市电容量对应的年度 token 收入中，扣除建模服务成本和适用的模型许可费。',
    definition:
      '每吉瓦建模利润是在年度 token 收入中扣除模型所包含的成本和许可费，再按一吉瓦全口径市电容量归一化的结果。',
    explanation:
      '该结果沿用收入模型的交互性、token 价格、缓存构成和利用率假设。计算费用使用选定的自有或租赁成本口径。如果模型许可费按收入比例收取，应基于收入计算，而不是先扣除计算费用后的余额。',
    significance:
      '这是具有明确口径的经济估算，并非经审计的企业净利润。模型之外的成本会影响实际利润；即使硬件基准性能不变，需求不足或 token 价格下降也会降低收益。',
    benchmarkContext:
      'Rubin 文章的 75 TPS 示例采用 60% 利用率，并假设采用 MIT 许可的 DeepSeek V4 Pro 无需模型许可费。将 GW 结果线性缩放到较小部署时，仍沿用这些假设，并非实测的集群利润。',
    measurement: { label: '常用单位', value: '建模利润美元/市电吉瓦/年' },
  },
  'utility-power-budget': {
    term: '市电功率预算',
    aliases: ['utility power budget', '全口径市电功率', '数据中心电力额度'],
    plainEnglish: '市电功率预算是整个数据中心可用的供电容量，包含为服务器供电和制冷的配套设备。',
    definition: '市电功率预算是在市电接入边界，为 IT 设备和配套基础设施配置的设施供电容量。',
    explanation:
      '加速器 TDP 描述组件级设计包络。设施预算还需容纳主机、网络、电力转换、制冷以及口径内的其他开销。在计算能部署多少硬件或提供多少 token 吞吐量之前，必须统一说明系统边界。',
    significance:
      '如果一个系统只计算芯片功耗，另一个却计算市电功耗，效率比值就会失真。配置容量与运行实测功耗回答的也是不同问题：前者描述部署额度，后者描述特定负载下的消耗。',
    benchmarkContext:
      'Rubin 文章按市电 MW 归一化吞吐量，并按全口径市电 GW 归一化年度经济指标。DSX MaxLPS 部分讨论利用工作负载功耗画像，在该额度内增加硬件部署，而不是把 TDP 当作推理实测功耗。',
  },
  'dsx-maxlps': {
    term: 'DSX MaxLPS',
    aliases: ['NVIDIA DSX MaxLPS', '动态功率调配'],
    plainEnglish:
      'DSX MaxLPS 根据工作负载需求管理数据中心功率，以利用保守峰值供电规划下闲置的容量。',
    definition:
      'DSX MaxLPS 是 Rubin 文章讨论的 NVIDIA 功率管理方案，用于在受限的数据中心电力额度内动态管理功率。',
    explanation:
      '如果按所有加速器同时达到峰值功耗规划供电，而推理实际功耗低于设计包络，就会留下闲置容量。文章描述了对当前及代表性未来负载进行功耗分析，再在数据中心内调配功率，从而在现有电力容量内提高部署密度。',
    significance:
      '可获得的空间取决于实际负载行为和安全的功率控制策略。它不会使供电容量无限增长，也不保证增加加速器后在任何需求模式下都能维持延迟。功耗画像必须覆盖一个有利基准点之外的条件。',
    benchmarkContext:
      'Rubin 文章在讨论 MaxLPS 时提到后续 PowerX 集成，但没有在展示的 AgentX 曲线中单独测量 MaxLPS 的加速效果。因此，不能把这些结果解释成该功能贡献的直接测量。',
  },
  'vera-rubin': {
    term: 'Vera Rubin',
    aliases: ['Vera Rubin 平台', 'Rubin GPU', 'Vera CPU', 'VR NVL72'],
    plainEnglish: 'Vera Rubin 是 NVIDIA 的平台，组合 Rubin GPU、Vera CPU 及配套的互连与网络组件。',
    definition:
      'Vera Rubin 是 NVIDIA 的平台，文章将其描述为 Rubin GPU、Vera CPU、NVLink 6 Switch、ConnectX-9、BlueField-4 和 Spectrum-6 六款产品的协同设计。',
    explanation:
      '平台名称涵盖的并不只有加速器。Rubin NVL72 文章评估了采用早期预发布 TensorRT-LLM 软件的完整服务配置，并注明量产 SKU 的 TDP 为 2300 W、每个计算托盘配有 1.5 TB CPU LPDDR5X，不能将所有已公布配置视为相同。',
    significance:
      '智能体性能取决于计算、内存容量、通信和服务软件的相互作用。实测优势不能只归因于单一组件；机架级结果也不能证明所有模型或延迟目标下都有同样的提升。',
    benchmarkContext:
      '将 Vera Rubin 与 GB300 或单节点系统比较时，应保留文章的模型、引擎、精度、工作负载及交互性目标。已发布结果对应一个软件快照，文中对后续提升的预期属于预测，而非测量。',
  },
  'extreme-co-design': {
    term: '极致协同设计',
    aliases: ['extreme co-design', '平台协同设计', '软硬件协同设计'],
    plainEnglish: '协同设计把相互依赖的系统组件一起开发，减少其他环节的瓶颈对局部性能提升的抵消。',
    definition:
      '极致协同设计是 Rubin 文章使用的术语，指围绕目标工作负载，协调开发加速器、主机、互连和网络产品。',
    explanation:
      '更快的 GPU 仍可能等待内存、通信或请求调度。联合设计这些组件，会改变服务栈能够使用的资源。文章列出了六款协同产品：Rubin GPU、Vera CPU、NVLink 6 Switch、ConnectX-9、BlueField-4 和 Spectrum-6。',
    significance:
      '这一概念关注完整系统性能，而不只看峰值算力。它是一种架构设计方法，不是基准指标，也不是通过独立实验验证的某个吞吐量倍率的归因。',
    benchmarkContext:
      'AgentX 在多轮流量下测量最终软硬件配置。Rubin 文章并未分别改变六款产品来做控制变量实验，因此不能将实测增益分配给各组件，也不能据此确定通用的协同设计加速倍数。',
  },
};

const entries = getAllGlossaryEntries().map(({ expansion: _englishExpansion, ...entry }) => {
  const translation = translations[entry.slug];
  if (!translation) throw new Error(`Missing Chinese glossary translation: ${entry.slug}`);
  // The English expansion never carries over: a Chinese title shows one only when translated.
  return { ...entry, ...translation };
});
const entriesBySlug: Readonly<Record<string, GlossaryEntry>> = Object.fromEntries(
  entries.map((entry) => [entry.slug, entry]),
);

export function getAllZhGlossaryEntries(): readonly GlossaryEntry[] {
  return entries;
}

export function getZhGlossaryEntry(slug: string): GlossaryEntry | undefined {
  return entriesBySlug[slug];
}

export function getRelatedZhGlossaryEntries(entry: GlossaryEntry): GlossaryEntry[] {
  return entry.relatedTerms.flatMap((slug) => {
    const related = entriesBySlug[slug];
    return related ? [related] : [];
  });
}

export function compareZhGlossaryEntries(a: GlossaryEntry, b: GlossaryEntry): number {
  const categoryOrder =
    GLOSSARY_CATEGORIES.indexOf(a.category) - GLOSSARY_CATEGORIES.indexOf(b.category);
  return categoryOrder || a.term.localeCompare(b.term, 'zh-CN');
}

export function getAdjacentZhGlossaryEntries(slug: string): {
  previous: GlossaryEntry | null;
  next: GlossaryEntry | null;
} {
  const sorted = entries.toSorted(compareZhGlossaryEntries);
  const index = sorted.findIndex((entry) => entry.slug === slug);
  if (index === -1) return { previous: null, next: null };
  return {
    previous: sorted[index - 1] ?? null,
    next: sorted[index + 1] ?? null,
  };
}
