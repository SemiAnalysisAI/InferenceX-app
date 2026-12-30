import { DEEPSEEK_WORKLOAD, KIMI_WORKLOAD, normalizeCollectiveXSku } from './data';

export const COLLECTIVEX_KNOWN_WORKLOADS = [KIMI_WORKLOAD, DEEPSEEK_WORKLOAD];

export type CollectiveXKnownStatus = 'works' | 'broken' | 'na';

export interface CollectiveXKnownEp {
  status: CollectiveXKnownStatus;
  note?: string;
}

export interface CollectiveXKnownCell {
  ep8: CollectiveXKnownEp;
  ep16: CollectiveXKnownEp;
}

export const COLLECTIVEX_KNOWN_SKUS = [
  'h100',
  'h200',
  'b200',
  'b300',
  'gb200',
  'gb300',
  'mi300x',
  'mi325x',
  'mi355x',
] as const;

export const COLLECTIVEX_KNOWN_LIBRARIES = [
  'deepep-v2',
  'deepep-v26',
  'mori',
  'uccl-ep',
  'nccl-ep',
  'flashinfer-ep',
] as const;

export type CollectiveXKnownSku = (typeof COLLECTIVEX_KNOWN_SKUS)[number];
export type CollectiveXKnownLibrary = (typeof COLLECTIVEX_KNOWN_LIBRARIES)[number];

export interface CollectiveXKnownFootnote {
  en: string;
  zh: string;
}

export const COLLECTIVEX_KNOWN_FOOTNOTES: Record<string, CollectiveXKnownFootnote> = {
  'unqualified-model': {
    en: 'Kernel support has not been verified for this model.',
    zh: '该模型的 Kernel 支持情况尚未验证。',
  },
  'deepep-v26-kimi': {
    en: 'CollectiveX offers DeepEP V2.6 only for Kimi K3.1 Pro.',
    zh: 'CollectiveX 仅为 Kimi K3.1 Pro 提供 DeepEP V2.6。',
  },
  'deepep-v26-pools': {
    en: "DeepEP V2.6 is a candidate on the H200 (h200-dgxc), B200 (b200-nscale), GB200 and GB300 GPU pools only. DeepEP V2.6 is built against NCCL 2.32.3, while DeepEP V2 on these four pools uses the image's NCCL 2.30.7. The dispatch handle-copy setting also differs, so comparing the two library stacks cannot isolate DeepEP kernel performance.",
    zh: 'DeepEP V2.6 仅在 H200（h200-dgxc）、B200（b200-nscale）、GB200 和 GB300 这四个 GPU 池中作为候选后端。DeepEP V2.6 基于 NCCL 2.32.3 构建，这四个 GPU 池上的 DeepEP V2 则使用镜像自带的 NCCL 2.30.7。两者在分发阶段的句柄复制设置也不同，因此对比结果反映的是两套通信库栈的整体性能差异，无法单独衡量 DeepEP Kernel 的性能。',
  },
  'deepep-v26-dispatch': {
    en: 'DeepEP V2.6 uses a single dispatch path and has no separate Low-latency mode.',
    zh: 'DeepEP V2.6 只有一条分发路径，不单独提供低延迟模式。',
  },
  'nvidia-only': {
    en: 'NVIDIA-only library (CUDA/NVSHMEM); no ROCm path exists.',
    zh: '仅支持 NVIDIA 的库（CUDA/NVSHMEM），不存在 ROCm 路径。',
  },
  'amd-only': {
    en: 'ROCm-only library; no CUDA path exists.',
    zh: '仅支持 ROCm 的库，不存在 CUDA 路径。',
  },
  'uccl-pollara-degraded': {
    en: 'On DeepSeek V4 Pro, UCCL-EP CPU-proxy RDMA on Pollara delivered about 6 GB/s, roughly 1/13 of the documented 82 GB/s. Changing GPU memory registration or traffic class made no difference. The ionic driver is a suspected cause. These results would misrepresent the SKU.',
    zh: '在 DeepSeek V4 Pro 测试中，UCCL-EP 通过 CPU 代理在 Pollara 网络上运行 RDMA，实测带宽约 6 GB/s，仅为上游文档所列 82 GB/s 的约 1/13。更改 GPU 内存注册方式或流量类别均无改善，疑似与 ionic 驱动有关。该结果无法代表这款芯片的实际性能。',
  },
  'uccl-h200-rdma-recv-ring': {
    en: 'DeepSeek V4 Pro tests used a deeper RDMA receive ring (1040 tokens, labelled -rdmarecv1040). At the default depth, two-node BF16 Prefill dispatch deadlocked (uccl-project/uccl#1110). Decode performance stayed within 1% of the original result. Both phases reached about 25 GB/s per rank through the CPU proxy, roughly a quarter of DeepEP V2 bandwidth at the largest token count.',
    zh: 'DeepSeek V4 Pro 测试将 RDMA 接收环深度增至 1040 token（标记为 -rdmarecv1040）。使用默认深度时，双节点 BF16 预填充阶段的分发操作会死锁（uccl-project/uccl#1110）。调整前后解码性能的差异在 1% 以内。两个阶段经 CPU 代理传输时，每个 rank 的带宽均约为 25 GB/s，在最大 token 数下约为 DeepEP V2 的四分之一。',
  },
  'h100-efa-deepep-decode-only': {
    en: 'On DeepSeek V4 Pro, the NCCL GIN proxy over EFA took about 2.2 ms at T=1 and 25 ms at T=512, roughly 9 times the latency of NCCL EP on the same nodes. Only Decode completed. The Prefill sweep exceeded the 90-minute case budget.',
    zh: 'DeepSeek V4 Pro 通过 NCCL GIN 代理在 EFA 上运行时，T=1 和 T=512 的延迟分别约为 2.2 ms 和 25 ms，约为相同节点上 NCCL EP 的 9 倍。仅完成了解码测试，预填充测试未能在单个用例 90 分钟的时限内完成。',
  },
  'h100-efa-nccl-ll-decode-only': {
    en: 'On DeepSeek V4 Pro, Low-latency EP16 over EFA passed correctness at every Decode step. The latency floor at T=1 was about 1.2 ms, compared with about 28 µs for EP8 over NVLink. The Prefill sweep exceeded the 90-minute case budget.',
    zh: '在 DeepSeek V4 Pro 测试中，EFA 上的低延迟 EP16 在所有解码测试点均通过正确性检查。T=1 时延迟下限约为 1.2 ms，NVLink 上的 EP8 约为 28 µs。预填充测试未能在单个用例 90 分钟的时限内完成。',
  },
  'b300-efa-deepep-aws-fork': {
    en: 'On B300, DeepEP V2 EP16 uses the AWS fork built against NCCL 2.32.3 and requests GPU-initiated EFA (NCCL GIN type 5). EP16 still uses the CPU proxy for NCCL EP on B300 and all backends on H100. Historical DeepSeek V4 Pro EP16 timings on B300 were about 0.86 ms at T=1 and 7.3 ms for Prefill at T=8192.',
    zh: 'B300 上的 DeepEP V2 EP16 使用基于 NCCL 2.32.3 构建的 AWS fork，并请求使用由 GPU 发起的 EFA 通信（NCCL GIN 类型 5）。B300 上的 NCCL EP 和 H100 上的所有后端在 EP16 下仍使用 CPU 代理。此前在 B300 上测得的 DeepSeek V4 Pro EP16 延迟在 T=1 时约为 0.86 ms，在 T=8192 的预填充阶段约为 7.3 ms。',
  },
  'efa-no-ibgda': {
    en: "DeepEP V2's Low-latency path uses the bundled V1 buffer, which needs NVSHMEM IBGDA on Mellanox NICs; EFA has no IBGDA, and every rank segfaults at setup. DeepEP V2.5 removes V1 and its Low-latency mode; its single EPBuffer path covers Decode.",
    zh: 'DeepEP V2 的低延迟路径使用内置的 V1 缓冲，需要 Mellanox 网卡上的 NVSHMEM IBGDA；EFA 不支持 IBGDA，所有 rank 在初始化时都会触发段错误。DeepEP V2.5 移除了 V1 及其低延迟模式，解码阶段也使用同一条 EPBuffer 路径。',
  },
  'h100-efa-uccl-ll': {
    en: 'On DeepSeek V4 Pro, Low-latency EP16 over EFA passed correctness at every step. The latency floor was about 3.4 ms at T=1 and 5.1 ms at the largest BF16 step (T=256). H200 InfiniBand reached about 0.15 ms at T=1.',
    zh: '在 DeepSeek V4 Pro 测试中，EFA 上的低延迟 EP16 在所有测试点均通过正确性检查。T=1 时延迟下限约为 3.4 ms，BF16 最大测试点（T=256）约为 5.1 ms。作为对比，H200 使用 InfiniBand 时，T=1 的延迟约为 0.15 ms。',
  },
  'mi355x-mori-decode': {
    en: 'MI355X MoRI EP16 works for Decode in both modes with BF16 and FP8. Prefill is unsupported because it stalls after registration of the 6 GiB MoRI heap reports ENOMEM.',
    zh: 'MI355X 上的 MoRI EP16 在常规和低延迟模式下均支持 BF16 和 FP8 解码。注册 MoRI 的 6 GiB 堆时报 ENOMEM，随后预填充停滞，因此不支持预填充。',
  },
  'mi355x-ainic-a77': {
    en: 'Blocked on the host network stack: the vLLM v0.32.0 ROCm image builds MoRI v1.2.3.post1 for AINIC 1.117.5-a-77, while these nodes run a-45, so two-node MoRI cannot open its RDMA queue pairs. Single-node runs are unaffected; a host AINIC upgrade is requested.',
    zh: '受主机网络栈限制：vLLM v0.32.0 ROCm 镜像中的 MoRI v1.2.3.post1 针对 AINIC 1.117.5-a-77 构建，而这些节点运行 a-45，因此双节点 MoRI 无法建立 RDMA 队列对。单节点不受影响；已申请升级主机 AINIC。',
  },
  'vllm-mori-ll-inter-node-only': {
    en: 'vLLM runs MoRI Low-latency only across nodes (InterNodeV1LL); it has no single-node Low-latency kernel, so this configuration is not measured.',
    zh: 'vLLM 仅在跨节点时运行 MoRI 低延迟模式（InterNodeV1LL），没有单节点低延迟 Kernel，因此不测量此配置。',
  },
  'uccl-amd-ll-fp8': {
    en: 'On DeepSeek V4 Pro, Low-latency EP16 works in BF16 and FP8. FP8 sometimes hangs during the first two-node dispatch, but historical DeepSeek V4 Pro runs on MI325X include 9 successful FP8 measurements.',
    zh: '在 DeepSeek V4 Pro 测试中，低延迟 EP16 在 BF16 和 FP8 下均可用。FP8 偶尔会在首次执行双节点分发操作时卡住，但 MI325X 上的 DeepSeek V4 Pro 历史测试中有 9 次 FP8 测量成功完成。',
  },
  'uccl-amd-ll-kimi': {
    en: 'CollectiveX does not offer Low-latency UCCL-EP for Kimi K3.1 Pro on MI300X or MI325X. The model uses top-16 routing, which requires 17 warp groups, but the HIP kernel supports at most 16.',
    zh: '在 MI300X 和 MI325X 上，Kimi K3.1 Pro 无法使用 UCCL-EP 低延迟模式。该模型的 top-16 路由需要 17 个 warp 组，而 HIP Kernel 最多支持 16 个。',
  },
  'uccl-not-brought-up': {
    en: 'Not brought up on this pool (untested compute capability or no scale-out NIC path for the CPU proxy).',
    zh: '未在该 GPU 池上启用（尚未验证该 GPU 的计算能力版本，或 CPU 代理没有可用的 scale-out 网卡路径）。',
  },
  'uccl-amd-ll-kernel': {
    en: "On AMD, UCCL-EP's Low-latency kernel asserts when kNumMaxTopK+1 exceeds the warp groups available at that CU count. This is an upstream kernel limit.",
    zh: '在 AMD GPU 上，若 kNumMaxTopK+1 超出当前 CU 数量可用的 warp 组数，UCCL-EP 低延迟 Kernel 会触发断言。这是上游 Kernel 的限制。',
  },
  'nccl-v02-gin': {
    en: 'NCCL EP v0.2 fixes the v0.1 cross-node GIN failure. Normal mode at EP16 for DeepSeek V4 Pro has been revalidated on B200, B300, H100 and H200; GB200/GB300 use MNNVL. Only BF16 has been qualified in Normal mode.',
    zh: 'NCCL EP v0.2 已修复 v0.1 的跨节点 GIN 故障。DeepSeek V4 Pro 的常规模式 EP16 已在 B200、B300、H100 和 H200 上复验通过；GB200/GB300 使用 MNNVL。常规模式仅验证了 BF16。',
  },
  'nccl-v02-ll': {
    en: 'NCCL EP v0.2 ships the combine-recv shared-memory fence, resolving the v0.1 race. Low-latency EP8 is enabled on all NVIDIA pools, with EP16 on B200, H100, H200, GB200 and GB300. The full Decode ladder is restored, in BF16 and FP8.',
    zh: 'NCCL EP v0.2 已加入 combine-recv 共享内存栅栏，修复 v0.1 的竞争问题。所有 NVIDIA GPU 池均已启用低延迟 EP8，B200、H100、H200、GB200 和 GB300 另已启用 EP16。已恢复全部解码测试档位，覆盖 BF16 和 FP8。',
  },
  'nccl-ll-ep16-not-enabled': {
    en: 'NCCL EP Low-latency EP16 is not enabled on this pool; v0.2 enables it on B200, H100, H200, GB200 and GB300.',
    zh: '该 GPU 池尚未启用 NCCL EP 低延迟 EP16；v0.2 已在 B200、H100、H200、GB200 和 GB300 上启用此配置。',
  },
  'b300-efa-nvshmem': {
    en: "DeepEP V2's Low-latency path is not enabled on this pool: its NVSHMEM initialization aborts on EFA.",
    zh: 'DeepEP V2 的低延迟路径在该 GPU 池上未启用：其 NVSHMEM 初始化在 EFA 上会中止。',
  },
  'flashinfer-one-nvlink-domain': {
    en: "FlashInfer EP's one-sided workspace needs every rank inside one NVLink domain, so on single-node NVLink pools it runs EP8 only.",
    zh: 'FlashInfer EP 的单边工作区要求所有 rank 位于同一 NVLink 域内，因此在单节点 NVLink GPU 池上只能运行 EP8。',
  },
  'no-ll-kernels': {
    en: 'The library has no Low-latency kernels.',
    zh: '该库没有低延迟 Kernel。',
  },
  'll-ep8-not-enabled': {
    en: 'Low-latency EP8 is not enabled for this library on this pool.',
    zh: '该 GPU 池未启用此库的低延迟 EP8。',
  },
  'll-ep16-not-enabled': {
    en: 'Low-latency EP16 is not enabled for this library on this pool.',
    zh: '该库的低延迟 EP16 未在该 GPU 池上启用。',
  },
};

const works: CollectiveXKnownEp = { status: 'works' };
const worksWith = (note: string): CollectiveXKnownEp => ({ status: 'works', note });
const broken = (note: string): CollectiveXKnownEp => ({ status: 'broken', note });
const na = (note: string): CollectiveXKnownEp => ({ status: 'na', note });

const bothWork: CollectiveXKnownCell = { ep8: works, ep16: works };
const cell = (ep8: CollectiveXKnownEp, ep16: CollectiveXKnownEp): CollectiveXKnownCell => ({
  ep8,
  ep16,
});
const off = (note: string): CollectiveXKnownCell => cell(na(note), na(note));

type KnownMatrix = Record<
  CollectiveXKnownSku,
  Record<CollectiveXKnownLibrary, CollectiveXKnownCell>
>;

const NORMAL: KnownMatrix = {
  h100: {
    'deepep-v2': cell(works, worksWith('h100-efa-deepep-decode-only')),
    'deepep-v26': off('deepep-v26-pools'),
    mori: off('amd-only'),
    'uccl-ep': bothWork,
    'nccl-ep': cell(works, worksWith('nccl-v02-gin')),
    'flashinfer-ep': cell(works, na('flashinfer-one-nvlink-domain')),
  },
  h200: {
    'deepep-v2': bothWork,
    'deepep-v26': bothWork,
    mori: off('amd-only'),
    'uccl-ep': cell(works, worksWith('uccl-h200-rdma-recv-ring')),
    'nccl-ep': cell(works, worksWith('nccl-v02-gin')),
    'flashinfer-ep': cell(works, na('flashinfer-one-nvlink-domain')),
  },
  b200: {
    'deepep-v2': bothWork,
    'deepep-v26': bothWork,
    mori: off('amd-only'),
    'uccl-ep': bothWork,
    'nccl-ep': cell(works, worksWith('nccl-v02-gin')),
    'flashinfer-ep': cell(works, na('flashinfer-one-nvlink-domain')),
  },
  b300: {
    'deepep-v2': cell(works, worksWith('b300-efa-deepep-aws-fork')),
    'deepep-v26': off('deepep-v26-pools'),
    mori: off('amd-only'),
    'uccl-ep': off('uccl-not-brought-up'),
    'nccl-ep': cell(works, worksWith('nccl-v02-gin')),
    'flashinfer-ep': cell(works, na('flashinfer-one-nvlink-domain')),
  },
  gb200: {
    'deepep-v2': bothWork,
    'deepep-v26': bothWork,
    mori: off('amd-only'),
    'uccl-ep': off('uccl-not-brought-up'),
    'nccl-ep': bothWork,
    'flashinfer-ep': bothWork,
  },
  gb300: {
    'deepep-v2': bothWork,
    'deepep-v26': bothWork,
    mori: off('amd-only'),
    'uccl-ep': off('uccl-not-brought-up'),
    'nccl-ep': bothWork,
    'flashinfer-ep': bothWork,
  },
  mi300x: {
    'deepep-v2': off('nvidia-only'),
    'deepep-v26': off('nvidia-only'),
    mori: bothWork,
    'uccl-ep': bothWork,
    'nccl-ep': off('nvidia-only'),
    'flashinfer-ep': off('nvidia-only'),
  },
  mi325x: {
    'deepep-v2': off('nvidia-only'),
    'deepep-v26': off('nvidia-only'),
    mori: bothWork,
    'uccl-ep': bothWork,
    'nccl-ep': off('nvidia-only'),
    'flashinfer-ep': off('nvidia-only'),
  },
  mi355x: {
    'deepep-v2': off('nvidia-only'),
    'deepep-v26': off('nvidia-only'),
    mori: cell(works, broken('mi355x-ainic-a77')),
    'uccl-ep': cell(works, broken('uccl-pollara-degraded')),
    'nccl-ep': off('nvidia-only'),
    'flashinfer-ep': off('nvidia-only'),
  },
};

const LOW_LATENCY: KnownMatrix = {
  h100: {
    'deepep-v2': cell(works, broken('efa-no-ibgda')),
    'deepep-v26': off('deepep-v26-dispatch'),
    mori: off('amd-only'),
    'uccl-ep': cell(works, worksWith('h100-efa-uccl-ll')),
    'nccl-ep': cell(worksWith('nccl-v02-ll'), worksWith('h100-efa-nccl-ll-decode-only')),
    'flashinfer-ep': off('no-ll-kernels'),
  },
  h200: {
    'deepep-v2': bothWork,
    'deepep-v26': off('deepep-v26-dispatch'),
    mori: off('amd-only'),
    'uccl-ep': bothWork,
    'nccl-ep': cell(worksWith('nccl-v02-ll'), worksWith('nccl-v02-ll')),
    'flashinfer-ep': off('no-ll-kernels'),
  },
  b200: {
    'deepep-v2': bothWork,
    'deepep-v26': off('deepep-v26-dispatch'),
    mori: off('amd-only'),
    'uccl-ep': cell(works, na('ll-ep16-not-enabled')),
    'nccl-ep': cell(worksWith('nccl-v02-ll'), worksWith('nccl-v02-ll')),
    'flashinfer-ep': off('no-ll-kernels'),
  },
  b300: {
    'deepep-v2': cell(broken('b300-efa-nvshmem'), broken('b300-efa-nvshmem')),
    'deepep-v26': off('deepep-v26-dispatch'),
    mori: off('amd-only'),
    'uccl-ep': off('uccl-not-brought-up'),
    'nccl-ep': cell(worksWith('nccl-v02-ll'), na('nccl-ll-ep16-not-enabled')),
    'flashinfer-ep': off('no-ll-kernels'),
  },
  gb200: {
    'deepep-v2': bothWork,
    'deepep-v26': off('deepep-v26-dispatch'),
    mori: off('amd-only'),
    'uccl-ep': off('uccl-not-brought-up'),
    'nccl-ep': cell(worksWith('nccl-v02-ll'), worksWith('nccl-v02-ll')),
    'flashinfer-ep': off('no-ll-kernels'),
  },
  gb300: {
    'deepep-v2': bothWork,
    'deepep-v26': off('deepep-v26-dispatch'),
    mori: off('amd-only'),
    'uccl-ep': off('uccl-not-brought-up'),
    'nccl-ep': cell(worksWith('nccl-v02-ll'), worksWith('nccl-v02-ll')),
    'flashinfer-ep': off('no-ll-kernels'),
  },
  mi300x: {
    'deepep-v2': off('nvidia-only'),
    'deepep-v26': off('deepep-v26-dispatch'),
    mori: cell(na('vllm-mori-ll-inter-node-only'), works),
    'uccl-ep': cell(na('ll-ep8-not-enabled'), worksWith('uccl-amd-ll-fp8')),
    'nccl-ep': off('nvidia-only'),
    'flashinfer-ep': off('no-ll-kernels'),
  },
  mi325x: {
    'deepep-v2': off('nvidia-only'),
    'deepep-v26': off('deepep-v26-dispatch'),
    mori: cell(na('vllm-mori-ll-inter-node-only'), works),
    'uccl-ep': cell(na('ll-ep8-not-enabled'), worksWith('uccl-amd-ll-fp8')),
    'nccl-ep': off('nvidia-only'),
    'flashinfer-ep': off('no-ll-kernels'),
  },
  mi355x: {
    'deepep-v2': off('nvidia-only'),
    'deepep-v26': off('deepep-v26-dispatch'),
    mori: cell(na('vllm-mori-ll-inter-node-only'), broken('mi355x-ainic-a77')),
    'uccl-ep': cell(broken('uccl-amd-ll-kernel'), broken('uccl-amd-ll-kernel')),
    'nccl-ep': off('nvidia-only'),
    'flashinfer-ep': off('no-ll-kernels'),
  },
};

export const COLLECTIVEX_KNOWN_SUPPORT: Record<'normal' | 'low-latency', KnownMatrix> = {
  normal: {
    ...NORMAL,
    mi355x: { ...NORMAL.mi355x, mori: cell(works, worksWith('mi355x-mori-decode')) },
  },
  'low-latency': {
    ...LOW_LATENCY,
    mi355x: {
      ...LOW_LATENCY.mi355x,
      mori: cell(LOW_LATENCY.mi355x.mori.ep8, worksWith('mi355x-mori-decode')),
    },
    mi300x: { ...LOW_LATENCY.mi300x, 'uccl-ep': off('uccl-amd-ll-kimi') },
    mi325x: { ...LOW_LATENCY.mi325x, 'uccl-ep': off('uccl-amd-ll-kimi') },
  },
};

// The v1 API always exposes both full matrices, even when the page has no
// qualifications to show. Never reuse another model's results for those cells.
const unqualified = Object.fromEntries(
  COLLECTIVEX_KNOWN_SKUS.map((sku) => [
    sku,
    Object.fromEntries(
      COLLECTIVEX_KNOWN_LIBRARIES.map((library) => [library, off('unqualified-model')]),
    ),
  ]),
) as KnownMatrix;
export const COLLECTIVEX_UNQUALIFIED_SUPPORT = { normal: unqualified, 'low-latency': unqualified };

export function collectiveXKnownSupport(workload: string | null) {
  // Preserve the unscoped support lookup, but never attribute it to an unqualified model.
  if (workload !== null && !COLLECTIVEX_KNOWN_WORKLOADS.includes(workload)) return null;
  if (workload === KIMI_WORKLOAD) return COLLECTIVEX_KNOWN_SUPPORT;
  const normal = { ...NORMAL };
  for (const sku of COLLECTIVEX_KNOWN_SKUS) {
    normal[sku] = { ...NORMAL[sku], 'deepep-v26': off('deepep-v26-kimi') };
  }
  return { normal, 'low-latency': LOW_LATENCY };
}

export function collectiveXKnownFootnoteOrder(
  mode: 'normal' | 'low-latency',
  support = COLLECTIVEX_KNOWN_SUPPORT,
): string[] {
  const seen: string[] = [];
  for (const sku of COLLECTIVEX_KNOWN_SKUS) {
    for (const library of COLLECTIVEX_KNOWN_LIBRARIES) {
      const kase = support[mode][sku][library];
      for (const ep of [kase.ep8, kase.ep16]) {
        if (ep.note && !seen.includes(ep.note)) seen.push(ep.note);
      }
    }
  }
  return seen;
}

/** The fields of a measured series the matrix reads its backend versions from. */
export interface CollectiveXVersionedSeries {
  mode: 'normal' | 'low-latency';
  backend: string;
  library_version?: string | null;
  system: { sku: string };
}

/** The matrix row of a pool: `h100-dgxc` and `b200-nscale` are the H100 and B200 rows. */
export function collectiveXKnownSkuOf(poolSku: string): CollectiveXKnownSku | null {
  const sku = normalizeCollectiveXSku(poolSku);
  return (COLLECTIVEX_KNOWN_SKUS as readonly string[]).includes(sku)
    ? (sku as CollectiveXKnownSku)
    : null;
}

/**
 * The cell's label for a recorded version: the first token (uccl appends its build flags), with
 * any commit hash cut to seven characters.
 */
export function collectiveXShortLibraryVersion(version: string): string {
  const head = version.trim().split(/\s+/)[0] ?? '';
  return head.replaceAll(/[0-9a-f]{12,40}/g, (hash) => hash.slice(0, 7));
}

/** The distinct recorded versions of each `mode/sku/library` cell, sorted. */
export function collectiveXKnownVersions(
  series: readonly CollectiveXVersionedSeries[],
): Map<string, string[]> {
  const versions = new Map<string, Set<string>>();
  for (const item of series) {
    const sku = collectiveXKnownSkuOf(item.system.sku);
    const version = item.library_version?.trim();
    if (!sku || !version) continue;
    const key = `${item.mode}/${sku}/${item.backend}`;
    const recorded = versions.get(key) ?? new Set<string>();
    recorded.add(version);
    versions.set(key, recorded);
  }
  return new Map([...versions].map(([key, recorded]) => [key, [...recorded].toSorted()]));
}
